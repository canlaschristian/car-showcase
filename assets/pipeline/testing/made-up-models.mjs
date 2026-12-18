import { Document, Logger } from '@gltf-transform/core';
import { KHRMaterialsTransmission } from '@gltf-transform/extensions';
import sharp from 'sharp';

/**
 * A ball as triangles, squashed along its axes if asked. Tests use balls because a model needs many triangles
 * before the pipeline has anything to remove.
 */
function ball(doc, name, radius, segments, rings, squash = [1, 1, 1]) {
  const positions = [];
  const normals = [];
  const uvs = [];
  const indices = [];
  for (let ring = 0; ring <= rings; ring++) {
    const phi = (ring / rings) * Math.PI;
    for (let segment = 0; segment <= segments; segment++) {
      const theta = (segment / segments) * 2 * Math.PI;
      const normal = [
        Math.sin(phi) * Math.cos(theta),
        Math.cos(phi),
        Math.sin(phi) * Math.sin(theta),
      ];
      positions.push(...normal.map((value, axis) => value * radius * squash[axis]));
      normals.push(...normal);
      uvs.push(segment / segments, ring / rings);
    }
  }
  for (let ring = 0; ring < rings; ring++) {
    for (let segment = 0; segment < segments; segment++) {
      const a = ring * (segments + 1) + segment;
      const b = a + segments + 1;
      // At the two poles one of the triangles would have no area.
      if (ring > 0) indices.push(a, b, a + 1);
      if (ring < rings - 1) indices.push(b, b + 1, a + 1);
    }
  }
  const buffer = doc.getRoot().listBuffers()[0];
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  return doc.createMesh(name).addPrimitive(
    doc
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
      .setAttribute('TEXCOORD_0', accessor('VEC2', new Float32Array(uvs)))
      .setIndices(accessor('SCALAR', new Uint32Array(indices))),
  );
}

const paint = (mesh, material) => {
  mesh.listPrimitives().forEach((primitive) => primitive.setMaterial(material));
  return mesh;
};

/**
 * A car of balls with the names that section 3.3 of PLAN.md asks of a real one, and with the traps that real
 * downloads hold: objects inside other objects, turned wheels, copies that share one mesh, two materials with
 * the same values, a picture that is too large, and glass that refracts. About 60,500 triangles.
 */
export async function madeUpCar() {
  const doc = quietDocument();
  doc.createBuffer();
  const scene = doc.createScene('Scene');
  const material = (name, colour, roughness = 0.5) =>
    doc
      .createMaterial(name)
      .setBaseColorFactor([...colour, 1])
      .setRoughnessFactor(roughness);
  const object = (name, parent, at, mesh) => {
    const node = doc.createNode(name).setTranslation(at);
    if (mesh) node.setMesh(mesh);
    parent.addChild(node);
    return node;
  };

  const bodyPaint = material('Body_Paint', [0.7, 0.07, 0.1], 0.3);
  const glass = material('Glass', [0.1, 0.1, 0.1], 0.05).setExtension(
    'KHR_materials_transmission',
    doc.createExtension(KHRMaterialsTransmission).createTransmission().setTransmissionFactor(1),
  );
  const rimMetal = material('Rim_Metal', [0.8, 0.8, 0.8], 0.2).setMetallicFactor(1);
  // The same values under two names. A caliper must still not take the colour of the trim.
  const trimDark = material('Trim_Dark', [0.02, 0.02, 0.02], 0.9);
  const caliperPaint = material('Caliper_Paint', [0.02, 0.02, 0.02], 0.9);
  const interior = material('Interior', [0.2, 0.15, 0.1], 0.8);
  const headlight = material('Headlight_Glow', [1, 1, 1]).setEmissiveFactor([1, 1, 1]);
  const taillight = material('Taillight_Glow', [1, 0, 0]).setEmissiveFactor([1, 0, 0]);
  // With noise, because the pipeline turns a picture of one colour into a plain value.
  const tyrePicture = await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 3,
      background: { r: 30, g: 30, b: 30 },
      noise: { type: 'gaussian', mean: 40, sigma: 20 },
    },
  })
    .png()
    .toBuffer();
  const tyreRubber = material('Tyre_Rubber', [1, 1, 1], 0.9).setBaseColorTexture(
    doc.createTexture('tyre').setMimeType('image/png').setImage(tyrePicture),
  );

  // The body sits in an object of its own that is not at the origin, as in many downloads.
  const chassis = object('Chassis', scene, [0, 0.35, 0]);
  object(
    'Body_Shell',
    chassis,
    [0, 0.3, 0],
    paint(ball(doc, 'body', 1, 160, 80, [0.9, 0.55, 2.1]), bodyPaint),
  );
  object(
    'Windows',
    chassis,
    [0, 0.65, -0.2],
    paint(ball(doc, 'windows', 0.6, 64, 32, [1.2, 0.6, 1.5]), glass),
  );
  object(
    'Bumper_Front',
    chassis,
    [0, 0.1, 2],
    paint(ball(doc, 'bumper', 0.3, 32, 16, [2.5, 0.5, 0.5]), trimDark),
  );
  const mirror = paint(ball(doc, 'mirror', 0.08, 16, 8), bodyPaint);
  object('Mirror_L', chassis, [0.95, 0.6, 0.6], mirror);
  object('Mirror_R', chassis, [-0.95, 0.6, 0.6], mirror);
  object(
    'Interior_Seats',
    chassis,
    [0, 0.4, -0.2],
    paint(ball(doc, 'seats', 0.4, 48, 24), interior),
  );
  const wing = object(
    'Part_Rear_Wing',
    chassis,
    [0, 0.95, -1.9],
    paint(ball(doc, 'wing', 0.5, 32, 16, [1.6, 0.06, 0.3]), bodyPaint),
  );
  object(
    'Wing_Stand',
    wing,
    [0, -0.15, 0],
    paint(ball(doc, 'stand', 0.1, 16, 8, [0.3, 1.5, 0.3]), trimDark),
  );

  const rim = paint(ball(doc, 'rim', 0.22, 48, 24, [0.5, 1, 1]), rimMetal);
  const tyre = paint(ball(doc, 'tyre', 0.33, 64, 32, [0.35, 1, 1]), tyreRubber);
  for (const [corner, x, z] of [
    ['FL', 0.8, 1.3],
    ['FR', -0.8, 1.3],
    ['RL', 0.8, -1.3],
    ['RR', -0.8, -1.3],
  ]) {
    const wheel = object(`Wheel_${corner}`, scene, [x, 0.33, z]);
    // The wheels of the right side are the left ones, turned round.
    if (x < 0) wheel.setRotation([0, 1, 0, 0]);
    object(`Rim_${corner}`, wheel, [0.02, 0, 0], rim);
    object(`Tyre_${corner}`, wheel, [0, 0, 0], tyre);
    object(
      `Caliper_${corner}`,
      scene,
      [x * 0.9, 0.33, z + 0.15],
      paint(ball(doc, `caliper ${corner}`, 0.06, 16, 8), caliperPaint),
    );
  }
  for (const [side, x] of [
    ['L', 0.6],
    ['R', -0.6],
  ]) {
    object(
      `Headlight_${side}`,
      scene,
      [x, 0.75, 2],
      paint(ball(doc, `headlight ${side}`, 0.1, 16, 8), headlight),
    );
    object(
      `Taillight_${side}`,
      scene,
      [x, 0.8, -2],
      paint(ball(doc, `taillight ${side}`, 0.1, 16, 8), taillight),
    );
  }
  return doc;
}

