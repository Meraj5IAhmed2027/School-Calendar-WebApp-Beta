const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const TIPI = [
  ['Collegio docenti', /collegio\s+(?:dei\s+)?docenti/i],
  ['Consiglio di classe', /consigli?o\s+di\s+class[ei]/i],
  ['Scrutini', /scrutin/i],
  ['Sciopero/Assemblea', /sciopero|assemblea/i],
  ['Uscita didattica', /uscita\s+didattica|viaggio\s+d['’]istruzione|visita\s+guidata/i],
  ['Colloqui', /colloqui|ricevimento/i],
];
const p2 = valore => String(valore).padStart(2, '0');
const iso = data => `${data.getFullYear()}-${p2(data.getMonth() + 1)}-${p2(data.getDate())}`;

export function trovaDate(testo, riferimento = new Date()) {
  const date = [];
  const aggiungi = (indice, lunghezza, giorno, mese, anno, annoEsplicito) => {
    if (mese < 0 || mese > 11 || giorno < 1 || giorno > 31) return;
    if (!annoEsplicito) {
      anno = riferimento.getFullYear();
      const dataStimata = new Date(anno, mese, giorno);
      const sogliaPassata = new Date(riferimento.getFullYear(), riferimento.getMonth(), riferimento.getDate() - 180);
      if (dataStimata < sogliaPassata) anno += 1;
    }
    const data = new Date(anno, mese, giorno);
    if (data.getFullYear() !== anno || data.getMonth() !== mese || data.getDate() !== giorno) return;
    date.push({ indice, fine: indice + lunghezza, data: iso(data), esplicita: annoEsplicito });
  };

  for (const corrispondenza of testo.matchAll(/\b(\d{1,2})\s*[\/.-]\s*(\d{1,2})\s*[\/.-]\s*(\d{4}|\d{2})\b/g)) {
    const anno = Number(corrispondenza[3]);
    aggiungi(corrispondenza.index, corrispondenza[0].length, Number(corrispondenza[1]), Number(corrispondenza[2]) - 1, anno < 100 ? 2000 + anno : anno, true);
  }
  const nomeMese = new RegExp(`\\b(\\d{1,2})\\s*[°º]?\\s+(${MESI.join('|')})(?:\\s+(\\d{4}))?`, 'gi');
  for (const corrispondenza of testo.matchAll(nomeMese)) {
    const annoEsplicito = Boolean(corrispondenza[3]);
    aggiungi(corrispondenza.index, corrispondenza[0].length, Number(corrispondenza[1]), MESI.indexOf(corrispondenza[2].toLocaleLowerCase('it')), Number(corrispondenza[3]) || 0, annoEsplicito);
  }
  return date.sort((a, b) => a.indice - b.indice);
}

export function analizza(testoGrezzo, riferimento = new Date()) {
  const testo = testoGrezzo.replace(/\s+/g, ' ').trim();
  const numero = (testo.match(/circolare\s*(?:n\.?|n°|numero)?\s*(\d+)/i) ?? [])[1] ?? '';
  const oggetto = ((testo.match(/oggetto\s*:\s*(.{5,120}?)(?=\s+(?:il|la|ai|a\s+tutti|al|si comunica|sono convocat|riunione|in data)|$)/i) ?? [])[1] ?? '').trim();
  const dateTrovate = trovaDate(testo, riferimento);
  const pubblicazione = dateTrovate.find(data => data.esplicita);
  const dateEventi = dateTrovate.filter(data => !(data === pubblicazione && data.indice < 400 && dateTrovate.length > 1));
  const destinatari = [];
  if (/\b(?:ai|alle|a tutti i|a tutte le)\s+docenti\b|\btutti i docenti\b|\bpersonale docente\b|\bdocenti interessati\b|\bdocenti in servizio\b/i.test(testo)) destinatari.push('docenti');
  if (/\bpersonale ata\b|\bcollaboratori scolastici\b|\bpersonale amministrativo\b|\bpersonale di segreteria\b/i.test(testo)) destinatari.push('ata');
  if (/\bstudent[ei]\b|\balunn[ei]\b|\bfamiglie\b|\bgenitori\b/i.test(testo)) destinatari.push('studenti');
  const classi = [...new Set([...testo.matchAll(/\b([1-5])\s*[\^ª°]?\s*([a-z])(?![\p{L}\p{N}])/giu)].map(match => `${match[1]}${match[2].toUpperCase()}`))];

  const eventi = [];
  const visti = new Set();
  dateEventi.forEach((data, indice) => {
    const prossima = dateEventi[indice + 1]?.indice ?? testo.length;
    const precedente = dateEventi[indice - 1]?.fine ?? 0;
    const prima = testo.slice(Math.max(precedente, data.indice - 100), data.indice);
    const dopo = testo.slice(data.fine, Math.min(data.fine + 160, prossima));
    const tipo = (TIPI.find(([, regex]) => regex.test(`${prima} ${dopo.slice(0, 60)}`)) ?? ['Altro'])[0];
    if (visti.has(`${data.data}:${tipo}`)) return;
    visti.add(`${data.data}:${tipo}`);
    const ore = [...dopo.matchAll(/\b(?:ore|dalle|alle|h)\.?\s*(\d{1,2})(?:[:.,](\d{2}))?\b/gi)]
      .filter(match => Number(match[1]) < 24 && Number(match[2] || 0) < 60)
      .slice(0, 2)
      .map(match => `${p2(match[1])}:${match[2] || '00'}`);
    eventi.push({
      data: data.data,
      ora_inizio: ore[0] ?? '',
      ora_fine: ore[1] ?? '',
      tipo,
      titolo: tipo === 'Altro' ? (oggetto.slice(0, 70) || 'Impegno') : tipo,
      da_verificare: !ore.length || tipo === 'Altro',
    });
  });

  return {
    testo,
    numero,
    oggetto,
    data_pubblicazione: pubblicazione?.data ?? '',
    destinatari,
    classi,
    eventi,
  };
}
