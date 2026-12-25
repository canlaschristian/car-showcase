// The check of the finished models (section 3.7 of PLAN.md): a made-up car that keeps every rule passes, and a
// copy of it that breaks one rule fails with a line that names the file and the rule.
import { Document, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from './build-car.mjs';
import { checkModels } from './check-models.mjs';
import { madeUpCar, madeUpRim, node } from './testing/made-up-models.mjs';

/** A material of a model, by its name. */
const materialOf = (doc, name) =>
  doc
    .getRoot()
    .listMaterials()
    .find((material) => material.getName() === name);

/** The pieces of one material in an object and in the objects inside it. */
const piecesOf = (doc, name, material) => {
  const within = (object) => [object, ...object.listChildren().flatMap(within)];
  return within(node(doc, name))
    .flatMap((object) => object.getMesh()?.listPrimitives() ?? [])
    .filter((piece) => piece.getMaterial() === materialOf(doc, material));
};

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  'meshopt.decoder': MeshoptDecoder,
  'meshopt.encoder': MeshoptEncoder,
});

/** Options as option-groups.json holds them. Three change what the website makes itself. */
const OPTION_GROUPS = [
  {
    code: 'paint',
    label: 'Paint',
    control: 'swatch',
    options: [
      {
        code: 'paint-red',
        effects: [
          { targetKind: 'material', targetName: 'Body_Paint', action: 'color', color: '#B5121B' },
          { targetKind: 'wall', targetName: 'Light_Wall', action: 'color', color: '#D8232D' },
        ],
      },
    ],
  },
  {
    code: 'rims',
    label: 'Rims',
    control: 'segmented',
    options: [
      {
        code: 'rims-original',
        effects: [
          {
            targetKind: 'slot',
            targetName: 'Wheel_Slots',
            action: 'model-swap',
            assetPath: 'self',
          },
        ],
      },
    ],
  },
  {
    code: 'accent',
    label: 'Accent light',
    control: 'swatch',
    options: [
      {
        code: 'accent-white',
        effects: [
          { targetKind: 'light', targetName: 'Accent_Glow', action: 'color', color: '#FFFFFF' },
        ],
      },
    ],
  },
  {
    code: 'wing',
    label: 'Rear wing',
    control: 'toggle',
    options: [
      {
        code: 'wing-on',
        effects: [
          { targetKind: 'node', targetName: 'Part_Rear_Wing', action: 'visibility', number: 1 },
        ],
      },
      {
        code: 'roof-box-on',
        effects: [
          { targetKind: 'node', targetName: 'Part_Roof_Box', action: 'visibility', number: 1 },
        ],
      },
    ],
  },
];

const CAR = {
  slug: 'made-up-car',
  assetFolder: 'made-up-car/v1',
  isPublished: true,
  options: [
    { code: 'paint-red', isDefault: true },
    { code: 'rims-original', isDefault: true },
    { code: 'accent-white', isDefault: true },
    { code: 'wing-on', isDefault: true },
  ],
};
const CREDIT = {
  car: 'made-up-car',
  title: 'A car of balls',
  authorName: 'The tests',
  sourceUrl: 'https://example.com/made-up-car',
  licenceCode: 'CC-BY-4.0',
  licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
  changesMade: 'None.',
  retrievedOn: '2026-12-20',
};
/** The car that each rim came from, as rims.json holds it. */
const RIMS = { cars: { 'made-up': 'made-up-car' } };

/** A folder for everything the tests make. Removed after them. */
let folder;
let made = 0;
/** A new folder inside it, as a URL that ends with a slash. */
const newFolder = async (name) => {
  const path = join(folder, `${name}-${++made}`);
  await mkdir(path, { recursive: true });
  return path;
};
const url = (path) => pathToFileURL(path + '/');

/** Seed files with these cars, credits, option groups and bays. */
async function seed({ cars = [CAR], credits = [CREDIT], groups = OPTION_GROUPS, bays = [] } = {}) {
  const path = await newFolder('seed');
  await mkdir(join(path, 'cars'));
  for (const car of cars)
    await writeFile(join(path, 'cars', `${car.slug}.json`), JSON.stringify(car));
  await writeFile(join(path, 'option-groups.json'), JSON.stringify(groups));
  await writeFile(join(path, 'credits.json'), JSON.stringify(credits));
  await writeFile(join(path, 'bays.json'), JSON.stringify(bays));
  return url(path);
}

/**
 * A copy of the finished made-up car, with each file of `changes` changed by its function. A function that returns
 * false deletes the file.
 */
