import { BoxGeometry, Color, Mesh, MeshStandardMaterial } from 'three';
import { PartIndex } from '../cars/part-index';
import { OptionEffect } from '../contract';
import { madeUpCar } from '../stage/made-up-car.testing';
import { ColorHandler } from './color-handler';
import { atOnce, Glides } from './glides';
import { handlerFor } from './handlers';

type Part = Mesh<BoxGeometry, MeshStandardMaterial>;

/** One row of OptionEffects, as the seed data has it. */
const effect = (targetName: string, color: string, targetKind = 'material'): OptionEffect => ({
  targetKind: targetKind as OptionEffect['targetKind'],
  targetName,
  action: 'color',
  property: null,
  color,
  number: null,
  assetPath: null,
});

describe('ColorHandler', () => {
  const handler = new ColorHandler();

  it('gives a material the colour of the option, as the hex code means it on a screen', () => {
    const car = madeUpCar();

    handler.apply(effect('Body_Paint', '#F2F1EC'), new PartIndex(car), atOnce);

    expect((car.getObjectByName('Body') as Part).material.color.getHexString()).toBe('f2f1ec');
  });

  it('gives every copy of the material that colour', () => {
    const car = madeUpCar();
    const copy = (car.getObjectByName('Body') as Part).material.clone();
    (car.getObjectByName('Mirror_L') as Part).material = copy;

    handler.apply(effect('Body_Paint', '#0B4F8A'), new PartIndex(car), atOnce);

    expect(copy.color.getHexString()).toBe('0b4f8a');
  });

  it('leaves the other materials as they are', () => {
    const car = madeUpCar();
    const rubber = (car.getObjectByName('Tyre_FL') as Part).material;
    const before = rubber.color.getHex();

    handler.apply(effect('Body_Paint', '#0B4F8A'), new PartIndex(car), atOnce);

    expect(rubber.color.getHex()).toBe(before);
  });

  it('lets the colour glide there when the visitor chooses it', () => {
    const car = madeUpCar();
    const paint = (car.getObjectByName('Body') as Part).material;
    paint.color.set('#B5121B');
    const glides = new Glides();

    handler.apply(effect('Body_Paint', '#F2F1EC'), new PartIndex(car), glides);

    expect(paint.color.getHexString()).toBe('b5121b');
    glides.advance(600);
    expect(paint.color.getHexString()).toBe('f2f1ec');
  });

  it('does nothing for a material that the car does not have', () => {
    const car = madeUpCar();

    expect(() =>
      handler.apply(effect('Caliper_Paint', '#C8102E'), new PartIndex(car), atOnce),
    ).not.toThrow();
  });

  it('gives the light wall behind the car the colour of the option', () => {
    const wall = new Color('#D8232D');

    handler.apply(
      effect('Light_Wall', '#F0B400', 'wall'),
      { materials: () => [], wallColor: wall },
      atOnce,
    );

    expect(wall.getHexString()).toBe('f0b400');
  });

  it('lets the wall glide with the paint', () => {
    const wall = new Color('#D8232D');
    const glides = new Glides();

    handler.apply(
      effect('Light_Wall', '#1E78D2', 'wall'),
      { materials: () => [], wallColor: wall },
      glides,
    );

    glides.advance(300);
    expect(wall.getHexString()).not.toBe('d8232d');
    glides.advance(300);
    expect(wall.getHexString()).toBe('1e78d2');
  });

  it('gives the accent light around the car the colour of the option, and lets it glide there', () => {
    const accent = new Color('#FFFFFF');
    const glides = new Glides();

    handler.apply(
      effect('Accent_Glow', '#FFB066', 'light'),
      { materials: () => [], accentColor: accent },
      glides,
    );

    glides.advance(300);
    expect(accent.getHexString()).not.toBe('ffffff');
    glides.advance(300);
    expect(accent.getHexString()).toBe('ffb066');
  });

  it('leaves the accent light to the engine, which makes it: a model of the car has none', () => {
    const car = madeUpCar();
    const paint = (car.getObjectByName('Body') as Part).material;
    paint.color.set('#B5121B');

    handler.apply(effect('Accent_Glow', '#6FB7FF', 'light'), new PartIndex(car), atOnce);

    expect(paint.color.getHexString()).toBe('b5121b');
  });

  it('changes only the wall for the wall, and only the material for a material', () => {
    const car = madeUpCar();
    const paint = (car.getObjectByName('Body') as Part).material;
    paint.color.set('#B5121B');
    const wall = new Color('#D8232D');
    const parts = new PartIndex(car);
    const targets = { materials: (name: string) => parts.materials(name), wallColor: wall };

    handler.apply(effect('Light_Wall', '#1E78D2', 'wall'), targets, atOnce);
    expect([paint.color.getHexString(), wall.getHexString()]).toEqual(['b5121b', '1e78d2']);

    handler.apply(effect('Body_Paint', '#0B4F8A'), targets, atOnce);
    expect([paint.color.getHexString(), wall.getHexString()]).toEqual(['0b4f8a', '1e78d2']);
  });
});

describe('handlerFor', () => {
  it('hands colours to the colour handler', () => {
    expect(handlerFor('color')).toBeInstanceOf(ColorHandler);
  });

  it('has no handler yet for the five other actions, which follow in milestone 7', () => {
    const others = ['texture', 'visibility', 'intensity', 'model-swap', 'number'] as const;

    expect(others.map((action) => handlerFor(action))).toEqual([
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
