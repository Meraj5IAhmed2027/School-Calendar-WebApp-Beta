export const FILTRO_BASE = {
  classi: [],
  materie: [],
  parole_positive: [],
  parole_negative: ['personale ATA', 'segreteria'],
  pesi: {
    classe: 3,
    docenti: 2,
    materia: 2,
    positiva: 2,
    collegio: 2,
    altre_classi: -2,
    non_docenti: -3,
    negativa: -2,
  },
  soglie: { si: 3, forse: 1 },
};

const contiene = (testo, parola) => testo.toLocaleLowerCase('it').includes(parola.toLocaleLowerCase('it'));

export function classifica(doc, filtro) {
  const puntiPerRegola = filtro.pesi ?? FILTRO_BASE.pesi;
  const motivi = [];
  let punteggio = 0;
  const somma = (valore, motivo) => {
    punteggio += valore;
    motivi.push(`${motivo} (${valore > 0 ? '+' : ''}${valore})`);
  };

  const mieClassi = (doc.classi ?? []).filter(classe =>
    (filtro.classi ?? []).some(mia => mia.replace(/\s/g, '').toUpperCase() === classe),
  );
  if (mieClassi.length) somma(puntiPerRegola.classe, `classe ${mieClassi.join(', ')}`);
  else if (doc.classi?.length && filtro.classi?.length) somma(puntiPerRegola.altre_classi, 'altre classi');

  if (doc.destinatari?.includes('docenti')) somma(puntiPerRegola.docenti, 'destinatari: docenti');
  else if (doc.destinatari?.length) somma(puntiPerRegola.non_docenti, `destinatari: ${doc.destinatari.join(', ')}`);

  for (const materia of filtro.materie ?? []) {
    if (materia && contiene(doc.testo ?? '', materia)) somma(puntiPerRegola.materia, `materia: ${materia}`);
  }
  for (const parola of filtro.parole_positive ?? []) {
    if (parola && contiene(doc.testo ?? '', parola)) somma(puntiPerRegola.positiva, `parola chiave: ${parola}`);
  }
  for (const parola of filtro.parole_negative ?? []) {
    if (parola && contiene(doc.testo ?? '', parola)) somma(puntiPerRegola.negativa, `parola negativa: ${parola}`);
  }
  if (doc.eventi?.some(evento => evento.tipo === 'Collegio docenti')) {
    somma(puntiPerRegola.collegio, 'collegio docenti');
  }

  const soglie = filtro.soglie ?? FILTRO_BASE.soglie;
  const esito = punteggio >= soglie.si ? 'Mi riguarda' : punteggio >= soglie.forse ? 'Forse' : 'Non mi riguarda';
  return { punteggio, esito, motivi };
}
