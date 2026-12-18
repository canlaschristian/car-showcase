// Builds the halls to try in the design round of milestone 4 (docs/hall-brief.md), each from its design file in
// assets/blender/halls/:
//
//   node assets/pipeline/build-designs.mjs          every design
//   node assets/pipeline/build-designs.mjs grey     one of them
//
// For each design, Blender runs hall.py and export.py into assets/source/hall/designs/<name>/, and build-car.mjs
// compresses the export into web/public/models/hall/designs/<name>/hall.glb. Git ignores that folder, and
// /hall?design=<name> loads it. These files are never online, so a new run writes over them.
//
// Blender is not on the PATH. The script takes the program that BLENDER names, or else Blender 5.2 where it
// installs itself on Windows.
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from './build-car.mjs';

const repository = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, repository));
const blender =
  process.env.BLENDER ?? 'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe';

/** Runs Blender without a window. It talks a lot, so only its errors are shown. */
const inBlender = (...args) =>
  execFileSync(blender, ['--background', ...args], { stdio: ['ignore', 'ignore', 'inherit'] });

const designs = readdirSync(path('assets/blender/halls/'))
  .filter((file) => file.endsWith('.json'))
  .map((file) => file.slice(0, -'.json'.length));
const asked = process.argv.slice(2);
const unknown = asked.filter((name) => !designs.includes(name));
if (unknown.length > 0) {
  console.error(
    `There is no design called ${unknown.join(', ')}. There are ${designs.join(', ')}.`,
  );
  process.exit(1);
}

const made = [];
try {
  for (const name of asked.length > 0 ? asked : designs) {
    const work = path(`assets/source/hall/designs/${name}/work.blend`);
    const design = path(`assets/blender/halls/${name}.json`);
    inBlender(
      '--python-exit-code',
      '1',
      '--python',
      path('assets/blender/hall.py'),
      '--',
      design,
      work,
    );
    inBlender(work, '--python-exit-code', '1', '--python', path('assets/blender/export.py'));
    made.push(
      ...(await build('hall', `designs/${name}`, { from: `hall/designs/${name}`, replace: true })),
    );
  }
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
console.table(
  made.map(({ file, bytes, triangles, drawCalls }) => ({
    file,
    MB: (bytes / 1_000_000).toFixed(3),
    triangles,
    'draw calls': drawCalls,
  })),
);
