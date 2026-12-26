import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildLevel, countTriangles, LEVELS } from './car-steps.mjs';
import {
  boxesByMaterial,
  drawCalls,
  largestMove,
  madeUpCar,
  madeUpFender,
  madeUpLid,
  materialNames,
  names,
  node,
  piecesIn,
  shareOfPointsLeft,
  shareTurnedAway,
  trianglesOf,
} from './testing/made-up-models.mjs';
import { paintSpots } from './paint-spots.mjs';

const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
const scene = (doc) => doc.getRoot().listScenes()[0];
const round = (numbers) => numbers.map((number) => Math.round(number * 1000) / 1000);
/** Read from the picture itself, and not from what the file says about it. */
const sizeOf = async (picture) => {
  const { format, width, height } = await sharp(picture.getImage()).metadata();
  return { format, width, height };
};

describe('the made-up car itself', () => {
  it('has more triangles than the far level allows, so that there is something to remove', async () => {
    expect(countTriangles(await madeUpCar())).toBe(60_544);
  });
});

describe.each(['hero', 'lite'])('the level "%s"', (level) => {
  let source;
  let built;

  beforeAll(async () => {
    source = await madeUpCar();
    built = await buildLevel(await madeUpCar(), LEVELS[level], sharp);
  });

  it('keeps each wheel as an object of its own at the middle of its hub', () => {
    for (const wheel of wheels) {
      expect(node(built, wheel), wheel).toBeDefined();
      expect(round(node(built, wheel).getWorldTranslation()), wheel).toEqual(
        round(node(source, wheel).getWorldTranslation()),
      );
    }
  });

  it('leaves a wheel without a mesh and without a scale, so that the app can turn and swap it', () => {
    for (const wheel of wheels) {
      expect(node(built, wheel).getMesh(), wheel).toBeNull();
      expect(round(node(built, wheel).getWorldScale()), wheel).toEqual([1, 1, 1]);
    }
  });

  it('holds rim and tyre in their wheel, as one piece each', () => {
    for (const wheel of wheels) {
      expect(piecesIn(node(built, wheel)), wheel).toEqual(['Rim_Metal', 'Tyre_Rubber']);
    }
  });

  it('keeps a part that an option can hide at its place, with what belongs to it', () => {
    const wing = node(built, 'Part_Rear_Wing');

    expect(round(wing.getWorldTranslation())).toEqual([0, 1.3, -1.9]);
    expect(piecesIn(wing)).toEqual(['Body_Paint', 'Trim_Dark']);
  });

  it('puts everything else into one object, with one piece for each material', () => {
    expect(
      scene(built)
        .listChildren()
        .map((child) => child.getName())
        .sort(),
    ).toEqual(['Body', 'Part_Rear_Wing', ...wheels]);
    expect(piecesIn(node(built, 'Body'))).toEqual([
      'Body_Paint',
      'Caliper_Paint',
      'Glass',
      'Headlight_Glow',
      'Interior',
      'Taillight_Glow',
      'Trim_Dark',
    ]);
  });

  it('needs 17 draw calls instead of 24', () => {
    expect(drawCalls(source)).toBe(24);
    expect(drawCalls(built)).toBe(17);
  });

  it('keeps two materials apart that only happen to have the same values', () => {
    expect(materialNames(built)).toEqual(materialNames(source));
  });

  it('moves no part by more than 2 cm', () => {
    expect(largestMove(boxesByMaterial(source), boxesByMaterial(built))).toBeLessThan(0.02);
  });

  it('removes no triangle from a car that is below the limit of the level', () => {
    expect(countTriangles(built)).toBe(60_544);
  });

  it('makes the glass see-through in the cheap way, because refracting glass costs 2.5 times the frame', () => {
    const glass = built
      .getRoot()
      .listMaterials()
      .find((material) => material.getName() === 'Glass');

    expect(glass.getAlphaMode()).toBe('BLEND');
    expect(glass.getBaseColorFactor()[3]).toBeCloseTo(0.35);
    expect(
      built
        .getRoot()
        .listExtensionsUsed()
        .map((extension) => extension.extensionName),
    ).not.toContain('KHR_materials_transmission');
  });

  it('stores pictures as WebP, not larger than the level allows', async () => {
    const [picture, ...more] = built.getRoot().listTextures();
    const side = Math.min(512, LEVELS[level].texture);

    expect(more).toEqual([]);
    expect(picture.getMimeType()).toBe('image/webp');
    expect(await sizeOf(picture)).toEqual({ format: 'webp', width: side, height: side });
  });

  it('asks the app to unpack the meshes with Meshopt', () => {
    expect(
      built
        .getRoot()
        .listExtensionsRequired()
        .map((extension) => extension.extensionName),
    ).toContain('EXT_meshopt_compression');
  });
});

