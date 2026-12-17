import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'public/tesseract/worker.min.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', 'public/tesseract/tesseract-core-simd-lstm.wasm.js'],
  ['node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm', 'public/tesseract/tesseract-core-simd-lstm.wasm'],
  ['node_modules/@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz', 'public/tessdata/ita.traineddata.gz'],
];

for (const [source, target] of files) {
  const targetPath = resolve(root, target);
  mkdirSync(dirname(targetPath), { recursive: true });
  copyFileSync(resolve(root, source), targetPath);
}
