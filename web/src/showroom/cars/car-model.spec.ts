import {
  BoxGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Texture,
} from 'three';
import { OptionEffect } from '../contract';
import { atOnce } from '../effects/glides';
import { CarModel } from './car-model';
import { RimSupply } from './wheel-slots';

const noRims: RimSupply = {
  fetch: () => Promise.resolve(null),
  prepare: () => Promise.resolve(),
  changed: () => undefined,
};

const effect = (change: Partial<OptionEffect>): OptionEffect => ({
  targetKind: 'material',
  targetName: 'Body_Paint',
  action: 'color',
  property: null,
  color: '#c1121f',
  number: null,
  assetPath: null,
  ...change,
});

/** A car of one mesh, whose windows and lamps are materials of their own on it. */
function madeUpCar() {
  const paint = new MeshStandardMaterial({ name: 'Body_Paint' });
  const glass = new MeshStandardMaterial({ name: 'Glass' });
  const shadow = new MeshBasicMaterial({ name: 'Undertray' });
  const trim = new Mesh(new BoxGeometry(1.8, 0.4, 4.2), [glass, shadow]);
  const body = new Mesh(new BoxGeometry(1.8, 0.9, 4.4), paint);
  const root = new Object3D();
  root.add(body, trim);
  return { root, glass, shadow, paint: () => body.material as MeshStandardMaterial };
}

describe('CarModel', () => {
  it('lights and mirrors every material that can, also where a mesh has several', () => {
    const { root, glass, shadow, paint } = madeUpCar();
    const car = new CarModel('porsche-911-turbo-1975/v2/hero.glb', root, noRims);
    const hall = new Texture();

    car.mirror(hall);
    car.light({ onCars: 0.5, onLamps: 0.125 });

    expect(
      [paint(), glass].map(({ envMap, envMapIntensity }) => [envMap, envMapIntensity]),
    ).toEqual([
      [hall, 0.5],
      [hall, 0.5],
    ]);
    expect(shadow.envMap).toBeNull();
  });

  it('says what its options look for in vain, but not of the light model, which is one shape', () => {
    const lacks: string[] = [];
    const effects = [
      effect({ targetName: 'Brake_Caliper' }),
      effect({ targetKind: 'wall', targetName: 'Light_Wall' }),
      effect({ targetKind: 'light', targetName: 'Accent_Glow', action: 'intensity', number: 1 }),
    ];

    for (const name of ['far', 'hero']) {
      const car = new CarModel(`bmw-m3-1986/v1/${name}.glb`, madeUpCar().root, noRims);
      car.dress(effects, atOnce, (target, place) => lacks.push(`${target} in ${place}`));
    }

    // The light wall and the accent light stand in the bay, so no car lacks them.
    expect(lacks).toEqual(['Brake_Caliper in bmw-m3-1986/v1/hero.glb']);
  });
});
