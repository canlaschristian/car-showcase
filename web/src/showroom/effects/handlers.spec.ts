import {
  BoxGeometry,
  Color,
  Material,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Texture,
} from 'three';
import { PartIndex } from '../cars/part-index';
import { EffectAction, OptionEffect } from '../contract';
import { madeUpCar } from '../stage/made-up-car.testing';
import { atOnce, Glides, Motion } from './glides';
import { handlerFor, Targets } from './handlers';
import { dimLamp } from './intensity-handler';

type Part = Mesh<BoxGeometry, MeshStandardMaterial>;

/** One row of OptionEffects, as the seed data has it. Only what an action needs is filled in. */
const effect = (
  action: EffectAction,
  targetKind: OptionEffect['targetKind'],
  targetName: string,
  values: Partial<Pick<OptionEffect, 'property' | 'number' | 'color' | 'assetPath'>>,
): OptionEffect => ({
  targetKind,
  targetName,
  action,
  property: null,
  color: null,
  number: null,
  assetPath: null,
  ...values,
});

/** A car whose bodywork wears a paint with a clear coat, as the engine dresses it, and two lamps that glow. */
function carWithLamps() {
  const car = madeUpCar();
  // The paint of the app, as usePaint gives it: one material for the body and the mirror.
  const paint = new MeshPhysicalMaterial({ name: 'Body_Paint', clearcoat: 1, roughness: 0.35 });
  for (const name of ['Body', 'Mirror_L']) {
    (car.getObjectByName(name) as Mesh<BoxGeometry, MeshPhysicalMaterial>).material = paint;
  }
  const lamp = (name: string) => {
    const glow = new MeshStandardMaterial({
      name,
      emissive: new Color(1, 1, 1),
      emissiveIntensity: 1,
    });
    car.add(new Mesh(new BoxGeometry(0.2, 0.1, 0.05), glow));
    return glow;
  };
  return {
    car,
    paint,
    headlights: lamp('Headlight_Glow'),
    taillights: lamp('Taillight_Glow'),
    parts: new PartIndex(car),
  };
}

describe('NumberHandler', () => {
  const handler = handlerFor('number');
  const finish = (property: string, number: number) =>
    effect('number', 'material', 'Body_Paint', { property, number });

  it('sets a number of a material, such as the roughness of the paint', () => {
    const { paint, parts } = carWithLamps();

    handler.apply(finish('roughness', 0.62), parts, atOnce);

    expect(paint.roughness).toBe(0.62);
  });

  it('lets it glide there when the visitor chooses it', () => {
    const { paint, parts } = carWithLamps();
    const glides = new Glides();

    handler.apply(finish('metalness', 0.7), parts, glides);

    expect(paint.metalness).toBe(0);
    glides.advance(600);
    expect(paint.metalness).toBe(0.7);
  });

  it('keeps the clear coat just above 0 for a matte finish, so that the paint keeps its shader', () => {
    const { paint, parts } = carWithLamps();
    const shader = paint.version;

    handler.apply(finish('clearcoat', 0), parts, atOnce);

    // At 0 Three.js would compile another shader for the paint, and the picture would stop the first time.
    expect(paint.clearcoat).toBeGreaterThan(0);
    expect(paint.clearcoat).toBeLessThan(0.001);
    expect(paint.version).toBe(shader);
  });

  it('gives no clear coat to a material that has none', () => {
    const car = madeUpCar();
    const rubber = (car.getObjectByName('Tyre_FL') as Mesh<BoxGeometry, MeshPhysicalMaterial>)
      .material;

    handler.apply(
      effect('number', 'material', 'Tyre_Rubber', { property: 'clearcoat', number: 0 }),
      new PartIndex(car),
      atOnce,
    );

    expect((rubber as Material & { clearcoat?: number }).clearcoat).toBeUndefined();
  });

  it('leaves a material alone that holds no number of that name', () => {
    const { paint, parts } = carWithLamps();

    handler.apply(finish('name', 3), parts, atOnce);

    expect(paint.name).toBe('Body_Paint');
  });

  it('gives the light wall the look of its number: 0 the paint, 1 white, 2 stripes', () => {
    const looks: { mode: number; motion: Motion }[] = [];
    const wall = {
      color: new Color(),
      look: (mode: number, motion: Motion) => looks.push({ mode, motion }),
    };

    handler.apply(
      effect('number', 'wall', 'Light_Wall', { property: 'mode', number: 2 }),
      { materials: () => [], wall },
      atOnce,
    );

    expect(looks).toEqual([{ mode: 2, motion: atOnce }]);
  });
});

