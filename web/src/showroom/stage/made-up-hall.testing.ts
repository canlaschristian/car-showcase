import {
  BoxGeometry,
  BufferGeometry,
  Group,
  Material,
  MathUtils,
  Mesh,
  MeshStandardMaterial,
  MeshStandardMaterialParameters,
  Object3D,
  PlaneGeometry,
  Texture,
} from 'three';

const numbered = (name: string, number: number) => `${name}_${String(number).padStart(2, '0')}`;

/**
 * A hall with the names and the places of the real one (section 3.3 of PLAN.md), built from boxes. It is what
 * the loader hands over after reading hall.glb: a group with meshes and with named points.
 */
export function madeUpHall(): Group {
  const hall = new Group();
  const part = (
    name: string,
    size: [number, number, number],
    at: [number, number, number],
  ): Mesh => {
    const mesh = new Mesh(new BoxGeometry(...size));
    mesh.name = name;
    mesh.position.set(...at);
    hall.add(mesh);
    return mesh;
  };
  const point = (name: string, at: [number, number, number], written = {}): Object3D => {
    const anchor = new Object3D();
    anchor.name = name;
    anchor.position.set(...at);
    // The loader puts the custom properties of the file here.
    anchor.userData = written;
    hall.add(anchor);
    return anchor;
  };

  part('Hall_Shell', [16, 8.6, 68.2], [0, 4.3, -34.1]);
  part('Hall_Ribs', [16, 8.6, 68.2], [0, 4.3, -34]);
  part('Gable_Front', [16, 3.6, 0.01], [0, 6.8, -0.2]);
  part('Gable_End', [16, 3.6, 0.01], [0, 6.8, -68.2]);
  for (let rib = 1; rib <= 18; rib++) {
    part(numbered('Strip', rib), [15.5, 0.07, 0.07], [0, 5, -4 * (rib - 1)]);
  }
  for (let panel = 1; panel <= 6; panel++) {
    const side = panel % 2 ? 1 : -1;
    part(numbered('Softbox', panel), [1.5, 0.1, 2.6], [side * 2.6, 5.2, -12 - 10 * (panel - 1)]);
  }
  for (let bay = 1; bay <= 5; bay++) {
    const side = bay % 2 ? 1 : -1;
    const z = -18 - 10 * (bay - 1);
    point(numbered('Bay', bay), [side * 3.5, 0, z]);
    point(numbered('Wall_Bay', bay), [side * 7.65, 0, z], { width_m: 8.8, height_m: 4.7 });
  }
  point('Wall_Front', [0, 0, -0.2], { width_m: 16, height_m: 5 });
  point('Wall_End', [0, 0, -68.2], { width_m: 16, height_m: 5 });
  // Looking up 5°, as hall.py turns it.
  point('Cam_Outside', [0, 1.7, 18]).rotation.x = MathUtils.degToRad(5);
  point('Cam_Doors', [0, 1.9, 0]);
  point('Cam_Hall_Start', [0, 1.9, -6]);
  point('Cam_Hall_End', [0, 1.9, -46]);
  return hall;
}

/**
 * A factory of milestone 4 whose light Blender baked (docs/hall-brief.md and bake.py), as the loader hands it over.
 * Its scene names its picture of light and the number its light is divided by. Its walls, ceiling, front, ground
 * and floor have the coordinates of that picture, "uv1", and photos of their own: bricks and the joints of the
 * floor. Its steel, its lamps' shades and its glass door have neither, and three lamps of two brightnesses hang
 * above the cars on the right.
 */
export function madeUpBakedHall(): Group {
  const hall = new Group();
  // The loader puts the custom properties of the file's scene here.
  hall.userData = { light_map: 'light.webp', light_scale: 2.5 };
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
  );
  part('Hall_Outside', baked(new BoxGeometry(17.5, 11, 0.6)), brick, [0, 5.5, 0.3]);
  const asphalt = new Texture();
  asphalt.name = 'Asphalt';
  part(
    'Ground',
    baked(new BoxGeometry(120, 0, 60)),
    look('Hall_Ground', '#FFFFFF', 0.9, { map: asphalt }),
    [0, 0, 30.6],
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
  );
  part(
    'Hall_Steelwork',
    new BoxGeometry(0.3, 8, 0.3),
    look('Hall_Steel', '#1E1F21', 0.5),
    [7.7, 4, -3],
  );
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
  part(
    'Door_01',
    new BoxGeometry(2.4, 4.6, 0.04),
    // As the loader makes a material that the file says to blend: see-through, and hiding nothing behind it.
    look('Hall_Glass', '#C9D3D6', 0.05, { transparent: true, opacity: 0.12, depthWrite: false }),
    [-2.4, 2.3, 0.3],
  );
  for (let bay = 1; bay <= 5; bay++) {
    const side = bay % 2 ? 1 : -1;
    const z = -18 - 10 * (bay - 1);
    point(numbered('Bay', bay), [side * 3.5, 0, z]);
    point(numbered('Wall_Bay', bay), [side * 7.65, 0, z], { width_m: 8.8, height_m: 4.7 });
  }
  // Farther out than in the hall of milestone 3, so that the whole front is in the picture.
  point('Cam_Outside', [0, 1.7, 24]).rotation.x = MathUtils.degToRad(6);
  point('Cam_Doors', [0, 1.9, 0]);
  point('Cam_Hall_Start', [0, 1.9, -6]);
  point('Cam_Hall_End', [0, 1.9, -46]);
  return hall;
}

/** Takes one named thing out of a made-up hall, as if the file had been exported without it. */
export function without(hall: Group, ...names: string[]): Group {
  for (const name of names) {
    hall.getObjectByName(name)?.removeFromParent();
  }
  return hall;
}
