import { Document, Logger } from '@gltf-transform/core';
import { KHRMaterialsTransmission } from '@gltf-transform/extensions';
import sharp from 'sharp';

// The check of the finished models measures them, and the tests measure the same way.
export { boxesByMaterial, drawCalls, largestMove, materialNames } from '../check-models.mjs';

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

/**
 * A few parts with the names and the pictures of the Khronos Car Concept, which stands in for a real car in
 * milestone 3. One object holds all others, as in the download, and it is turned so that Z points up.
 */
export async function madeUpConceptCar() {
  const doc = quietDocument();
  doc.createBuffer();
  const picture = async (shade) =>
    doc
      .createTexture()
      .setMimeType('image/png')
      .setImage(
        await sharp({
          create: {
            width: 64,
            height: 64,
            channels: 3,
            background: { r: shade, g: shade, b: shade },
            noise: { type: 'gaussian', mean: shade, sigma: 20 },
          },
        })
          .png()
          .toBuffer(),
      );
  // The three pictures with logos have no names in the download. Only their use tells them apart.
  const logos = await picture(200);
  const tyreSide = await picture(60);
  // The lettering of the tyre side, logos included, is raised a second time in its bump picture.
  const tyreBumps = await picture(30);
  const occlusion = (await picture(120)).setName('occlusion');
  const dashLights = (await picture(90)).setName('dash');

  const black = [0, 0, 0, 1];
  const material = (name, colour = black) => {
    const made = doc.createMaterial(name).setBaseColorFactor(colour).setOcclusionTexture(occlusion);
    return made;
  };
  const glowsWithLogos = (made) => made.setEmissiveFactor([1, 1, 1]).setEmissiveTexture(logos);
  const materials = {
    Mechanical: material('Mechanical', [0.05, 0.05, 0.05, 1]),
    Glass: material('Glass'),
    // The download has one material without a name. It is on gaskets, handles and wipers.
    '': glowsWithLogos(material('')),
    'Interior 1': material('Interior 1'),
    Hardware: glowsWithLogos(material('Hardware', [0.27, 0.27, 0.27, 1])),
    Dashboard: material('Dashboard').setEmissiveFactor([1, 0.26, 0]).setEmissiveTexture(dashLights),
    License: material('License', [1, 1, 1, 1]).setBaseColorTexture(logos),
    'Paint 1 Carmine': material('Paint 1 Carmine', [0.67, 0, 0, 1]),
    'Paint 2 Carmine': material('Paint 2 Carmine', [0.04, 0.04, 0.04, 1]),
    Brakelight: material('Brakelight').setEmissiveFactor([0.7, 0, 0]),
    Headlight: material('Headlight').setEmissiveFactor([0.54, 0.74, 1]),
    Mirror: glowsWithLogos(material('Mirror', [1, 1, 1, 1])),
    Brake: glowsWithLogos(material('Brake', [0.65, 0, 0, 1])),
    Tireside: material('Tireside', [1, 1, 1, 1])
      .setBaseColorTexture(tyreSide)
      .setNormalTexture(tyreBumps),
    Tiretread: material('Tiretread', [0.01, 0.01, 0.01, 1]),
    Rim2: glowsWithLogos(material('Rim2', [1, 1, 1, 1])),
    Rim1: glowsWithLogos(material('Rim1')),
  };
  const part = (name, parent, at, ...materialNames) => {
    const mesh = doc.createMesh(name);
    for (const materialName of materialNames) {
      const piece = ball(doc, name, 0.1, 8, 4).listPrimitives()[0];
      mesh.addPrimitive(piece.setMaterial(materials[materialName]));
    }
    const node = doc.createNode(name).setTranslation(at);
    if (materialNames.length > 0) node.setMesh(mesh);
    parent.addChild(node);
    return node;
  };

  const root = doc
    .createNode('BodyUnderside')
    .setMatrix([1, 0, 0, 0, 0, 0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1]);
  root.setMesh(paint(ball(doc, 'BodyUnderside', 0.5, 8, 4), materials.Mechanical));
  doc.createScene('Scene').addChild(root);
  part('BodyWindshield', root, [0, -0.5, 1], 'Glass');
  part('BodyWindshieldWipers', root, [0, -0.8, 0.9], '');
  part('BodyWindshieldWipersBase', root, [0, -0.8, 0.85], '');
  part('Engine', root, [0, 1, 0.5], 'Mechanical');
  part('InteriorCage', root, [0, 0, 0.8], '');
  const steering = part('InteriorSteeringCylinder', root, [0.4, -0.3, 0.8], '');
  part('InteriorSteeringEmblem', steering, [0, 0, 0.05], 'Hardware');
  part('InteriorSteeringDash', root, [0.4, -0.5, 0.9], 'Dashboard');
  part('InteriorRearPanels', root, [0, 1, 0.8], 'Mechanical', 'Interior 1');
  part('License Plate', root, [0, 2.2, 0.5], 'License');
  part('BodyRoofPanel', root, [0, 0, 1.3], 'Paint 2 Carmine');
  const hood = part('BodyHood', root, [0, -1.5, 0.8], 'Paint 1 Carmine');
  part('BodyHoodInterior01', hood, [0, 0, -0.1], '');
  part('BodyHeadlights', hood, [0, -0.6, 0], 'Headlight');
  const rear = part('BodyRearPanelsColor1', root, [0, 1.8, 0.8], 'Paint 1 Carmine');
  part('BodyTaillights', rear, [0, 0.3, 0], 'Brakelight');
  part('BodyDoorLMirror', root, [1, -0.5, 1], 'Mirror');
  for (const [name, x, y] of [
    ['WheelFrontL', 0.98, -1.49],
    ['WheelFrontR', -0.98, -1.49],
    ['WheelRearL', 0.98, 1.31],
    ['WheelRearR', -0.98, 1.31],
  ]) {
    const wheel = part(name, root, [x, y, 0.38]);
    part(`${name}Rim`, wheel, [0, 0, 0], 'Rim2', 'Rim1');
    part(`${name}BrakePad`, wheel, [0, 0.1, 0], 'Brake');
    // The tyres have no name in the download.
    part('', wheel, [0, 0, 0], 'Tireside', 'Tiretread');
  }
  part('Axles', root, [0, 0, 0.38], 'Mechanical');
  return doc;
}