describe('IntensityHandler', () => {
  const handler = handlerFor('intensity');
  const lights = (targetName: string, number: number) =>
    effect('intensity', 'light', targetName, { number });

  it('lets the headlights glow white at the strength of the option', () => {
    const { headlights, parts } = carWithLamps();
    headlights.emissive.set('#336699');

    handler.apply(lights('Headlight_Glow', 6), parts, atOnce);

    expect(headlights.emissive.getHexString()).toBe('ffffff');
    expect(headlights.emissiveIntensity).toBe(6);
  });

  it('lets the tail lights glow red', () => {
    const { taillights, parts } = carWithLamps();

    handler.apply(lights('Taillight_Glow', 4), parts, atOnce);

    expect(taillights.emissive.getHexString()).toBe('ff0000');
    expect(taillights.emissiveIntensity).toBe(4);
  });

  it('glows in its colour alone, not through the picture of its lens, which can be dark', () => {
    const { headlights, parts } = carWithLamps();
    headlights.emissiveMap = new Texture();
    const version = headlights.version;

    handler.apply(lights('Headlight_Glow', 6), parts, atOnce);
    const once = headlights.version;
    handler.apply(lights('Headlight_Glow', 0), parts, atOnce);

    expect(headlights.emissiveMap).toBeNull();
    // A lamp that was drawn before gets its new shader, and only once.
    expect(once).toBe(version + 1);
    expect(headlights.version).toBe(once);
  });

  it('dims a lamp for a place where many lamps are in the picture, in its colour, and leaves its option alone', () => {
    const { headlights, taillights, parts } = carWithLamps();
    handler.apply(lights('Headlight_Glow', 300), parts, atOnce);
    handler.apply(lights('Taillight_Glow', 0.5), parts, atOnce);

    dimLamp(headlights, 0.125);
    dimLamp(taillights, 0.125);
    // Again, as in every frame of a flight: it is a share of the full light and not of what is left.
    dimLamp(taillights, 0.5);

    expect(headlights.emissive.toArray()).toEqual([0.125, 0.125, 0.125]);
    expect(taillights.emissive.toArray()).toEqual([0.5, 0, 0]);
    expect([headlights.emissiveIntensity, taillights.emissiveIntensity]).toEqual([300, 0.5]);
  });

  it('dims neither what is no lamp, nor a lamp that still shows the picture of its file', () => {
    const { headlights, paint } = carWithLamps();
    headlights.emissiveMap = new Texture();

    dimLamp(headlights, 0.125);
    dimLamp(paint, 0.125);

    expect(headlights.emissive.toArray()).toEqual([1, 1, 1]);
    expect(paint.emissive.toArray()).toEqual([0, 0, 0]);
  });

  it('switches a lamp off at 0, and lets it fade there', () => {
    const { headlights, parts } = carWithLamps();
    handler.apply(lights('Headlight_Glow', 6), parts, atOnce);
    const glides = new Glides();

    handler.apply(lights('Headlight_Glow', 0), parts, glides);
    glides.advance(300);
    const halfway = headlights.emissiveIntensity;
    glides.advance(300);

    expect(halfway).toBeCloseTo(3, 5);
    expect(headlights.emissiveIntensity).toBe(0);
  });

  it('leaves the other lamp as it is', () => {
    const { taillights, parts } = carWithLamps();

    handler.apply(lights('Headlight_Glow', 0), parts, atOnce);

    expect(taillights.emissiveIntensity).toBe(1);
  });

  it('sets how brightly the accent light around the car glows', () => {
    const accent = { color: new Color(), glow: { intensity: 1 } };

    handler.apply(lights('Accent_Glow', 0.5), { materials: () => [], accent }, atOnce);

    expect(accent.glow.intensity).toBe(0.5);
  });
});

describe('VisibilityHandler', () => {
  const handler = handlerFor('visibility');
  const shown = (number: number) => effect('visibility', 'node', 'Mirror_L', { number });

  it('hides a part at 0 and shows it at 1', () => {
    const car = madeUpCar();
    const parts = new PartIndex(car);
    const mirror = car.getObjectByName('Mirror_L') as Part;

    handler.apply(shown(0), parts, atOnce);
    const hidden = mirror.visible;
    handler.apply(shown(1), parts, atOnce);

    expect([hidden, mirror.visible]).toEqual([false, true]);
  });

  it('does nothing where there are no parts, as on the light wall', () => {
    expect(() => handler.apply(shown(0), { materials: () => [] }, atOnce)).not.toThrow();
  });
});

describe('TextureHandler', () => {
  const handler = handlerFor('texture');

  it('lays the picture of the option on the material, once it has come', () => {
    const { paint, parts } = carWithLamps();
    const laid: string[] = [];
    const targets: Targets = {
      materials: (name) => parts.materials(name),
      pictures: {
        lay: (material, property, picture) => laid.push(`${material.name} ${property} ${picture}`),
      },
    };

    handler.apply(
      effect('texture', 'material', 'Body_Paint', { assetPath: 'liveries/dots/v1.webp' }),
      targets,
      atOnce,
    );

    expect(laid).toEqual(['Body_Paint map liveries/dots/v1.webp']);
    expect(paint.map).toBeNull();
  });
});

