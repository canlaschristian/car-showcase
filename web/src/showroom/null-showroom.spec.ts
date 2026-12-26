import { Destination, EngineEvents } from './contract';
import { NullShowroom } from './null-showroom';

const VIEW = {
  code: 'side',
  azimuthDeg: 0,
  elevationDeg: 4,
  distanceM: 7,
  targetHeightM: 1.1,
  fovDeg: 42,
  alongM: 0,
};

describe('NullShowroom', () => {
  let engine: NullShowroom;
  let heard: string[];

  const listen = <K extends keyof EngineEvents>(
    type: K,
    words: (event: EngineEvents[K]) => string,
  ) => engine.on(type, (event) => heard.push(`${type} ${words(event)}`));
  const place = (destination: Destination) =>
    destination.at === 'hall' ? `hall ${destination.position}` : destination.at;
  const car = (slug: string, anchor: string) => ({
    slug,
    anchor,
    assetFolder: '',
    wallText: '',
    effects: [],
  });

  beforeEach(() => {
    engine = new NullShowroom();
    heard = [];
  });

  it('reports at once that it arrived, although it draws nothing', () => {
    listen('departed', place);
    listen('arrived', place);

    engine.goTo({ at: 'hall', position: 2 });

    expect(heard).toEqual(['departed hall 2', 'arrived hall 2']);
  });

  it('says where in the hall the visitor stands, for the dial', () => {
    listen('hallPosition', String);

    engine.goTo({ at: 'hall', position: 3 });
    engine.goTo({ at: 'entrance' });

    expect(heard).toEqual(['hallPosition 3']);
  });

  it('says at which bay a car stands, also when the cars come after the visitor', async () => {
    listen('hallPosition', String);

    engine.goTo({ at: 'car', slug: 'mazda', view: VIEW });
    expect(heard).toEqual([]);

    // The bay between them is empty.
    await engine.load([car('porsche', 'Bay_01'), car('mazda', 'Bay_03')]);
    expect(heard).toEqual(['hallPosition 3']);

    engine.goTo({ at: 'configure', slug: 'porsche', view: VIEW });
    expect(heard).toEqual(['hallPosition 3', 'hallPosition 1']);
  });

  it('takes a step in the hall all the same, from the doors to the last car, and none at a car', async () => {
    await engine.load([car('porsche', 'Bay_01'), car('mazda', 'Bay_03')]);
    engine.goTo({ at: 'hall', position: 0 });
    listen('hallPosition', String);

    for (const by of [-1, 1, 1, 1, 1, -1] as const) {
      engine.walkBy(by);
    }
    engine.goTo({ at: 'car', slug: 'porsche', view: VIEW });
    engine.walkBy(1);

    expect(heard).toEqual([1, 2, 3, 2, 1].map((position) => `hallPosition ${position}`));
  });

  it('has nothing to load, and does not make anybody wait for it', async () => {
    listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);
    listen('waiting', String);

    await engine.load([]);
    engine.goTo({ at: 'hall', position: 0 });
    engine.goTo({ at: 'entrance' });

    // Said once: from then on nothing changes.
    expect(heard).toEqual(['waiting false']);
  });

  it('reports the level that a visitor chose', () => {
    listen('quality', ({ level, reason }) => `${level} by ${reason}`);

    engine.setQuality('low');

    expect(heard).toEqual(['quality low by visitor']);
  });

  it('stops telling a listener that has left', () => {
    const leave = listen('arrived', place);
    listen('departed', place);

    leave();
    engine.goTo({ at: 'entrance' });

    expect(heard).toEqual(['departed entrance']);
  });

  it('tells nobody anything after its end', () => {
    listen('arrived', place);

    engine.dispose();
    engine.goTo({ at: 'entrance' });

    expect(heard).toEqual([]);
  });
});
