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