describe('ModelSwapHandler', () => {
  const handler = handlerFor('model-swap');
  const rims = (assetPath: string) => effect('model-swap', 'slot', 'Wheel_Slots', { assetPath });

  it('hands the rim of the option to the four wheels, which say whether they can wear it', () => {
    const fitted: string[] = [];
    const onWheels = (wearIt: boolean): Targets => ({
      materials: () => [],
      wheels: {
        fit: (rim) => {
          fitted.push(rim);
          return wearIt;
        },
      },
    });

    const answers = [
      handler.apply(rims('rims/mesh/v1/rim.glb'), onWheels(true), atOnce),
      handler.apply(rims('self'), onWheels(false), atOnce),
    ];

    expect(fitted).toEqual(['rims/mesh/v1/rim.glb', 'self']);
    expect(answers).toEqual([true, false]);
  });

  it('does nothing for a model without wheels of its own, as the light model', () => {
    expect(() =>
      handler.apply(rims('rims/mesh/v1/rim.glb'), { materials: () => [] }, atOnce),
    ).not.toThrow();
  });
});

describe('the answer of a handler', () => {
  const { parts } = carWithLamps();
  /** Everything that an effect can change. */
  const whole: Targets = {
    materials: (name) => parts.materials(name),
    objects: (name) => parts.objects(name),
    wall: { color: new Color(), look: () => undefined },
    accent: { color: new Color(), glow: { intensity: 1 } },
    wheels: { fit: () => true },
    pictures: { lay: () => undefined },
  };
  /** The light model of a car: one shape, which has neither wheels nor pictures of options. */
  const light: Targets = { materials: (name) => parts.materials(name) };
  const wing = { number: 1 };
  const blue = { color: '#0B4F8A' };
  const livery = { assetPath: 'liveries/dots/v1.webp' };

  it.each([
    [effect('color', 'material', 'Body_Paint', blue), whole],
    [effect('color', 'wall', 'Light_Wall', blue), whole],
    [effect('color', 'light', 'Accent_Glow', blue), whole],
    [effect('intensity', 'light', 'Headlight_Glow', { number: 6 }), whole],
    [effect('intensity', 'light', 'Accent_Glow', { number: 1 }), whole],
    [effect('number', 'material', 'Body_Paint', { property: 'roughness', number: 0.6 }), whole],
    [effect('number', 'wall', 'Light_Wall', { property: 'mode', number: 2 }), whole],
    [effect('visibility', 'node', 'Mirror_L', wing), whole],
    [effect('texture', 'material', 'Body_Paint', livery), whole],
    [effect('model-swap', 'slot', 'Wheel_Slots', { assetPath: 'self' }), whole],
  ])('is yes when it found what the effect changes: $action of $targetName', (row, targets) => {
    expect(handlerFor(row.action).apply(row, targets, atOnce)).toBe(true);
  });

  it.each([
    [effect('color', 'material', 'Caliper_Paint', blue), whole],
    [effect('color', 'light', 'Headlight_Glow', blue), whole], // a lamp glows in its own colour
    [effect('color', 'wall', 'Light_Wall', blue), light],
    [effect('intensity', 'light', 'Fog_Glow', { number: 6 }), whole],
    [effect('intensity', 'light', 'Accent_Glow', { number: 1 }), light],
    [effect('number', 'material', 'Body_Paint', { property: 'name', number: 1 }), whole],
    [effect('number', 'wall', 'Light_Wall', { property: 'stripes', number: 2 }), whole],
    [effect('visibility', 'node', 'Part_Rear_Wing', wing), whole],
    [effect('texture', 'material', 'Body_Paint', livery), light],
    [effect('texture', 'material', 'Caliper_Paint', livery), whole],
    [effect('model-swap', 'slot', 'Wheel_Slots', { assetPath: 'self' }), light],
    [effect('model-swap', 'slot', 'Roof_Slots', { assetPath: 'self' }), whole],
  ])('is no when there is nothing to change: $action of $targetName', (row, targets) => {
    expect(handlerFor(row.action).apply(row, targets, atOnce)).toBe(false);
  });
});

describe('handlerFor', () => {
  it('has a handler for every action of section 2.6 of PLAN.md', () => {
    const actions: EffectAction[] = [
      'color',
      'texture',
      'visibility',
      'intensity',
      'model-swap',
      'number',
    ];

    expect(actions.map((action) => handlerFor(action)?.constructor.name)).toEqual([
      'ColorHandler',
      'TextureHandler',
      'VisibilityHandler',
      'IntensityHandler',
      'ModelSwapHandler',
      'NumberHandler',
    ]);
  });
});
