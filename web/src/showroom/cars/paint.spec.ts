import {
  BoxGeometry,
  Color,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Texture,
  Vector2,
} from 'three';
import { madeUpCar } from '../stage/made-up-car.testing';
import { usePaint } from './paint';

type Part = Mesh<BoxGeometry, MeshStandardMaterial>;

describe('usePaint', () => {
  it('dresses every part in Body_Paint in a paint with a clear coat on top, as real car paint has', () => {
    const car = madeUpCar();

    usePaint(car);

    const body = car.getObjectByName('Body') as Part;
    const mirror = car.getObjectByName('Mirror_L') as Part;
    expect(body.material).toBeInstanceOf(MeshPhysicalMaterial);
    expect(body.material.name).toBe('Body_Paint');
    expect(mirror.material).toBe(body.material);
    const paint = body.material as MeshPhysicalMaterial;
    expect(paint.clearcoat).toBe(1);
    expect(paint.clearcoatRoughness).toBe(0.03);
  });

  it('keeps the colour and the roughness of the file, until an option sets them', () => {
    const car = madeUpCar();
    const old = (car.getObjectByName('Body') as Part).material;
    old.color.set('#B5121B');
    old.roughness = 0.35;

    usePaint(car);

    const paint = (car.getObjectByName('Body') as Part).material;
    expect(paint.color.getHexString()).toBe('b5121b');
    expect(paint.color).not.toBe(old.color);
    expect(paint.roughness).toBe(0.35);
  });

  it('starts as solid paint without metal, as the default finish has it, whatever the file says', () => {
    const car = madeUpCar();
    // A glTF file that gives a material no metal value means all metal: a white car would look like chrome.
    (car.getObjectByName('Body') as Part).material.metalness = 1;

    usePaint(car);

    expect((car.getObjectByName('Body') as Part).material.metalness).toBe(0);
  });

  it('keeps the pictures of the file: the bumps of the surface and the shade in its creases', () => {
    const car = madeUpCar();
    const old = (car.getObjectByName('Body') as Part).material;
    old.normalMap = new Texture();
    old.normalScale = new Vector2(1, -1);
    old.aoMap = new Texture();
    old.aoMapIntensity = 0.8;

    usePaint(car);

    const paint = (car.getObjectByName('Body') as Part).material;
    expect(paint.map).toBe(old.map);
    expect(paint.normalMap).toBe(old.normalMap);
    expect(paint.normalScale.toArray()).toEqual([1, -1]);
    expect(paint.aoMap).toBe(old.aoMap);
    expect(paint.aoMapIntensity).toBe(0.8);
  });

  it('gives each copy of the material its own paint, so that parts with colours of their own keep them', () => {
    const car = madeUpCar();
    const body = car.getObjectByName('Body') as Part;
    const copy = body.material.clone();
    copy.vertexColors = true;
    (car.getObjectByName('Mirror_L') as Part).material = copy;

    usePaint(car);

    const mirror = car.getObjectByName('Mirror_L') as Part;
    expect(mirror.material).toBeInstanceOf(MeshPhysicalMaterial);
    expect(mirror.material).not.toBe(body.material);
    expect(mirror.material.vertexColors).toBe(true);
    expect(body.material.vertexColors).toBe(false);
  });

  it('gives back the material it replaces, but not its pictures, which the paint wears now', () => {
    const car = madeUpCar();
    const old = (car.getObjectByName('Body') as Part).material;
    const freed: string[] = [];
    old.addEventListener('dispose', () => freed.push('material'));
    old.map?.addEventListener('dispose', () => freed.push('picture'));

    usePaint(car);

    expect(freed).toEqual(['material']);
  });

  it('leaves every other material as it is', () => {
    const car = madeUpCar();
    const tyre = car.getObjectByName('Tyre_FL') as Part;
    const rubber = tyre.material;
    rubber.color = new Color('#111111');

    usePaint(car);

    expect(tyre.material).toBe(rubber);
    expect(rubber).not.toBeInstanceOf(MeshPhysicalMaterial);
  });
});
