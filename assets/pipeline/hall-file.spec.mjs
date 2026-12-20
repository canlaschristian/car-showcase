// The hall of the website, as build-hall.mjs makes it from assets/blender/hall.json: a brick workshop of about
// 1930 at blue hour, whose light Blender baked (docs/hall-brief.md). It must hold what the engine looks for
// (section 3.3 of PLAN.md), bring its picture of light and its photos, take its colours from its design file and
// stay inside the budget. A released file never changes: a changed hall is a new version, and this file then checks
// that one.
import { Accessor, getBounds, NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { countTriangles } from './car-steps.mjs';
import { drawCalls, names, node } from './testing/made-up-models.mjs';
import { bays, direction, expectAt, numbered } from './testing/measures.mjs';

const folder = new URL('../../web/public/models/hall/v3/', import.meta.url);
const file = fileURLToPath(new URL('hall.glb', folder));
const design = JSON.parse(readFileSync(new URL('../blender/hall.json', import.meta.url), 'utf8'));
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

/** The parts whose light bake.py bakes. Steel, shades, glass, doors, trees and lamps are lit on the website. */
const BAKED = [
  'Floor',
  'Ground',
  'Ground_Far',
  'Hall_Ceiling',
  'Hall_Outside',
  'Hall_Shell',
  'Neighbours',
];

/** How bright a colour stored without the brightening of a screen looks (Rec. 709). */
const luminance = ([red, green, blue]) => 0.2126 * red + 0.7152 * green + 0.0722 * blue;

/**
 * The colour of a lamp's light at a colour temperature, against the white of 3500 K, with its largest part 1: the
 * values that hall.py's kelvin_colour gives, from the curve of Kang et al. (2002).
 */
const KELVIN = { 2700: [1, 0.731, 0.386], 3000: [1, 0.838, 0.596], 3500: [1, 1, 1] };

/** The corners of a part's triangles where they stand, in metres: the compression keeps them as small numbers. */
const trianglesOf = (part) => {
  const matrix = part.getWorldMatrix();
  return part
    .getMesh()
    .listPrimitives()
    .flatMap((primitive) => {
      const position = primitive.getAttribute('POSITION');
      const indices = primitive.getIndices();
      const corner = (index) => {
        const [x, y, z] = position.getElement(indices.getScalar(index), []);
        return [0, 1, 2].map(
          (k) => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k],
        );
      };
      return Array.from({ length: indices.getCount() / 3 }, (_, k) =>
        [0, 1, 2].map((j) => corner(3 * k + j)),
      );
    });
};
/**
 * The triangles of every copy of a part that the graphics card draws several times (EXT_mesh_gpu_instancing),
 * copy by copy, in metres. The compression gives each copy the scale and the middle of the shape.
 */
