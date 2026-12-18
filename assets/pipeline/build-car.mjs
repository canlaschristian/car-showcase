// Makes the files of the website from Blender's export (section 3.5 of PLAN.md):
//
//   node assets/pipeline/build-car.mjs stand-in v1    three files of a car: hero.glb, lite.glb, far.glb
//   node assets/pipeline/build-car.mjs hall v1        the hall, only compressed
//
// It reads assets/source/<name>/export.glb and writes into web/public/models/<name>/<version>/.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { existsSync } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { buildLevel, countTriangles, LEVELS } from './car-steps.mjs';

const repository = new URL('../../', import.meta.url);

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

/**
 * @param {string} name The folder of the model, "hall" for the hall.
 * @param {string} version The folder of this version, for example "v1".
 * @param {{ sources?: URL, models?: URL, from?: string, replace?: boolean }} [where] Other folders, for tests.
 *   "from" is the folder of the export below the sources, when it is not the model's own: a hall to try has
 *   one for each design. "replace" allows writing over a file. That is only right before the version's first
 *   release.
 * @returns What was made: for each file its path, size, triangles and draw calls.
 */
export async function build(name, version, where = {}) {
  const {
    sources = new URL('assets/source/', repository),
    models = new URL('web/public/models/', repository),
    from = name,
    replace = false,
  } = where;
  const source = fileURLToPath(new URL(`${from}/export.glb`, sources));
  if (!existsSync(source)) {
    throw new Error(
      `${source} is missing. Blender's export.py writes it, and rename-stand-in.mjs the one of the stand-in car.`,
    );
  }
  const files = name === 'hall' ? ['hall'] : Object.keys(LEVELS);
  const target = (file) => new URL(`${name}/${version}/${file}.glb`, models);

  for (const file of files) {
    if (!replace && existsSync(target(file))) {
      throw new Error(
        `${name}/${version}/${file}.glb is there already. Browsers keep a model for a year, so a released ` +
          'file is never changed: choose a new version. Before the first release, add --replace.',
      );
    }
  }

  await MeshoptEncoder.ready;
  await mkdir(new URL('.', target(files[0])), { recursive: true });
  const made = [];
  for (const file of files) {
    // Read again for every file, because the steps change what they are given.
    const doc = await io.read(source);
    if (name === 'hall') {
      // Only compression. Removing what looks unused would delete the named points, which have no mesh.
      await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    } else {
      await buildLevel(doc, LEVELS[file], sharp);
    }
    await io.write(fileURLToPath(target(file)), doc);
    made.push({
      file: `${name}/${version}/${file}.glb`,
      bytes: (await stat(target(file))).size,
      triangles: countTriangles(doc),
      drawCalls: doc
        .getRoot()
        .listNodes()
        .reduce((sum, node) => sum + (node.getMesh()?.listPrimitives().length ?? 0), 0),
    });
  }
  return made;
}

// Only when this file is the program that was started, not when a test imports it.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [name, version, flag] = process.argv.slice(2);
  if (!name || !version || (flag && flag !== '--replace')) {
    console.error('Usage: node assets/pipeline/build-car.mjs <name> <version> [--replace]');
    process.exit(1);
  }
  try {
    const made = await build(name, version, { replace: flag === '--replace' });
    console.table(
      made.map(({ file, bytes, triangles, drawCalls }) => ({
        file,
        MB: (bytes / 1_000_000).toFixed(2),
        triangles,
        'draw calls': drawCalls,
      })),
    );
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
}
