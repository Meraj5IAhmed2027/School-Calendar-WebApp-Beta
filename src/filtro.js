export const FILTRO_BASE = {
  classi: [],
  materie: [],
  parole_positive: [],
  parole_negative: ['personale ATA', 'segreteria'],
  pesi: {
    classe: 5,
    docenti: 3,
    materia: 4,
    positiva: 3,
    collegio: 3,
    altre_classi: -5,
    non_docenti: -4,
    negativa: -5,
  },
  soglie: { si: 3, forse: 1 },
};

function normalizza(valore) {
  return String(valore ?? '')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase('it')
    .replace(/\s+/g, ' ')
    .trim();
}

function contieneParola(testo, frase) {
  const parola = normalizza(frase);
  if (!parola) return false;
  const regex = new RegExp(`(^|[^\\p{L}\\p{N}])${parola.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+')}($|[^\\p{L}\\p{N}])`, 'u');
  return regex.test(normalizza(testo));
}

export function classifica(doc, filtro) {
  const pesi = { ...FILTRO_BASE.pesi, ...filtro.pesi };
  const motivi = [];
  let punteggio = 0;
  const somma = (valore, motivo) => {
    punteggio += valore;
    motivi.push(`${motivo} (${valore > 0 ? '+' : ''}${valore})`);
  };
  const mieClassi = new Set((filtro.classi ?? []).map(classe => normalizza(classe).replace(/\s/g, '')));
  const classiDocumento = [...new Set((doc.classi ?? []).map(classe => normalizza(classe).replace(/\s/g, '')))];
  const classiCoincidenti = classiDocumento.filter(classe => mieClassi.has(classe));

  if (classiCoincidenti.length) {
    somma(pesi.classe, `classe ${classiCoincidenti.join(', ').toUpperCase()}`);
  } else if (mieClassi.size && classiDocumento.length) {
    somma(pesi.altre_classi, `classi rilevate ${classiDocumento.join(', ').toUpperCase()} diverse dalle tue`);
  }

  const testoDocumento = [doc.oggetto, doc.testo, doc.nome_file].filter(Boolean).join(' ');
  const destinatari = doc.destinatari ?? [];
  const destinatariDocenti = destinatari.includes('docenti');
  if (destinatariDocenti) somma(pesi.docenti, 'destinatari: docenti');
  else if (destinatari.length) somma(pesi.non_docenti, `destinatari: ${destinatari.join(', ')}`);

  for (const materia of filtro.materie ?? []) {
    if (contieneParola(testoDocumento, materia)) somma(pesi.materia, `materia: ${materia}`);
  }
  for (const parola of filtro.parole_positive ?? []) {
    if (contieneParola(testoDocumento, parola)) somma(pesi.positiva, `interesse: ${parola}`);
  }
  for (const parola of filtro.parole_negative ?? []) {
    if (contieneParola(testoDocumento, parola)) somma(pesi.negativa, `esclusione: ${parola}`);
  }
  if (doc.eventi?.some(evento => evento.tipo === 'Collegio docenti')) {
    somma(pesi.collegio, 'attività: collegio docenti');
  }

  const testoInsufficiente = doc.senzaTesto || doc.testoInsufficiente;
  const haSegnaleDiInteresse = classiCoincidenti.length
    || (filtro.materie ?? []).some(materia => contieneParola(testoDocumento, materia))
    || (filtro.parole_positive ?? []).some(parola => contieneParola(testoDocumento, parola));
  const haEsclusione = (filtro.parole_negative ?? []).some(parola => contieneParola(testoDocumento, parola));
  const classeEsclusa = mieClassi.size && classiDocumento.length && !classiCoincidenti.length;
  const profiloPersonalizzato = (filtro.classi?.length ?? 0) + (filtro.materie?.length ?? 0) + (filtro.parole_positive?.length ?? 0) > 0;
  const soglie = { ...FILTRO_BASE.soglie, ...filtro.soglie };

  let esito;
  if (testoInsufficiente) {
    esito = 'Da verificare';
    motivi.push('testo insufficiente: PDF scansito o illeggibile');
  } else if (
    haEsclusione
    || (classeEsclusa && !haSegnaleDiInteresse)
    || (destinatari.length && !destinatariDocenti && !haSegnaleDiInteresse)
  ) {
    esito = 'Non mi riguarda';
  } else if (punteggio >= soglie.si) {
    esito = 'Mi riguarda';
  } else if (destinatariDocenti && !classeEsclusa) {
    esito = 'Mi riguarda';
  } else if (profiloPersonalizzato) {
    esito = 'Non mi riguarda';
    motivi.push('nessuna corrispondenza con gli interessi impostati');
  } else {
    esito = 'Da verificare';
    if (!motivi.length) motivi.push('nessuna corrispondenza certa con il tuo profilo');
  }

  return { punteggio, esito, motivi };
}
