import MiniSearch from 'minisearch';
import JSZip from 'jszip';
import './style.css';
import { classifica, FILTRO_BASE } from './filtro.js';
import { creaICS } from './ics.js';
import { db, salvaDocumento } from './store.js';

const $ = selettore => document.querySelector(selettore);
const CAMPI_FILTRO = ['classi', 'materie', 'parole_positive', 'parole_negative'];
const PESI_PRECEDENTI = {
  classe: 3,
  docenti: 2,
  materia: 2,
  positiva: 2,
  collegio: 2,
  altre_classi: -2,
  non_docenti: -3,
  negativa: -2,
};
let filtro = structuredClone(FILTRO_BASE);
let meseCalendario = new Date();
let dataSelezionata = '';
let timerSalvataggioFiltro;
let codaSalvataggioFiltro = Promise.resolve();

function combinaFiltro(valori = {}) {
  const pesiSalvati = { ...valori.pesi };
  for (const [regola, valorePrecedente] of Object.entries(PESI_PRECEDENTI)) {
    if (pesiSalvati[regola] === valorePrecedente) pesiSalvati[regola] = FILTRO_BASE.pesi[regola];
  }
  return {
    ...structuredClone(FILTRO_BASE),
    ...valori,
    pesi: { ...FILTRO_BASE.pesi, ...pesiSalvati },
    soglie: { ...FILTRO_BASE.soglie, ...valori.soglie },
  };
}

