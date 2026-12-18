import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from './build-car.mjs';
import { countTriangles } from './car-steps.mjs';
import { madeUpCar, madeUpHall, names, node } from './testing/made-up-models.mjs';

const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];

/** A folder for exports and one for the finished models, as in the repository. Removed after the tests. */
let folder;
let folders;

beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), 'longhall-pipeline-'));
  folders = {
    sources: pathToFileURL(join(folder, 'source') + '/'),
    models: pathToFileURL(join(folder, 'models') + '/'),
  };
  await mkdir(join(folder, 'source', 'made-up-car'), { recursive: true });
  await mkdir(join(folder, 'source', 'hall'), { recursive: true });
  await io.write(join(folder, 'source', 'made-up-car', 'export.glb'), await madeUpCar());
  await io.write(join(folder, 'source', 'hall', 'export.glb'), madeUpHall());
});

afterAll(() => rm(folder, { recursive: true, force: true }));

const read = (...path) => io.read(join(folder, 'models', ...path));

describe('a car', () => {
  let made;

  beforeAll(async () => {
    made = await build('made-up-car', 'v1', folders);
  });

  it('gets three files that a program can read again', async () => {
    expect(names(await read('made-up-car', 'v1', 'hero.glb'))).toEqual([
      'Body',
      'Part_Rear_Wing',
      ...wheels,
    ]);
    expect(names(await read('made-up-car', 'v1', 'lite.glb'))).toEqual([
      'Body',
      'Part_Rear_Wing',
      ...wheels,
    ]);
    expect(names(await read('made-up-car', 'v1', 'far.glb'))).toEqual(['Body']);
  });

  it('is told what was made, with the numbers that the budget is about', async () => {
    expect(made.map(({ file }) => file)).toEqual([
      'made-up-car/v1/hero.glb',
      'made-up-car/v1/lite.glb',
      'made-up-car/v1/far.glb',
    ]);
    const [hero, , far] = made;
    expect(hero.triangles).toBe(60_544);
    expect(hero.drawCalls).toBe(17);
    expect(far.triangles).toBe(countTriangles(await read('made-up-car', 'v1', 'far.glb')));
    expect(far.drawCalls).toBe(8);
    expect(far.bytes).toBeLessThan(hero.bytes);
    expect(far.bytes).toBeGreaterThan(10_000);
  });

  it('is never changed in place, because browsers keep a model for a year', async () => {
    await expect(build('made-up-car', 'v1', folders)).rejects.toThrow(
      /made-up-car\/v1\/hero\.glb is there already.*new version/s,
    );
  });

  it('can be made again before its first release, when somebody says so', async () => {
    const again = await build('made-up-car', 'v1', { ...folders, replace: true });

    expect(again.map(({ bytes }) => bytes)).toEqual(made.map(({ bytes }) => bytes));
  });
});

describe('the hall', () => {
  let made;
  let hall;

  beforeAll(async () => {
    made = await build('hall', 'v1', folders);
    hall = await read('hall', 'v1', 'hall.glb');
  });

  it('is one file', () => {
    expect(made.map(({ file }) => file)).toEqual(['hall/v1/hall.glb']);
  });

  it('keeps every name, also of the points without a mesh', () => {
    expect(names(hall)).toEqual(names(madeUpHall()));
  });

  it('keeps the points where they are, with what is written on them', () => {
    expect(node(hall, 'Bay_01').getTranslation()).toEqual([3.5, 0, -18]);
    expect(node(hall, 'Cam_Doors').getRotation()).toEqual([0, 1, 0, 0]);
    expect(node(hall, 'Wall_Bay_01').getExtras()).toEqual({ width_m: 8.8, height_m: 4.7 });
  });

  it('is compressed with Meshopt, and loses no triangle', () => {
    expect(
      hall
        .getRoot()
        .listExtensionsRequired()
        .map((extension) => extension.extensionName),
    ).toContain('EXT_meshopt_compression');
    expect(countTriangles(hall)).toBe(countTriangles(madeUpHall()));
  });
});

describe('a hall to try', () => {
  it('comes from the folder of its design, not from that of the hall', async () => {
    const design = madeUpHall();
    design.getRoot().listScenes()[0].addChild(design.createNode('Light_01'));
    await mkdir(join(folder, 'source', 'hall', 'designs', 'made-up'), { recursive: true });
    await io.write(join(folder, 'source', 'hall', 'designs', 'made-up', 'export.glb'), design);

    const made = await build('hall', 'designs/made-up', {
      ...folders,
      from: 'hall/designs/made-up',
    });

    expect(made.map(({ file }) => file)).toEqual(['hall/designs/made-up/hall.glb']);
    expect(names(await read('hall', 'designs', 'made-up', 'hall.glb'))).toContain('Light_01');
  });
});

describe('a model without an export', () => {
  it('names the file that is missing', async () => {
    await expect(build('no-such-car', 'v1', folders)).rejects.toThrow(
      /no-such-car[\\/]export\.glb/,
    );
  });
});
