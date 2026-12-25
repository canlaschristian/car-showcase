// Checks the finished models of the website by the rules of section 3.7 of PLAN.md:
//
//   node assets/pipeline/check-models.mjs
//
// It reads every car and rim under web/public/models/, the seed files of the API, budgets.json and rims.json. It
// fails when a file is over its budget or holds more than 12 pictures, when hero or lite lacks a name that the
// website looks for or has a wheel that carries a mesh or is scaled, when a published car has no credit, lacks a
// file or offers a rim whose file is missing, and when a rim came from a car that is not published. It also fails
// when the paint in lite shows through a part that covers it in hero, on more than 20 cm² of one side of the car.
// Where Blender's export of a car lies in assets/source/, which is not in git and so only on the machine where the
// car was made, it also fails when the parts of one material in hero or lite have moved by more than 2 cm.
// It compares the bays of the seed files with the newest hall too: each needs its place and its light wall there, in
// the order of the hall, and a place for its shadows in the shader of the floor.
// The hall has a budget of its own in assets/blender/hall.json, which hall-file.spec.mjs checks.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync } from 'node:fs';
import { readdir, readFile, stat } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { countTriangles, LEVELS } from './car-steps.mjs';
import { paintSpots } from './paint-spots.mjs';

const repository = new URL('../../', import.meta.url);

/** The files of a car, as build-car.mjs makes them. */
export const CAR_FILES = Object.keys(LEVELS).map((level) => `${level}.glb`);
/** The two files in which the website looks for parts by name. "far" is one piece without names. */
const NAMED = ['hero.glb', 'lite.glb'];
const WHEELS = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
/** What every car needs (section 3.3): its paint, its glass, its calipers and the two materials of its lamps. */
const EVERY_CAR = ['Body_Paint', 'Glass', 'Caliper_Paint', 'Headlight_Glow', 'Taillight_Glow'];
/** What options change, but the website makes itself. No file has them. */
const MADE_BY_CODE = new Set(['Light_Wall', 'Accent_Glow', 'Wheel_Slots']);
/** How far, in metres, the parts of one material may lie from where Blender exported them. */
const LARGEST_MOVE = 0.02;
/**
 * On so many square centimetres of one side of a car, lite may show paint where hero shows another part. The first
 * Porsche had 105 of them on its stone guards, and the most of the other cars is 12, along the edges of the Lancia's.
 */
const LARGEST_SPOTS = 20;
/** The file with the shader of the floor, and its line that says in how many bays a car can cast shadows. */
const FLOOR = 'web/src/showroom/stage/lamp-shadows.ts';
const FLOOR_PLACES = /^const BAYS = (\d+);/m;

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const meshNodes = (doc) =>
  doc
    .getRoot()
    .listNodes()
    .filter((node) => node.getMesh());

/** One draw call for every piece of a mesh that has a material of its own. */
export const drawCalls = (doc) =>
  meshNodes(doc).reduce((sum, n) => sum + n.getMesh().listPrimitives().length, 0);

/** The names of the materials that a mesh uses. A material that nothing uses is not drawn. */
export const materialNames = (doc) => {
  const used = meshNodes(doc).flatMap((n) =>
    n
      .getMesh()
      .listPrimitives()
      .map((p) => p.getMaterial()?.getName()),
  );
  return [...new Set(used)].sort();
};

/** For each material the box around everything it is used on, in metres. This is where a moved wheel shows. */
export function boxesByMaterial(doc) {
  const boxes = new Map();
  const point = [0, 0, 0];
  for (const meshNode of meshNodes(doc)) {
    const m = meshNode.getWorldMatrix();
    for (const primitive of meshNode.getMesh().listPrimitives()) {
      const name = primitive.getMaterial()?.getName();
      const box = boxes.get(name) ?? {
        min: [Infinity, Infinity, Infinity],
        max: [-Infinity, -Infinity, -Infinity],
      };
      boxes.set(name, box);
      const positions = primitive.getAttribute('POSITION');
      for (let i = 0; i < positions.getCount(); i++) {
        const [x, y, z] = positions.getElement(i, point);
        const world = [
          m[0] * x + m[4] * y + m[8] * z + m[12],
          m[1] * x + m[5] * y + m[9] * z + m[13],
          m[2] * x + m[6] * y + m[10] * z + m[14],
        ];
        world.forEach((value, axis) => {
          box.min[axis] = Math.min(box.min[axis], value);
          box.max[axis] = Math.max(box.max[axis], value);
        });
      }
    }
  }
  return boxes;
}

