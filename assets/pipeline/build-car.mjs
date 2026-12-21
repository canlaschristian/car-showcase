// Makes the files of the website from Blender's export (section 3.5 of PLAN.md):
//
//   node assets/pipeline/build-car.mjs stand-in v1    three files of a car: hero.glb, lite.glb, far.glb
//   node assets/pipeline/build-car.mjs hall v1        the hall: hall.glb, and its pictures of light if it has them
//   node assets/pipeline/build-car.mjs rims/mesh v1   a rim that other cars can wear: rim.glb
//
// It reads assets/source/<name>/export.glb and writes into web/public/models/<name>/<version>/. A hall whose
// light Blender has baked (bake.py) names its pictures of light in its scene: that of its lamps, and from
// milestone 5 that of its light walls. bake.py has written them as light.png and walls.png next to the export.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS, EXTMeshGPUInstancing } from '@gltf-transform/extensions';
import { meshopt, textureCompress } from '@gltf-transform/functions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { buildLevel, countTriangles, LEVELS, RIM } from './car-steps.mjs';

const repository = new URL('../../', import.meta.url);

/** The hall's photos on the website: at most this many pixels wide, in WebP of this quality. */
const HALL_PICTURES = { size: 1024, quality: 85 };
/** The picture of baked light: its quality in WebP. Light changes slowly, so little is lost. */
const LIGHT_QUALITY = 85;
/**
 * Bits for the coordinates of a point in a picture. 14 keep a point within an eighth of a pixel of a picture of
 * light 2048 pixels wide, where the 12 of Meshopt's default would move it by a quarter, enough to show a seam.
 */
const HALL_COORDINATES = 14;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

/**
 * @param {string} name The folder of the model, "hall" for the hall.
 * @param {string} version The folder of this version, for example "v1".
 * @param {{ sources?: URL, models?: URL, replace?: boolean }} [where] Other folders, for tests. "replace" allows
 *   writing over a file. That is only right before the version's first release.
 * @returns What was made: for each file its path, size, triangles and draw calls.
 */
export async function build(name, version, where = {}) {
  const {
    sources = new URL('assets/source/', repository),
    models = new URL('web/public/models/', repository),
    replace = false,
  } = where;
  const source = fileURLToPath(new URL(`${name}/export.glb`, sources));
  if (!existsSync(source)) {
    throw new Error(
      `${source} is missing. Blender's export.py writes it, and rename-stand-in.mjs the one of the stand-in car.`,
    );
  }
  // A rim's folder lies in rims/, and export_rim.py writes its export there.
  const rim = name.startsWith('rims/');
  const files = name === 'hall' ? ['hall'] : rim ? ['rim'] : Object.keys(LEVELS);
  const target = (file) => new URL(`${name}/${version}/${file}.glb`, models);
  const pictures = name === 'hall' ? await picturesOf(source, new URL(`${name}/`, sources)) : [];
  const written = [
    ...files.map((file) => `${file}.glb`),
    ...pictures.map((picture) => picture.name),
  ];

  for (const file of written) {
    if (!replace && existsSync(new URL(`${name}/${version}/${file}`, models))) {
      throw new Error(
        `${name}/${version}/${file} is there already. Browsers keep a model for a year, so a released ` +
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
      await doc.transform(
        instanceFrames,
        textureCompress({
          encoder: sharp,
          targetFormat: 'webp',
          resize: [HALL_PICTURES.size, HALL_PICTURES.size],
          quality: HALL_PICTURES.quality,
        }),
        // Colours with 16 bits: the night sky is so dark that steps of 8 bits of light would show as bands.
        meshopt({
          encoder: MeshoptEncoder,
          level: 'medium',
          quantizeTexcoord: HALL_COORDINATES,
          quantizeColor: 16,
        }),
      );
    } else {
      await buildLevel(doc, rim ? RIM : LEVELS[file], sharp);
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
  for (const light of pictures) {
    const picture = new URL(`${name}/${version}/${light.name}`, models);
    // Through memory: on Windows, sharp would keep the files open.
    const webp = await sharp(await readFile(light.from))
      .webp({ quality: LIGHT_QUALITY, smartSubsample: true })
      .toBuffer();
    await writeFile(picture, webp);
    made.push({
      file: `${name}/${version}/${light.name}`,
      bytes: (await stat(picture)).size,
      triangles: 0,
      drawCalls: 0,
    });
  }
  return made;
}

/** How many steel frames a hall has (docs/hall-brief.md), all alike. */
const FRAMES = 7;

/**
 * Makes the steel frames of a hall one part that the graphics card draws once for each frame
 * (EXT_mesh_gpu_instancing), so that the file holds their shape once. Blender exports them as FRAMES objects
 * Hall_Frames_01… that share one shape, standing upright without turning. Anything else is refused, because the
 * file would then hold the shape several times or lose a frame.
 *
 * @param {import('@gltf-transform/core').Document} doc
 */
export function instanceFrames(doc) {
  const frames = doc
    .getRoot()
    .listNodes()
    .filter((found) => /^Hall_Frames_\d\d$/.test(found.getName()))
    .sort((a, b) => a.getName().localeCompare(b.getName()));
  const shapes = new Set(frames.map((frame) => frame.getMesh()));
  const scene = doc
    .getRoot()
    .listScenes()
    .find((found) => found.listChildren().includes(frames[0]));
  const upright = frames.every(
    (frame) =>
      frame.getRotation().every((value, k) => value === [0, 0, 0, 1][k]) &&
      frame.getScale().every((value) => value === 1) &&
      !frame.listChildren().length,
  );
  if (frames.length !== FRAMES || shapes.size !== 1 || shapes.has(null) || !scene || !upright) {
    throw new Error(
      `A hall needs ${FRAMES} frames Hall_Frames_01…07 that share one shape, stand in the scene itself and are ` +
        `not turned. This one has ${frames.length} frames with ${shapes.size} shapes. Make the hall again ` +
        'with hall.py.',
    );
  }
  const places = doc
    .createAccessor('Hall_Frames places')
    .setType('VEC3')
    .setArray(new Float32Array(frames.flatMap((frame) => frame.getTranslation())))
    .setBuffer(doc.getRoot().listBuffers()[0]);
  const copies = doc
    .createExtension(EXTMeshGPUInstancing)
    .setRequired(true)
    .createInstancedMesh()
    .setAttribute('TRANSLATION', places);
  scene.addChild(
    doc
      .createNode('Hall_Frames')
      .setMesh(frames[0].getMesh())
      .setExtension('EXT_mesh_gpu_instancing', copies),
  );
  for (const frame of frames) frame.dispose();
}

/** The pictures of baked light that a hall's scene may name, and the file next to the export that each is made of. */
const PICTURES = { light_map: 'light.png', walls_map: 'walls.png' };

/**
 * The pictures of baked light of a hall that its scene names: the hall's light and the light walls' light. Each
 * with the name it gets on the website, and the PNG next to the export from which it is made.
 */
async function picturesOf(source, folder) {
  const named = (await io.read(source)).getRoot().listScenes()[0]?.getExtras() ?? {};
  return Object.entries(PICTURES)
    .filter(([key]) => named[key])
    .map(([key, png]) => {
      const from = new URL(png, folder);
      if (!existsSync(from)) {
        throw new Error(
          `${fileURLToPath(from)} is missing. The hall names a picture of baked light, which Blender's bake.py ` +
            'writes there: run it on the hall before export.py.',
        );
      }
      return { name: named[key], from };
    });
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