/** A hall with one of everything that the app looks for by name (section 3.3 of PLAN.md). */
export function madeUpHall() {
  const doc = quietDocument();
  doc.createBuffer();
  const scene = doc.createScene('Scene');
  const grey = doc.createMaterial('Hall').setBaseColorFactor([0.4, 0.4, 0.4, 1]);
  const place = (name, at) => {
    const node = doc.createNode(name).setTranslation(at);
    scene.addChild(node);
    return node;
  };

  place('Hall_Shell', [0, 4, -34]).setMesh(
    paint(ball(doc, 'shell', 8, 64, 32, [1, 0.5, 4.25]), grey),
  );
  place('Strip_01', [0, 6, 0]).setMesh(paint(ball(doc, 'strip 1', 0.1, 16, 8, [80, 1, 1]), grey));
  place('Strip_02', [0, 6, -4]).setMesh(paint(ball(doc, 'strip 2', 0.1, 16, 8, [80, 1, 1]), grey));
  place('Bay_01', [3.5, 0, -18]);
  place('Wall_Bay_01', [7.65, 0, -18]).setExtras({ width_m: 8.8, height_m: 4.7 });
  place('Cam_Doors', [0, 1.9, 0]).setRotation([0, 1, 0, 0]);
  return doc;
}

/** The steps report every removed part. A test wants to hear only of problems. */
function quietDocument() {
  return new Document().setLogger(new Logger(Logger.Verbosity.WARN));
}

const meshNodes = (doc) =>
  doc
    .getRoot()
    .listNodes()
    .filter((node) => node.getMesh());

export const names = (doc) =>
  doc
    .getRoot()
    .listNodes()
    .map((node) => node.getName())
    .filter(Boolean)
    .sort();

export const node = (doc, name) =>
  doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name);

export const materialNames = (doc) => {
  const used = meshNodes(doc).flatMap((n) =>
    n
      .getMesh()
      .listPrimitives()
      .map((p) => p.getMaterial()?.getName()),
  );
  return [...new Set(used)].sort();
};

/** The materials of all pieces of mesh in an object and in the objects inside it. One piece is one draw call. */
export function piecesIn(object) {
  const here =
    object
      .getMesh()
      ?.listPrimitives()
      .map((piece) => piece.getMaterial()?.getName()) ?? [];
  return [...here, ...object.listChildren().flatMap(piecesIn)].sort();
}

/** One draw call for every piece of a mesh that has a material of its own. */
export const drawCalls = (doc) =>
  meshNodes(doc).reduce((sum, n) => sum + n.getMesh().listPrimitives().length, 0);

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

/** The largest distance in metres by which a side of a material's box has moved. */
export function largestMove(before, after) {
  let largest = 0;
  for (const [name, box] of after) {
    const old = before.get(name);
    for (const side of ['min', 'max']) {
      box[side].forEach(
        (value, axis) => (largest = Math.max(largest, Math.abs(value - old[side][axis]))),
      );
    }
  }
  return largest;
}
