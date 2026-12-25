// Puts a copy packed with gzip beside each 3D model of a finished build: hall.glb.gz beside hall.glb. Meshopt has made
// the shapes small already, in a way that lets gzip take another fifth off a file, and Cloudflare packs no file of this
// kind on the way. The page fetches these copies (src/showroom/stage/load-model.ts). In web/:
//
//   npm run build
//
// runs it by itself after every build, for the files in dist/. They are never in git: the models there never change.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const folder =
  process.argv[2] ?? fileURLToPath(new URL('../dist/longhall/browser/models/', import.meta.url));

const models = (await readdir(folder, { recursive: true })).filter((file) => file.endsWith('.glb'));
if (models.length === 0) {
  console.error(`No models in ${folder}`);
  process.exit(1);
}

let before = 0;
let after = 0;
for (const model of models) {
  const file = join(folder, model);
  const bytes = await readFile(file);
  const packed = gzipSync(bytes, { level: 9 });
  await writeFile(`${file}.gz`, packed);
  before += bytes.length;
  after += packed.length;
}
const megabytes = (bytes) => (bytes / 1e6).toFixed(2);
console.log(`Packed ${models.length} models: ${megabytes(before)} → ${megabytes(after)} MB`);
