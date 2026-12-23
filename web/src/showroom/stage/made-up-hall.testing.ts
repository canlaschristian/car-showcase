import {
  BackSide,
  BoxGeometry,
  BufferGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  MeshStandardMaterialParameters,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  Texture,
} from 'three';

const numbered = (name: string, number: number) => `${name}_${String(number).padStart(2, '0')}`;

/**
 * A hall with the names and the places of the real one (section 3.3 of PLAN.md and docs/hall-brief.md), built from
 * boxes, as the loader hands it over after reading hall.glb: a group with meshes and with named points. Its scene
 * names its picture of light, the number its light is divided by (bake.py), the same of the light walls' light,
 * and how far the camera opens up outside and inside (hall.json). Each light wall's point says which layer of that
 * picture holds its light. bake.py scaled the light of each group of parts by its own number, which the
 * part carries: the hall's walls and floor, the roof, the front and the street, and the far ground. Its walls,
 * ceiling, front, ground, the workshops across the street and the far ground
 * and floor have the coordinates of that picture, "uv1", and photos of their own: bricks and the joints of the
 * floor. Its steel, its lamps' shades and the four leaves of its glass gate have neither, and three lamps of two
 * brightnesses hang above the cars on the right. Over the gate is the point of its sign.
 */
export function madeUpHall(): Group {
  const hall = new Group();
  // The loader puts the custom properties of the file's scene here.
  hall.userData = {
    light_map: 'light.webp',
    light_scale: 2.5,
    walls_map: 'walls.webp',
    wall_light_scale: 0.4,
    exposure: { inside: 2, outside: 8, from_y_m: -6, to_y_m: 0 },
  };
  const look = (
    name: string,
    colour: string,
    roughness: number,
    more: MeshStandardMaterialParameters = {},
  ) => new MeshStandardMaterial({ name, color: colour, roughness, metalness: 0, ...more });
  const part = (
    name: string,
    shape: BufferGeometry,
    material: Material,
    at: [number, number, number],
    written: Record<string, unknown> = {},
  ): Mesh => {
    const mesh = new Mesh(shape, material);
    mesh.name = name;
    mesh.position.set(...at);
    mesh.userData = written;
    hall.add(mesh);
    return mesh;
  };
  /** A shape with the coordinates of the picture of light, as bake.py lays them out. */
  const baked = (shape: BufferGeometry) =>
    shape.setAttribute('uv1', shape.getAttribute('uv').clone());
  const point = (name: string, at: [number, number, number], written = {}): Object3D => {
    const anchor = new Object3D();
    anchor.name = name;
    anchor.position.set(...at);
    anchor.userData = written;
    hall.add(anchor);
    return anchor;
  };

  const bricks = new Texture();
  bricks.name = 'Bricks';
  // Walls and front share one material, as two parts of one brick do in the file.
  const brick = look('Hall_Brick', '#FFFFFF', 0.9, { map: bricks });
  // Walls of brick with sills of stone. The loader hands over a part with two materials as a group of two
  // meshes, which take the part's name with _1 and _2.
  const walls = new Group();
  walls.name = 'Hall_Shell';
  walls.position.set(0, 4.5, -34);
  // The loader puts the custom properties of a part of several materials on the group.
  walls.userData = { light_scale: 2.5 };
  hall.add(walls);
  const wall = new Mesh(baked(new BoxGeometry(16, 9, 68)), brick);
  wall.name = 'Hall_Shell_1';
  const sill = new Mesh(baked(new BoxGeometry(0.3, 0.1, 2)), look('Hall_Sill', '#8A857C', 0.8));
  sill.name = 'Hall_Shell_2';
  // Under a window on the right, 1.4 m above the floor.
  sill.position.set(7.85, -3.1, 16);
  walls.add(wall, sill);
  part(
    'Hall_Ceiling',
    baked(new BoxGeometry(16, 0, 68)),
    look('Hall_Ceiling', '#4B3727', 0.8),
    [0, 9, -34],
    { light_scale: 0.5 },
  );
  part('Hall_Outside', baked(new BoxGeometry(17.5, 11, 0.6)), brick, [0, 5.5, 0.3], {
    light_scale: 0.4,
  });
  const asphalt = new Texture();
  asphalt.name = 'Asphalt';
  part(
    'Ground',
    baked(new BoxGeometry(120, 0, 60)),
    look('Hall_Ground', '#FFFFFF', 0.9, { map: asphalt }),
    [0, 0, 30.6],
    { light_scale: 0.4 },
  );
  part(
    'Neighbours',
    baked(new BoxGeometry(60, 12, 10)),
    look('Hall_Neighbours', '#9A8F84', 0.9),
    [0, 6, 66],
    { light_scale: 0.4 },
  );
  part(
    'Ground_Far',
    baked(new BoxGeometry(400, 0, 300)),
    look('Hall_Ground_Far', '#2B2B2B', 1),
    [0, -0.1, 210],
    { light_scale: 0.05 },
  );
  const concrete = new Texture();
  concrete.name = 'Concrete';
  const joints = new Texture();
  joints.name = 'Joints';
  // The loader reads the joints as the floor's occlusion, on the third coordinates.
  joints.channel = 2;
  // The floor of the room and of the doorway, which reaches 0.6 m out of the hall.
  part(
    'Floor',
    baked(new BoxGeometry(16, 0, 68.6)),
    look('Hall_Floor', '#FFFFFF', 0.9, { map: concrete, aoMap: joints }),
    [0, 0, -33.7],
    { light_scale: 2.5 },
  );
  // As hall.py writes it for the steel: how much of the light around reaches each corner. Here as much as
  // between the flanges of a beam.
  const steelwork = new BoxGeometry(0.3, 8, 0.3);
  steelwork.setAttribute(
    '_occlusion',
    new Float32BufferAttribute(new Array(steelwork.getAttribute('position').count).fill(0.6), 1),
  );
  part('Hall_Steelwork', steelwork, look('Hall_Steel', '#1E1F21', 0.5), [7.7, 4, -3]);
  part(
    'Hall_Lamps',
    new BoxGeometry(0.6, 0.3, 0.6),
    look('Hall_Shade', '#24382E', 0.35),
    [3.5, 6.75, -18],
  );
  [2.5, 1.25, 2.5].forEach((brightness, index) => {
    const lamp = part(
      numbered('Light', index + 1),
      new PlaneGeometry(0.5, 0.5),
      look('Hall_Lamp', '#FFFFFF', 1),
      [3.5, 6.65, -18 - 10 * index],
      { brightness },
    );
    // A plane faces +Z. Turned like this it faces down.
    lamp.rotation.x = Math.PI / 2;
  });
  // As the loader makes a material that the file says to blend: see-through, and hiding nothing behind it.
  const glass = look('Hall_Glass', '#C9D3D6', 0.05, {
    transparent: true,
    opacity: 0.12,
    depthWrite: false,
  });
  [-3, -1, 1, 3].forEach((x, leaf) =>
    part(numbered('Door', leaf + 1), new BoxGeometry(2, 4.8, 0.06), glass, [x, 2.4, 0.3]),
  );
  point('Sign_Front', [0, 9.65, 0.6], { width_m: 7, height_m: 1 });
  for (let bay = 1; bay <= 5; bay++) {
    const side = bay % 2 ? 1 : -1;
    const z = -18 - 10 * (bay - 1);
    point(numbered('Bay', bay), [side * 3.5, 0, z]);
    // Turned as hall.glb turns it, so that a plane on it faces the middle of the hall.
    point(numbered('Wall_Bay', bay), [side * 7.65, 0, z], {
      width_m: 8.8,
      height_m: 4.7,
      // As bake.py lays them: walls 1 and 4 share a layer, and 2 and 5, and 3 has one alone.
      walls_layer: [0, 1, 2, 0, 1][bay - 1],
    }).rotation.y = (-side * Math.PI) / 2;
  }
  // 24 m before the doors and looking up 6°, so that the whole front is in the picture.
  point('Cam_Outside', [0, 1.7, 24]).rotation.x = MathUtils.degToRad(6);
  point('Cam_Doors', [0, 1.9, 0]);
  point('Cam_Hall_Start', [0, 1.9, -6]);
  point('Cam_Hall_End', [0, 1.9, -46]);
  // As hall.py writes them: where the pictures of the hall and of the street are made, each in its box.
  point('Probe_Hall', [0, 2, -34], { box_min: [-8, 0, -68], box_max: [8, 9, 0] });
  point('Probe_Outside', [0, 2.5, 6], { box_min: [-11, 0, 0.6], box_max: [11, 12, 17] });
  return hall;
}