async function models(changes = {}, versions = ['v1']) {
  const path = await newFolder('models');
  for (const version of versions) {
    await cp(join(folder, 'models', 'made-up-car', 'v1'), join(path, 'made-up-car', version), {
      recursive: true,
    });
  }
  for (const [file, change] of Object.entries(changes)) {
    const at = join(path, 'made-up-car', versions[0], file);
    const doc = await io.read(at);
    if (change(doc) === false) await rm(at);
    else await io.write(at, doc);
  }
  return url(path);
}

let exports;
let noExports;
/** The check with the made-up car and its export, unless the test says otherwise. */
const check = async (where = {}) =>
  checkModels({
    models: where.models ?? (await models()),
    seed: where.seed ?? (await seed()),
    sources: where.sources ?? exports,
    budgets: where.budgets,
    rims: where.rims ?? RIMS,
    floor: where.floor,
  });

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'longhall-check-'));
  await mkdir(join(folder, 'source', 'made-up-car'), { recursive: true });
  await io.write(join(folder, 'source', 'made-up-car', 'export.glb'), await madeUpCar());
  exports = url(join(folder, 'source'));
  noExports = url(await newFolder('no-source'));
  await build('made-up-car', 'v1', { sources: exports, models: url(join(folder, 'models')) });
  await mkdir(join(folder, 'source', 'rims', 'made-up'), { recursive: true });
  await io.write(join(folder, 'source', 'rims', 'made-up', 'export.glb'), await madeUpRim());
  await build('rims/made-up', 'v1', { sources: exports, models: url(join(folder, 'rims-built')) });
});

afterAll(() => rm(folder, { recursive: true, force: true }));

describe('a car that keeps every rule', () => {
  it('passes, though some of its options change what the website makes itself', async () => {
    const { problems, notCompared } = await check();

    expect(problems).toEqual([]);
    expect(notCompared).toEqual([]);
  });

  it('is told the numbers of each file', async () => {
    const { files } = await check();

    expect(files.map(({ file }) => file)).toEqual([
      'made-up-car/v1/far.glb',
      'made-up-car/v1/hero.glb',
      'made-up-car/v1/lite.glb',
    ]);
    const hero = files[1];
    expect(hero.triangles).toBe(60_544);
    expect(hero['draw calls']).toBe(17);
    expect(hero.pictures).toBe(1);
  });

  it('is compared with Blender export, and its parts have hardly moved', async () => {
    const { files } = await check();

    for (const file of files.filter(({ file }) => !file.endsWith('far.glb'))) {
      expect(parseFloat(file['moved at most']), file.file).toBeLessThan(0.1);
    }
  });

  it('is checked without Blender export too, and is told that it was not compared', async () => {
    const { problems, notCompared } = await check({ sources: noExports });

    expect(problems).toEqual([]);
    expect(notCompared).toEqual(['made-up-car/v1']);
  });
});

