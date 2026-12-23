# Relazione tecnica — School Calendar

**Progetto scolastico:** digitalizzazione e parsing automatico delle circolari dell’Istituto Belluzzi da Vinci
**Tipologia:** applicazione web statica e Progressive Web App (PWA)
**Tecnologie:** HTML, CSS, JavaScript, Vite, IndexedDB/Dexie, PDF.js, Mammoth, Tesseract.js, MiniSearch e JSZip

## 1. Problema e obiettivi

Le circolari e le comunicazioni scolastiche arrivano in formati diversi e gli impegni sono difficili da ritrovare. School Calendar consente al docente di caricare localmente i documenti, consultarne un archivio ricercabile e ottenere un’agenda esportabile.

Gli obiettivi sono: automatizzare l’estrazione delle informazioni ricorrenti; rendere spiegabile la classificazione “Mi riguarda / Non mi riguarda / Da verificare”; funzionare su computer e smartphone; essere installabile e utilizzabile offline; non usare servizi AI né trasferire i documenti a un server.

## 2. Perimetro e requisiti

| Requisito | Soluzione |
|---|---|
| PDF e Word | PDF.js legge il testo dei PDF; Mammoth estrae il testo dei file DOCX. |
| Immagini e scansioni | Tesseract OCR con modello italiano, eseguito nel browser sul dispositivo. I PDF senza testo selezionabile vengono rasterizzati pagina per pagina e sottoposti a OCR locale. |
| Nessuna AI | Parsing con regex e classificazione con regole e punteggi fissi; OCR tradizionale, non generativo. |
| Archivio privato | IndexedDB locale; nessun backend, account o sincronizzazione remota. |
| PWA | Manifest, icone, service worker e precache delle risorse compilate; installabile da browser compatibile. |
| Agenda | Eventi ordinati per data e download in formato iCalendar `.ics`. |
| Backup | Esportazione/importazione ZIP con dati, filtro e originali. |

Il caricamento da Argo/Gmail non è automatizzato: i documenti vanno prima scaricati e poi selezionati nell’app. Non sono supportati PDF protetti da password e file Word `.doc` legacy; usare DOCX.

## 3. Architettura

L’applicazione è un sito statico compilato con Vite. Non esiste un server applicativo: la pubblicazione serve i file statici, mentre l’elaborazione e il database funzionano sul dispositivo dell’utente.

1. **Interfaccia (`index.html`, `src/main.js`, `src/style.css`):** pagina unica con profilo di filtraggio, caricamento, archivio e calendario; ricerca, correzioni opzionali, esportazioni e gestione installazione.
2. **Lettura e parsing (`src/parser.js`):** instrada il file alla libreria appropriata, esegue OCR solo quando serve e poi cerca campi usando espressioni regolari.
3. **Classificazione (`src/filtro.js`):** applica i pesi alle classi, ai destinatari, alle materie e alle parole configurate dall’utente.
4. **Persistenza (`src/store.js`):** Dexie usa IndexedDB per circolari, originali, eventi e filtro; SHA-256 identifica i duplicati.
5. **Agenda (`src/ics.js`):** crea un file iCalendar importabile in Google Calendar, Outlook e altri calendari.
6. **PWA (`public/sw.js`, `scripts/postbuild.mjs`, `manifest.webmanifest`):** il service worker della build memorizza l’intero sito compilato, incluse librerie, worker PDF/OCR e modello OCR italiano.

## 4. Flusso di elaborazione

