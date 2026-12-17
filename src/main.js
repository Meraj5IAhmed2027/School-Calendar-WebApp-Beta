import MiniSearch from 'minisearch';
import JSZip from 'jszip';
import './style.css';
import { classifica, FILTRO_BASE } from './filtro.js';
import { creaICS } from './ics.js';
import { db, salvaDocumento } from './store.js';

const $ = selettore => document.querySelector(selettore);
const CAMPI_FILTRO = ['classi', 'materie', 'parole_positive', 'parole_negative'];
let filtro = structuredClone(FILTRO_BASE);
let schedaAttiva = 'carica';

function escapeHtml(valore) {
  return String(valore ?? '').replace(/[&<>"']/g, carattere => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[carattere]);
}

function esitoDi(circolare) {
  return circolare.esito_manuale || circolare.esito || 'Forse';
}

function badge(esito) {
  const classe = esito === 'Mi riguarda' ? 'yes' : esito === 'Forse' ? 'maybe' : 'no';
  return `<span class="badge ${classe}">${escapeHtml(esito)}</span>`;
}

function mostraErrore(messaggio) {
  $('#stato').textContent = messaggio;
}

async function caricaFiltro() {
  const record = await db.filtro.get('corrente');
  if (record?.valori) filtro = { ...structuredClone(FILTRO_BASE), ...record.valori };
  for (const campo of CAMPI_FILTRO) {
    $(`#f-${campo}`).value = (filtro[campo] ?? []).join(', ');
  }
}

async function salvaFiltro(evento) {
  evento.preventDefault();
  for (const campo of CAMPI_FILTRO) {
    filtro[campo] = $(`#f-${campo}`).value.split(',').map(voce => voce.trim()).filter(Boolean);
  }
  await db.filtro.put({ chiave: 'corrente', valori: filtro });
  for (const circolare of await db.circolari.toArray()) {
    const eventi = await db.eventi.where('circolare_id').equals(circolare.id).toArray();
    const riclassificata = classifica({ ...circolare, eventi }, filtro);
    await db.circolari.update(circolare.id, riclassificata);
  }
  $('#msg').textContent = 'Filtro salvato: archivio riclassificato.';
  if (schedaAttiva === 'archivio') await mostraArchivio();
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
        righe.push(`<li><div class="result-title"><strong>${escapeHtml(file.name)}</strong>${badge(risultato.esito)}</div><p class="reasons">${escapeHtml(risultato.motivi.join('; ') || 'Nessun segnale trovato')}${messaggio}</p></li>`);
      }
    } catch (errore) {
      righe.push(`<li><strong>${escapeHtml(file.name)}</strong><p class="result-meta">Errore: ${escapeHtml(errore.message)}</p></li>`);
    }
  }
  $('#esiti').innerHTML = righe.join('');
  $('#stato').textContent = 'Elaborazione completata.';
  if (navigator.storage?.persist) await navigator.storage.persist();
}

async function mostraArchivio() {
  let lista = await db.circolari.orderBy('data_pubblicazione').reverse().toArray();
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

async function mostraImpegni() {
  const eventi = await eventiUtili();
  $('#agenda').innerHTML = eventi.map(evento => {
    const data = evento.data.split('-').reverse().join('/');
    const orario = evento.ora_inizio ? ` · ${evento.ora_inizio}${evento.ora_fine ? `–${evento.ora_fine}` : ''}` : '';
    return `<li>
      <div class="result-title"><strong>${escapeHtml(data + orario)} · ${escapeHtml(evento.titolo)}</strong>${evento.da_verificare ? '<span class="badge review">Da verificare</span>' : ''}</div>
      <div class="result-meta">Circ. ${escapeHtml(evento.circolare.numero || '?')} · ${escapeHtml(evento.circolare.nome_file)}</div>
    </li>`;
  }).join('') || '<li><span class="result-meta">Nessun impegno da mostrare.</span></li>';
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
      filtro = { ...structuredClone(FILTRO_BASE), ...dati.filtro };
      await db.filtro.put({ chiave: 'corrente', valori: filtro });
    }
  });
  await caricaFiltro();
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
  for (const sezione of ['carica', 'archivio', 'impegni', 'impostazioni']) {
    $(`#${sezione}`).hidden = sezione !== schedaAttiva;
  }
  document.querySelectorAll('.tabs button').forEach(pulsante => {
    const attivo = pulsante.dataset.tab === schedaAttiva;
    pulsante.classList.toggle('active', attivo);
    if (attivo) pulsante.setAttribute('aria-current', 'page');
    else pulsante.removeAttribute('aria-current');
  });
  if (schedaAttiva === 'archivio') await mostraArchivio();
  if (schedaAttiva === 'impegni') await mostraImpegni();
  if (schedaAttiva === 'impostazioni') await statoMemoria();
}

document.querySelectorAll('.tabs button').forEach(pulsante => {
  pulsante.addEventListener('click', async () => {
    schedaAttiva = pulsante.dataset.tab;
    await aggiorna();
  });
});
$('#filtro-form').addEventListener('submit', evento => void salvaFiltro(evento).catch(errore => { $('#msg').textContent = `Errore: ${errore.message}`; }));
$('#file').addEventListener('change', evento => {
  void elabora([...evento.target.files]).catch(errore => mostraErrore(`Errore di elaborazione: ${errore.message}`));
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
  void elabora([...evento.dataTransfer.files]).catch(errore => mostraErrore(`Errore di elaborazione: ${errore.message}`));
});
$('#q').addEventListener('input', () => void mostraArchivio());
$('#fe').addEventListener('change', () => void mostraArchivio());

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
      await mostraArchivio();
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
