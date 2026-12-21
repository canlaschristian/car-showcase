import { Mesh, MeshStandardMaterial, Texture } from 'three';
import { freeModel } from './free-model';
import { ALL_OF_A_CAR, madeUpCar, watchFreed } from './made-up-car.testing';

describe('freeModel', () => {
  it('gives back every shape, material and picture once, also those that parts share', () => {
    const car = madeUpCar();
    const freed = watchFreed(car);

    freeModel(car);

    expect(freed.sort()).toEqual(ALL_OF_A_CAR);
  });

  it('finds every kind of picture, not only the colour', () => {
    const car = madeUpCar();
    const tyre = (car.getObjectByName('Tyre_FL') as Mesh).material as MeshStandardMaterial;
    tyre.normalMap = new Texture();
    tyre.emissiveMap = new Texture();
    const freed: string[] = [];
    tyre.normalMap.addEventListener('dispose', () => freed.push('bumps'));
    tyre.emissiveMap.addEventListener('dispose', () => freed.push('glow'));

    freeModel(car);

    expect(freed.sort()).toEqual(['bumps', 'glow']);
  });

  it('leaves the picture of light that its materials mirror, which belongs to its bay', () => {
    const car = madeUpCar();
    const light = new Texture();
    car.traverse((part) => {
      if (part instanceof Mesh) {
        (part.material as MeshStandardMaterial).envMap = light;
      }
    });
    let freed = false;
    light.addEventListener('dispose', () => (freed = true));

    freeModel(car);

    expect(freed).toBe(false);
  });
});
