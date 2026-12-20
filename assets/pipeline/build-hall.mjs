// Builds the hall of the website from its design file, assets/blender/hall.json (docs/hall-brief.md):
//
//   node assets/pipeline/build-hall.mjs v2              a new version
//   node assets/pipeline/build-hall.mjs v2 --replace    that version again, as long as it was never online
//
// Blender runs hall.py, bake.py and export.py in assets/source/hall/: it builds the hall, bakes its light on the
// graphics card and checks it, and that of its light walls, which takes about eight minutes, and exports it. What
// the scripts report is shown, such as the light at each light point. build-car.mjs then makes hall.glb,
// light.webp and walls.webp in
// web/public/models/hall/<version>/. A released file never changes (rule 5 of CLAUDE.md): a changed hall gets a
// new version, and HALL_FILE in web/src/showroom/three-showroom.ts names the one that the page loads.
//
// Blender is not on the PATH. The script takes the program that BLENDER names, or else Blender 5.2 where it
// installs itself on Windows.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { build } from './build-car.mjs';

const repository = new URL('../../', import.meta.url);
const path = (relative) => fileURLToPath(new URL(relative, repository));
const blender =
  process.env.BLENDER ?? 'C:\\Program Files\\Blender Foundation\\Blender 5.2\\blender.exe';

/** What Blender itself writes, as opposed to what the scripts report: it talks a lot. */
const CHATTER = [
  /^\s*$/,
  /^Blender /,
  /^\d\d:\d\d\.\d+ /,
  /^Fra:/,
  /^Info: /,
  /^INFO: /,
  /^Saved: /,
];

/** Shows what the scripts reported. */
const show = (said) => {
  for (const line of String(said ?? '').split(/\r?\n|\r/)) {
    if (!CHATTER.some((pattern) => pattern.test(line))) console.log(line);
  }
};

/** Runs Blender without a window. Its errors are shown at once, and the scripts' report after each step. */
const inBlender = (...args) => {
  let said;
  try {
    said = execFileSync(blender, ['--background', ...args], {
      stdio: ['ignore', 'pipe', 'inherit'],
      encoding: 'utf8',
      maxBuffer: 256 * 1024 * 1024,
    });
  } catch (error) {
    show(error.stdout);
    throw error;
  }
  show(said);
};

const [version, flag] = process.argv.slice(2);
if (!/^v\d+$/.test(version ?? '') || (flag !== undefined && flag !== '--replace')) {
  console.error('Usage: node assets/pipeline/build-hall.mjs <version> [--replace]');
  process.exit(1);
}
const replace = flag === '--replace';
// build-car.mjs would refuse too, but only after Blender has worked for minutes.
if (!replace && existsSync(path(`web/public/models/hall/${version}/hall.glb`))) {
  console.error(
    `hall/${version} is there already. A released file is never changed: choose a new version. ` +
      'Before its first release, add --replace.',
  );
  process.exit(1);
}

const work = path('assets/source/hall/work.blend');
let made;
try {
  inBlender(
    '--python-exit-code',
    '1',
    '--python',
    path('assets/blender/hall.py'),
    '--',
    path('assets/blender/hall.json'),
    work,
  );
  inBlender(work, '--python-exit-code', '1', '--python', path('assets/blender/bake.py'));
  inBlender(work, '--python-exit-code', '1', '--python', path('assets/blender/export.py'));
  made = await build('hall', version, { replace });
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
