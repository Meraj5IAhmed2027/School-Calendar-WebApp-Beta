import { analizza, trovaDate } from './analysis.js';

const BASE = import.meta.env.BASE_URL;
const publicUrl = percorso => new URL(`${BASE}${percorso}`, location.href).href;

async function creaWorkerOcr(onProgress) {
  const { createWorker } = await import('tesseract.js');
  return createWorker('ita', 1, {
    workerPath: publicUrl('tesseract/worker.min.js'),
    corePath: publicUrl('tesseract/tesseract-core-simd-lstm.wasm.js'),
    langPath: publicUrl('tessdata/'),
    gzip: true,
    logger: stato => {
      if (stato.status === 'recognizing text' && stato.progress) {
        onProgress?.(Math.round(stato.progress * 100));
      }
    },
  });
}

async function riconosciImmagine(immagine, onProgress) {
  const worker = await creaWorkerOcr(onProgress);
  try {
    const risultato = await worker.recognize(immagine);
    return risultato.data.text;
  } finally {
    await worker.terminate();
  }
}

async function estraiPdf(file, onProgress) {
  const [{ getDocument, GlobalWorkerOptions }, { default: workerUrl }] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  GlobalWorkerOptions.workerSrc = workerUrl;
  const caricamentoPdf = getDocument({ data: await file.arrayBuffer(), isEvalSupported: false });
  const pdf = await caricamentoPdf.promise;
  const parti = [];
  let workerOcr;
  try {
    for (let numero = 1; numero <= pdf.numPages; numero += 1) {
      const pagina = await pdf.getPage(numero);
      const contenuto = await pagina.getTextContent();
      const testoPagina = contenuto.items.map(elemento => elemento.str).join(' ').trim();
      if (testoPagina.length >= 20) {
        parti.push(testoPagina);
      } else {
        const viewport = pagina.getViewport({ scale: 1.5 });
        const canvas = document.createElement('canvas');
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        const context = canvas.getContext('2d', { willReadFrequently: false });
        await pagina.render({ canvasContext: context, viewport }).promise;
        workerOcr ??= await creaWorkerOcr(onProgress);
        const risultato = await workerOcr.recognize(canvas);
        parti.push(risultato.data.text);
        canvas.width = 0;
        canvas.height = 0;
      }
      onProgress?.(`PDF: pagina ${numero} di ${pdf.numPages}`);
    }
    return parti.join('\n');
  } finally {
    if (workerOcr) await workerOcr.terminate();
    await caricamentoPdf.destroy();
  }
}

export async function estraiTesto(file, onProgress) {
  const nome = file.name.toLocaleLowerCase('it');
  if (nome.endsWith('.pdf') || file.type === 'application/pdf') return estraiPdf(file, onProgress);
  if (nome.endsWith('.docx') || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') {
    const mammoth = (await import('mammoth/mammoth.browser.js')).default;
    const estratto = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
    return estratto.value;
  }
  if (nome.endsWith('.txt') || file.type === 'text/plain') return file.text();
  if (/\.(png|jpe?g|webp)$/i.test(nome) || file.type.startsWith('image/')) {
    return riconosciImmagine(file, onProgress);
  }
  throw new Error('Formato non supportato. Usa PDF, DOCX, TXT, PNG, JPG o WEBP.');
}
export { analizza, trovaDate };