function escapeHtml(valore) {
  return String(valore ?? '').replace(/[&<>"']/g, carattere => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[carattere]);
}

function esitoDi(circolare) {
  const esito = circolare.esito_manuale || circolare.esito || 'Da verificare';
  return esito === 'Forse' ? 'Da verificare' : esito;
}

function badge(esito) {
  const classe = esito === 'Mi riguarda' ? 'yes' : esito === 'Da verificare' || esito === 'Forse' ? 'maybe' : 'no';
  return `<span class="badge ${classe}">${escapeHtml(esito)}</span>`;
}

function mostraErrore(messaggio) {
  $('#stato').textContent = messaggio;
}

async function caricaFiltro() {
  const record = await db.filtro.get('corrente');
  if (record?.valori) filtro = combinaFiltro(record.valori);
  for (const campo of CAMPI_FILTRO) {
    $(`#f-${campo}`).value = (filtro[campo] ?? []).join(', ');
  }
  $('#msg').textContent = 'Le preferenze sono salvate su questo dispositivo.';
}

function leggiFiltro() {
  return combinaFiltro({
    ...filtro,
    ...Object.fromEntries(CAMPI_FILTRO.map(campo => [
      campo,
      $(`#f-${campo}`).value.split(',').map(voce => voce.trim()).filter(Boolean),
    ])),
  });
}

async function salvaFiltroCorrente() {
  const prossimoFiltro = leggiFiltro();
  await db.transaction('rw', db.filtro, db.circolari, db.eventi, async () => {
    await db.filtro.put({ chiave: 'corrente', valori: prossimoFiltro });
    for (const circolare of await db.circolari.toArray()) {
      const eventi = await db.eventi.where('circolare_id').equals(circolare.id).toArray();
      const aggiornata = { ...circolare, ...classifica({ ...circolare, eventi }, prossimoFiltro) };
      delete aggiornata.esito_manuale;
      await db.circolari.put(aggiornata);
    }
  });
  filtro = prossimoFiltro;
  $('#msg').textContent = 'Filtro salvato e archivio aggiornato automaticamente.';
  await Promise.all([mostraArchivio(), mostraImpegni()]);
}

function accodaSalvataggioFiltro() {
  const salvataggio = codaSalvataggioFiltro.then(salvaFiltroCorrente);
  codaSalvataggioFiltro = salvataggio.catch(() => {});
  return salvataggio;
}

function programmaSalvataggioFiltro() {
  clearTimeout(timerSalvataggioFiltro);
  $('#msg').textContent = 'Salvataggio automatico…';
  timerSalvataggioFiltro = setTimeout(() => {
    void accodaSalvataggioFiltro().catch(errore => {
      $('#msg').textContent = `Errore nel salvataggio del filtro: ${errore.message}`;
    });
  }, 500);
}

async function salvaFiltro(evento) {
  evento.preventDefault();
  clearTimeout(timerSalvataggioFiltro);
  await accodaSalvataggioFiltro();
}

async function sincronizzaProfiloDopoImportazione() {
  const record = await db.filtro.get('corrente');
  if (record?.valori) filtro = combinaFiltro(record.valori);
  for (const campo of CAMPI_FILTRO) {
    $(`#f-${campo}`).value = (filtro[campo] ?? []).join(', ');
  }
}

async function elabora(files) {
  if (!files.length) return;
  const righe = [];
  let conteggio = 0;
  $('#esiti').replaceChildren();
  for (const file of files) {
    conteggio += 1;
    $('#stato').textContent = `Elaborazione ${conteggio} di ${files.length}: ${file.name}`;
    try {
      const risultato = await salvaDocumento(file, filtro, dettaglio => {
        $('#stato').textContent = `${file.name} · ${dettaglio}`;
      });
      if (risultato.saltato) {
        righe.push(`<li><strong>${escapeHtml(file.name)}</strong><p class="result-meta">Già presente nell’archivio; duplicato ignorato.</p></li>`);
      } else {
        const messaggio = risultato.senzaTesto ? ' · testo insufficiente: verifica il documento' : '';
        righe.push(`<li><div class="result-title"><strong>${escapeHtml(file.name)}</strong>${badge(risultato.esito)}</div><p class="reasons">${escapeHtml(risultato.motivi.join('; ') || 'Nessun segnale trovato')}${messaggio}</p><span class="result-meta">Classificata automaticamente con il tuo filtro personale.</span></li>`);
      }
    } catch (errore) {
      righe.push(`<li><strong>${escapeHtml(file.name)}</strong><p class="result-meta">Errore: ${escapeHtml(errore.message)}</p></li>`);
    }
  }
  $('#esiti').innerHTML = righe.join('');
  $('#stato').textContent = 'Elaborazione completata.';
  if (navigator.storage?.persist) await navigator.storage.persist();
  await Promise.all([mostraArchivio(), mostraImpegni()]);
}

async function mostraArchivio() {
  const archivioCompleto = (await db.circolari.toArray()).sort((primo, secondo) =>
    (secondo.data_pubblicazione || '').localeCompare(primo.data_pubblicazione || '')
    || (secondo.caricata_il || 0) - (primo.caricata_il || 0),
  );
  let lista = archivioCompleto;
  const conteggi = archivioCompleto.reduce((totale, circolare) => {
    const esito = esitoDi(circolare);
    totale[esito] = (totale[esito] ?? 0) + 1;
    return totale;
  }, {});
  const interessiAttivi = ['classi', 'materie', 'parole_positive']
    .reduce((totale, campo) => totale + (filtro[campo]?.length ?? 0), 0);
  const esclusioniAttive = filtro.parole_negative?.length ?? 0;
  $('#riepilogo-filtro').textContent = archivioCompleto.length
    ? `Profilo: ${interessiAttivi} interessi · ${esclusioniAttive} esclusioni · ${conteggi['Mi riguarda'] ?? 0} pertinenti · ${conteggi['Da verificare'] ?? 0} da verificare · ${conteggi['Non mi riguarda'] ?? 0} escluse`
    : `Profilo: ${interessiAttivi} interessi · ${esclusioniAttive} esclusioni. I nuovi PDF verranno analizzati automaticamente.`;
  const query = $('#q').value.trim();
  const esitoSelezionato = $('#fe').value;
  if (query && lista.length) {
    const ricerca = new MiniSearch({
      fields: ['testo', 'oggetto', 'nome_file'],
      storeFields: ['id'],
      searchOptions: { prefix: true, fuzzy: 0.2 },
    });
    ricerca.addAll(lista);
    const ids = new Set(ricerca.search(query).map(risultato => risultato.id));
    lista = lista.filter(circolare => ids.has(circolare.id));
  }
  if (esitoSelezionato) lista = lista.filter(circolare => esitoDi(circolare) === esitoSelezionato);
  $('#elenco').innerHTML = lista.map(circolare => `
    <li>
      <div class="result-title">
        <strong>${escapeHtml(circolare.numero ? `Circ. ${circolare.numero} · ` : '')}${escapeHtml(circolare.oggetto || circolare.nome_file)}</strong>
        ${badge(esitoDi(circolare))}
      </div>
      <div class="result-meta">${escapeHtml(circolare.data_pubblicazione || 'Data non rilevata')} · ${escapeHtml(circolare.nome_file)}</div>
      <p class="reasons">${escapeHtml(circolare.motivi?.join('; ') || 'Nessun segnale trovato')}</p>
      <div class="result-actions">
        <button class="button button-outline" data-act="apri" data-id="${escapeHtml(circolare.id)}">Apri originale</button>
        <button class="button button-outline" data-act="si" data-id="${escapeHtml(circolare.id)}">Mi riguarda</button>
        <button class="button button-outline" data-act="no" data-id="${escapeHtml(circolare.id)}">Non mi riguarda</button>
      </div>
    </li>`).join('') || '<li><span class="result-meta">Nessuna circolare trovata.</span></li>';
}

async function eventiUtili() {
  const circolari = Object.fromEntries((await db.circolari.toArray()).map(circolare => [circolare.id, circolare]));
  return (await db.eventi.orderBy('data').toArray())
    .filter(evento => circolari[evento.circolare_id] && esitoDi(circolari[evento.circolare_id]) !== 'Non mi riguarda')
    .map(evento => ({ ...evento, circolare: circolari[evento.circolare_id] }));
}

function dataLocaleISO(data) {
  const anno = data.getFullYear();
  const mese = String(data.getMonth() + 1).padStart(2, '0');
  const giorno = String(data.getDate()).padStart(2, '0');
  return `${anno}-${mese}-${giorno}`;
}

function formattaData(data) {
  const [anno, mese, giorno] = data.split('-').map(Number);
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' })
    .format(new Date(anno, mese - 1, giorno));
}

async function mostraImpegni() {
  const eventi = await eventiUtili();
  const anno = meseCalendario.getFullYear();
  const mese = meseCalendario.getMonth();
  const chiaveMese = `${anno}-${String(mese + 1).padStart(2, '0')}-`;
  $('#mese-titolo').textContent = new Intl.DateTimeFormat('it-IT', { month: 'long', year: 'numeric' })
    .format(meseCalendario);
  const eventiDelMese = eventi.filter(evento => evento.data.startsWith(chiaveMese));
  if (!dataSelezionata || !dataSelezionata.startsWith(chiaveMese)) {
    dataSelezionata = eventiDelMese[0]?.data ?? dataLocaleISO(new Date(anno, mese, 1));
  }

  const eventiPerData = new Map();
  for (const evento of eventi) {
    if (!eventiPerData.has(evento.data)) eventiPerData.set(evento.data, []);
    eventiPerData.get(evento.data).push(evento);
  }

  const offsetInizio = (new Date(anno, mese, 1).getDay() + 6) % 7;
  const numeroGiorni = new Date(anno, mese + 1, 0).getDate();
  const numeroCelle = Math.ceil((offsetInizio + numeroGiorni) / 7) * 7;
  $('#calendario').innerHTML = Array.from({ length: numeroCelle }, (_, indice) => {
    const data = new Date(anno, mese, indice - offsetInizio + 1);
    const dataISO = dataLocaleISO(data);
    const eventiGiorno = eventiPerData.get(dataISO) ?? [];
    const classi = [
      'calendar-day',
      data.getMonth() !== mese ? 'outside-month' : '',
      dataSelezionata === dataISO ? 'selected' : '',
      dataISO === dataLocaleISO(new Date()) ? 'today' : '',
    ].filter(Boolean).join(' ');
    return `<button class="${classi}" type="button" data-date="${dataISO}" aria-pressed="${dataSelezionata === dataISO}" aria-label="${escapeHtml(formattaData(dataISO))}, ${eventiGiorno.length} impegni">
      <span class="calendar-date">${data.getDate()}</span>
      ${eventiGiorno.slice(0, 2).map(evento => `<span class="calendar-event" title="${escapeHtml(evento.titolo)}">${escapeHtml(evento.titolo)}</span>`).join('')}
      ${eventiGiorno.length > 2 ? `<span class="calendar-more">+${eventiGiorno.length - 2} altri</span>` : ''}
      ${eventiGiorno.length ? '<span class="calendar-dot" aria-hidden="true"></span>' : ''}
    </button>`;
  }).join('');

  const eventiDelGiorno = eventiPerData.get(dataSelezionata) ?? [];
  $('#giorno-titolo').textContent = `Impegni del ${formattaData(dataSelezionata)}`;
  $('#agenda').innerHTML = eventiDelGiorno.map(evento => {
    const orario = evento.ora_inizio ? ` · ${evento.ora_inizio}${evento.ora_fine ? `–${evento.ora_fine}` : ''}` : '';
    return `<li>
      <div class="result-title"><strong>${escapeHtml(evento.titolo + orario)}</strong>${badge(esitoDi(evento.circolare))}</div>
      <div class="result-meta">${escapeHtml(evento.tipo)} · Circ. ${escapeHtml(evento.circolare.numero || '?')} · ${escapeHtml(evento.circolare.nome_file)}</div>
      ${evento.da_verificare ? '<span class="badge review">Da verificare</span>' : ''}
      <div class="result-actions"><button class="button button-outline" data-act="apri" data-id="${escapeHtml(evento.circolare.id)}">Apri circolare originale</button></div>
    </li>`;
  }).join('') || '<li><span class="result-meta">Nessun impegno per questo giorno.</span></li>';
}

function scarica(blob, nome) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function esportaBackup() {
  const zip = new JSZip();
  const circolari = await db.circolari.toArray();
  zip.file('archivio.json', JSON.stringify({
    versione: 1,
    circolari,
    eventi: await db.eventi.toArray(),
    filtro,
  }));
  for (const originale of await db.file.toArray()) {
    zip.file(`file/${originale.hash}`, originale.blob);
  }
  scarica(await zip.generateAsync({ type: 'blob' }), 'school-calendar-backup.zip');
}

async function importaBackup(file) {
  if (!file) return;
  const zip = await JSZip.loadAsync(file);
  const archivio = zip.file('archivio.json');
  if (!archivio) throw new Error('Il file ZIP non contiene un archivio valido.');
  const dati = JSON.parse(await archivio.async('string'));
  if (dati.versione !== 1 || !Array.isArray(dati.circolari) || !Array.isArray(dati.eventi)) {
    throw new Error('Versione o struttura del backup non supportata.');
  }

  await db.transaction('rw', db.circolari, db.file, db.eventi, db.filtro, async () => {
    for (const circolare of dati.circolari) {
      if (!/^[a-f0-9]{64}$/i.test(circolare.hash) || !circolare.id) continue;
      if (await db.circolari.where('hash').equals(circolare.hash).count()) continue;
      await db.circolari.add(circolare);
      const originale = zip.file(`file/${circolare.hash}`);
      if (originale) {
        await db.file.put({
          hash: circolare.hash,
          blob: new Blob([await originale.async('arraybuffer')], { type: circolare.mime_type || 'application/octet-stream' }),
        });
      }
    }
    const idValidi = new Set((await db.circolari.toArray()).map(circolare => circolare.id));
    const eventiValidi = dati.eventi.filter(evento => idValidi.has(evento.circolare_id) && evento.id && evento.data);
    await db.eventi.bulkPut(eventiValidi);
    if (dati.filtro && typeof dati.filtro === 'object') {
      filtro = combinaFiltro(dati.filtro);
      await db.filtro.put({ chiave: 'corrente', valori: filtro });
    }
  });
  await sincronizzaProfiloDopoImportazione();
  $('#msg').textContent = 'Archivio importato.';
  await aggiorna();
}

async function statoMemoria() {
  if (!navigator.storage?.estimate) {
    $('#memoria').textContent = 'Informazioni sullo spazio non disponibili in questo browser.';
    return;
  }
  const spazio = await navigator.storage.estimate();
  const persistente = await navigator.storage.persisted?.();
  const megabyte = ((spazio.usage ?? 0) / 1048576).toFixed(1);
  $('#memoria').textContent = `Spazio usato: ${megabyte} MB · protezione dati: ${persistente ? 'attiva' : 'non attiva (esporta una copia di sicurezza)'}`;
}

async function aggiorna() {
  await Promise.all([mostraArchivio(), mostraImpegni(), statoMemoria()]);
}

$('#filtro-form').addEventListener('input', programmaSalvataggioFiltro);
$('#filtro-form').addEventListener('submit', evento => void salvaFiltro(evento).catch(errore => { $('#msg').textContent = `Errore: ${errore.message}`; }));
document.querySelectorAll('[data-term]').forEach(pulsante => {
  pulsante.addEventListener('click', () => {
    const input = $('#f-parole_positive');
    const parole = input.value.split(',').map(voce => voce.trim()).filter(Boolean);
    if (parole.some(parola => parola.toLocaleLowerCase('it') === pulsante.dataset.term.toLocaleLowerCase('it'))) return;
    input.value = [...parole, pulsante.dataset.term].join(', ');
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
});
$('#file').addEventListener('change', evento => {
  const files = [...evento.target.files];
  void (async () => {
    clearTimeout(timerSalvataggioFiltro);
    if ($('#msg').textContent === 'Salvataggio automatico…') await accodaSalvataggioFiltro();
    await elabora(files);
  })().catch(errore => mostraErrore(`Errore di elaborazione: ${errore.message}`));
  evento.target.value = '';
});
const zonaCaricamento = $('#drop');
zonaCaricamento.addEventListener('dragover', evento => {
  evento.preventDefault();
  zonaCaricamento.classList.add('over');
});
zonaCaricamento.addEventListener('dragleave', () => zonaCaricamento.classList.remove('over'));
zonaCaricamento.addEventListener('drop', evento => {
  evento.preventDefault();
  zonaCaricamento.classList.remove('over');
  const files = [...evento.dataTransfer.files];
  void (async () => {
    clearTimeout(timerSalvataggioFiltro);
    if ($('#msg').textContent === 'Salvataggio automatico…') await accodaSalvataggioFiltro();
    await elabora(files);
  })().catch(errore => mostraErrore(`Errore di elaborazione: ${errore.message}`));
});
$('#q').addEventListener('input', () => void mostraArchivio());
$('#fe').addEventListener('change', () => void mostraArchivio());
$('#calendario').addEventListener('click', evento => {
  const giorno = evento.target.closest('[data-date]');
  if (!giorno) return;
  dataSelezionata = giorno.dataset.date;
  void mostraImpegni();
});
$('#mese-prec').addEventListener('click', () => {
  meseCalendario = new Date(meseCalendario.getFullYear(), meseCalendario.getMonth() - 1, 1);
  dataSelezionata = '';
  void mostraImpegni();
});
$('#mese-succ').addEventListener('click', () => {
  meseCalendario = new Date(meseCalendario.getFullYear(), meseCalendario.getMonth() + 1, 1);
  dataSelezionata = '';
  void mostraImpegni();
});
$('#mese-oggi').addEventListener('click', () => {
  meseCalendario = new Date();
  dataSelezionata = dataLocaleISO(meseCalendario);
  void mostraImpegni();
});

function aggiornaConnessione() {
  const offline = !navigator.onLine;
  const indicatore = $('#connection-status');
  indicatore.textContent = offline ? 'Offline · dati sul dispositivo' : 'Online · dati in locale';
  indicatore.classList.toggle('offline', offline);
}
window.addEventListener('online', aggiornaConnessione);
window.addEventListener('offline', aggiornaConnessione);
aggiornaConnessione();

document.body.addEventListener('click', async evento => {
  const pulsante = evento.target.closest('[data-act]');
  if (!pulsante) return;
  try {
    const circolare = await db.circolari.get(pulsante.dataset.id);
    if (!circolare) throw new Error('Circolare non trovata.');
    if (pulsante.dataset.act === 'apri') {
      const originale = await db.file.get(circolare.hash);
      if (!originale) throw new Error('Copia originale non disponibile nel database.');
      const url = URL.createObjectURL(originale.blob);
      const link = document.createElement('a');
      link.href = url;
      link.target = '_blank';
      link.rel = 'noopener';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } else {
      const esito = pulsante.dataset.act === 'si' ? 'Mi riguarda' : 'Non mi riguarda';
      await db.circolari.update(circolare.id, { esito_manuale: esito });
      await Promise.all([mostraArchivio(), mostraImpegni()]);
    }
  } catch (errore) {
    $('#stato').textContent = `Errore: ${errore.message}`;
  }
});

$('#exp-ics').addEventListener('click', async () => {
  const eventi = await eventiUtili();
  scarica(new Blob([creaICS(eventi)], { type: 'text/calendar;charset=utf-8' }), 'impegni.ics');
});
$('#exp-zip').addEventListener('click', () => void esportaBackup().catch(errore => { $('#msg').textContent = `Errore esportazione: ${errore.message}`; }));
$('#imp-zip').addEventListener('change', evento => {
  void importaBackup(evento.target.files[0]).catch(errore => { $('#msg').textContent = `Errore importazione: ${errore.message}`; });
  evento.target.value = '';
});
$('#cancella').addEventListener('click', async () => {
  if (!window.confirm('Cancellare tutte le circolari e gli impegni salvati su questo dispositivo?')) return;
  await db.delete();
  location.reload();
});

let invitoInstallazione;
window.addEventListener('beforeinstallprompt', evento => {
  evento.preventDefault();
  invitoInstallazione = evento;
  $('#install').hidden = false;
});
$('#install').addEventListener('click', async () => {
  if (!invitoInstallazione) return;
  await invitoInstallazione.prompt();
  await invitoInstallazione.userChoice;
  invitoInstallazione = undefined;
  $('#install').hidden = true;
});

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`, { scope: import.meta.env.BASE_URL })
      .catch(errore => { $('#stato').textContent = `App disponibile, ma cache offline non attivata: ${errore.message}`; });
  });
}

caricaFiltro().then(aggiorna).catch(errore => mostraErrore(`Impossibile inizializzare l’archivio: ${errore.message}`));