/**
 * The hall under its sky, with a tree on the street, as hall.py makes them: shapes that glow by themselves, and
 * leaves that are cut out of a picture.
 */
export function withSky(hall: Group): Group {
  const sky = new Mesh(
    new SphereGeometry(130, 8, 4),
    new MeshBasicMaterial({ name: 'Hall_Sky', color: '#1B2A4A', side: BackSide }),
  );
  sky.name = 'Sky';
  sky.position.set(0, 0, -11);
  const trees = new Mesh(
    new PlaneGeometry(4, 8),
    new MeshBasicMaterial({ name: 'Hall_Trees', alphaTest: 0.5, side: DoubleSide }),
  );
  trees.name = 'Trees';
  trees.position.set(14, 4, -2);
  hall.add(sky, trees);
  return hall;
}

/** Takes one named thing out of a made-up hall, as if the file had been exported without it. */
/**
 * The hall with its first two lamps as the two spotlights of the first bay, as hall.py writes them: lenses 12 cm
 * wide of 3000 W that shine down in a cone of 40°, in a light a little warmer than white.
 */
export function withSpotlights(hall: Group): Group {
  for (const name of ['Light_01', 'Light_02']) {
    Object.assign((hall.getObjectByName(name) as Mesh).userData, {
      kind: 'key',
      bay: 1,
      watts: 3000,
      size_m: 0.12,
      axis: [0, -1, 0],
      shape: 'lens',
      cone_deg: 40,
      blend: 0.5,
      colour: [1, 0.9, 0.8],
    });
  }
  return hall;
}

/**
 * The hall with the two spotlights of the first bay and its third lamp as the pendant over that bay, as hall.py
 * writes it: an opal disc 45 cm wide of 112.5 W that faces down, in a warm light.
 */
export function withBayLamps(hall: Group): Group {
  const pendant = withSpotlights(hall).getObjectByName('Light_03') as Mesh;
  pendant.position.set(0, 6.63, -18);
  Object.assign(pendant.userData, {
    kind: 'pendant',
    bay: 1,
    watts: 112.5,
    size_m: 0.45,
    axis: [0, -1, 0],
    shape: 'diffuser',
    colour: [1.2, 1, 0.7],
  });
  return hall;
}

export function without(hall: Group, ...names: string[]): Group {
  for (const name of names) {
    hall.getObjectByName(name)?.removeFromParent();
  }
  return hall;
}
