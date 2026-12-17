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

test('classifica con regole trasparenti e soglie predefinite', () => {
  const risultato = classifica({
    testo: 'Collegio docenti di informatica',
    classi: ['3A'],
    destinatari: ['docenti'],
    eventi: [{ tipo: 'Collegio docenti' }],
  }, { ...structuredClone(FILTRO_BASE), classi: ['3A'], materie: ['informatica'] });
  assert.equal(risultato.esito, 'Mi riguarda');
  assert.equal(risultato.punteggio, 9);
  assert.equal(risultato.motivi.length, 4);
});

test('genera un calendario iCalendar con escaping e date senza orario', () => {
  const calendario = creaICS([
    { id: 'evt-1', data: '2027-01-15', titolo: 'Collegio; docenti, tutti', ora_inizio: '' },
  ]);
  assert.match(calendario, /DTSTART;VALUE=DATE:20270115/);
  assert.match(calendario, /SUMMARY:Collegio\\; docenti\\, tutti/);
  assert.match(calendario, /END:VCALENDAR\r\n$/);
});
