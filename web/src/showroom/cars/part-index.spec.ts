import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Object3D } from 'three';
import { madeUpCar } from '../stage/made-up-car.testing';
import { PartIndex } from './part-index';

describe('PartIndex', () => {
  it('finds a material by its name, also when several parts wear it', () => {
    const car = madeUpCar();
    const body = car.getObjectByName('Body') as Mesh;

    const parts = new PartIndex(car);

    expect(parts.materials('Body_Paint')).toEqual([body.material]);
  });

  it('finds every copy of a material: the loader makes one for parts with colours of their own', () => {
    const car = madeUpCar();
    const copy = (
      car.getObjectByName('Body') as Mesh<BoxGeometry, MeshStandardMaterial>
    ).material.clone();
    (car.getObjectByName('Mirror_L') as Mesh).material = copy;

    const found = new PartIndex(car).materials('Body_Paint');

    expect(found).toHaveLength(2);
    expect(found).toContain(copy);
  });

  it('finds an object by its name, also one that holds no shape, such as a wheel', () => {
    const car = madeUpCar();

    const parts = new PartIndex(car);

    expect(parts.objects('Wheel_FL')).toEqual([car.getObjectByName('Wheel_FL')]);
    expect(parts.objects('Tyre_FL').map((tyre) => tyre.parent?.name)).toEqual(['Wheel_FL']);
  });

  it('finds nothing for a name that the model does not have', () => {
    const parts = new PartIndex(madeUpCar());

    expect(parts.materials('Caliper_Paint')).toEqual([]);
    expect(parts.objects('Part_Rear_Wing')).toEqual([]);
  });

  it('finds every object of a name, as the file lists them, so that an option hides them all', () => {
    const car = new Group();
    const first = new Object3D();
    const second = new Object3D();
    first.name = second.name = 'Part_Spoiler';
    car.add(first, second);

    const spoilers = new PartIndex(car).objects('Part_Spoiler');

    expect(spoilers).toHaveLength(2);
    expect(spoilers[0]).toBe(first);
    expect(spoilers[1]).toBe(second);
  });

  it('says whether a target of an option is there: a material or an object', () => {
    const parts = new PartIndex(madeUpCar());

    expect(parts.has('material', 'Body_Paint')).toBe(true);
    expect(parts.has('node', 'Wheel_FL')).toBe(true);
    expect(parts.has('material', 'Wheel_FL')).toBe(false);
    expect(parts.has('node', 'Body_Paint')).toBe(false);
  });
});