1. Il browser calcola l’impronta SHA-256. Se la circolare è già presente, non la duplica.
2. PDF.js estrae il testo pagina per pagina. Se una pagina non contiene testo, viene disegnata su un canvas e letta con Tesseract.js. PNG/JPG/WEBP passano direttamente all’OCR. DOCX e TXT usano estrattori locali.
3. Il testo viene normalizzato e analizzato con regole deterministiche. Si cercano numero, oggetto, destinatari, classi, date, tipologia d’impegno e orario.
4. La classificazione usa classi, destinatari, materie e parole impostate nel profilo. Le preferenze si salvano automaticamente mentre si scrive e riclassificano l’archivio. Destinatari docenti e corrispondenze chiare vengono classificati subito; quando il profilo non contiene interessi utili il risultato è “Da verificare”. Un PDF senza testo sufficiente è sempre segnalato per il controllo. L’app conserva i motivi che hanno prodotto il risultato.
5. La circolare, il blob originale e gli eventi vengono salvati in un’unica transazione IndexedDB. Il filtro si può aggiornare successivamente senza ripetere l’OCR.
6. Gli eventi di circolari non escluse possono essere esportati in `.ics`. L’utente verifica sull’originale gli eventi incompleti o dubbi.

## 5. Regole di classificazione iniziali

| Segnale | Punti |
|---|---:|
| Una classe personale è citata | +5 |
| Destinatari: docenti | +3 |
| Materia personale individuata | +4 |
| Parola chiave positiva | +3 |
| Collegio docenti | +3 |
| Sono citate solo altre classi | −5 |
| Destinatari diversi dai docenti | −4 |
| Parola chiave negativa | −5 |

I pesi sono visibili in `src/filtro.js`; classi, materie e parole vengono configurate direttamente vicino al caricamento. Quando si aggiorna il profilo, l’archivio viene riclassificato e le correzioni manuali precedenti vengono rimosse. Eventuali correzioni restano opzionali per i singoli documenti.

## 6. Dati e sicurezza

I file non vengono inviati all’Istituto, a Vercel, a GitHub o a un servizio OCR remoto: il browser esegue parsing, OCR e classificazione. Le circolari e i dati strutturati risiedono nell’IndexedDB del browser e il service worker memorizza soltanto i file dell’app. La Content Security Policy limita gli script, i worker e le connessioni all’origine dell’app.

La pubblicazione contiene il codice e il modello OCR, non i documenti degli utenti. Il backup ZIP, invece, contiene originali e metadati scolastici: va conservato in modo riservato. IndexedDB è specifico del profilo/browser e la cancellazione dei dati del browser o la perdita del dispositivo può rimuoverlo; per questo sono previsti backup e richiesta di persistenza dello storage.

## 7. PWA e distribuzione

Il manifest descrive nome, icone, tema e modalità standalone. In produzione, il service worker precachea i file della build, inclusi i worker e i dati linguistici necessari all’OCR offline. La PWA richiede HTTPS, tranne durante lo sviluppo su `localhost`.

Il workflow GitHub Actions esegue test, build e deploy su GitHub Pages. `vercel.json` configura la build statica per Vercel. Il proprietario deve selezionare GitHub Actions come sorgente Pages o collegare il repository al proprio account Vercel.

## 8. Verifica e limiti

I test automatici verificano riconoscimento delle date italiane e dei formati numerici, esclusione delle date impossibili e false classi, estrazione dei destinatari, classificazione automatica per profili differenti, confronto senza distinzione di accenti e trattamento di scansioni illeggibili, oltre all’escaping del calendario iCalendar.

Il riconoscimento non è infallibile: OCR, formattazioni inconsuete, testi ambigui e date senza anno possono produrre errori. La funzione facilita la consultazione ma non sostituisce la circolare ufficiale. Non esiste sincronizzazione tra dispositivi né collegamento automatico ad Argo/Gmail.

## 9. Avvio e dimostrazione

1. Avviare `npm ci`, `npm test` e `npm run dev`.
2. Impostare le classi, le materie e gli interessi direttamente sopra l’area di caricamento.
3. Caricare un DOCX/TXT di prova e un PDF o PNG leggibile; verificare l’esito e il motivo della classificazione.
4. Consultare Archivio, correggere eventualmente l’esito e controllare l’evento in Impegni.
5. Esportare `.ics` e backup ZIP; dopo aver verificato il backup, provare l’app offline.
6. Mostrare nella relazione che l’elaborazione è locale e che OCR e classificazione non sono sistemi di intelligenza artificiale.
