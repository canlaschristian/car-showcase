// The halls to try in milestone 4, as build-designs.mjs makes them from the design files in
// assets/blender/halls/: factories whose light Blender baked (docs/hall-brief.md). Each must hold what the engine
// looks for in such a hall (section 3.3 of PLAN.md), bring its picture of light and its photos, take its colours
// from its design file and stay inside the budget of section 3.6, as the brief proposes to correct it. Git ignores
// these files, so on GitHub there are none, and this file checks nothing there.
import { Accessor, getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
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

/** The parts whose light bake.py bakes. Steel, shades, glass, doors, lamps and the crane are lit on the website. */
const BAKED = ['Floor', 'Ground', 'Ground_Far', 'Hall_Ceiling', 'Hall_Outside', 'Hall_Shell'];

/** How many pixels bake.py repeats the edge of each piece of the picture of light outward. */
const EDGE = Number(
  /^EDGE = (\d+)/m.exec(readFileSync(new URL('../blender/bake.py', import.meta.url), 'utf8'))[1],
);

/** The triangles of a part in its picture of light, in pixels of a picture `size` pixels wide. */
const lightTriangles = (part, size) =>
  part
    .getMesh()
    .listPrimitives()
    .flatMap((primitive) => {
      const coordinates = primitive.getAttribute('TEXCOORD_1');
      const indices = primitive.getIndices();
      const corner = (index) =>
        coordinates.getElement(indices.getScalar(index), []).map((value) => value * size);
      return Array.from({ length: indices.getCount() / 3 }, (_, k) =>
        [0, 1, 2].map((j) => corner(3 * k + j)),
      );
    });

/** Which side of the line from a to b the point p lies on: left above zero, right below. */
const sideOf = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const edgesOf = (triangle) => [0, 1, 2].map((k) => [triangle[k], triangle[(k + 1) % 3]]);
const covers = (triangle, p) => {
  const sides = edgesOf(triangle).map(([a, b]) => sideOf(a, b, p));
  return sides.every((side) => side >= 0) || sides.every((side) => side <= 0);
};
const crosses = ([a, b], [c, d]) =>
  sideOf(a, b, c) * sideOf(a, b, d) < 0 && sideOf(c, d, a) * sideOf(c, d, b) < 0;
const toSegment = (p, [a, b]) => {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
  const share = Math.max(
    0,
    Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)),
  );
  return Math.hypot(p[0] - a[0] - share * dx, p[1] - a[1] - share * dy);
};
/** The distance between two triangles: none when they overlap. */
const between = (one, other) => {
  if (one.some((p) => covers(other, p)) || other.some((p) => covers(one, p))) return 0;
  if (edgesOf(one).some((edge) => edgesOf(other).some((next) => crosses(edge, next)))) return 0;
  return Math.min(
    ...one.flatMap((p) => edgesOf(other).map((edge) => toSegment(p, edge))),
    ...other.flatMap((p) => edgesOf(one).map((edge) => toSegment(p, edge))),
  );
};
/** The distance between the boxes around two triangles, which is never more than between the triangles. */
const boxesApart = (one, other) => {
  const gap = (axis) =>
    Math.max(
      0,
      Math.min(...other.map((p) => p[axis])) - Math.max(...one.map((p) => p[axis])),
      Math.min(...one.map((p) => p[axis])) - Math.max(...other.map((p) => p[axis])),
    );
  return Math.hypot(gap(0), gap(1));
};