/**
 * A rim as export_rim.py writes it from a car: one object "Rim" around its own centre, as wide along X as a rim
 * of 235 mm and 460 mm across, with its outer face along +X, in the material Rim_Metal with a picture. About
 * 16,100 triangles, more than a rim may keep.
 */
export async function madeUpRim() {
  const doc = quietDocument();
  doc.createBuffer();
  const scene = doc.createScene('Scene');
  const picture = await sharp({
    create: {
      width: 256,
      height: 256,
      channels: 3,
      background: { r: 180, g: 180, b: 180 },
      noise: { type: 'gaussian', mean: 120, sigma: 30 },
    },
  })
    .png()
    .toBuffer();
  const metal = doc
    .createMaterial('Rim_Metal')
    .setMetallicFactor(1)
    .setRoughnessFactor(0.3)
    .setBaseColorTexture(doc.createTexture('rim').setMimeType('image/png').setImage(picture));
  scene.addChild(
    doc.createNode('Rim').setMesh(paint(ball(doc, 'rim', 0.23, 128, 64, [0.51, 1, 1]), metal)),
  );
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
  // Seven steel frames that share one shape, as Blender exports them.
  const frame = paint(ball(doc, 'frame', 0.3, 8, 4, [26, 15, 1]), grey);
  for (let number = 1; number <= 7; number++) {
    place(`Hall_Frames_0${number}`, [0, 4.5, -(3 + 10 * (number - 1))]).setMesh(frame);
  }
  place('Bay_01', [3.5, 0, -18]);
  place('Wall_Bay_01', [7.65, 0, -18]).setExtras({ width_m: 8.8, height_m: 4.7 });
  place('Cam_Doors', [0, 1.9, 0]).setRotation([0, 1, 0, 0]);
  return doc;
}

/**
 * A hall whose light Blender has baked (bake.py): its shell has a photo of bricks, too large for the website, and
 * a second set of coordinates, "Light", that says where each point lies in the picture of the light. The scene
 * names that picture and the number its light is divided by, and the same of the picture of the light walls' light.
 */
export async function madeUpBakedHall() {
  const doc = madeUpHall();
  doc.getRoot().listScenes()[0].setExtras({
    light_map: 'light.webp',
    light_scale: 2.5,
    walls_map: 'walls.webp',
    wall_light_scale: 0.4,
  });
  const shell = doc
    .getRoot()
    .listNodes()
    .find((node) => node.getName() === 'Hall_Shell')
    .getMesh()
    .listPrimitives()[0];
  const flat = shell.getAttribute('TEXCOORD_0').getArray();
  // Between the pixels of the picture, as the coordinates of a real bake are.
  const light = flat.map((value, index) => 0.01 + value * 0.98 + (index % 7) * 1e-6);
  shell.setAttribute(
    'TEXCOORD_1',
    doc
      .createAccessor()
      .setType('VEC2')
      .setArray(new Float32Array(light))
      .setBuffer(doc.getRoot().listBuffers()[0]),
  );
  const bricks = await sharp({
    create: {
      width: 2048,
      height: 2048,
      channels: 3,
      background: { r: 120, g: 60, b: 40 },
      noise: { type: 'gaussian', mean: 90, sigma: 30 },
    },
  })
    .png()
    .toBuffer();
  shell
    .getMaterial()
    .setBaseColorTexture(
      doc.createTexture('bricks').setImage(bricks).setMimeType('image/png').setURI('bricks.png'),
    );
  return doc;
}

