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
 * A gallery of milestone 4 (docs/hall-brief.md), as the loader hands it over: parts with the materials that the
 * file brings, three lamps of two brightnesses, pools of light, plinths, a glass door, the outside with its
 * share of the light, and the points of section 3.3 of PLAN.md. The bays stand on the plinths, 12 cm high.
 */
export function madeUpGallery(): Group {
  const hall = new Group();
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
    // The loader puts the custom properties of the file here.
    mesh.userData = written;
    hall.add(mesh);
    return mesh;
  };
  const point = (name: string, at: [number, number, number], written = {}): Object3D => {
    const anchor = new Object3D();
    anchor.name = name;
    anchor.position.set(...at);
    anchor.userData = written;
    hall.add(anchor);
    return anchor;
  };

  // Walls and plinths share one material, as two parts of one colour do in the file.
  const white = look('Gallery_White', '#F2F1EE', 0.9);
  part('Hall_Shell', new BoxGeometry(16, 8, 68), white, [0, 4, -34]);
  part(
    'Hall_Ceiling',
    new BoxGeometry(16, 0, 68),
    look('Gallery_Ceiling', '#E6E5E2', 0.9),
    [0, 8, -34],
  );
  part(
    'Hall_Outside',
    new BoxGeometry(19, 9.5, 1.5),
    look('Gallery_Outside', '#F2F1EE', 0.9),
    [0, 4.75, 0.75],
    { light: 0.1 },
  );
  part(
    'Ground',
    new BoxGeometry(120, 0, 60),
    look('Gallery_Ground', '#141518', 0.95),
    [0, 0, 31.5],
    {
      light: 0.05,
    },
  );
  // The floor of the room and of the doorway.
  part(
    'Floor',
    new BoxGeometry(16, 0, 69.5),
    look('Gallery_Floor', '#BFC1C4', 0.8),
    [0, 0, -33.25],
  );
  // Three lamps of 4 by 7 m just under the ceiling, above the cars on the right. The middle one is half as bright.
  [1.4, 0.7, 1.4].forEach((brightness, index) => {
    const lamp = part(
      numbered('Light', index + 1),
      new PlaneGeometry(4, 7),
      look('Gallery_Lamp', '#FFFFFF', 1),
      [3.5, 7.99, -18 - 20 * index],
      { brightness },
    );
    // A plane faces +Z. Turned like this it faces down, and its 7 m run along the hall.
    lamp.rotation.x = Math.PI / 2;
  });
  part('Pools', new PlaneGeometry(4, 7), look('Gallery_Pools', '#FFFFFF', 1), [3.5, 0.01, -18], {
    brightness: 4,
  }).rotation.x = -Math.PI / 2;
  part('Plinths', new BoxGeometry(3.2, 0.12, 6.4), white, [3.5, 0.06, -18]);
  part(
    'Door_01',
    new BoxGeometry(1.6, 6.5, 0.04),
    // As the loader makes a material that the file says to blend: see-through, and hiding nothing behind it.
    look('Gallery_Glass', '#DDE6E8', 0.05, { transparent: true, opacity: 0.2, depthWrite: false }),
    [0, 3.25, 0.75],
  );
  for (let bay = 1; bay <= 5; bay++) {
    const side = bay % 2 ? 1 : -1;
    const z = -18 - 10 * (bay - 1);
    point(numbered('Bay', bay), [side * 3.5, 0.12, z]);
    point(numbered('Wall_Bay', bay), [side * 7.65, 0, z], { width_m: 8.8, height_m: 4.7 });
  }
  // Farther out than in the hall of milestone 3, so that the whole front is in the picture.
  point('Cam_Outside', [0, 1.7, 24]).rotation.x = MathUtils.degToRad(5);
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
