# School Calendar · Belluzzi da Vinci

Web app installabile (PWA) per archiviare circolari e ricavare un’agenda, senza usare AI e senza inviare i documenti a un server. Il filtro e l’archivio sono salvati nel browser del dispositivo.

## Funzioni

- Importa PDF, DOCX, TXT, PNG, JPG e WEBP; per scansioni PDF e immagini usa Tesseract OCR in italiano, eseguito localmente.
- Estrae numeri, oggetti, destinatari, classi, date e orari con regole ed espressioni regolari verificabili.
- Classifica automaticamente le circolari con un profilo personale salvato in locale mentre si scrive; supporta classi, destinatari, materie, parole da includere/escludere e mostra i segnali rilevati.
- Distingue i documenti pertinenti, quelli esclusi e quelli da verificare; riconosce quando PDF scansiti o illeggibili non forniscono testo sufficiente per una classificazione affidabile.
- Ricerca nell’archivio, salva originali in IndexedDB ed evita duplicati con SHA-256.
- Mostra gli impegni pertinenti in un calendario mensile interattivo, evidenzia i dati da verificare ed esporta un calendario `.ics`.
- Esporta/importa una copia `.zip`; memorizza localmente il filtro, le circolari e gli originali.
- È installabile come PWA e, dopo il primo caricamento online, rende disponibili offline anche le librerie, il motore OCR e il modello italiano; l’indicatore in testata mostra lo stato della connessione.

## Avvio in locale

Richiede Node.js 22 o successivo e npm.

```sh
npm ci
npm test
npm run dev
```

Apri l’indirizzo locale stampato da Vite. Per generare il sito statico:

```sh
npm run build
npm run preview
```

Il primo caricamento online scarica l’app; durante la build le librerie e il modello OCR italiano vengono inclusi nell’app. Per sicurezza dei dati, non usare un dispositivo condiviso senza proteggere il profilo del browser ed esportare backup in luoghi privati.

## Pubblicazione

### GitHub Pages

Il workflow `.github/workflows/pages.yml` esegue test e build a ogni push su `main`, quindi pubblica `dist/`. Nelle impostazioni del repository seleziona **Settings → Pages → Build and deployment → GitHub Actions**. Dopo il primo deploy l’indirizzo è `https://meraj5iahmed2027.github.io/school-calendar/`.

### Vercel

Importa il repository in Vercel e lascia le impostazioni del progetto definite in `vercel.json`: `npm run build` come comando e `dist` come output. La pubblicazione richiede l’accesso all’account Vercel del proprietario.

## Limiti e privacy

- La lettura OCR è deterministica ma può sbagliare, soprattutto con scansioni sfocate o impaginate male: controlla date e orari contrassegnati “Da verificare” e verifica sempre l’originale.
- Il parser copre formati e formule comuni, non tutte le varianti delle circolari; non sostituisce le comunicazioni ufficiali dell’Istituto.
- Questa versione non si collega ad Argo o Gmail: le circolari vanno scaricate e caricate manualmente.
- I dati restano nel browser/dispositivo e non si sincronizzano tra dispositivi. Il backup ZIP contiene documenti originali e può includere dati personali: custodiscilo con attenzione.
- I PDF protetti da password e i documenti Word `.doc` binari non sono supportati; per Word usare `.docx`.

Per la relazione della presentazione vedere [`docs/relazione-tecnica.md`](docs/relazione-tecnica.md).
