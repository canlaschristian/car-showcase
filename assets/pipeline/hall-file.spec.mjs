// The hall that is in git, checked against the numbers of sections 3.3 and 3.6 of PLAN.md.
// The hall.py of milestone 3 built it, and the tag m3 keeps that version. A released file never changes.
import { getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { beforeAll, describe, expect, it } from 'vitest';
import { countTriangles } from './car-steps.mjs';
import { drawCalls, names, node } from './testing/made-up-models.mjs';
import { bays, corners, direction, expectAt, numbered } from './testing/measures.mjs';

const file = fileURLToPath(new URL('../../web/public/models/hall/v1/hall.glb', import.meta.url));
const io = new NodeIO()
  .registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

describe('the hall', () => {
  let hall;

  beforeAll(async () => {
    hall = await io.read(file);
  });

  it('holds every name of section 3.3 once, and no other', () => {
    expect(names(hall)).toEqual(
      [
        ...numbered('Bay', 5),
        'Cam_Doors',
        'Cam_Hall_End',
        'Cam_Hall_Start',
        'Cam_Outside',
        'Gable_End',
        'Gable_Front',
        'Hall_Ribs',
        'Hall_Shell',
        ...numbered('Softbox', 6),
        ...numbered('Strip', 18),
        ...numbered('Wall_Bay', 5),
        'Wall_End',
        'Wall_Front',
      ].sort(),
    );
  });

  it('is 16 m wide and 8.6 m high, and reaches from the doors to the end wall', () => {
    const { min, max } = getBounds(node(hall, 'Hall_Shell'));

    expectAt(min, [-8, 0, -68.2], 'lowest corner');
    expectAt(max, [8, 8.6, 0], 'highest corner');
  });

  it('has walls of 5 m, and a roof above them', () => {
    const heights = corners(node(hall, 'Hall_Shell'))
      .filter(([x]) => Math.abs(Math.abs(x) - 8) < 0.01)
      .map(([, y]) => Math.round(y * 100) / 100);

    expect([...new Set(heights)].sort()).toEqual([0, 5]);
  });

  it('has a rib every 4 m, from the doors to 68 m', () => {
    const { min, max } = getBounds(node(hall, 'Hall_Ribs'));

    expectAt(min, [-8, 0, -68.1], 'lowest corner');
    expectAt(max, [8, 8.6, 0.1], 'highest corner');
  });

  it('has a strip of 7 cm on every rib, numbered from the doors', () => {
    numbered('Strip', 18).forEach((name, index) => {
      const { min, max } = getBounds(node(hall, name));

      expect((min[2] + max[2]) / 2, name).toBeCloseTo(-4 * index, 2);
      expect(max[2] - min[2], name).toBeCloseTo(0.07, 2);
    });
  });

  it('lets full arches and roof-only ribs take turns, starting with a full arch', () => {
    numbered('Strip', 18).forEach((name, index) => {
      const lowest = getBounds(node(hall, name)).min[1];

      if (index % 2 === 0) expect(lowest, name).toBeCloseTo(0, 2);
      else expect(lowest, name).toBeGreaterThan(4.5);
    });
  });

  it('keeps ribs and strips behind the light walls, which stand 35 cm before the side walls', () => {
    for (const name of ['Hall_Ribs', ...numbered('Strip', 18)]) {
      const besideTheWalls = corners(node(hall, name)).filter(([, y]) => y < 4.5);

      for (const [x] of besideTheWalls) expect(Math.abs(x), name).toBeGreaterThan(7.66);
    }
  });

  it('hangs six light panels of 2.6 by 1.5 m at 5.2 m, right and left in turn', () => {
    numbered('Softbox', 6).forEach((name, index) => {
      const { min, max } = getBounds(node(hall, name));
      const middle = min.map((value, axis) => (value + max[axis]) / 2);
      const size = max.map((value, axis) => value - min[axis]);

      expectAt(middle, [index % 2 === 0 ? 2.6 : -2.6, 5.2, -12 - 10 * index], name);
      expectAt(size, [1.5, 0.1, 2.6], `size of ${name}`);
    });
  });

  it('closes both ends above 5 m, up to the ridge', () => {
    const front = getBounds(node(hall, 'Gable_Front'));
    const end = getBounds(node(hall, 'Gable_End'));

    expectAt(front.min, [-8, 5, -0.2], 'front, lowest corner');
    expectAt(front.max, [8, 8.6, -0.2], 'front, highest corner');
    expectAt(end.min, [-8, 5, -68.2], 'end, lowest corner');
    expectAt(end.max, [8, 8.6, -68.2], 'end, highest corner');
  });

  it('marks five bays, right and left in turn, where a car stands with its nose to the doors', () => {
    numbered('Bay', 5).forEach((name, index) => {
      const bay = node(hall, name);

      expectAt(bay.getTranslation(), [bays[index].x, 0, bays[index].z], name);
      // The nose of a car is its +Z, and the doors are at Z = 0.
      expectAt(direction(bay, [0, 0, 1]), [0, 0, 1], `nose at ${name}`);
      expect(bay.getMesh(), name).toBeNull();
    });
  });

  it('marks the light wall of every bay: its place, its size, and that it looks at its car', () => {
    numbered('Wall_Bay', 5).forEach((name, index) => {
      const wall = node(hall, name);
      const side = Math.sign(bays[index].x);

      expectAt(wall.getTranslation(), [side * 7.65, 0, bays[index].z], name);
      expectAt(direction(wall, [0, 0, 1]), [-side, 0, 0], `front of ${name}`);
      expectAt(direction(wall, [0, 1, 0]), [0, 1, 0], `top of ${name}`);
      expect(wall.getExtras(), name).toEqual({ width_m: 8.8, height_m: 4.7 });
    });
  });

  it('marks the front wall 20 cm behind the first rib and the end wall 20 cm behind the last', () => {
    expectAt(node(hall, 'Wall_Front').getTranslation(), [0, 0, -0.2], 'front wall');
    expectAt(node(hall, 'Wall_End').getTranslation(), [0, 0, -68.2], 'end wall');
    for (const name of ['Wall_Front', 'Wall_End']) {
      // Both are looked at from the side of the doors.
      expectAt(direction(node(hall, name), [0, 0, 1]), [0, 0, 1], `front of ${name}`);
      expect(node(hall, name).getExtras(), name).toEqual({ width_m: 16, height_m: 5 });
    }
  });

  it('marks where the camera stands: outside, in the doorway, and 12 m before the first and the last car', () => {
    expectAt(node(hall, 'Cam_Outside').getTranslation(), [0, 1.7, 18], 'outside');
    expectAt(node(hall, 'Cam_Doors').getTranslation(), [0, 1.9, 0], 'doors');
    expectAt(node(hall, 'Cam_Hall_Start').getTranslation(), [0, 1.9, -6], 'start');
    expectAt(node(hall, 'Cam_Hall_End').getTranslation(), [0, 1.9, -46], 'end');
  });

  it('lets a camera look along -Z of its point: into the hall, and from outside 5° upwards', () => {
    const up5 = (5 * Math.PI) / 180;

    for (const name of ['Cam_Doors', 'Cam_Hall_Start', 'Cam_Hall_End']) {
      expectAt(direction(node(hall, name), [0, 0, -1]), [0, 0, -1], name);
    }
    expectAt(
      direction(node(hall, 'Cam_Outside'), [0, 0, -1]),
      [0, Math.sin(up5), -Math.cos(up5)],
      'outside',
    );
    expectAt(direction(node(hall, 'Cam_Outside'), [1, 0, 0]), [1, 0, 0], 'outside, level');
  });

  it('stays inside the budget of section 3.6', () => {
    expect(statSync(file).size).toBeLessThanOrEqual(300_000);
    expect(countTriangles(hall)).toBeLessThanOrEqual(20_000);
    expect(drawCalls(hall)).toBeLessThanOrEqual(30);
  });

  it('brings no pictures, because the app sets every material itself', () => {
    expect(hall.getRoot().listTextures()).toEqual([]);
  });

  it('is compressed with Meshopt', () => {
    expect(
      hall
        .getRoot()
        .listExtensionsRequired()
        .map((extension) => extension.extensionName),
    ).toContain('EXT_meshopt_compression');
  });
});
