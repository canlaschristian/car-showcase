import sharp from 'sharp';
import { beforeAll, describe, expect, it } from 'vitest';
import { buildLevel, LEVELS } from './car-steps.mjs';
import { prepare } from './rename-stand-in.mjs';
import { madeUpConceptCar, materialNames, names, node } from './testing/made-up-models.mjs';

const material = (doc, name) =>
  doc
    .getRoot()
    .listMaterials()
    .find((made) => made.getName() === name);
const round = (numbers) => numbers.map((number) => Math.round(number * 1000) / 1000);

describe('the stand-in car', () => {
  let source;
  let car;

  beforeAll(async () => {
    source = await madeUpConceptCar();
    car = prepare(await madeUpConceptCar());
  });

  it('gets the wheel names of this project, and its wheels stay where they are', () => {
    const wheels = { FL: 'WheelFrontL', FR: 'WheelFrontR', RL: 'WheelRearL', RR: 'WheelRearR' };

    for (const [corner, oldName] of Object.entries(wheels)) {
      expect(round(node(car, `Wheel_${corner}`).getWorldTranslation()), corner).toEqual(
        round(node(source, oldName).getWorldTranslation()),
      );
    }
    expect(names(car).filter((name) => /^Wheel(_|Front.$|Rear.$)/.test(name))).toEqual([
      'Wheel_FL',
      'Wheel_FR',
      'Wheel_RL',
      'Wheel_RR',
    ]);
  });

  it('marks what is inside the car, so that the far level can leave it out', () => {
    expect(names(car).filter((name) => name.startsWith('Interior_'))).toEqual([
      'Interior_Axles',
      'Interior_Cage',
      'Interior_Engine',
      'Interior_RearPanels',
      'Interior_SteeringCylinder',
      'Interior_SteeringDash',
      'Interior_SteeringEmblem',
    ]);
  });

  it('leaves the names of the outside alone', () => {
    expect(names(car)).toEqual(expect.arrayContaining(['BodyHood', 'BodyHoodInterior01']));
    expect(names(car).filter((name) => /^(Interior[^_]|Engine|Axles)/.test(name))).toEqual([]);
  });

  it('gets the material names that the options of a car change', () => {
    expect(materialNames(car)).toEqual(
      expect.arrayContaining([
        'Body_Paint',
        'Caliper_Paint',
        'Glass',
        'Headlight_Glow',
        'Taillight_Glow',
      ]),
    );
    expect(materialNames(car)).not.toEqual(
      expect.arrayContaining(['Paint 1 Carmine', 'Brake', 'Headlight', 'Brakelight']),
    );
  });

  it('keeps the second colour of the body as it is, because only one paint can be chosen', () => {
    expect(material(car, 'Paint 2 Carmine').getBaseColorFactor()).toEqual([0.04, 0.04, 0.04, 1]);
  });

  it('has no picture with a logo any more, and keeps the other pictures', () => {
    expect(source.getRoot().listTextures()).toHaveLength(5);
    expect(
      car
        .getRoot()
        .listTextures()
        .map((texture) => texture.getName())
        .sort(),
    ).toEqual(['dash', 'occlusion']);
  });

  it('switches off the glow of the six materials that showed the logos, or they would shine white', () => {
    for (const name of ['', 'Hardware', 'Mirror', 'Caliper_Paint', 'Rim2', 'Rim1']) {
      expect(material(car, name).getEmissiveFactor(), `"${name}"`).toEqual([0, 0, 0]);
      expect(material(car, name).getEmissiveTexture(), `"${name}"`).toBeNull();
    }
  });

  it('leaves the lamps and the dashboard glowing', () => {
    expect(material(car, 'Headlight_Glow').getEmissiveFactor()).toEqual([0.54, 0.74, 1]);
    expect(material(car, 'Taillight_Glow').getEmissiveFactor()).toEqual([0.7, 0, 0]);
    expect(material(car, 'Dashboard').getEmissiveTexture().getName()).toBe('dash');
  });

  it('gets plain dark grey tyre sides instead of the lettering', () => {
    expect(material(car, 'Tireside').getBaseColorTexture()).toBeNull();
    expect(material(car, 'Tireside').getBaseColorFactor()).toEqual([0.02, 0.02, 0.02, 1]);
  });

  it('gets smooth tyre sides, because the bump picture raises the lettering with its logos', () => {
    expect(material(car, 'Tireside').getNormalTexture()).toBeNull();
  });

  it('loses its number plate and its wipers', () => {
    expect(names(source)).toEqual(
      expect.arrayContaining(['License Plate', 'BodyWindshieldWipers', 'BodyWindshieldWipersBase']),
    );
    expect(names(car).filter((name) => /Plate|Wipers/.test(name))).toEqual([]);
    expect(materialNames(car)).not.toContain('License');
  });

  it('goes through the model script, which then leaves out the inside for the far level', async () => {
    const far = await buildLevel(prepare(await madeUpConceptCar()), LEVELS.far, sharp);

    expect(materialNames(far)).toEqual([
      '',
      'Body_Paint',
      'Caliper_Paint',
      'Glass',
      'Headlight_Glow',
      'Mechanical',
      'Mirror',
      'Paint 2 Carmine',
      'Rim1',
      'Rim2',
      'Taillight_Glow',
      'Tireside',
      'Tiretread',
    ]);
  });
});

describe('a file that is not the expected car', () => {
  it('is refused when a wheel is missing', async () => {
    const car = await madeUpConceptCar();
    node(car, 'WheelRearR').setName('Wheel4');

    expect(() => prepare(car)).toThrow(/WheelRearR/);
  });

  it('is refused when the logos are not where they were', async () => {
    const car = await madeUpConceptCar();
    material(car, 'Rim1').setEmissiveTexture(null);

    expect(() => prepare(car)).toThrow(/Rim1/);
  });
});
