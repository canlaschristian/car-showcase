import { BoxGeometry, Group, MathUtils, Mesh, Object3D } from 'three';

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

/** Takes one named thing out of a made-up hall, as if the file had been exported without it. */
export function without(hall: Group, ...names: string[]): Group {
  for (const name of names) {
    hall.getObjectByName(name)?.removeFromParent();
  }
  return hall;
}