/** The largest distance in metres by which a side of one box has moved. */
const moveOf = (before, after) =>
  Math.max(
    ...['min', 'max'].flatMap((side) =>
      after[side].map((value, axis) => Math.abs(value - before[side][axis])),
    ),
  );

/** The largest distance in metres by which a side of a material's box has moved. */
export const largestMove = (before, after) =>
  Math.max(0, ...[...after].map(([name, box]) => moveOf(before.get(name), box)));

const json = async (url) => JSON.parse(await readFile(url, 'utf8'));

/** The cars of the seed files, and the effects of each option code. */
async function readSeed(seed) {
  // Sorted, because a folder's list comes in no fixed order on Linux.
  const carFiles = (await readdir(new URL('cars/', seed)))
    .filter((name) => name.endsWith('.json'))
    .sort();
  const cars = await Promise.all(carFiles.map((name) => json(new URL(`cars/${name}`, seed))));
  const groups = await json(new URL('option-groups.json', seed));
  const effects = new Map(
    groups.flatMap((group) => group.options.map((option) => [option.code, option.effects ?? []])),
  );
  return {
    cars,
    effects,
    credits: await json(new URL('credits.json', seed)),
    bays: await json(new URL('bays.json', seed)),
  };
}

/** Every model file under the folder, by the folder it lies in, such as "porsche-911-turbo-1975/v2". */
async function modelFolders(models) {
  const folders = new Map();
  const walk = async (url, path) => {
    const entries = await readdir(url, { withFileTypes: true });
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.isDirectory()) {
        await walk(new URL(`${entry.name}/`, url), [...path, entry.name]);
      } else if (entry.name.endsWith('.glb')) {
        const folder = path.join('/');
        folders.set(folder, [...(folders.get(folder) ?? []), entry.name].sort());
      }
    }
  };
  await walk(models, []);
  return folders;
}

/** A folder of a version, such as "rims/mesh/v1": the model's name and the version's number. */
const VERSION = /^(.+)\/v(\d+)$/;

/** The newest version of every model, such as "porsche-911-turbo-1975/v2", by its name. */
function newestVersions(folders) {
  const newest = new Map();
  for (const folder of folders) {
    const [, name, number] = VERSION.exec(folder) ?? [];
    if (name && !(Number(VERSION.exec(newest.get(name) ?? '')?.[2]) >= Number(number))) {
      newest.set(name, folder);
    }
  }
  return newest;
}

/** What the website looks for in a car's hero and lite, and why: [name, "node" or "material", reason]. */
function namesNeeded(usedBy, effects) {
  const needed = [
    ...WHEELS.map((name) => [name, 'node', 'which every car needs']),
    ...EVERY_CAR.map((name) => [name, 'material', 'which every car needs']),
  ];
  for (const car of usedBy) {
    for (const { code } of car.options ?? []) {
      for (const effect of effects.get(code) ?? []) {
        if (MADE_BY_CODE.has(effect.targetName)) continue;
        const kind = effect.targetKind === 'node' ? 'node' : 'material';
        if (!needed.some(([name, k]) => name === effect.targetName && k === kind)) {
          needed.push([effect.targetName, kind, `which the option ${code} of ${car.slug} changes`]);
        }
      }
    }
  }
  return needed;
}

/**
 * What keeps a car out of its bay: the hall lacks the bay, has it at another place on the way through it, or its floor
 * has no place for the shadows there.
 *
 * @param bays The rows of bays.json.
 * @param {string} file The hall's file, as the problems name it.
 * @param {string[]} points The names of all objects in that file.
 * @param {string} floor The code of the floor's shader.
 */
function problemsOfBays(bays, file, points, floor) {
  const problems = [];
  // As the website counts them, from the doors to the end of the hall.
  const inTheHall = points.filter((name) => /^Bay_\d+$/.test(name)).sort();
  for (const { anchorName, sequence } of bays) {
    const lacks = [anchorName, `Wall_${anchorName}`].find((name) => !points.includes(name));
    const place = inTheHall.indexOf(anchorName) + 1;
    if (lacks) {
      problems.push(
        `the bay ${anchorName}: ${file} has no point ${lacks}. Leave the bay out of bays.json, or build the next ` +
          'version of the hall with it (BAY_COUNT in assets/blender/hall.py) and name that in HALL_FILE of ' +
          'web/src/showroom/three-showroom.ts.',
      );
    } else if (sequence !== place) {
      problems.push(
        `the bay ${anchorName}: its sequence in bays.json is ${sequence}, but it is bay ${place} of ${file}. ` +
          'Visitors walk along the hall, so give the bay the sequence of its place there.',
      );
    }
  }
  const places = Number(FLOOR_PLACES.exec(floor)?.[1]);
  if (Number.isNaN(places)) {
    problems.push(
      `${FLOOR}: has no line such as "const BAYS = 5;" any more, from which this check reads for how many bays the ` +
        'shader of the floor has places.',
    );
  } else if (bays.length > places) {
    problems.push(
      `bays.json: has ${bays.length} bays, but the shader of the floor has places for the shadows in ${places}. ` +
        `Raise BAYS in ${FLOOR}, and measure a frame before and after.`,
    );
  }
  return problems;
}

