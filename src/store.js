import Dexie from 'dexie';
import { analizza, estraiTesto } from './parser.js';
import { classifica } from './filtro.js';

export const db = new Dexie('school-calendar');
db.version(1).stores({
  circolari: 'id, &hash, data_pubblicazione, esito',
  file: 'hash',
  eventi: 'id, data, circolare_id',
  filtro: 'chiave',
});

export async function impronta(file) {
  const buffer = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(buffer)].map(byte => byte.toString(16).padStart(2, '0')).join('');
}

export async function salvaDocumento(file, filtro, onProgress) {
  const hash = await impronta(file);
  if (await db.circolari.where('hash').equals(hash).count()) return { saltato: true };

  const testo = await estraiTesto(file, onProgress);
  const { eventi, ...campi } = analizza(testo);
  const senzaTesto = testo.trim().length < 40;
  const esito = classifica({ ...campi, eventi, senzaTesto }, filtro);
  const id = crypto.randomUUID();
  const circolare = {
    id,
    hash,
    nome_file: file.name,
    mime_type: file.type || 'application/octet-stream',
    ...campi,
    ...esito,
    caricata_il: Date.now(),
    senzaTesto,
  };

  await db.transaction('rw', db.circolari, db.file, db.eventi, async () => {
    await db.circolari.add(circolare);
    await db.file.put({ hash, blob: file });
    await db.eventi.bulkAdd(eventi.map(evento => ({ id: crypto.randomUUID(), circolare_id: id, ...evento })));
  });
  return { ...esito, senzaTesto: circolare.senzaTesto };
}