const copiesOf = (part) => {
  const instancing = part.getExtension('EXT_mesh_gpu_instancing');
  const [translation, scale] = ['TRANSLATION', 'SCALE'].map((name) =>
    instancing.getAttribute(name),
  );
  // A copy is moved and scaled, never turned, and the part itself stands where the hall begins.
  expect(instancing.getAttribute('ROTATION')).toBeNull();
  expect(part.getWorldMatrix()).toEqual([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
  const shape = trianglesOf(part);
  return Array.from({ length: translation.getCount() }, (_, index) => {
    const moved = translation.getElement(index, []);
    const scaled = scale ? scale.getElement(index, []) : [1, 1, 1];
    return shape.map((triangle) =>
      triangle.map((corner) => corner.map((value, k) => moved[k] + scaled[k] * value)),
    );
  });
};
const minus = (a, b) => a.map((value, k) => value - b[k]);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const length = (vector) => Math.hypot(...vector);
const areaOf = (triangles) =>
  triangles.reduce((sum, [a, b, c]) => sum + length(cross(minus(b, a), minus(c, a))) / 2, 0);

/** The mean colour of a picture of the file, without the brightening of a screen. */
const meanColour = async (texture) => {
  const { data, info } = await sharp(texture.getImage())
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const sums = [0, 0, 0];
  for (let index = 0; index < data.length; index += info.channels) {
    for (let k = 0; k < 3; k++) {
      const value = data[index + k] / 255;
      sums[k] += value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    }
  }
  return sums.map((sum) => sum / (data.length / info.channels));
};

/** How many pixels bake.py repeats the edge of each piece of the picture of light outward. */
const BAKE = readFileSync(new URL('../blender/bake.py', import.meta.url), 'utf8');
const EDGE = Number(/^EDGE = (\d+)/m.exec(BAKE)[1]);
/** How many pixels bake.py repeats around each piece of the light walls' smaller picture. */
const WALLS_EDGE = Number(/^WALLS = \{.*"edge": (\d+)/m.exec(BAKE)[1]);
/** Lux for each unit of light B that bake.py bakes: 683 lumen in a watt of white light, and E = π B. */
const LUX = 683 * Math.PI;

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

/**
 * Where a point of the floor, at x and z in metres, lies in the pictures of light: its second coordinates there,
 * from the triangle of the part that covers it.
 */
const lightCoordinatesAt = (part, [x, z]) => {
  const matrix = part.getWorldMatrix();
  for (const primitive of part.getMesh().listPrimitives()) {
    const position = primitive.getAttribute('POSITION');
    const coordinates = primitive.getAttribute('TEXCOORD_1');
    const indices = primitive.getIndices();
    for (let first = 0; first < indices.getCount(); first += 3) {
      const corners = [0, 1, 2].map((k) => indices.getScalar(first + k));
      const flat = corners.map((corner) => {
        const [a, b, c] = position.getElement(corner, []);
        return [0, 2].map(
          (k) => matrix[k] * a + matrix[4 + k] * b + matrix[8 + k] * c + matrix[12 + k],
        );
      });
      const [[x1, z1], [x2, z2], [x3, z3]] = flat;
      const area = (z2 - z3) * (x1 - x3) + (x3 - x2) * (z1 - z3);
      if (Math.abs(area) < 1e-12) continue;
      const one = ((z2 - z3) * (x - x3) + (x3 - x2) * (z - z3)) / area;
      const two = ((z3 - z1) * (x - x3) + (x1 - x3) * (z - z3)) / area;
      const weights = [one, two, 1 - one - two];
      if (weights.every((weight) => weight >= -1e-6)) {
        const uv = corners.map((corner) => coordinates.getElement(corner, []));
        return [0, 1].map((k) => weights.reduce((sum, weight, j) => sum + weight * uv[j][k], 0));
      }
    }
  }
  throw new Error(`${part.getName()} has no triangle at x ${x}, z ${z}.`);
};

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

describe('the hall', () => {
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
    const parts = [
      ...BAKED,
      'Hall_Frames',
      'Hall_Steelwork',
      'Hall_Lamps',
      'Hall_Windows',
      'Trees',
      'Sky',
      'Light_01',
    ];
    const points = ['Cam_Outside', 'Cam_Doors', 'Cam_Hall_Start', 'Cam_Hall_End'];

    for (const part of [
      ...parts,
      ...numbered('Door', 4),
      ...numbered('Bay', 5),
      ...numbered('Wall_Bay', 5),
      ...points,
      'Probe_Hall',
      'Probe_Outside',
      'Sign_Front',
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
    // The old gate of the end wall is bricked up half a brick behind the wall's face.
    expect(getBounds(node(hall, 'Hall_Shell')).min[2]).toBeCloseTo(-68 - design.end_gate.back_m, 2);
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

  it('takes the colours of its steel, paint, stone and lamps from its design file, and shows photos on the rest', () => {
    for (const [named, colour] of [
      ['Hall_Steel', design.steel.colour],
      ['Hall_Dado', design.walls.dado.colour],
      ['Hall_Stone', design.stone.colour],
      ['Hall_Housing', design.lamps.housing.colour],
      ['Hall_Enamel', design.lamps.enamel.colour],
    ]) {
      material(named)
        .getBaseColorFactor()
        .slice(0, 3)
        .forEach((value, channel) =>
          expect(value, `${named}, channel ${channel}`).toBeCloseTo(linear(colour)[channel], 3),
        );
    }
    for (const named of [
      'Hall_Brick',
      'Hall_Floor',
      'Hall_Forecourt',
      'Hall_Ground',
      'Hall_Neighbours',
      'Hall_Boards',
    ]) {
      expect(material(named).getBaseColorTexture(), named).not.toBeNull();
    }
    // The forecourt is the floor's concrete, older and darker.
    const forecourt = material('Hall_Forecourt');
    expect(forecourt.getBaseColorTexture()).toBe(material('Hall_Floor').getBaseColorTexture());
    expect(forecourt.getBaseColorFactor()[0]).toBeCloseTo(design.street.concrete_shade, 3);
  });

  it('makes each photo as bright as the albedo of its design, and the boards of the ceiling their colour', async () => {
    for (const [named, surface] of [
      ['Hall_Brick', design.walls],
      ['Hall_Floor', design.floor],
      ['Hall_Ground', design.ground],
      ['Hall_Neighbours', design.neighbours],
    ]) {
      const albedo = luminance(await meanColour(material(named).getBaseColorTexture()));
      expect(Math.abs(albedo / surface.albedo - 1), named).toBeLessThan(0.05);
    }
    const boards = await meanColour(material('Hall_Boards').getBaseColorTexture());
    boards.forEach((value, channel) =>
      expect(value, `boards, channel ${channel}`).toBeCloseTo(
        linear(design.boards.colour)[channel],
        2,
      ),
    );
  });

  it('stands its seven steel frames every 10 m, as one shape that the graphics card draws seven times', () => {
    const frames = node(hall, 'Hall_Frames');
    const copies = copiesOf(frames);
    // Where each frame stands: the middle of the plates under its feet, on the floor.
    const stands = copies.map((triangles) => {
      const feet = triangles.flat().filter(([, y]) => y < 0.01);
      const middle = (axis) =>
        (Math.min(...feet.map((p) => p[axis])) + Math.max(...feet.map((p) => p[axis]))) / 2;
      return [middle(0), Math.min(...feet.map(([, y]) => y)), middle(2)].map(
        (value) => Math.round(value * 1000) / 1000 + 0,
      );
    });

    expect(stands).toEqual(Array.from({ length: 7 }, (_, index) => [0, 0, -(3 + 10 * index)]));
    expect(names(hall).filter((found) => found.startsWith('Hall_Frames_'))).toEqual([]);
    // No column reaches into the pier behind it, whose face stands 0.115 m out of the wall at 8 m.
    const reach = Math.max(...copies.flat(2).map(([x]) => Math.abs(x)));
    expect(reach).toBeLessThanOrEqual(7.875 + 1e-3);
    // Its steel knows how much of the light around reaches each face.
    expect(frames.getMesh().listPrimitives()[0].getAttribute('_OCCLUSION')).not.toBeNull();
  });

  it('names its picture of light, which lies next to it: a WebP of 2048 by 2048 pixels', async () => {
    const { light_map: picture, light_scale: scale } = baked();
    // Read whole, because sharp keeps a file open that it reads itself.
    const light = readFileSync(new URL(picture, folder));
    const { format, width, height } = await sharp(light).metadata();

    expect(picture).toBe('light.webp');
    expect(scale).toBeGreaterThan(0);
    expect([format, width, height]).toEqual(['webp', 2048, 2048]);
  });

  it("names the picture of the light walls' light: three layers of 1024 by 1024 pixels, one below the other", async () => {
    const { walls_map: picture, wall_light_scale: scale } = baked();
    const { format, width, height } = await sharp(
      readFileSync(new URL(picture, folder)),
    ).metadata();

    expect(picture).toBe('walls.webp');
    expect(scale).toBeGreaterThan(0);
    expect([format, width, height]).toEqual(['webp', 1024, 3072]);
  });

  it('holds the light of each light wall in its layer: bright on the floor before the wall, faint in the others', async () => {
    const { data, info } = await sharp(readFileSync(new URL(baked().walls_map, folder)))
      .extractChannel(0)
      .raw()
      .toBuffer({ resolveWithObject: true });
    const floor = node(hall, 'Floor');
    /** The lux that a layer holds at a point of the floor: the picture stores the square root of the light. */
    const luxAt = ([u, v], layer) => {
      const column = Math.min(info.width - 1, Math.floor(u * info.width));
      const row = Math.floor((layer + v) * info.width);
      const stored = data[row * info.width + column] / 255;
      return stored * stored * baked().wall_light_scale * LUX;
    };

    const rows = numbered('Wall_Bay', 5).map((wall, index) => {
      const { walls_layer: layer } = node(hall, wall).getExtras();
      // 1 m before the wall, which stands 7.65 m from the middle: physics gives 815 lux there.
      const at = lightCoordinatesAt(floor, [Math.sign(bays[index].x) * 6.65, bays[index].z]);
      return { wall, layer, lux: [0, 1, 2].map((each) => Math.round(luxAt(at, each))) };
    });
    for (const { wall, layer, lux } of rows) {
      expect(lux[layer], wall).toBeGreaterThan(700);
      expect(lux[layer], wall).toBeLessThan(1000);
      // The other layers hold only the light of walls at least 17 m away and what bounces around the hall:
      // up to 32 lux in hall/v3, as against 834 to 879 from the wall itself.
      for (const other of [0, 1, 2].filter((each) => each !== layer)) {
        expect(lux[other], `${wall} in layer ${other}`).toBeLessThan(lux[layer] / 20);
      }
    }
  });

  it('scales the light of each group of baked parts by its own brightest light', () => {
    // The street at blue hour is far darker than the hall. With one scale for both, its light would keep only a
    // few of the picture's shades.
    const groups = {
      inside: ['Floor', 'Hall_Shell'],
      roof: ['Hall_Ceiling'],
      front: ['Hall_Outside', 'Ground', 'Neighbours'],
      far: ['Ground_Far'],
    };
    const scales = Object.entries(groups).map(([group, parts]) => {
      const found = parts.map((part) => node(hall, part).getExtras().light_scale);
      for (const scale of found) expect(scale, group).toBeGreaterThan(0);
      expect(new Set(found).size, group).toBe(1);
      return found[0];
    });

    expect(new Set(scales).size).toBe(4);
    expect(baked().light_scale).toBe(scales[0]);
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

  it('keeps the pieces of different parts farther apart in its pictures than bake.py repeats their edges', async () => {
    // Blender bakes one part after the other. Around each piece of a part it repeats the piece's edge, over
    // whatever lies there, also over the light of a part baked before. That drew dark lines across the floor.
    // The repeated edge grows by a pixel to the side, down and along the diagonal at once, so it reaches farthest
    // along a diagonal: the square root of 2 times as far.
    const light = readFileSync(new URL(baked().light_map, folder));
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
    // The light walls' picture lays the same pieces on fewer pixels, and repeats fewer around them.
    const walls = await sharp(readFileSync(new URL(baked().walls_map, folder))).metadata();
    expect((closest.distance * walls.width) / width, "in the walls' picture").toBeGreaterThan(
      Math.SQRT2 * (WALLS_EDGE + 1),
    );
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

    expect(lamps()).toEqual(numbered('Light', 44));
    middles.slice(1).forEach((middle, index) => expect(middle).toBeLessThanOrEqual(middles[index]));
    for (const lamp of lamps()) expect(node(hall, lamp).getExtras().brightness).toBeGreaterThan(0);
  });

  it('makes each lamp glow as its watts, colour and shape say, as physics has it', () => {
    const kelvin = {
      key: design.lamps.key.kelvin,
      pendant: design.lamps.pendant.kelvin,
      grazer: design.lamps.grazer.kelvin,
      flood: design.front.lamps.flood.kelvin,
      lantern: design.front.lamps.lantern.kelvin,
      window: design.surroundings.workshop.windows.kelvin,
    };
    for (const lamp of lamps()) {
      const {
        watts,
        colour,
        brightness,
        kind,
        shape,
        size_m: size,
        axis,
      } = node(hall, lamp).getExtras();
      const triangles = trianglesOf(node(hall, lamp));
      const area = areaOf(triangles);
      // A spot of Blender shines as much light into each direction of its beam as a bulb of its watts does into
      // every direction: watts / 4π for each steradian, which its lens spreads over its area. A diffuser, such as
      // opal glass, sends its watts into half of space, less and less towards its edge: watts / (π × area).
      const flux = brightness * area * (shape === 'lens' ? 4 * Math.PI : Math.PI);
      expect(Math.abs(flux / watts - 1), `${lamp}, ${kind}`).toBeLessThan(0.02);
      // Its colour is as bright as white light of its watts, and has the hue of its colour temperature.
      expect(luminance(colour), lamp).toBeCloseTo(1, 3);
      const largest = Math.max(...colour);
      colour.forEach((value, channel) =>
        expect(value / largest, `${lamp}, channel ${channel}`).toBeCloseTo(
          KELVIN[kelvin[kind]][channel],
          2,
        ),
      );
      // It faces where its glow faces, and is as big.
      const [a, b, c] = triangles[0];
      const normal = cross(minus(b, a), minus(c, a));
      expect(length(axis), lamp).toBeCloseTo(1, 5);
      const cosine = normal.reduce((sum, value, k) => sum + value * axis[k], 0) / length(normal);
      expect(cosine, lamp).toBeGreaterThan(Math.cos(Math.PI / 180));
      const corners = triangles.flat();
      const widest = Math.max(...corners.flatMap((p) => corners.map((q) => length(minus(p, q)))));
      const wanted = shape === 'lens' || kind === 'pendant' ? size : Math.hypot(...size);
      expect(widest, lamp).toBeCloseTo(wanted, 3);
    }
  });

  it('names the lamps of each bay, whose shadows its car casts: its two spotlights and the pendant over it', () => {
    const ofBay = (number) =>
      lamps()
        .map((lamp) => ({ lamp, extras: node(hall, lamp).getExtras() }))
        .filter(({ extras }) => extras.bay === number);

    bays.forEach(({ x, z }, index) => {
      const found = ofBay(index + 1);
      const kinds = found.map(({ extras }) => extras.kind).sort();
      expect(kinds, `bay ${index + 1}`).toEqual(['key', 'key', 'pendant']);
      for (const { lamp, extras } of found) {
        const at = node(hall, lamp).getTranslation();
        if (extras.kind === 'pendant') {
          // Over the walk, level with the car.
          expectAt([at[0], at[2]], [0, z], lamp);
        } else {
          // A spotlight aims at the car, 0.7 m above its bay.
          const towards = minus([x, 0.7, z], at);
          const cosine =
            towards.reduce((sum, value, k) => sum + value * extras.axis[k], 0) / length(towards);
          expect(cosine, lamp).toBeGreaterThan(Math.cos(Math.PI / 180));
        }
      }
    });
    // The pendant over the doorway has no bay.
    expect(
      lamps().filter((lamp) => {
        const { kind, bay } = node(hall, lamp).getExtras();
        return kind === 'pendant' && bay === undefined;
      }),
    ).toEqual(['Light_15']);
  });

  it('marks five bays on the floor, right and left in turn, where a car stands with its nose to the doors', () => {
    numbered('Bay', 5).forEach((bay, index) => {
      expectAt(node(hall, bay).getTranslation(), [bays[index].x, 0, bays[index].z], bay);
      expectAt(direction(node(hall, bay), [0, 0, 1]), [0, 0, 1], `nose at ${bay}`);
    });
  });

  it('marks the light wall of every bay: its place, its size, that it looks at its car, and the layer of its light', () => {
    numbered('Wall_Bay', 5).forEach((wall, index) => {
      const side = Math.sign(bays[index].x);

      expectAt(node(hall, wall).getTranslation(), [side * 7.65, 0, bays[index].z], wall);
      expectAt(direction(node(hall, wall), [0, 0, 1]), [-side, 0, 0], `front of ${wall}`);
      // Walls 1 and 4 share a layer of the picture of their light, and 2 and 5; 3 has one alone.
      expect(node(hall, wall).getExtras(), wall).toEqual({
        width_m: 8.8,
        height_m: 4.7,
        walls_layer: [0, 1, 2, 0, 1][index],
      });
    });
  });

  it('lets two light walls share a layer of their light only when they stand at least 30 m apart', () => {
    const walls = numbered('Wall_Bay', 5).map((wall) => ({
      layer: node(hall, wall).getExtras().walls_layer,
      z: node(hall, wall).getTranslation()[2],
    }));

    walls.forEach((one, index) => {
      for (const other of walls.slice(index + 1).filter(({ layer }) => layer === one.layer)) {
        expect(Math.abs(one.z - other.z)).toBeGreaterThanOrEqual(30);
      }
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

  it('shows a sky at blue hour on which no light falls, in the colours of its design', () => {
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
      // The far town stands in front of the dome, nearer than 120 m, in colours of its own.
      if (flat < 120) return;
      const elevation = (Math.atan2(corner[1], flat) * 180) / Math.PI;
      const above = stops.findIndex(([at]) => at >= elevation);
      const [low, high] = above <= 0 ? [stops[0], stops[0]] : [stops[above - 1], stops[above]];
      const share = high[0] === low[0] ? 0 : (elevation - low[0]) / (high[0] - low[0]);
      const shown = colours.getElement(index, []).map((value) => value * design.exposure.outside);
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

  it('shows dark trees before the sky, as physics has them, apart from each other as seen from the street', () => {
    const [primitive] = node(hall, 'Trees').getMesh().listPrimitives();
    const look = primitive.getMaterial();
    const shown = luminance(look.getBaseColorFactor()) * design.exposure.outside;
    // The sky 10° above the horizon, between the stops of its design.
    const stops = design.sky.colours;
    const above = stops.findIndex(([at]) => at >= 10);
    const [[low, lowColour], [high, highColour]] = [stops[above - 1], stops[above]];
    const sky = linear(lowColour).map(
      (value, k) => value + (linear(highColour)[k] - value) * ((10 - low) / (high - low)),
    );

    expect(look.getExtension('KHR_materials_unlit')).not.toBeNull();
    expect(look.getAlphaMode()).toBe('MASK');
    expect(shown).toBeCloseTo(design.trees.shown, 5);
    expect(shown).toBeLessThan(luminance(sky) / 2);
    const eye = node(hall, 'Cam_Outside').getTranslation();
    const bearings = design.trees.limes
      // A place of the design (x, y) lies at (x, z = -y) in the file, before a camera that looks along -z.
      .map(({ at_m: [x, y] }) => (Math.atan2(x - eye[0], eye[2] + y) * 180) / Math.PI)
      .sort((a, b) => a - b);
    bearings
      .slice(1)
      .forEach((bearing, index) =>
        expect(Math.abs(bearing - bearings[index])).toBeGreaterThanOrEqual(3),
      );
  });

  it('says how far the camera may open up outside and inside, and boxes its two pictures of the light around', () => {
    const { exposure } = baked();

    expect(exposure).toEqual(design.exposure);
    expect(exposure.to_y_m).toBe(0);
    for (const probe of ['Probe_Hall', 'Probe_Outside']) {
      const { box_min: low, box_max: high } = node(hall, probe).getExtras();
      node(hall, probe)
        .getTranslation()
        .forEach((value, k) => {
          expect(value, `${probe}, axis ${k}`).toBeGreaterThan(low[k]);
          expect(value, `${probe}, axis ${k}`).toBeLessThan(high[k]);
        });
    }
  });

  it('gives coordinates for pictures only to parts that show a picture or have baked light', () => {
    for (const found of hall.getRoot().listNodes()) {
      for (const primitive of found.getMesh()?.listPrimitives() ?? []) {
        if (primitive.getAttribute('TEXCOORD_0')) {
          const pictured = primitive.getMaterial()?.getBaseColorTexture();
          expect(pictured || primitive.getAttribute('TEXCOORD_1'), found.getName()).toBeTruthy();
        }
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
      ['neighbours', 'Hall_Neighbours'],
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

  it('stays inside its budget: 20,000 triangles as drawn, 30 draw calls, each part its share, and its bytes', () => {
    const pictures = [baked().light_map, baked().walls_map].map((name) =>
      fileURLToPath(new URL(name, folder)),
    );
    const { budget } = design;
    const stored = (found) =>
      found
        .getMesh()
        .listPrimitives()
        .reduce((sum, primitive) => sum + primitive.getIndices().getCount() / 3, 0);
    const parts = hall
      .getRoot()
      .listNodes()
      .filter((found) => found.getMesh());

    expect(countTriangles(hall)).toBeLessThanOrEqual(budget.triangles);
    // The engine draws all lamps as one mesh, so together they cost one draw call.
    expect(drawCalls(hall) - lamps().length + 1).toBeLessThanOrEqual(budget.draw_calls);
    for (const [named, limit] of Object.entries(budget.parts)) {
      expect(stored(node(hall, named)), named).toBeLessThanOrEqual(limit);
    }
    const rest = parts
      .filter((found) => !(found.getName() in budget.parts))
      .reduce((sum, found) => sum + stored(found), 0);
    expect(rest, 'the other parts').toBeLessThanOrEqual(budget.rest);
    expect(budget.bytes).toBeLessThanOrEqual(1_500_000);
    const bytes = [file, ...pictures].reduce((sum, found) => sum + statSync(found).size, 0);
    expect(bytes).toBeLessThanOrEqual(budget.bytes);
  });
});
