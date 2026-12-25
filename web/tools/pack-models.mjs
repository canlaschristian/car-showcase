// Puts a copy packed with gzip beside each 3D model of a finished build: hall.glb.gz beside hall.glb. Meshopt has made
// the shapes small already, in a way that lets gzip take another fifth off a file, and Cloudflare packs no file of this
// kind on the way. The page fetches these copies (src/showroom/stage/load-model.ts). And it writes into the catalogue
// file of that build how many bytes of each file travel, so that the loading bar knows it from the first moment. In web/:
//
//   npm run build
//
// runs it by itself after every build, for the page in dist/. None of it is in git: the models there never change.
import { existsSync } from 'node:fs';
import { readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const page =
  process.argv[2] ?? fileURLToPath(new URL('../dist/longhall/browser/', import.meta.url));
const folder = join(page, 'models');

const files = (await readdir(folder, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && !entry.name.endsWith('.gz'))
  .map(({ parentPath, name }) => join(parentPath, name));
const models = files.filter((file) => file.endsWith('.glb'));
if (models.length === 0) {
  console.error(`No models in ${folder}`);
  process.exit(1);
}

let before = 0;
let after = 0;
for (const model of models) {
  const bytes = await readFile(model);
  const packed = gzipSync(bytes, { level: 9 });
  await writeFile(`${model}.gz`, packed);
  before += bytes.length;
  after += packed.length;
}
const megabytes = (bytes) => (bytes / 1e6).toFixed(2);
console.log(`Packed ${models.length} models: ${megabytes(before)} → ${megabytes(after)} MB`);

const catalogue = join(page, 'catalogue', 'catalogue.json');
// The first job at GitHub builds the page without the API, so it has no such file.
if (existsSync(catalogue)) {
  const sizes = {};
  for (const file of files.sort()) {
    const { size } = await stat(models.includes(file) ? `${file}.gz` : file);
    sizes[file.slice(folder.length + 1).replaceAll('\\', '/')] = size;
  }
  const saved = JSON.parse(await readFile(catalogue, 'utf8'));
  await writeFile(catalogue, JSON.stringify({ ...saved, sizes }));
}