describe.each(['hero', 'lite'])('removing triangles on the level "%s"', (level) => {
  // A quarter of the made-up lid's triangles, so that the level has to remove most of them.
  const fewer = { ...LEVELS[level], triangles: 6_000 };
  let source;
  let built;

  beforeAll(async () => {
    source = madeUpLid();
    built = await buildLevel(madeUpLid(), fewer, sharp);
  });

  it('keeps the turn of the light in the fold of the paint, instead of spreading it over the lid as streaks', () => {
    // Along the edge, the triangles of lid and fold have a corner 45° off their face: 2 % of the area. By position
    // alone, the steps stretched the lid's triangles from the edge far into the lid, and that became 3.5 %.
    const before = shareTurnedAway(source, 'Body_Paint', 30);
    expect(before).toBeCloseTo(0.0196, 3);

    expect(shareTurnedAway(built, 'Body_Paint', 30)).toBeLessThan(1.25 * before);
  });

  it('takes as many triangles from a wheel as by position alone, which leaves room in the budget', async () => {
    const byPosition = await buildLevel(madeUpLid(), { ...fewer, normals: undefined }, sharp);

    expect(trianglesOf(built, 'Rim_Metal')).toBeLessThan(trianglesOf(source, 'Rim_Metal'));
    expect(trianglesOf(built, 'Rim_Metal')).toBe(trianglesOf(byPosition, 'Rim_Metal'));
  });
});

describe('a guard that lies on the paint, 1.3 mm above it', () => {
  // Few triangles, so that the steps use what they may: "lite" may move a surface by 8 mm. The paint then showed
  // through on 5 cm² of the guard, and on 105 cm² of the Porsche's.
  const fewer = { ...LEVELS.lite, triangles: 2_000 };
  let built;

  beforeAll(async () => {
    built = await buildLevel(madeUpFender(), fewer, sharp);
  });

  it('still covers the paint on the level "lite"', () => {
    expect(paintSpots(madeUpFender(), built).left).toBe(0);
  });

  it('stays as it is, also as the lens of a lamp over a second layer of the same material', async () => {
    const lamp = () => madeUpFender('Lamp_Lens', 'Lamp_Lens');
    const lens = await buildLevel(lamp(), fewer, sharp);

    expect(shareOfPointsLeft(node(madeUpFender(), 'Guard'), built)).toBe(1);
    expect(shareOfPointsLeft(node(lamp(), 'Guard'), lens)).toBe(1);
  });

  it('does not keep more triangles than the level aims at', () => {
    expect(countTriangles(built)).toBeLessThanOrEqual(2_000);
  });

  it('keeps no triangle more where nothing lies so closely on the paint', async () => {
    const lid = await buildLevel(madeUpLid(), { ...fewer, triangles: 6_000 }, sharp);
    const without = await buildLevel(
      madeUpLid(),
      { ...fewer, triangles: 6_000, skin: undefined },
      sharp,
    );

    expect(trianglesOf(lid, 'Body_Paint')).toBe(trianglesOf(without, 'Body_Paint'));
  });
});

describe('the level "far"', () => {
  let built;

  beforeAll(async () => {
    built = await buildLevel(await madeUpCar(), LEVELS.far, sharp);
  });

  it('is one object without separate wheels or parts', () => {
    expect(names(built)).toEqual(['Body']);
    expect(scene(built).listChildren()).toHaveLength(1);
  });

  it('leaves out what is inside the car', () => {
    expect(materialNames(built)).toEqual([
      'Body_Paint',
      'Caliper_Paint',
      'Glass',
      'Headlight_Glow',
      'Rim_Metal',
      'Taillight_Glow',
      'Trim_Dark',
      'Tyre_Rubber',
    ]);
  });

  it('leaves out the glass over the lamps, which would hide them, because all glass is opaque here', async () => {
    const car = await madeUpCar();
    const glass = node(car, 'Windows');
    const over = car.createNode('LampGlass_Front').setMesh(glass.getMesh().clone());
    scene(car).addChild(over);

    expect(countTriangles(await buildLevel(car, LEVELS.far, sharp))).toBe(countTriangles(built));
  });

  it('needs one draw call for each material', () => {
    expect(drawCalls(built)).toBe(8);
  });

  it('has glass that nobody can look through, because there is nothing behind it', () => {
    const glass = built
      .getRoot()
      .listMaterials()
      .find((material) => material.getName() === 'Glass');

    expect(glass.getAlphaMode()).toBe('OPAQUE');
    expect(glass.getBaseColorFactor()[3]).toBe(1);
  });

  it('removes triangles down to the limit of the level', async () => {
    const triangles = countTriangles(built);

    // 58,336 are left without the seats. The aim is 30,000, and the budget in docs/performance.md allows 32,000.
    expect(triangles).toBeLessThanOrEqual(32_000);
    expect(triangles).toBeGreaterThan(25_000);
  });

  it('still stands where the car stands', async () => {
    const source = boxesByMaterial(await madeUpCar());
    source.delete('Interior');

    expect(largestMove(source, boxesByMaterial(built))).toBeLessThan(0.05);
  });

  it('comes down to its aim, although small parts keep more than their share', async () => {
    // Asked to keep a tenth, the lamps and the glass stop where their surface would move more than the level
    // allows. The share alone left 6,788 triangles of an aim of 6,000, and the BMW's spokes 33,541 of 30,000.
    const fewer = await buildLevel(await madeUpCar(), { ...LEVELS.far, triangles: 6_000 }, sharp);

    expect(countTriangles(fewer)).toBeLessThanOrEqual(6_000);
    expect(countTriangles(fewer)).toBeGreaterThan(5_500);
  });

  it('makes its picture small', async () => {
    expect(await sizeOf(built.getRoot().listTextures()[0])).toEqual({
      format: 'webp',
      width: 128,
      height: 128,
    });
  });
});
