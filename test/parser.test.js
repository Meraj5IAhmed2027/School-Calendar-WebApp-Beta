import test from 'node:test';
import assert from 'node:assert/strict';
import { analizza, trovaDate } from '../src/analysis.js';
import { classifica, FILTRO_BASE } from '../src/filtro.js';
import { creaICS } from '../src/ics.js';

test('riconosce date numeriche e date italiane con anno implicito', () => {
  const riferimento = new Date(2026, 11, 17);
  const date = trovaDate('Riunione il 15/01/2027 e colloqui il 3 marzo.', riferimento);
  assert.deepEqual(date.map(voce => voce.data), ['2027-01-15', '2027-03-03']);
});

test('scarta date impossibili e riconosce le date con anno a due cifre', () => {
  const date = trovaDate('31/02/2027, incontro il 15.1.27');
  assert.deepEqual(date.map(voce => voce.data), ['2027-01-15']);
});

test('estrae circolare, destinatari, classi, oggetto e impegno', () => {
  const documento = analizza(
    'Circolare n. 12 del 10/01/2027. Oggetto: Collegio docenti straordinario. A tutti i docenti della classe 3^A. Riunione il 15/01/2027 alle ore 15:30.',
  );
  assert.equal(documento.numero, '12');
  assert.equal(documento.oggetto, 'Collegio docenti straordinario.');
  assert.deepEqual(documento.destinatari, ['docenti']);
  assert.deepEqual(documento.classi, ['3A']);
  assert.equal(documento.data_pubblicazione, '2027-01-10');
  assert.equal(documento.eventi[0].data, '2027-01-15');
  assert.equal(documento.eventi[0].ora_inizio, '15:30');
  assert.equal(documento.eventi[0].tipo, 'Collegio docenti');
});

test('non scambia le parole successive ai numeri per classi e riconosce destinatari comuni', () => {
  const documento = analizza('Ai docenti interessati: riunione il 3 marzo e attività per le classi 3 A e 4B.');
  assert.deepEqual(documento.destinatari, ['docenti']);
  assert.deepEqual(documento.classi, ['3A', '4B']);
});

test('classifica con regole trasparenti e soglie predefinite', () => {
  const risultato = classifica({
    testo: 'Collegio docenti di informatica',
    classi: ['3A'],
    destinatari: ['docenti'],
    eventi: [{ tipo: 'Collegio docenti' }],
  }, { ...structuredClone(FILTRO_BASE), classi: ['3A'], materie: ['informatica'] });
  assert.equal(risultato.esito, 'Mi riguarda');
  assert.equal(risultato.punteggio, 15);
  assert.equal(risultato.motivi.length, 4);
});

test('classifica automaticamente il personale docente e distingue destinatari non pertinenti', () => {
  const perDocenti = classifica({
    testo: 'Il personale docente è convocato per una riunione di dipartimento.',
    destinatari: ['docenti'],
  }, structuredClone(FILTRO_BASE));
  const perStudenti = classifica({
    testo: 'Comunicazione per gli studenti e le famiglie.',
    destinatari: ['studenti'],
  }, structuredClone(FILTRO_BASE));
  const incerta = classifica({
    testo: 'Avviso generale dell’istituto per il giorno 20 dicembre.',
    destinatari: [],
  }, structuredClone(FILTRO_BASE));
  const nonCorrispondeAlProfilo = classifica({
    testo: 'Avviso generale dell’istituto per il giorno 20 dicembre.',
    destinatari: [],
  }, { ...structuredClone(FILTRO_BASE), materie: ['informatica'] });

  assert.equal(perDocenti.esito, 'Mi riguarda');
  assert.equal(perStudenti.esito, 'Non mi riguarda');
  assert.equal(incerta.esito, 'Da verificare');
  assert.equal(nonCorrispondeAlProfilo.esito, 'Non mi riguarda');
});

test('confronta interessi ignorando maiuscole e accenti e riconosce le scansioni senza testo', () => {
  const profilo = { ...structuredClone(FILTRO_BASE), materie: ['attività didattica'] };
  const corrispondenza = classifica({
    testo: 'Avviso relativo alle ATTIVITA DIDATTICA dei docenti.',
    destinatari: [],
  }, profilo);
  const scansione = classifica({
    testo: '',
    destinatari: ['docenti'],
    senzaTesto: true,
  }, structuredClone(FILTRO_BASE));

  assert.equal(corrispondenza.esito, 'Mi riguarda');
  assert.equal(scansione.esito, 'Da verificare');
  assert.match(scansione.motivi.join(' '), /testo insufficiente/);
});

test('richiede parole intere per evitare corrispondenze casuali e applica le esclusioni', () => {
  const profilo = {
    ...structuredClone(FILTRO_BASE),
    materie: ['arte'],
  };
  const coincidenzaParziale = classifica({
    testo: 'Il personale partecipa alle attività della scuola senza riferimenti alla materia.',
    destinatari: [],
  }, profilo);
  const esclusa = classifica({
    testo: 'Avviso per il personale ATA.',
    destinatari: ['ata'],
  }, profilo);

  assert.equal(coincidenzaParziale.esito, 'Non mi riguarda');
  assert.equal(esclusa.esito, 'Non mi riguarda');
});

test('genera un calendario iCalendar con escaping e date senza orario', () => {
  const calendario = creaICS([
    { id: 'evt-1', data: '2027-01-15', titolo: 'Collegio; docenti, tutti', ora_inizio: '' },
  ]);
  assert.match(calendario, /DTSTART;VALUE=DATE:20270115/);
  assert.match(calendario, /SUMMARY:Collegio\\; docenti\\, tutti/);
  assert.match(calendario, /END:VCALENDAR\r\n$/);
});