describe('a car that breaks a rule', () => {
  it('fails a file with more triangles, bytes or draw calls than its budget', async () => {
    const budgets = JSON.parse(await readFile(new URL('budgets.json', import.meta.url), 'utf8'));
    budgets.files['hero.glb'].triangles = 60_000;
    budgets.files['lite.glb'].bytes = 100_000;
    budgets.files['far.glb'].drawCalls = 5;

    const { problems } = await check({ budgets });

    expect(problems).toEqual([
      'made-up-car/v1/far.glb: 8 draw calls, more than the 5 allowed.',
      'made-up-car/v1/hero.glb: 60,544 triangles, more than the 60,000 allowed.',
      expect.stringMatching(
        /^made-up-car\/v1\/lite\.glb: \d\.\d\d MB, more than the 0\.10 MB allowed\.$/,
      ),
    ]);
  });

  it('fails a file with more than 12 pictures', async () => {
    const picture = await sharp({
      create: { width: 4, height: 4, channels: 3, background: { r: 9, g: 9, b: 9 } },
    })
      .png()
      .toBuffer();
    const crowded = await models({
      'far.glb': (doc) => {
        for (let i = 0; i < 12; i++) {
          doc.createTexture(`picture ${i}`).setMimeType('image/png').setImage(picture);
        }
      },
    });

    const { problems } = await check({ models: crowded });

    expect(problems).toEqual(['made-up-car/v1/far.glb: 13 pictures, more than 12.']);
  });

  it('fails when a wheel or a material that every car needs is missing', async () => {
    const lacking = await models({
      'hero.glb': (doc) => {
        node(doc, 'Wheel_RR').setName('Wheel_Spare');
        doc
          .getRoot()
          .listMaterials()
          .find((material) => material.getName() === 'Caliper_Paint')
          .setName('Brake_Paint');
      },
    });

    const { problems } = await check({ models: lacking, sources: noExports });

    expect(problems).toEqual([
      'made-up-car/v1/hero.glb: no object Wheel_RR, which every car needs.',
      'made-up-car/v1/hero.glb: no material Caliper_Paint, which every car needs.',
    ]);
  });

  it('fails when an object or a material that an option of the car changes is missing', async () => {
    const options = [...CAR.options, { code: 'roof-box-on' }];

    const { problems } = await check({ seed: await seed({ cars: [{ ...CAR, options }] }) });

    expect(problems).toEqual([
      'made-up-car/v1/hero.glb: no object Part_Roof_Box, which the option roof-box-on of made-up-car changes.',
      'made-up-car/v1/lite.glb: no object Part_Roof_Box, which the option roof-box-on of made-up-car changes.',
    ]);
  });

  it('fails a wheel that carries a mesh of its own or is scaled', async () => {
    const odd = await models({
      'hero.glb': (doc) => node(doc, 'Wheel_FL').setMesh(doc.getRoot().listMeshes()[0]),
      'lite.glb': (doc) => node(doc, 'Wheel_RR').setScale([1.1, 1.1, 1.1]),
    });

    const { problems } = await check({ models: odd, sources: noExports });

    expect(problems).toEqual([
      'made-up-car/v1/hero.glb: Wheel_FL carries a mesh. Its rim and tyre belong in objects inside it.',
      'made-up-car/v1/lite.glb: Wheel_RR is scaled by 1.1 × 1.1 × 1.1.',
    ]);
  });

  it('fails parts that lie more than 2 cm from where Blender exported them', async () => {
    const move = (doc) => {
      const [x, y, z] = node(doc, 'Wheel_FL').getTranslation();
      node(doc, 'Wheel_FL').setTranslation([x + 0.05, y, z]);
    };
    const moved = await models({ 'hero.glb': move, 'lite.glb': move });

    const { problems } = await check({ models: moved });

    expect(problems.sort()).toEqual([
      'made-up-car/v1/hero.glb: the parts in Rim_Metal lie 5.0 cm from where Blender exported them, more than 2 cm.',
      'made-up-car/v1/hero.glb: the parts in Tyre_Rubber lie 5.0 cm from where Blender exported them, more than 2 cm.',
      'made-up-car/v1/lite.glb: the parts in Rim_Metal lie 5.0 cm from where Blender exported them, more than 2 cm.',
      'made-up-car/v1/lite.glb: the parts in Tyre_Rubber lie 5.0 cm from where Blender exported them, more than 2 cm.',
    ]);
  });

  it('fails a light model whose paint shows where the detailed one has a part on it', async () => {
    const lite = {
      'lite.glb': (doc) => {
        // As if the front bumper, 1.5 m wide and 30 cm high, had sunk into the body.
        const bumper = piecesOf(doc, 'Body', 'Trim_Dark');
        for (const piece of bumper) piece.setMaterial(materialOf(doc, 'Body_Paint'));
      },
    };

    const { problems } = await check({ models: await models(lite), sources: noExports });

    expect(problems).toHaveLength(1);
    const [, front, left] =
      /^made-up-car\/v1\/lite\.glb: the paint shows where hero\.glb shows another part: (\d+) cm² seen from the front, .*(\d+) cm² seen from the left.*, more than 20 cm²\.$/.exec(
        problems[0],
      ) ?? [];
    expect(Number(front), problems[0]).toBeGreaterThan(3000);
    expect(Number(front), problems[0]).toBeLessThan(3600);
    expect(Number(left), problems[0]).toBeGreaterThan(0);
  });

  it('forgives a light model whose outlines lie 5 mm beside those of the detailed one', async () => {
    const wider = await models({
      'lite.glb': (doc) => {
        const [x, y, z] = node(doc, 'Body').getTranslation();
        node(doc, 'Body').setTranslation([x, y + 0.005, z + 0.005]);
      },
    });

    const { problems } = await check({ models: wider, sources: noExports });

    expect(problems).toEqual([]);
  });

  it('fails two materials that became one, because their values were the same', async () => {
    const merged = await models({
      'lite.glb': (doc) => {
        const materials = doc.getRoot().listMaterials();
        const trim = materials.find((material) => material.getName() === 'Trim_Dark');
        for (const mesh of doc.getRoot().listMeshes()) {
          for (const piece of mesh.listPrimitives()) {
            if (piece.getMaterial()?.getName() === 'Caliper_Paint') piece.setMaterial(trim);
          }
        }
      },
    });

    const { problems } = await check({ models: merged });

    expect(problems).toEqual(
      expect.arrayContaining([
        'made-up-car/v1/lite.glb: no material Caliper_Paint, which every car needs.',
        "made-up-car/v1/lite.glb: Blender's export has the material Caliper_Paint, this file has not.",
      ]),
    );
  });

  it('fails a model that lies in no folder of its version, because a released file never changes', async () => {
    const cars = [{ ...CAR, assetFolder: 'made-up-car/latest' }];

    const { problems } = await check({
      models: await models({}, ['latest']),
      seed: await seed({ cars }),
    });

    expect(problems).toEqual([
      'made-up-car/latest: holds far.glb, hero.glb, lite.glb, but is no folder of a version, such as v1.',
    ]);
  });

  it('compares only the newest version with Blender export, because an older one came from an older export', async () => {
    const older = await models(
      { 'hero.glb': (doc) => node(doc, 'Wheel_FL').setTranslation([0, 0, 0]) },
      ['v1', 'v2'],
    );
    const cars = [{ ...CAR, assetFolder: 'made-up-car/v2' }];

    const { problems, files } = await check({ models: older, seed: await seed({ cars }) });

    expect(problems).toEqual([]);
    expect(files.find(({ file }) => file === 'made-up-car/v1/hero.glb')['moved at most']).toBe('');
  });
});

