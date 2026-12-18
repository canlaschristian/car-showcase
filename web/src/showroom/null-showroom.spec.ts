import { Destination, EngineEvents } from './contract';
import { NullShowroom } from './null-showroom';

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

  it('has nothing to load, and does not make anybody wait for it', async () => {
    listen('progress', ({ loaded, total }) => `${loaded} of ${total}`);

    await engine.load([]);

    expect(heard).toEqual([]);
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
