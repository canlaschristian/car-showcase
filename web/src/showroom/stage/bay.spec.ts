import { BayCar, OptionEffect } from '../contract';
import { Bays, wallPointOf } from './bay';
import { Hall } from './hall';
import { madeUpHall } from './made-up-hall.testing';

const red: OptionEffect = {
  targetKind: 'material',
  targetName: 'Body_Paint',
  action: 'color',
  property: null,
  color: '#C1121F',
  number: null,
  assetPath: null,
};
const mazda: BayCar = {
  slug: 'mazda-rx7-1992',
  anchor: 'Bay_03',
  assetFolder: 'mazda-rx7-1992/v1',
  wallText: 'MAZDA RX-7',
  effects: [red],
};

describe('Bays', () => {
  let bays: Bays;
  let lacks: string[];
  const theHallComes = () => (bays.hall = new Hall(madeUpHall(), (name) => lacks.push(name)));

  beforeEach(() => {
    bays = new Bays();
    bays.cars = [mazda];
    lacks = [];
  });

  it('knows a bay by its name before the hall has come, but not where it is', () => {
    const bay = bays.named('Bay_03');

    expect(bays.point('Bay_03')).toBeNull();
    expect(bays.positionOf('Bay_03')).toBeNull();

    theHallComes();

    expect(bays.named('Bay_03')).toBe(bay);
    expect(bays.point('Bay_03')?.name).toBe('Bay_03');
    expect(bays.wallPoint('Bay_03')?.name).toBe(wallPointOf('Bay_03'));
    expect(bays.positionOf('Bay_03')).toBe(3);
  });

  it('has no place on the dial for a bay that the hall does not have, and says what is missing', () => {
    theHallComes();

    expect(bays.positionOf('Bay_12')).toBeNull();
    expect(bays.point('Bay_12')).toBeNull();
    expect(lacks).toEqual(['Bay_12']);
  });

  it('knows the bay in front of a visitor only at a car that is in it', () => {
    const view = { code: 'side' } as never;

    expect(bays.anchorAt({ at: 'car', slug: mazda.slug, view })).toBe('Bay_03');
    expect(bays.anchorAt({ at: 'car', slug: 'audi-r8-2015', view })).toBeNull();
    expect(bays.anchorAt({ at: 'hall', position: 3 })).toBeNull();
    expect(bays.anchorAt(null)).toBeNull();
  });

  it('keeps what the page chose for a car, also when the page asks for its cars again', () => {
    const blue = { ...red, color: '#1B4B9B' };
    expect(bays.effectsOf(mazda)).toEqual([red]);

    bays.choose(mazda.slug, [blue]);
    bays.cars = [{ ...mazda }];

    expect(bays.effectsOf(bays.cars[0])).toEqual([blue]);
  });

  it('counts a car as standing once it has come and has its shadows', () => {
    const bay = bays.named('Bay_03');
    expect(bays.stand([mazda])).toBe(false);

    bay.here = true;
    bay.settling = true;
    expect(bays.stand([mazda])).toBe(false);

    bay.settling = false;
    expect(bays.stand([mazda])).toBe(true);
    expect(bays.stand([])).toBe(true);
  });
});
