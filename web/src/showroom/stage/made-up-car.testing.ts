import {
  BoxGeometry,
  CylinderGeometry,
  EventDispatcher,
  Group,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Texture,
} from 'three';

/**
 * A car as the loader hands it over after reading a car file (section 3.3 of PLAN.md): a body and a mirror that
 * share their paint, which has a picture, and a wheel that holds its tyre. Its middle is at 0, its nose at +Z.
 */
export function madeUpCar(): Group {
  const car = new Group();
  const paint = new MeshStandardMaterial({ name: 'Body_Paint', map: new Texture() });
  const body = new Mesh(new BoxGeometry(1.8, 1.2, 4.4), paint);
  body.name = 'Body';
  body.position.y = 0.6;
  const mirror = new Mesh(new BoxGeometry(0.2, 0.1, 0.1), paint);
  mirror.name = 'Mirror_L';
  mirror.position.set(1, 1, 0.8);
  const wheel = new Object3D();
  wheel.name = 'Wheel_FL';
  wheel.position.set(0.8, 0.33, 1.4);
  const tyre = new Mesh(
    new CylinderGeometry(0.33, 0.33, 0.22),
    new MeshStandardMaterial({ name: 'Tyre_Rubber' }),
  );
  tyre.name = 'Tyre_FL';
  wheel.add(tyre);
  car.add(body, mirror, wheel);
  return car;
}

/**
 * The shape of a rim or a tyre around its hub: a short tube whose axis lies along X, so wide across and reaching from
 * `inner` to `outer` along X, in metres.
 */
export function wheelShape(across: number, inner: number, outer: number): CylinderGeometry {
  const shape = new CylinderGeometry(across / 2, across / 2, outer - inner, 24);
  shape.rotateZ(-Math.PI / 2);
  return shape.translate((inner + outer) / 2, 0, 0);
}

/** The hubs of the four wheels of a made-up car, in metres. L and R are as seen from the driver's seat. */
const HUBS = [
  ['FL', 0.76, 1.14],
  ['FR', -0.76, 1.14],
  ['RL', 0.76, -1.14],
  ['RR', -0.76, -1.14],
] as const;

/**
 * A car on four wheels, as the stage "wheels" of prepare_car.py leaves them and the loader hands them over: each
 * wheel stands at its hub and holds its rim and its tyre in a node that scales them, as the loader's node of a
 * compressed shape does. The rims are 460 mm across and reach from 102 mm inside to 106 mm outside: those on the
 * right are turned round. They share one material, which has a picture. Its nose is at +Z, its left at +X.
 */
export function madeUpCarOnRims(): Group {
  const car = new Group();
  const body = new Mesh(
    new BoxGeometry(1.8, 1.2, 4.4),
    new MeshStandardMaterial({ name: 'Body_Paint' }),
  );
  body.name = 'Body';
  body.position.y = 0.6;
  car.add(body);
  const metal = new MeshStandardMaterial({ name: 'Rim_Metal', map: new Texture(), metalness: 1 });
  const rubber = new MeshStandardMaterial({ name: 'Tyre_Rubber' });
  for (const [side, x, z] of HUBS) {
    const wheel = new Object3D();
    wheel.name = `Wheel_${side}`;
    wheel.position.set(x, 0.31, z);
    const scaled = new Group();
    scaled.scale.setScalar(0.5);
    const right = side.endsWith('R');
    const rim = new Mesh(
      wheelShape(0.46, right ? -0.106 : -0.102, right ? 0.102 : 0.106).scale(2, 2, 2),
      metal,
    );
    rim.name = `Rim_${side}`;
    const tyre = new Mesh(wheelShape(0.63, -0.118, 0.118).scale(2, 2, 2), rubber);
    tyre.name = `Tyre_${side}`;
    scaled.add(rim, tyre);
    wheel.add(scaled);
    car.add(wheel);
  }
  return car;
}

/**
 * A rim's file as the loader hands it over (section 3.4 of PLAN.md): the object Rim around the middle of its hub,
 * with its outer face along +X, its shape in a node that scales it. 434 mm across, from 120 mm inside to 127 mm
 * outside, so that a rim that is put on the wrong way round shows. Its material Rim_Metal has a picture.
 */
export function madeUpRim(): Group {
  const file = new Group();
  const rim = new Object3D();
  rim.name = 'Rim';
  const scaled = new Group();
  scaled.scale.setScalar(0.25);
  scaled.add(
    new Mesh(
      wheelShape(0.434, -0.12, 0.127).scale(4, 4, 4),
      new MeshStandardMaterial({ name: 'Rim_Metal', map: new Texture(), metalness: 1 }),
    ),
  );
  rim.add(scaled);
  file.add(rim);
  return file;
}

/** Everything that a made-up car gives back when it is freed, each once. */
export const ALL_OF_A_CAR = [
  'material Body_Paint',
  'material Tyre_Rubber',
  'picture of Body_Paint',
  'shape Body',
  'shape Mirror_L',
  'shape Tyre_FL',
];

/**
 * Writes down what of a model is freed: "shape Body", "material Body_Paint", "picture of Body_Paint". Something
 * that is freed twice is written down twice.
 */
export function watchFreed(model: Object3D): string[] {
  const freed: string[] = [];
  const watched = new Set<EventDispatcher<{ dispose: object }>>();
  const watch = (thing: EventDispatcher<{ dispose: object }>, words: string) => {
    if (!watched.has(thing)) {
      watched.add(thing);
      thing.addEventListener('dispose', () => freed.push(words));
    }
  };
  model.traverse((part) => {
    if (part instanceof Mesh) {
      const material = part.material as MeshStandardMaterial;
      watch(part.geometry, `shape ${part.name}`);
      watch(material, `material ${material.name}`);
      if (material.map) {
        watch(material.map, `picture of ${material.name}`);
      }
    }
  });
  return freed;
}