const megabytes = (bytes) => `${(bytes / 1_000_000).toFixed(2)} MB`;
const count = (number) => number.toLocaleString('en-US');

/**
 * Checks the models of the website.
 *
 * @param {{ models?: URL, seed?: URL, sources?: URL, budgets?: object, rims?: object, floor?: URL }} [where] Other
 *   folders, another budget, other rims and another shader of the floor, for tests.
 * @returns {Promise<{ problems: string[], files: object[], notCompared: string[] }>} What breaks a rule, one line
 *   each; the numbers of every file; and the car folders that could not be compared with Blender's export.
 */
export async function checkModels(where = {}) {
  const {
    models = new URL('web/public/models/', repository),
    seed = new URL('api/src/Showroom.Api/Data/Seed/', repository),
    sources = new URL('assets/source/', repository),
    budgets = await json(new URL('budgets.json', import.meta.url)),
    rims = await json(new URL('rims.json', import.meta.url)),
    floor = new URL(FLOOR, repository),
  } = where;
  await MeshoptDecoder.ready;
  const { cars, effects, credits, bays } = await readSeed(seed);
  const folders = await modelFolders(models);
  const newest = newestVersions([...folders.keys()]);
  const problems = [];
  const files = [];
  const notCompared = [];

  for (const [folder, names] of folders) {
    // The hall's budget lives in its design file, and hall-file.spec.mjs checks it.
    if (folder === 'hall' || folder.startsWith('hall/')) continue;
    // Rule 5: a released file never changes, so every model lies in a folder of its version.
    const name = VERSION.exec(folder)?.[1];
    if (!name) {
      problems.push(
        `${folder}: holds ${names.join(', ')}, but is no folder of a version, such as v1.`,
      );
      continue;
    }
    // Rule 6: the Credits page names the author of a rim through the car that it came from.
    if (name.startsWith('rims/')) {
      const donor = rims.cars[name.slice('rims/'.length)];
      if (!donor) {
        problems.push(`${folder}: rims.json does not say which car this rim came from.`);
      } else if (!cars.some((car) => car.slug === donor && car.isPublished)) {
        problems.push(
          `${folder}: this rim came from ${donor}, which is not published, so no page credits its author.`,
        );
      }
    }
    const usedBy = cars.filter((car) => car.assetFolder === folder);
    const source = new URL(`${name}/export.glb`, sources);
    const isCar = names.some((file) => CAR_FILES.includes(file));
    const isNewest = newest.get(name) === folder;
    let exported = null;
    if (isCar && isNewest) {
      if (existsSync(source)) exported = boxesByMaterial(await io.read(fileURLToPath(source)));
      else notCompared.push(folder);
    }
    if (isNewest && NAMED.every((file) => names.includes(file))) {
      const [hero, lite] = await Promise.all(
        NAMED.map((file) => io.read(fileURLToPath(new URL(`${folder}/${file}`, models)))),
      );
      const tooLarge = Object.entries(paintSpots(hero, lite)).filter(
        ([, area]) => area > LARGEST_SPOTS,
      );
      if (tooLarge.length > 0) {
        problems.push(
          `${folder}/lite.glb: the paint shows where hero.glb shows another part: ` +
            tooLarge
              .map(([side, area]) => `${area.toFixed(0)} cm² seen from the ${side}`)
              .join(', ') +
            `, more than ${LARGEST_SPOTS} cm².`,
        );
      }
    }

    for (const file of names) {
      const path = `${folder}/${file}`;
      const fail = (what) => problems.push(`${path}: ${what}`);
      const budget = budgets.files[file];
      if (!budget) {
        fail('budgets.json has no budget for a file of this name.');
        continue;
      }
      const url = new URL(path, models);
      const doc = await io.read(fileURLToPath(url));
      const bytes = (await stat(url)).size;
      const triangles = countTriangles(doc);
      const calls = drawCalls(doc);
      const pictures = doc.getRoot().listTextures().length;
      if (bytes > budget.bytes) {
        fail(`${megabytes(bytes)}, more than the ${megabytes(budget.bytes)} allowed.`);
      }
      if (triangles > budget.triangles) {
        fail(`${count(triangles)} triangles, more than the ${count(budget.triangles)} allowed.`);
      }
      if (calls > budget.drawCalls) {
        fail(`${calls} draw calls, more than the ${budget.drawCalls} allowed.`);
      }
      if (pictures > budgets.pictures) fail(`${pictures} pictures, more than ${budgets.pictures}.`);

      let moved = '';
      if (NAMED.includes(file)) {
        const nodes = new Map(
          doc
            .getRoot()
            .listNodes()
            .map((node) => [node.getName(), node]),
        );
        const materials = materialNames(doc);
        for (const [needed, kind, why] of namesNeeded(usedBy, effects)) {
          const found = kind === 'node' ? nodes.has(needed) : materials.includes(needed);
          if (!found) fail(`no ${kind === 'node' ? 'object' : 'material'} ${needed}, ${why}.`);
        }
        for (const wheel of WHEELS.map((wheelName) => nodes.get(wheelName)).filter(Boolean)) {
          if (wheel.getMesh()) {
            fail(
              `${wheel.getName()} carries a mesh. Its rim and tyre belong in objects inside it.`,
            );
          }
          const scale = wheel.getScale();
          if (scale.some((value) => Math.abs(value - 1) > 1e-6)) {
            fail(`${wheel.getName()} is scaled by ${scale.map((v) => +v.toFixed(3)).join(' × ')}.`);
          }
        }
        if (exported) {
          const built = boxesByMaterial(doc);
          for (const material of exported.keys()) {
            if (!built.has(material)) {
              fail(`Blender's export has the material ${material}, this file has not.`);
            }
          }
          let largest = 0;
          for (const [material, box] of built) {
            if (!exported.has(material)) {
              fail(
                `the material ${material} is not in Blender's export. Was the car changed since?`,
              );
              continue;
            }
            const move = moveOf(exported.get(material), box);
            largest = Math.max(largest, move);
            if (move > LARGEST_MOVE) {
              fail(
                `the parts in ${material} lie ${(move * 100).toFixed(1)} cm from where Blender exported ` +
                  `them, more than ${LARGEST_MOVE * 100} cm.`,
              );
            }
          }
          moved = `${(largest * 100).toFixed(2)} cm`;
        }
      }
      files.push({
        file: path,
        MB: (bytes / 1_000_000).toFixed(2),
        triangles,
        'draw calls': calls,
        pictures,
        'moved at most': moved,
      });
    }
  }

  if (bays.length > 0) {
    const hall = `${newest.get('hall')}/hall.glb`;
    const doc = await io.read(fileURLToPath(new URL(hall, models)));
    const points = doc
      .getRoot()
      .listNodes()
      .map((node) => node.getName());
    problems.push(...problemsOfBays(bays, hall, points, await readFile(floor, 'utf8')));
  }

  for (const car of cars.filter((c) => c.isPublished)) {
    if (!credits.some((credit) => credit.car === car.slug)) {
      problems.push(`the car ${car.slug}: it is published, but credits.json has no credit for it.`);
    }
    for (const file of CAR_FILES) {
      if (!folders.get(car.assetFolder)?.includes(file)) {
        problems.push(
          `the car ${car.slug}: it is published, but ${car.assetFolder}/${file} is missing.`,
        );
      }
    }
    // A rim of another car, which the website loads when a visitor chooses it. "self" is the car's own.
    for (const { code } of car.options ?? []) {
      for (const { action, assetPath } of effects.get(code) ?? []) {
        if (action !== 'model-swap' || assetPath === 'self') continue;
        const at = assetPath.lastIndexOf('/');
        if (!folders.get(assetPath.slice(0, at))?.includes(assetPath.slice(at + 1))) {
          problems.push(
            `the car ${car.slug}: its option ${code} puts on ${assetPath}, which is missing.`,
          );
        }
      }
    }
  }
  return { problems, files, notCompared };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { problems, files, notCompared } = await checkModels();
  console.table(files);
  if (notCompared.length > 0) {
    console.log(
      `Not compared with Blender's export, which is not on this machine: ${notCompared.join(', ')}.`,
    );
  }
  if (problems.length > 0) {
    console.error(problems.join('\n'));
    process.exit(1);
  }
  console.log(`${files.length} files keep the rules of section 3.7 of PLAN.md.`);
}