/** The made-up car, and the made-up rim beside it. */
async function rimToo() {
  const all = await models();
  await cp(join(folder, 'rims-built', 'rims'), join(fileURLToPath(all), 'rims'), {
    recursive: true,
  });
  return all;
}

describe('the rim of a car, which other cars may wear', () => {
  it('passes while the car that it came from is published, because that car has its credit', async () => {
    const { problems } = await check({ models: await rimToo() });

    expect(problems).toEqual([]);
  });

  it('fails when nothing says which car it came from', async () => {
    const { problems } = await check({ models: await rimToo(), rims: { cars: {} } });

    expect(problems).toEqual([
      'rims/made-up/v1: rims.json does not say which car this rim came from.',
    ]);
  });

  it('fails once its car is no longer published, because the Credits page then leaves out its author', async () => {
    const donor = { ...CAR, slug: 'donor-car', assetFolder: 'donor-car/v1', isPublished: false };

    const { problems } = await check({
      models: await rimToo(),
      seed: await seed({ cars: [CAR, donor], credits: [CREDIT, { ...CREDIT, car: 'donor-car' }] }),
      rims: { cars: { 'made-up': 'donor-car' } },
    });

    expect(problems).toEqual([
      'rims/made-up/v1: this rim came from donor-car, which is not published, so no page credits its author.',
    ]);
  });
});

describe('the bays of the cars', () => {
  /** The made-up car, and beside it a hall for each list of points, the last one the newest. */
  async function halls(...versions) {
    const all = await models();
    for (const [index, points] of versions.entries()) {
      const doc = new Document();
      const scene = doc.createScene();
      for (const point of points) scene.addChild(doc.createNode(point));
      const path = join(fileURLToPath(all), 'hall', `v${index + 1}`);
      await mkdir(path, { recursive: true });
      await io.write(join(path, 'hall.glb'), doc);
    }
    return all;
  }
  /** The file of the floor's shader, with places for the shadows in so many bays. */
  async function floorFor(count) {
    const path = join(await newFolder('floor'), 'lamp-shadows.ts');
    await writeFile(path, `const LAMPS = 3;\nconst BAYS = ${count};\nconst POINTS = 16;\n`);
    return pathToFileURL(path);
  }
  const both = ['Bay_01', 'Wall_Bay_01', 'Bay_02', 'Wall_Bay_02'];
  const first = { anchorName: 'Bay_01', sequence: 1 };
  const second = { anchorName: 'Bay_02', sequence: 2 };
  const third = { anchorName: 'Bay_03', sequence: 3 };

  it('are those of the hall, in its order, and a hall may have a bay that no car needs yet', async () => {
    const where = { models: await halls(both), floor: await floorFor(2) };

    for (const bays of [[first, second], [first]]) {
      const { problems } = await check({ ...where, seed: await seed({ bays }) });
      expect(problems).toEqual([]);
    }
  });

  it('fail when the newest hall has no place for one, or no light wall behind it', async () => {
    const { problems } = await check({
      models: await halls([...both, 'Bay_03', 'Wall_Bay_03'], both.slice(0, 3)),
      seed: await seed({ bays: [first, second, third] }),
      floor: await floorFor(3),
    });

    const next =
      'Leave the bay out of bays.json, or build the next version of the hall with it (BAY_COUNT in ' +
      'assets/blender/hall.py) and name that in HALL_FILE of web/src/showroom/three-showroom.ts.';
    expect(problems).toEqual([
      `the bay Bay_02: hall/v2/hall.glb has no point Wall_Bay_02. ${next}`,
      `the bay Bay_03: hall/v2/hall.glb has no point Bay_03. ${next}`,
    ]);
  });

  it('fail in another order than that of the hall, which a visitor walks along', async () => {
    const { problems } = await check({
      models: await halls(both),
      seed: await seed({
        bays: [
          { ...first, sequence: 2 },
          { ...second, sequence: 1 },
        ],
      }),
      floor: await floorFor(2),
    });

    const why = 'Visitors walk along the hall, so give the bay the sequence of its place there.';
    expect(problems).toEqual([
      `the bay Bay_01: its sequence in bays.json is 2, but it is bay 1 of hall/v1/hall.glb. ${why}`,
      `the bay Bay_02: its sequence in bays.json is 1, but it is bay 2 of hall/v1/hall.glb. ${why}`,
    ]);
  });

  it('fail when they are more than the floor can show shadows in', async () => {
    const { problems } = await check({
      models: await halls(both),
      seed: await seed({ bays: [first, second] }),
      floor: await floorFor(1),
    });

    expect(problems).toEqual([
      'bays.json: has 2 bays, but the shader of the floor has places for the shadows in 1. Raise BAYS in ' +
        'web/src/showroom/stage/lamp-shadows.ts, and measure a frame before and after.',
    ]);
  });

  it('fail when nobody can tell how many places the floor has', async () => {
    const { problems } = await check({
      models: await halls(both),
      seed: await seed({ bays: [first, second] }),
      floor: await floorFor('CARS.length'),
    });

    expect(problems).toEqual([
      'web/src/showroom/stage/lamp-shadows.ts: has no line such as "const BAYS = 5;" any more, from which this ' +
        'check reads for how many bays the shader of the floor has places.',
    ]);
  });
});

