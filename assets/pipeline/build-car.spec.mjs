import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { build } from './build-car.mjs';
import { countTriangles } from './car-steps.mjs';
import {
  boxesByMaterial,
  madeUpBakedHall,
  madeUpCar,
  madeUpHall,
  madeUpLight,
  madeUpRim,
  madeUpWallsLight,
  materialNames,
  names,
  node,
} from './testing/made-up-models.mjs';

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
  await mkdir(join(folder, 'source', 'rims', 'made-up'), { recursive: true });
  await io.write(join(folder, 'source', 'rims', 'made-up', 'export.glb'), await madeUpRim());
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

describe('a rim', () => {
  let made;
  let rim;

  beforeAll(async () => {
    made = await build('rims/made-up', 'v1', folders);
    rim = await read('rims', 'made-up', 'v1', 'rim.glb');
  });

  it('gets one file, rim.glb, which keeps its one object and its material', () => {
    expect(made.map(({ file }) => file)).toEqual(['rims/made-up/v1/rim.glb']);
    expect(names(rim)).toEqual(['Rim']);
    expect(materialNames(rim)).toEqual(['Rim_Metal']);
  });

  it('keeps at most 11,000 triangles, in one draw call, with its picture', () => {
    const [file] = made;

    expect(file.triangles).toBeLessThanOrEqual(11_000);
    expect(file.triangles).toBeGreaterThan(9_000);
    expect(file.drawCalls).toBe(1);
    expect(rim.getRoot().listTextures()).toHaveLength(1);
  });

  it('stays around its own centre, as wide and as large as Blender exported it', () => {
    const { min, max } = boxesByMaterial(rim).get('Rim_Metal');
    const size = max.map((value, axis) => value - min[axis]);

    expect(min.map((value, axis) => Math.abs(value + max[axis]) < 0.002)).toEqual([
      true,
      true,
      true,
    ]);
    expect(size.map((value) => Math.round(value * 1000))).toEqual([235, 460, 460]);
  });

  it('is never changed in place either', async () => {
    await expect(build('rims/made-up', 'v1', folders)).rejects.toThrow(
      /rims\/made-up\/v1\/rim\.glb is there already/,
    );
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

  it('keeps every name, also of the points without a mesh, and makes the seven frames one part', () => {
    const frames = /^Hall_Frames_\d\d$/;
    expect(names(hall)).toEqual(
      [...names(madeUpHall()).filter((found) => !frames.test(found)), 'Hall_Frames'].sort(),
    );
  });

  it('has the graphics card draw the one frame seven times, where the frames stand', () => {
    const frames = node(hall, 'Hall_Frames');
    const places = frames.getExtension('EXT_mesh_gpu_instancing').getAttribute('TRANSLATION');
    const stands = Array.from({ length: places.getCount() }, (_, index) =>
      places.getElement(index, []).map((value) => Math.round(value * 1000) / 1000),
    );

    expect(stands).toEqual(Array.from({ length: 7 }, (_, index) => [0, 4.5, -(3 + 10 * index)]));
    expect(frames.getTranslation()).toEqual([0, 0, 0]);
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

describe('a hall with baked light', () => {
  /** Its sources lie in a folder of their own, next to those of the hall above. */
  const sources = (root) => ({ ...folders, sources: pathToFileURL(join(folder, root) + '/') });
  const source = (...path) => join(folder, 'baked', 'hall', ...path);
  let original;
  let made;
  let hall;

  beforeAll(async () => {
    original = await madeUpBakedHall();
    await mkdir(source(), { recursive: true });
    await io.write(source('export.glb'), original);
    await writeFile(source('light.png'), await madeUpLight());
    await writeFile(source('walls.png'), await madeUpWallsLight());
    made = await build('hall', 'v2', sources('baked'));
    hall = await read('hall', 'v2', 'hall.glb');
  });

  const lightCoordinates = (doc) =>
    node(doc, 'Hall_Shell').getMesh().listPrimitives()[0].getAttribute('TEXCOORD_1');

  it('gets its pictures of light next to it, as the website asks for them, in WebP', async () => {
    expect(made.map(({ file }) => file)).toEqual([
      'hall/v2/hall.glb',
      'hall/v2/light.webp',
      'hall/v2/walls.webp',
    ]);
    const picture = async (name) =>
      sharp(await readFile(join(folder, 'models', 'hall', 'v2', name))).metadata();
    expect(await picture('light.webp')).toMatchObject({ format: 'webp', width: 256, height: 256 });
    // The light walls' three layers, one below the other.
    expect(await picture('walls.webp')).toMatchObject({ format: 'webp', width: 256, height: 768 });
    expect(made[1].bytes).toBeGreaterThan(0);
    expect(made[2].bytes).toBeGreaterThan(0);
  });

  it('keeps the names of the pictures and the numbers their light is divided by', () => {
    expect(hall.getRoot().listScenes()[0].getExtras()).toEqual({
      light_map: 'light.webp',
      light_scale: 2.5,
      walls_map: 'walls.webp',
      wall_light_scale: 0.4,
    });
  });

  it('gets its photos in WebP, at most 1024 pixels wide', async () => {
    const [bricks] = hall.getRoot().listTextures();
    expect(bricks.getMimeType()).toBe('image/webp');
    expect(bricks.getSize()).toEqual([1024, 1024]);
  });

  it('keeps each point within an eighth of a pixel of where it lies in the picture of light', () => {
    const all = (accessor) =>
      Array.from({ length: accessor.getCount() }, (_, index) => accessor.getElement(index, []));
    const before = all(lightCoordinates(original));
    // Meshopt puts the points in another order, so each is compared with the original nearest to it.
    const largest = Math.max(
      ...all(lightCoordinates(hall)).map(([x, y]) =>
        Math.min(...before.map(([u, v]) => Math.max(Math.abs(u - x), Math.abs(v - y)))),
      ),
    );
    expect(largest).toBeLessThan(1 / 2048 / 8);
  });

  it('is never changed in place, nor its picture of light', async () => {
    await rm(join(folder, 'models', 'hall', 'v2', 'hall.glb'));
    await expect(build('hall', 'v2', sources('baked'))).rejects.toThrow(
      /hall\/v2\/light\.webp is there already/,
    );
  });

  it('names the picture of light when Blender has not baked it', async () => {
    await mkdir(join(folder, 'unbaked', 'hall'), { recursive: true });
    await io.write(join(folder, 'unbaked', 'hall', 'export.glb'), original);

    await expect(build('hall', 'v3', sources('unbaked'))).rejects.toThrow(
      /unbaked[\\/]hall[\\/]light\.png is missing.*bake\.py/s,
    );
  });

  it('names the picture of the light of the light walls when Blender has not baked it', async () => {
    await mkdir(join(folder, 'half-baked', 'hall'), { recursive: true });
    await io.write(join(folder, 'half-baked', 'hall', 'export.glb'), original);
    await writeFile(join(folder, 'half-baked', 'hall', 'light.png'), await madeUpLight());

    await expect(build('hall', 'v3', sources('half-baked'))).rejects.toThrow(
      /half-baked[\\/]hall[\\/]walls\.png is missing.*bake\.py/s,
    );
  });
});

describe('a hall whose frames are not seven alike', () => {
  it('is refused, and the message says why', async () => {
    const hall = madeUpHall();
    const [last] = hall
      .getRoot()
      .listNodes()
      .filter((found) => found.getName() === 'Hall_Frames_07');
    last.setMesh(last.getMesh().clone());
    await mkdir(join(folder, 'odd', 'hall'), { recursive: true });
    await io.write(join(folder, 'odd', 'hall', 'export.glb'), hall);

    await expect(
      build('hall', 'v1', {
        sources: pathToFileURL(join(folder, 'odd') + '/'),
        models: pathToFileURL(join(folder, 'odd-models') + '/'),
      }),
    ).rejects.toThrow(/7 frames Hall_Frames_01…07 that share one shape.*2 shapes/s);
  });
});

describe('a model without an export', () => {
  it('names the file that is missing', async () => {
    await expect(build('no-such-car', 'v1', folders)).rejects.toThrow(
      /no-such-car[\\/]export\.glb/,
    );
  });
});
