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
    const car = (slug: string) => ({
      slug,
      anchor: '',
      assetFolder: '',
      wallText: '',
      effects: [],
    });
    listen('hallPosition', String);

    engine.goTo({ at: 'car', slug: 'mazda', view: VIEW });
    expect(heard).toEqual([]);

    await engine.load([car('porsche'), car('bmw'), car('mazda')]);
    expect(heard).toEqual(['hallPosition 3']);

    engine.goTo({ at: 'configure', slug: 'bmw', view: VIEW });
    expect(heard).toEqual(['hallPosition 3', 'hallPosition 2']);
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