describe('a published car', () => {
  /** The made-up car, which offers a rim of another car as well: the made-up rim. */
  const withRim = async () => ({
    seed: await seed({
      cars: [{ ...CAR, options: [...CAR.options, { code: 'rims-made-up', isDefault: false }] }],
      groups: OPTION_GROUPS.map((group) =>
        group.code === 'rims'
          ? {
              ...group,
              options: [
                ...group.options,
                {
                  code: 'rims-made-up',
                  effects: [
                    {
                      targetKind: 'slot',
                      targetName: 'Wheel_Slots',
                      action: 'model-swap',
                      assetPath: 'rims/made-up/v1/rim.glb',
                    },
                  ],
                },
              ],
            }
          : group,
      ),
    }),
  });

  it('fails when an option of it puts on a rim whose file is missing', async () => {
    const { problems } = await check(await withRim());

    expect(problems).toEqual([
      'the car made-up-car: its option rims-made-up puts on rims/made-up/v1/rim.glb, which is missing.',
    ]);
  });

  it('passes with the rim that its option puts on, which keeps the budget of a rim', async () => {
    const { problems, files } = await check({ ...(await withRim()), models: await rimToo() });

    expect(problems).toEqual([]);
    expect(files.map(({ file }) => file)).toContain('rims/made-up/v1/rim.glb');
  });

  it('fails without a credit', async () => {
    const { problems } = await check({ seed: await seed({ credits: [] }) });

    expect(problems).toEqual([
      'the car made-up-car: it is published, but credits.json has no credit for it.',
    ]);
  });

  it('fails when its folder lacks a file, or does not exist', async () => {
    const lacking = await models({ 'far.glb': () => false });
    const elsewhere = [{ ...CAR, slug: 'other-car', assetFolder: 'other-car/v1' }];

    const { problems } = await check({
      models: lacking,
      seed: await seed({
        cars: [CAR, ...elsewhere],
        credits: [CREDIT, { ...CREDIT, car: 'other-car' }],
      }),
    });

    expect(problems).toEqual([
      'the car made-up-car: it is published, but made-up-car/v1/far.glb is missing.',
      'the car other-car: it is published, but other-car/v1/hero.glb is missing.',
      'the car other-car: it is published, but other-car/v1/lite.glb is missing.',
      'the car other-car: it is published, but other-car/v1/far.glb is missing.',
    ]);
  });

  it('is the only one that needs a credit and its files: an unpublished car may lack both', async () => {
    const waiting = {
      ...CAR,
      slug: 'waiting-car',
      assetFolder: 'waiting-car/v1',
      isPublished: false,
    };

    const { problems } = await check({ seed: await seed({ cars: [CAR, waiting] }) });

    expect(problems).toEqual([]);
  });
});
