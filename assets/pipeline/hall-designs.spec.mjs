// The halls to try in milestone 4, as build-designs.mjs makes them from the design files in
// assets/blender/halls/. Each must hold what the engine looks for in a gallery (docs/hall-brief.md and section
// 3.3 of PLAN.md), take its colours from its design file and stay inside the budget of section 3.6. Git ignores
// these files, so on GitHub there are none, and this file checks nothing there.
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { countTriangles } from './car-steps.mjs';
import { drawCalls, names, node } from './testing/made-up-models.mjs';
import { bays, direction, expectAt, numbered } from './testing/measures.mjs';

const halls = new URL('../../web/public/models/hall/designs/', import.meta.url);
const designs = existsSync(halls)
  ? readdirSync(halls).filter((name) => existsSync(new URL(`${name}/hall.glb`, halls)))
  : [];
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

/** A colour of a design file as a file for the website stores it: without the brightening of a screen. */
const linear = (colour) =>
  [1, 3, 5].map((index) => {
    const value = parseInt(colour.slice(index, index + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });

/** The lens of the hall: 38° from the top of the picture to the bottom. */
const HALF_LENS = (19 * Math.PI) / 180;

if (designs.length === 0) {
  it.skip('finds no hall to try: node assets/pipeline/build-designs.mjs builds them', () => {});
}

describe.each(designs)('the hall to try "%s"', (name) => {
  const file = fileURLToPath(new URL(`${name}/hall.glb`, halls));
  const design = JSON.parse(
    readFileSync(new URL(`../blender/halls/${name}.json`, import.meta.url), 'utf8'),
  );
  let hall;
  const lamps = () => names(hall).filter((found) => /^Light_\d+$/.test(found));

  beforeAll(async () => {
    hall = await io.read(file);
  });

  it('has every part that the engine looks for in a gallery, each once, and none of the hall after the video', () => {
    const found = names(hall);
    const parts = ['Hall_Shell', 'Hall_Ceiling', 'Hall_Outside', 'Ground', 'Floor', 'Light_01'];
    const points = ['Cam_Outside', 'Cam_Doors', 'Cam_Hall_Start', 'Cam_Hall_End'];

    for (const part of [
      ...parts,
      'Door_01',
      ...numbered('Bay', 5),
      ...numbered('Wall_Bay', 5),
      ...points,
    ]) {
      expect(found).toContain(part);
    }
    expect(new Set(found).size).toBe(found.length);
    for (const old of ['Hall_Ribs', 'Gable_Front', 'Strip_01', 'Softbox_01', 'Wall_Front']) {
      expect(found).not.toContain(old);
    }
  });

  it('is 16 m wide, reaches 68 m from the doors to the end wall, and has a ceiling of at least 6.5 m', () => {
    const walls = getBounds(node(hall, 'Hall_Shell'));

    expect(walls.min[0]).toBeCloseTo(-8, 2);
    expect(walls.max[0]).toBeCloseTo(8, 2);
    expect(walls.min[2]).toBeCloseTo(-68, 2);
    expect(getBounds(node(hall, 'Hall_Ceiling')).min[1]).toBeGreaterThanOrEqual(6.5);
  });

  it('lays its floor over the room and the doorway', () => {
    const { min, max } = getBounds(node(hall, 'Floor'));

    expectAt(min, [-8, 0, -68], 'far corner of the floor');
    expect(max[0]).toBeCloseTo(8, 2);
    expect(max[1]).toBeCloseTo(0, 2);
    // The doorway lies before the doors, at +Z.
    expect(max[2]).toBeGreaterThan(0);
  });

  it('takes the colours and the roughness of its walls, ceiling and floor from its design file', () => {
    for (const [part, look] of [
      ['Hall_Shell', design.walls],
      ['Hall_Ceiling', design.ceiling],
      ['Floor', design.floor],
    ]) {
      const material = node(hall, part).getMesh().listPrimitives()[0].getMaterial();
      material
        .getBaseColorFactor()
        .slice(0, 3)
        .forEach((value, channel) =>
          expect(value, `${part}, channel ${channel}`).toBeCloseTo(linear(look.colour)[channel], 3),
        );
      expect(material.getRoughnessFactor(), part).toBeCloseTo(look.roughness, 3);
    }
  });

  it('numbers its lamps from the doors, and gives each a brightness', () => {
    const middles = lamps().map((lamp) => {
      const { min, max } = getBounds(node(hall, lamp));
      return (min[2] + max[2]) / 2;
    });

    expect(lamps()).toEqual(numbered('Light', lamps().length));
    middles.slice(1).forEach((middle, index) => expect(middle).toBeLessThanOrEqual(middles[index]));
    for (const lamp of lamps()) expect(node(hall, lamp).getExtras().brightness).toBeGreaterThan(0);
  });

  it('paints a pool of light under every lamp, 1 cm above the floor, if its design has pools', () => {
    const pools = node(hall, 'Pools');
    if (!design.pools) {
      expect(pools).toBeUndefined();
      return;
    }
    const { min, max } = getBounds(pools);

    expect(min[1]).toBeCloseTo(0.01, 3);
    expect(max[1]).toBeCloseTo(0.01, 3);
    expect(pools.getMesh().listPrimitives()[0].getAttribute('TEXCOORD_0')).not.toBeNull();
    // Two triangles for each pool.
    const [shape] = pools.getMesh().listPrimitives();
    expect((shape.getIndices() ?? shape.getAttribute('POSITION')).getCount() / 3).toBe(
      2 * lamps().length,
    );
    expect(pools.getExtras().brightness).toBeGreaterThan(0);
  });

  it('marks five bays, right and left in turn, where a car stands with its nose to the doors', () => {
    const plinths = node(hall, 'Plinths');
    const lift = plinths ? getBounds(plinths).max[1] : 0;

    expect(Boolean(plinths)).toBe(Boolean(design.plinths));
    numbered('Bay', 5).forEach((bay, index) => {
      expectAt(node(hall, bay).getTranslation(), [bays[index].x, lift, bays[index].z], bay);
      expectAt(direction(node(hall, bay), [0, 0, 1]), [0, 0, 1], `nose at ${bay}`);
    });
  });

  it('marks the light wall of every bay: its place, its size, and that it looks at its car', () => {
    numbered('Wall_Bay', 5).forEach((wall, index) => {
      const side = Math.sign(bays[index].x);

      expectAt(node(hall, wall).getTranslation(), [side * 7.65, 0, bays[index].z], wall);
      expectAt(direction(node(hall, wall), [0, 0, 1]), [-side, 0, 0], `front of ${wall}`);
      expect(node(hall, wall).getExtras(), wall).toEqual({ width_m: 8.8, height_m: 4.7 });
    });
  });

  it('marks where the camera stands in the doorway and 12 m before the first and the last car', () => {
    expectAt(node(hall, 'Cam_Doors').getTranslation(), [0, 1.9, 0], 'doors');
    expectAt(node(hall, 'Cam_Hall_Start').getTranslation(), [0, 1.9, -6], 'start');
    expectAt(node(hall, 'Cam_Hall_End').getTranslation(), [0, 1.9, -46], 'end');
    for (const point of ['Cam_Doors', 'Cam_Hall_Start', 'Cam_Hall_End']) {
      expectAt(direction(node(hall, point), [0, 0, -1]), [0, 0, -1], point);
    }
  });

  it('shows the whole front from the point outside, on a screen of 16 by 9', () => {
    const outside = node(hall, 'Cam_Outside');
    const eye = outside.getTranslation();
    const look = direction(outside, [0, 0, -1]);
    const front = getBounds(node(hall, 'Hall_Outside')).max;
    const away = eye[2] - front[2];

    expect(eye[0]).toBeCloseTo(0, 2);
    expect(look[0]).toBeCloseTo(0, 2);
    // Higher than the top of the front is the top of the picture, and wider than its sides are the edges.
    expect(Math.atan((front[1] - eye[1]) / away)).toBeLessThan(Math.asin(look[1]) + HALF_LENS);
    expect(Math.atan(front[0] / away)).toBeLessThan(Math.atan((Math.tan(HALF_LENS) * 16) / 9));
  });

  it('lets you see into the hall through glass doors, and gives the outside a share of the light', () => {
    for (const door of names(hall).filter((found) => found.startsWith('Door_'))) {
      const glass = node(hall, door).getMesh().listPrimitives()[0].getMaterial();
      expect(glass.getAlphaMode(), door).toBe('BLEND');
      expect(glass.getBaseColorFactor()[3], door).toBeLessThan(0.5);
    }
    for (const part of ['Hall_Outside', 'Ground']) {
      const { light } = node(hall, part).getExtras();
      expect(light, part).toBeGreaterThan(0);
      expect(light, part).toBeLessThan(1);
    }
  });

  it('stays inside the budget of section 3.6', () => {
    expect(statSync(file).size).toBeLessThanOrEqual(300_000);
    expect(countTriangles(hall)).toBeLessThanOrEqual(20_000);
    expect(drawCalls(hall)).toBeLessThanOrEqual(30);
  });

  it('brings no pictures, and is compressed with Meshopt', () => {
    expect(hall.getRoot().listTextures()).toEqual([]);
    expect(
      hall
        .getRoot()
        .listExtensionsRequired()
        .map((extension) => extension.extensionName),
    ).toContain('EXT_meshopt_compression');
  });
});