/** A picture of baked light, as bake.py writes it next to the export: light.png. */
export const madeUpLight = () =>
  sharp({
    create: {
      width: 256,
      height: 256,
      channels: 3,
      background: { r: 200, g: 170, b: 130 },
      noise: { type: 'gaussian', mean: 150, sigma: 10 },
    },
  })
    .png()
    .toBuffer();

/** The light of the light walls, as bake.py writes it next to the export: walls.png, grey, of three layers. */
export const madeUpWallsLight = () =>
  sharp({
    create: {
      width: 256,
      height: 768,
      channels: 3,
      background: { r: 40, g: 40, b: 40 },
      noise: { type: 'gaussian', mean: 60, sigma: 10 },
    },
  })
    .toColourspace('b-w')
    .png()
    .toBuffer();

/**
 * A lid of paint, 1 m square in steps of 1 cm, whose front edge folds straight down into its gap for 2 cm, as the
 * front lid of a car does. Lid and fold share the points along the edge, whose normals point halfway between up and
 * forward, as in the Porsche's download. A wheel, a ball, stands beside it. 20,400 triangles of lid and 3,960 of wheel.
 */
export function madeUpLid() {
  const doc = quietDocument();
  const buffer = doc.createBuffer();
  const steps = 100;
  const rows = [
    // Along the lid, then down the fold. Each row: where it lies (z, y) and the direction of its normals.
    ...Array.from({ length: steps }, (_, row) => [row / steps, 0, [0, 1, 0]]),
    [1, 0, [0, Math.SQRT1_2, Math.SQRT1_2]],
    [1, -0.01, [0, 0, 1]],
    [1, -0.02, [0, 0, 1]],
  ];
  const positions = [];
  const normals = [];
  for (const [z, y, normal] of rows) {
    for (let column = 0; column <= steps; column++) {
      positions.push(column / steps, y, z);
      normals.push(...normal);
    }
  }
  const indices = [];
  for (let row = 0; row < rows.length - 1; row++) {
    for (let column = 0; column < steps; column++) {
      const a = row * (steps + 1) + column;
      const b = a + steps + 1;
      // Seen from outside, counter-clockwise: up on the lid, forward on the fold.
      indices.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  const lid = doc.createMesh('Lid').addPrimitive(
    doc
      .createPrimitive()
      .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
      .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
      .setIndices(accessor('SCALAR', new Uint32Array(indices)))
      .setMaterial(doc.createMaterial('Body_Paint')),
  );
  const wheel = paint(ball(doc, 'Rim', 0.3, 45, 45), doc.createMaterial('Rim_Metal'));
  doc
    .createScene()
    .addChild(doc.createNode('Lid').setMesh(lid))
    .addChild(
      doc
        .createNode('Wheel_FL')
        .setTranslation([1.5, 0.3, 0.5])
        .addChild(doc.createNode('Rim').setMesh(wheel)),
    );
  return doc;
}

/**
 * The side of a car, 4 m long and 1 m high, whose paint swells by 20 cm in four waves, as over a wheel. A black
 * guard of 40 by 40 cm lies on the flank of a wave, 1.3 mm above the paint, as the stone guards of the Porsche do. The
 * points of the two do not lie above each other. 16,000 triangles of paint and 288 of guard. Other materials make it
 * something else with two layers, such as a lamp.
 */
export function madeUpFender(lower = 'Body_Paint', upper = 'Trim_Dark') {
  const doc = quietDocument();
  const buffer = doc.createBuffer();
  const accessor = (type, array) =>
    doc.createAccessor().setType(type).setArray(array).setBuffer(buffer);
  /** How far the paint swells here, and its normal. */
  const paintAt = (y, z) => {
    const swell = 0.2 * Math.sin(Math.PI * y) * Math.sin(Math.PI * z) ** 2;
    const upwards = 0.2 * Math.PI * Math.cos(Math.PI * y) * Math.sin(Math.PI * z) ** 2;
    const forwards = 0.2 * Math.PI * Math.sin(Math.PI * y) * Math.sin(2 * Math.PI * z);
    const length = Math.hypot(1, upwards, forwards);
    return { swell, normal: [1 / length, -upwards / length, -forwards / length] };
  };
  const sheet = (name, material, [y0, y1, rows], [z0, z1, columns], above) => {
    const positions = [];
    const normals = [];
    const indices = [];
    for (let row = 0; row <= rows; row++) {
      for (let column = 0; column <= columns; column++) {
        const y = y0 + ((y1 - y0) * row) / rows;
        const z = z0 + ((z1 - z0) * column) / columns;
        const { swell, normal } = paintAt(y, z);
        positions.push(swell + above * normal[0], y + above * normal[1], z + above * normal[2]);
        normals.push(...normal);
        if (row < rows && column < columns) {
          const a = row * (columns + 1) + column;
          const b = a + columns + 1;
          // Seen from the left of the car, counter-clockwise.
          indices.push(a, b, a + 1, b, b + 1, a + 1);
        }
      }
    }
    return doc.createNode(name).setMesh(
      doc.createMesh(name).addPrimitive(
        doc
          .createPrimitive()
          .setAttribute('POSITION', accessor('VEC3', new Float32Array(positions)))
          .setAttribute('NORMAL', accessor('VEC3', new Float32Array(normals)))
          .setIndices(accessor('SCALAR', new Uint32Array(indices)))
          .setMaterial(doc.createMaterial(material)),
      ),
    );
  };
  doc
    .createScene()
    .addChild(sheet('Fender', lower, [0, 1, 40], [0, 4, 200], 0))
    .addChild(sheet('Guard', upper, [0.31, 0.71, 12], [0.57, 0.97, 12], 0.0013));
  return doc;
}

/**
 * The share of a material's area in triangles with a corner whose normal points more than so many degrees away from
 * the triangle. Light follows the normals, so such a triangle shades darker or brighter than its shape: a streak.
 */
export function shareTurnedAway(doc, material, degrees) {
  let all = 0;
  let turned = 0;
  for (const object of doc.getRoot().listNodes()) {
    const matrix = object.getWorldMatrix();
    const place = ([x, y, z]) =>
      [0, 1, 2].map((k) => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z + matrix[12 + k]);
    const turn = ([x, y, z]) =>
      [0, 1, 2].map((k) => matrix[k] * x + matrix[4 + k] * y + matrix[8 + k] * z);
    for (const piece of object.getMesh()?.listPrimitives() ?? []) {
      if (piece.getMaterial()?.getName() !== material) continue;
      const position = piece.getAttribute('POSITION');
      const normal = piece.getAttribute('NORMAL');
      const indices = piece.getIndices();
      for (let i = 0; i < indices.getCount(); i += 3) {
        const corners = [0, 1, 2].map((k) => indices.getScalar(i + k));
        const [a, b, c] = corners.map((corner) => place(position.getElement(corner, [])));
        const across = cross(minus(b, a), minus(c, a));
        const area = Math.hypot(...across) / 2;
        all += area;
        const off = corners.map((corner) => angle(across, turn(normal.getElement(corner, []))));
        if (Math.max(...off) > degrees) turned += area;
      }
    }
  }
  return turned / all;
}

/** All points of an object, or of every object of a model, in metres. */
const pointsIn = (objects) =>
  objects.flatMap((object) => {
    const m = object.getWorldMatrix();
    return (object.getMesh()?.listPrimitives() ?? []).flatMap((piece) => {
      const position = piece.getAttribute('POSITION');
      return Array.from({ length: position.getCount() }, (_, i) => {
        const [x, y, z] = position.getElement(i, []);
        return [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
      });
    });
  });

/** The share of an object's points that a model still has, within half a millimetre: compression moves them a little. */
export function shareOfPointsLeft(object, doc) {
  const left = pointsIn(doc.getRoot().listNodes());
  const points = pointsIn([object]);
  const near = (point) => left.some((other) => Math.hypot(...minus(point, other)) < 0.0005);
  return points.filter(near).length / points.length;
}

const minus = (a, b) => a.map((value, k) => value - b[k]);
const cross = ([a, b, c], [d, e, f]) => [b * f - c * e, c * d - a * f, a * e - b * d];
const angle = (u, v) =>
  (Math.acos(
    Math.min(
      1,
      Math.max(
        -1,
        u.reduce((sum, value, k) => sum + value * v[k], 0) / (Math.hypot(...u) * Math.hypot(...v)),
      ),
    ),
  ) *
    180) /
  Math.PI;

/** The triangles of a material, wherever it is used. */
export const trianglesOf = (doc, material) =>
  doc
    .getRoot()
    .listMeshes()
    .flatMap((mesh) => mesh.listPrimitives())
    .filter((piece) => piece.getMaterial()?.getName() === material)
    .reduce((sum, piece) => sum + piece.getIndices().getCount() / 3, 0);

/** The steps report every removed part. A test wants to hear only of problems. */
function quietDocument() {
  return new Document().setLogger(new Logger(Logger.Verbosity.WARN));
}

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

/** The materials of all pieces of mesh in an object and in the objects inside it. One piece is one draw call. */
export function piecesIn(object) {
  const here =
    object
      .getMesh()
      ?.listPrimitives()
      .map((piece) => piece.getMaterial()?.getName()) ?? [];
  return [...here, ...object.listChildren().flatMap(piecesIn)].sort();
}