/** The smallest and the largest of all numbers of an attribute. */
const rangeOf = (attribute) => {
  const element = [];
  let smallest = Infinity;
  let largest = -Infinity;
  for (let index = 0; index < attribute.getCount(); index++) {
    attribute.getElement(index, element);
    smallest = Math.min(smallest, ...element);
    largest = Math.max(largest, ...element);
  }
  return [smallest, largest];
};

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
  const primitivesOf = (part) => node(hall, part).getMesh().listPrimitives();
  const material = (named) =>
    hall
      .getRoot()
      .listMaterials()
      .find((found) => found.getName() === named);
  /** The custom properties of the file's scene, which bake.py wrote. */
  const baked = () => hall.getRoot().listScenes()[0].getExtras();

  beforeAll(async () => {
    hall = await io.read(file);
  });

  it('has every part that the engine looks for in a factory, each once, and none of the hall after the video', () => {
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

  it('is 16 m wide inside, reaches 68 m from the doors to the end wall, and has a ceiling of at least 6.5 m', () => {
    // The floor lies between the walls. The walls themselves reach into the openings of their windows.
    const floor = getBounds(node(hall, 'Floor'));

    expect(floor.min[0]).toBeCloseTo(-8, 2);
    expect(floor.max[0]).toBeCloseTo(8, 2);
    expect(getBounds(node(hall, 'Hall_Shell')).min[2]).toBeCloseTo(-68, 2);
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

  it('takes the colours of its ceiling, steel and sills from its design file, and shows photos on the rest', () => {
    for (const [named, colour] of [
      ['Hall_Ceiling', design.ceiling.colour],
      ['Hall_Steel', design.steel.colour],
      ['Hall_Sill', design.sills.colour],
    ]) {
      material(named)
        .getBaseColorFactor()
        .slice(0, 3)
        .forEach((value, channel) =>
          expect(value, `${named}, channel ${channel}`).toBeCloseTo(linear(colour)[channel], 3),
        );
    }
    for (const named of ['Hall_Brick', 'Hall_Floor', 'Hall_Ground']) {
      expect(material(named).getBaseColorTexture(), named).not.toBeNull();
    }
  });

  it('names its picture of light, which lies next to it: a WebP of 2048 by 2048 pixels', async () => {
    const { light_map: picture, light_scale: scale } = baked();
    // Read whole, because sharp keeps a file open that it reads itself.
    const light = readFileSync(new URL(`${name}/${picture}`, halls));
    const { format, width, height } = await sharp(light).metadata();

    expect(picture).toBe('light.webp');
    expect(scale).toBeGreaterThan(0);
    expect([format, width, height]).toEqual(['webp', 2048, 2048]);
  });

  it('lays the light of its walls, front, ceiling, floor and ground into that picture, and of nothing else', () => {
    // The engine shows every part with these coordinates in its baked light, so no other part may have them.
    const withLight = hall
      .getRoot()
      .listNodes()
      .filter((found) =>
        found
          .getMesh()
          ?.listPrimitives()
          .some((primitive) => primitive.getAttribute('TEXCOORD_1')),
      )
      .map((found) => found.getName())
      .sort();

    expect(withLight).toEqual(BAKED);
    for (const part of BAKED) {
      for (const primitive of primitivesOf(part)) {
        const coordinates = primitive.getAttribute('TEXCOORD_1');
        expect(coordinates, part).not.toBeNull();
        const [smallest, largest] = rangeOf(coordinates);
        expect(smallest, part).toBeGreaterThanOrEqual(0);
        expect(largest, part).toBeLessThanOrEqual(1);
      }
    }
  });

  it('keeps the pieces of different parts farther apart in that picture than bake.py repeats their edges', async () => {
    // Blender bakes one part after the other. Around each piece of a part it repeats the piece's edge, over
    // whatever lies there, also over the light of a part baked before. That drew dark lines across the floor.
    // The repeated edge grows by a pixel to the side, down and along the diagonal at once, so it reaches farthest
    // along a diagonal: the square root of 2 times as far.
    const light = readFileSync(new URL(`${name}/${baked().light_map}`, halls));
    const { width } = await sharp(light).metadata();
    const pieces = BAKED.map((part) => ({
      part,
      triangles: lightTriangles(node(hall, part), width),
    }));
    let closest = { distance: Infinity, parts: [] };

    pieces.forEach((one, index) => {
      for (const other of pieces.slice(index + 1)) {
        for (const a of one.triangles) {
          for (const b of other.triangles) {
            if (boxesApart(a, b) < closest.distance) {
              const distance = between(a, b);
              if (distance < closest.distance)
                closest = { distance, parts: [one.part, other.part] };
            }
          }
        }
      }
    });
    expect(closest.distance, closest.parts.join(' and ')).toBeGreaterThan(Math.SQRT2 * (EDGE + 1));
  });

  it('shows the joints of its floor, on the third coordinates of the floor', () => {
    const [floor] = primitivesOf('Floor');
    const look = floor.getMaterial();

    expect(look.getOcclusionTexture()).not.toBeNull();
    expect(look.getOcclusionTextureInfo().getTexCoord()).toBe(2);
    expect(floor.getAttribute('TEXCOORD_2')).not.toBeNull();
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

  it('marks five bays on the floor, right and left in turn, where a car stands with its nose to the doors', () => {
    numbered('Bay', 5).forEach((bay, index) => {
      expectAt(node(hall, bay).getTranslation(), [bays[index].x, 0, bays[index].z], bay);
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

  it('shows a night sky on which no light falls, when its design gives the colours of one', () => {
    if (typeof design.sky === 'string') return; // a sky of one colour only lights the hall while it is baked
    expect(names(hall)).toContain('Sky');
    const sky = node(hall, 'Sky');
    const [primitive] = sky.getMesh().listPrimitives();
    // The corners of the dome in metres: the compression keeps them small and puts their scale on the part.
    const position = primitive.getAttribute('POSITION');
    const matrix = sky.getWorldMatrix();
    const corners = [];
    for (let index = 0; index < position.getCount(); index++) {
      const [x, y, z] = position.getElement(index, []);
      corners.push(
        [0, 1, 2].map(
          (k) => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k],
        ),
      );
    }

    expect(primitive.getMaterial().getExtension('KHR_materials_unlit')).not.toBeNull();
    // Its colours lie on its corners, not in a picture, and with more than 8 bits: a dark sky in steps of 8 bits
    // of light shows bands.
    const colours = primitive.getAttribute('COLOR_0');
    expect(primitive.getMaterial().getBaseColorTexture()).toBeNull();
    expect(colours).not.toBeNull();
    expect(colours.getComponentType()).not.toBe(Accessor.ComponentType.UNSIGNED_BYTE);
    // The camera of the website sees 200 m far. From every place of the camera the whole dome lies nearer.
    for (const point of ['Cam_Outside', 'Cam_Doors', 'Cam_Hall_Start', 'Cam_Hall_End']) {
      const eye = node(hall, point).getWorldTranslation();
      const farthest = Math.max(
        ...corners.map((corner) => Math.hypot(...corner.map((value, k) => value - eye[k]))),
      );
      expect(farthest, point).toBeLessThan(200);
    }
    // Its foot lies below the ground, and further out than every corner of the ground, so that no gap shows
    // between them. Between two of its corners the foot runs straight, a little nearer to the middle.
    const lowest = Math.min(...corners.map((corner) => corner[1]));
    // Each corner once: the file holds a corner again for every face that meets there.
    const foot = [
      ...new Map(
        corners
          .filter((corner) => corner[1] < lowest + 0.01)
          .map((corner) => [corner.map((value) => value.toFixed(2)).join(' '), corner]),
      ).values(),
    ];
    const middle = [0, 2].map(
      (k) => foot.reduce((sum, corner) => sum + corner[k], 0) / foot.length,
    );
    const reach =
      Math.min(...foot.map((corner) => Math.hypot(corner[0] - middle[0], corner[2] - middle[1]))) *
      Math.cos(Math.PI / foot.length);
    const { min, max } = getBounds(node(hall, 'Ground_Far'));
    expect(lowest).toBeLessThan(-1);
    // At each corner, the colour that its design gives for its height above the horizon, seen from the middle.
    const stops = design.sky.colours.map(([elevation, colour]) => [elevation, linear(colour)]);
    corners.forEach((corner, index) => {
      const flat = Math.hypot(corner[0] - middle[0], corner[2] - middle[1]);
      const elevation = (Math.atan2(corner[1], flat) * 180) / Math.PI;
      const above = stops.findIndex(([at]) => at >= elevation);
      const [low, high] = above <= 0 ? [stops[0], stops[0]] : [stops[above - 1], stops[above]];
      const share = high[0] === low[0] ? 0 : (elevation - low[0]) / (high[0] - low[0]);
      const shown = colours.getElement(index, []);
      for (let channel = 0; channel < 3; channel++) {
        const wanted = low[1][channel] + (high[1][channel] - low[1][channel]) * share;
        expect(shown[channel], `corner ${index} at ${elevation.toFixed(1)}°`).toBeCloseTo(
          wanted,
          3,
        );
      }
    });
    for (const x of [min[0], max[0]]) {
      for (const z of [min[2], max[2]]) {
        expect(Math.hypot(x - middle[0], z - middle[1]), `ground at ${x}, ${z}`).toBeLessThan(
          reach,
        );
      }
    }
  });

  it('lets you see into the hall through the glass of its doors', () => {
    for (const door of names(hall).filter((found) => /^Door_\d+$/.test(found))) {
      const glass = primitivesOf(door)
        .map((primitive) => primitive.getMaterial())
        .filter((look) => look.getAlphaMode() === 'BLEND');

      expect(glass.length, door).toBeGreaterThan(0);
      for (const pane of glass) expect(pane.getBaseColorFactor()[3], door).toBeLessThan(0.5);
    }
  });

  it('keeps the photo of a surface as small as its design file asks', () => {
    for (const [surface, named] of [
      ['walls', 'Hall_Brick'],
      ['floor', 'Hall_Floor'],
      ['ground', 'Hall_Ground'],
    ]) {
      const asked = design[surface].picture_px;
      if (asked) {
        expect(Math.max(...material(named).getBaseColorTexture().getSize()), named).toBe(asked);
      }
    }
  });

  it('brings its photos as WebP of at most 1024 pixels, and is compressed with Meshopt', () => {
    for (const picture of hall.getRoot().listTextures()) {
      expect(picture.getMimeType(), picture.getName()).toBe('image/webp');
      expect(Math.max(...picture.getSize()), picture.getName()).toBeLessThanOrEqual(1024);
    }
    expect(
      hall
        .getRoot()
        .listExtensionsRequired()
        .map((extension) => extension.extensionName),
    ).toContain('EXT_meshopt_compression');
  });

  it('stays inside the budget of section 3.6, as docs/hall-brief.md proposes to correct it', () => {
    const light = fileURLToPath(new URL(`${name}/${baked().light_map}`, halls));

    expect(countTriangles(hall)).toBeLessThanOrEqual(20_000);
    // The engine draws all lamps as one mesh, so together they cost one draw call.
    expect(drawCalls(hall) - lamps().length + 1).toBeLessThanOrEqual(30);
    // Both files of the hall, until the measured size of the chosen hall sets the line.
    expect(statSync(file).size + statSync(light).size).toBeLessThanOrEqual(1_500_000);
  });
});
