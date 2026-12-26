import { ApplicationRef, signal, WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { PREFERS_REDUCED_MOTION } from './reduced-motion';
import { SceneBridge } from './scene-bridge';
import { Destination, EngineEvents, OptionEffect } from '../../showroom/contract';
import { BuildStore } from '../data/build-store';
import { choicesOf } from '../data/choices';
import { DeveloperTools } from '../data/developer-tools';
import { LostCard } from '../data/lost-card';
import { Place, PlaceOfPage } from '../data/place';
import { openPageAt } from '../data/place.testing';
import { Preferences } from '../data/preferences';

/** The colours that effects give, in a few words. */
const colours = (effects: readonly OptionEffect[]) =>
  effects.map(({ targetName, color }) => `${targetName} ${color}`).join(', ');

const threeCars =
  'load porsche-911-turbo-1975 at Bay_01, bmw-m3-1986 at Bay_02, mazda-rx7-1992 at Bay_03';

describe('SceneBridge', () => {
  let engine: ScriptedShowroom;
  let scene: SceneStore;
  let place: Place;
  let tools: DeveloperTools;
  /** What the page that is open says, for a test to change. */
  let page: WritableSignal<PlaceOfPage>;
  let bridge: SceneBridge;
  const reduced = signal(false);
  const side = {
    code: 'side',
    azimuthDeg: 0,
    elevationDeg: 4,
    distanceM: 7,
    targetHeightM: 1.1,
    fovDeg: 42,
    alongM: 0,
  };

  const start = (file = of(catalogue)) => {
    reduced.set(false);
    TestBed.configureTestingModule({
      providers: [
        { provide: CatalogueRepository, useValue: { load: () => file } },
        { provide: PREFERS_REDUCED_MOTION, useValue: reduced },
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    engine = new ScriptedShowroom();
    scene = TestBed.inject(SceneStore);
    place = TestBed.inject(Place);
    tools = TestBed.inject(DeveloperTools);
    page = openPageAt();
    bridge = TestBed.inject(SceneBridge);
  };
  const told = (start: string) => engine.told.filter((command) => command.startsWith(start));

  // The tests of all files share one browser, which keeps what another file has stored.
  beforeEach(() => localStorage.clear());

  afterEach(() => localStorage.clear());

  describe('commands', () => {
    it('sends the engine to the place of the address', () => {
      start();
      page.set({ at: 'hall', position: 0 });

      bridge.attach(engine);
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 0']);
    });

    it('sends it on when the address names another place', () => {
      start();
      page.set({ at: 'hall', position: 0 });
      bridge.attach(engine);
      TestBed.tick();

      page.set({ at: 'hall', position: 2 });
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 0', 'go to hall 2']);
    });

    it('does not send it twice to a place that the address only repeats', () => {
      start();
      page.set({ at: 'hall', position: 2 });
      bridge.attach(engine);
      TestBed.tick();

      page.set({ at: 'hall', position: 2 });
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 2']);
    });

    it('sends it nowhere while a page without the hall is open', () => {
      start();

      bridge.attach(engine);
      TestBed.tick();

      expect(told('go to')).toEqual([]);
    });

    it('hands over the cars with their bays', () => {
      start();

      bridge.attach(engine);
      TestBed.tick();

      expect(told('load')).toEqual([threeCars]);
    });

    it('hands over how large the files are, which the loading bar needs from the first moment on', () => {
      const sizes = { 'hall/v3/hall.glb': 312_000 };
      start(of({ ...catalogue, sizes }));

      bridge.attach(engine);
      TestBed.tick();

      expect(engine.sizes).toEqual(sizes);
    });

    it('hands over each car with the effects of its default options, which it shows until somebody chooses', () => {
      start();

      bridge.attach(engine);
      TestBed.tick();

      expect(engine.loaded.map(({ slug, effects }) => `${slug}: ${colours(effects)}`)).toEqual([
        'porsche-911-turbo-1975: Body_Paint #B5121B, Light_Wall #B5121B',
        'bmw-m3-1986: Body_Paint #B5121B, Light_Wall #B5121B',
        'mazda-rx7-1992: Body_Paint #B5121B, Light_Wall #B5121B',
      ]);
    });

    it('hands over a car as the visitor has made it on an earlier visit', () => {
      localStorage.setItem('longhall.cars', '{"bmw-m3-1986": "paint-lagoon-blue"}');
      start();

      bridge.attach(engine);
      TestBed.tick();

      expect(engine.loaded.map(({ effects }) => colours(effects))).toEqual([
        'Body_Paint #B5121B, Light_Wall #B5121B',
        'Body_Paint #0B4F8A, Light_Wall #0B4F8A',
        'Body_Paint #B5121B, Light_Wall #B5121B',
      ]);
    });

    it('hands over the cars once, however often the visitor chooses', async () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      const build = TestBed.inject(BuildStore);

      build.open('bmw-m3-1986', undefined);
      build.choose('paint', 'paint-lagoon-blue');
      TestBed.tick();
      build.choose('paint', 'paint-signal-red');
      TestBed.tick();

      expect(told('load')).toHaveLength(1);
    });

    it('shows the choices of the car in the configurator, and each new one at once', async () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      const build = TestBed.inject(BuildStore);

      build.open('bmw-m3-1986', 'paint-lagoon-blue');
      TestBed.tick();
      build.choose('paint', 'paint-signal-red');
      TestBed.tick();

      expect(told('change')).toEqual(['change bmw-m3-1986', 'change bmw-m3-1986']);
      expect(colours(engine.chosen.get('bmw-m3-1986') ?? [])).toBe(
        'Body_Paint #B5121B, Light_Wall #B5121B',
      );
    });

    it('changes nothing when the visitor leaves the configurator: the car keeps its choices', async () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      await TestBed.inject(ApplicationRef).whenStable();
      const build = TestBed.inject(BuildStore);
      build.open('bmw-m3-1986', 'paint-lagoon-blue');
      TestBed.tick();

      build.close();
      TestBed.tick();

      expect(told('change')).toEqual(['change bmw-m3-1986']);
    });

    it('shows what somebody only tries on a car, and then again what the visitor has made of it', () => {
      start();
      bridge.attach(engine);
      const [porsche, bmw] = catalogue.cars;
      const build = TestBed.inject(BuildStore);
      build.open('bmw-m3-1986', 'paint-lagoon-blue');
      TestBed.tick();
      build.close();
      const shown = () => colours(engine.chosen.get('bmw-m3-1986') ?? []);

      scene.tryOn({ slug: 'bmw-m3-1986', choices: choicesOf(bmw) });
      TestBed.tick();
      const tried = shown();
      scene.tryOn({ slug: 'porsche-911-turbo-1975', choices: choicesOf(porsche) });
      TestBed.tick();
      const once = shown();
      scene.tryOn(null);
      TestBed.tick();

      expect([tried, once]).toEqual([
        'Body_Paint #B5121B, Light_Wall #B5121B',
        'Body_Paint #0B4F8A, Light_Wall #0B4F8A',
      ]);
      // First the choice itself, then each of the three steps, the second with both cars.
      expect(told('change')).toEqual([
        'change bmw-m3-1986',
        'change bmw-m3-1986',
        'change bmw-m3-1986',
        'change porsche-911-turbo-1975',
        'change porsche-911-turbo-1975',
      ]);
    });

    it('tells the engine nothing while nobody tries anything', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      scene.tryOn(null);
      TestBed.tick();

      expect(told('change')).toEqual([]);
    });

    it('shows a car that somebody tries something on so from the start, when the engine comes later', () => {
      start();
      const blue = choicesOf(catalogue.cars[1], { paint: 'paint-lagoon-blue' });
      scene.tryOn({ slug: 'bmw-m3-1986', choices: blue });
      TestBed.tick();

      bridge.attach(engine);
      TestBed.tick();

      expect(colours(engine.chosen.get('bmw-m3-1986') ?? [])).toBe(
        'Body_Paint #0B4F8A, Light_Wall #0B4F8A',
      );
    });

    it('hands over the name that the ?perf panel tries on the light wall of a car', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      tools.tryWallText('bmw-m3-1986', 'WWWWWWWWWWWWWWWW');
      TestBed.tick();

      expect(told('load')).toHaveLength(2);
      expect(engine.loaded.map(({ wallText }) => wallText)).toEqual([
        '911 TURBO',
        'WWWWWWWWWWWWWWWW',
        'RX-7',
      ]);
    });

    it('cuts with a short fade for a visitor who asked for less motion', () => {
      start();
      bridge.attach(engine);
      page.set({ at: 'hall', position: 0 });
      TestBed.tick();

      reduced.set(true);
      page.set({ at: 'car', slug: 'bmw-m3-1986', view: side });
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 0', 'go to car bmw-m3-1986 side, cut']);
    });

    it('tells the engine how the camera moves, which a walk through the hall follows as well', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      reduced.set(true);
      TestBed.tick();

      expect(told('moves')).toEqual(['moves fly', 'moves cut']);
    });

    it('sends it to the same view again when its button is pressed again', () => {
      start();
      bridge.attach(engine);
      page.set({ at: 'configure', slug: 'bmw-m3-1986', view: side });
      TestBed.tick();

      place.repeat();
      TestBed.tick();

      expect(told('go to')).toEqual([
        'go to configure bmw-m3-1986 side',
        'go to configure bmw-m3-1986 side',
      ]);
    });

    it('takes a step through the hall each time that a button asks for one, and none twice', () => {
      start();
      bridge.attach(engine);
      engine.say('arrived', { at: 'hall', position: 0 });
      TestBed.tick();

      for (const by of [1, 1, -1] as const) {
        scene.walk(by);
        TestBed.tick();
      }

      expect(told('walk')).toEqual(['walk 1', 'walk 1', 'walk -1']);
    });

    it('takes a step that the visitor asked for before the engine was there, once they stand in the hall', () => {
      start();
      scene.walk(1);
      TestBed.tick();
      bridge.attach(engine);
      TestBed.tick();
      const early = told('walk');

      engine.say('arrived', { at: 'hall', position: 0 });
      TestBed.tick();

      expect([early, told('walk')]).toEqual([[], ['walk 1']]);
    });

    it('forgets that step when the visitor goes to a car instead, also before anything has loaded', () => {
      start();
      page.set({ at: 'hall', position: 0 });
      bridge.attach(engine);
      TestBed.tick();
      scene.walk(1);

      page.set({ at: 'car', slug: 'bmw-m3-1986', view: side });
      TestBed.tick();
      // Back at the bay of that car, from where the step would lead on to the next one.
      page.set({ at: 'hall', position: 2 });
      TestBed.tick();
      engine.say('arrived', { at: 'hall', position: 2 });
      TestBed.tick();

      expect(told('walk')).toEqual([]);
    });

    it('turns and zooms the car by every step of a button, also when two come at once', () => {
      start();
      scene.turn({ way: 'left', share: 1 });
      bridge.attach(engine);
      TestBed.tick();
      const all = () => engine.told.filter((command) => /^(turn|zoom) /.test(command));
      const early = all();

      for (const way of ['left', 'right', 'higher', 'lower', 'closer', 'farther'] as const) {
        scene.turn({ way, share: 1 });
      }
      // A button that is held goes on in pieces.
      scene.turn({ way: 'right', share: 0.2 });
      bridge.detach();
      scene.turn({ way: 'left', share: 1 });

      expect(early).toEqual([]);
      expect(all()).toEqual([
        'turn -15 right, 0 up',
        'turn 15 right, 0 up',
        'turn 0 right, 15 up',
        'turn 0 right, -15 up',
        'zoom 2',
        'zoom -2',
        'turn 3 right, 0 up',
      ]);
    });

    it('skips the opening each time the visitor asks for it', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      const before = told('skip').length;

      scene.skipOpening();
      TestBed.tick();
      scene.skipOpening();
      TestBed.tick();

      expect([before, told('skip').length]).toEqual([0, 2]);
    });

    describe('for a visitor who opens the hall from the street before the engine has come', () => {
      const go = (to: Destination) => {
        // One page goes, and the next one comes.
        page.set(null);
        page.set(to);
        TestBed.tick();
      };
      const openTheHall = () => {
        go({ at: 'entrance' });
        go({ at: 'hall', position: 0 });
      };
      const theEngineComes = () => {
        bridge.attach(engine);
        TestBed.tick();
        return told('go to');
      };
      beforeEach(() => start());

      it('leads the engine in from the street all the same, so that it plays the opening', () => {
        openTheHall();
        const waiting = scene.opening();

        expect(waiting).toBe(true);
        expect(theEngineComes()).toEqual(['go to entrance', 'go to hall 0']);
        // From now on the engine says whether an opening is under way.
        expect(scene.opening()).toBe(false);
      });

      it('leads it straight into the hall when the visitor has skipped the opening meanwhile', () => {
        openTheHall();
        scene.skipOpening();
        TestBed.tick();

        expect(scene.opening()).toBe(false);
        expect(theEngineComes()).toEqual(['go to hall 0']);
        expect(told('skip')).toEqual([]);
      });

      it('leads it to where the visitor has gone meanwhile', () => {
        openTheHall();
        go({ at: 'car', slug: 'bmw-m3-1986', view: side });

        expect(scene.opening()).toBe(false);
        expect(theEngineComes()).toEqual(['go to car bmw-m3-1986 side']);
      });

      it('knows of no opening for a visitor who asked for less motion', () => {
        reduced.set(true);
        openTheHall();

        expect(scene.opening()).toBe(false);
        expect(theEngineComes()).toEqual(['go to hall 0, cut']);
      });
    });

    it('tells the engine how much of the picture the panels take', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      const card = Symbol('card');

      scene.cover(card, { top: 52, right: 380, bottom: 0 });
      TestBed.tick();
      scene.uncover(card);
      TestBed.tick();

      expect(told('cover')).toEqual([
        'cover 0 top, 0 right, 0 bottom',
        'cover 52 top, 380 right, 0 bottom',
        'cover 0 top, 0 right, 0 bottom',
      ]);
    });

    it('leaves the light walls to the engine until the ?perf panel fades them', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      const untouched = engine.told.filter((command) => command.includes('walls'));

      tools.lightWalls(false);
      TestBed.tick();
      tools.lightWalls(true);
      TestBed.tick();

      expect(untouched).toEqual([]);
      expect(engine.told.filter((command) => command.includes('walls'))).toEqual([
        'fade the walls down',
        'light the walls',
      ]);
    });

    it('waits with that until the catalogue has come', async () => {
      const file = new Subject<Catalogue>();
      start(file);
      bridge.attach(engine);
      TestBed.tick();
      expect(told('load')).toEqual([]);

      file.next(catalogue);
      file.complete();
      await TestBed.inject(ApplicationRef).whenStable();

      expect(told('load')).toEqual([threeCars]);
    });

    it('asks for the files once more when the visitor tries again', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      engine.say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb' });

      scene.tryAgain();
      TestBed.tick();

      expect(told('load')).toEqual([threeCars, threeCars]);
    });

    it('says that a file did not come until the engine has it, also when new prices let it ask again', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      engine.say('problem', { kind: 'model-failed', detail: 'hall/v3/light.webp: Error: 404' });

      tools.tryWallText('bmw-m3-1986', 'M3');
      TestBed.tick();
      const meanwhile = [told('load').length, scene.notLoaded().length];
      engine.say('solved', { file: 'hall/v3/light.webp' });

      expect(meanwhile).toEqual([2, 1]);
      expect(scene.notLoaded()).toEqual([]);
    });

    describe('when the engine breaks off', () => {
      const mistake = new TypeError("Cannot read properties of null (reading 'wall')");
      const breakOff = async () => {
        const heard = vi.spyOn(console, 'error').mockReturnValue(undefined);
        vi.spyOn(engine, 'load').mockRejectedValue(mistake);

        bridge.attach(engine);
        TestBed.tick();

        await vi.waitFor(() => expect(scene.notLoaded()).not.toEqual([]));
        expect(scene.notLoaded()).toEqual([
          { kind: 'engine-failed', detail: `It broke off: ${mistake}` },
        ]);
        // Its cause stays in the console too.
        expect(heard).toHaveBeenCalledWith('ERROR', mistake);
        heard.mockRestore();
      };

      it('says that no picture will come, or its loading screen would stay for ever', async () => {
        start();

        await breakOff();

        expect(scene.picture()).toBe('gone');
      });

      it('leaves the picture that stands already', async () => {
        start();
        scene.arriveAt({ at: 'hall', position: 0 });

        await breakOff();

        expect(scene.picture()).toBe('there');
      });
    });

    it('leaves the level to the engine until one is chosen', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      expect(told('quality')).toEqual([]);
    });

    it('sends the level that was chosen, also to an engine that comes later', () => {
      start();
      scene.chooseQuality('low');
      bridge.attach(engine);
      TestBed.tick();

      scene.chooseQuality('high');
      TestBed.tick();

      expect(told('quality')).toEqual(['quality low', 'quality high']);
    });

    it('gives the choice of the level back to the engine', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      scene.chooseQuality('auto');
      TestBed.tick();

      expect(told('quality')).toEqual(['quality auto']);
    });

    it('leads the engine that takes the place of another one to where the visitor is', () => {
      start();
      page.set({ at: 'hall', position: 2 });
      bridge.attach(engine);
      TestBed.tick();
      const [first, second] = [engine, new ScriptedShowroom()];
      first.told.length = 0;

      bridge.attach(second);
      page.set({ at: 'hall', position: 1 });
      TestBed.tick();

      expect(first.told).toEqual([]);
      expect(second.told).toContain('go to hall 1');
      expect(second.told).toContain(threeCars);
    });

    it('tells an engine nothing more after it was taken away', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      bridge.detach();
      page.set({ at: 'hall', position: 1 });
      TestBed.tick();

      expect(told('go to')).toEqual([]);
    });
  });

  describe('reports', () => {
    beforeEach(() => {
      start();
      bridge.attach(engine);
    });

    it('writes down how much has loaded', () => {
      engine.say('progress', { loaded: 300, total: 1200 });

      expect(scene.progress()).toEqual({ loaded: 300, total: 1200 });
    });

    it('knows whether the visitor waits for the picture, from the first moment on', () => {
      const heard = [scene.waiting()];

      for (const waiting of [false, true, false]) {
        engine.say('waiting', waiting);
        heard.push(scene.waiting());
      }

      expect(heard).toEqual([true, false, true, false]);
    });

    it('knows whether the camera travels or stands', () => {
      expect(scene.arrived()).toBeNull();
      expect(scene.ready()).toBe(false);

      engine.say('arrived', { at: 'hall', position: 0 });
      expect(scene.arrived()).toEqual({ at: 'hall', position: 0 });
      expect(scene.ready()).toBe(true);

      engine.say('departed', { at: 'hall', position: 3 });
      expect(scene.arrived()).toBeNull();
      expect(scene.ready()).toBe(true);
    });

    it('knows whether the picture looks as it will stay, until the camera sets off again', () => {
      const heard = [scene.complete()];

      engine.say('arrived', { at: 'hall', position: 0 });
      heard.push(scene.complete());
      engine.say('complete', { at: 'hall', position: 0 });
      heard.push(scene.complete());
      engine.say('departed', { at: 'hall', position: 3 });
      heard.push(scene.complete());

      expect(heard).toEqual([false, false, true, false]);
    });

    it('knows when the opening is under way, and that the hall is on the screen once it plays', () => {
      const heard: [boolean, boolean][] = [];

      for (const stage of ['waiting', 'playing', 'over'] as const) {
        engine.say('opening', stage);
        heard.push([scene.opening(), scene.ready()]);
      }

      expect(heard).toEqual([
        [true, false],
        [true, true],
        [false, true],
      ]);
    });

    it('forgets that the ?perf panel faded the walls, as the engine does, once the camera moves on', () => {
      tools.lightWalls(false);

      engine.say('departed', { at: 'hall', position: 3 });

      expect(tools.wallsLit()).toBeNull();
    });

    it('opens the page of a car that the visitor clicked in the picture', async () => {
      const router = TestBed.inject(Router);

      engine.say('clicked', { thing: 'car', slug: 'bmw-m3-1986' });
      await TestBed.inject(ApplicationRef).whenStable();

      expect(router.url).toBe('/cars/bmw-m3-1986');
    });

    it('leads into the hall when the visitor clicks its gate in the picture', async () => {
      const router = TestBed.inject(Router);

      engine.say('clicked', { thing: 'doors' });
      await TestBed.inject(ApplicationRef).whenStable();

      expect(router.url).toBe('/hall');
    });

    it('writes down where in the hall the visitor is', () => {
      engine.say('hallPosition', 2.5);

      expect(scene.hallPosition()).toBe(2.5);
    });

    it('remembers where the visitor stood in the hall, not where the needle passed in a flight', () => {
      engine.say('arrived', { at: 'hall', position: 0 });
      engine.say('hallPosition', 1);
      const walked = place.standingInHall();

      engine.say('departed', { at: 'car', slug: 'bmw-m3-1986', view: side });
      engine.say('hallPosition', 1.6);
      engine.say('hallPosition', 2);
      engine.say('arrived', { at: 'car', slug: 'bmw-m3-1986', view: side });

      expect(walked).toBe(1);
      expect([scene.hallPosition(), place.standingInHall()]).toEqual([2, 1]);
    });

    it('knows whether the visitor has turned the car themself, until the camera sets off again', () => {
      const turned = { azimuthDeg: 20, elevationDeg: 5, zoom: 0, ends: [] };
      const byHand = () => scene.turned()?.byHand;
      const heard = [byHand()];

      engine.say('turned', { ...turned, byHand: false });
      heard.push(byHand());
      engine.say('turned', { ...turned, byHand: true });
      heard.push(byHand());
      engine.say('departed', { at: 'configure', slug: 'bmw-m3-1986', view: side });
      heard.push(byHand());

      expect(heard).toEqual([undefined, false, true, undefined]);
    });

    it('knows when the visitor has turned a car, and takes no arrival for that', () => {
      const place: Destination = { at: 'car', slug: 'bmw-m3-1986', view: side };
      const turned = { azimuthDeg: 20, elevationDeg: 5, zoom: 0, ends: [] };
      engine.say('arrived', { at: 'hall', position: 2 });
      engine.say('departed', place);
      engine.say('arrived', place);
      engine.say('turned', { ...turned, byHand: false });
      // The way back to a car that was turned before, and the return of a picture that the graphics card had dropped.
      engine.say('departed', place);
      engine.say('arrived', place);
      engine.say('turned', { ...turned, byHand: true });
      engine.say('problem', { kind: 'context-lost', detail: 'high' });
      engine.say('arrived', place);
      engine.say('turned', { ...turned, byHand: true });
      const arrived = [scene.hint(), scene.ownTurns()];

      engine.say('turned', { ...turned, azimuthDeg: 30, byHand: true });
      engine.say('turned', { ...turned, azimuthDeg: 40, byHand: true });

      expect(arrived).toEqual(['turn', 0]);
      expect([scene.hint(), scene.ownTurns()]).toEqual(['zoom', 2]);
    });

    it('knows what the mouse points at', () => {
      const bmw = { thing: 'car', slug: 'bmw-m3-1986' } as const;
      const before = scene.pointed();
      engine.say('pointed', bmw);
      const there = scene.pointed();
      engine.say('pointed', null);

      expect([before, there, scene.pointed()]).toEqual([null, bmw, null]);
    });

    it('knows of the first step in the hall, and takes no flight for one', () => {
      engine.say('arrived', { at: 'hall', position: 0 });
      engine.say('departed', { at: 'car', slug: 'bmw-m3-1986', view: side });
      engine.say('hallPosition', 2);
      engine.say('arrived', { at: 'car', slug: 'bmw-m3-1986', view: side });
      engine.say('departed', { at: 'hall', position: 0 });
      engine.say('hallPosition', 0);
      engine.say('arrived', { at: 'hall', position: 0 });
      const flown = scene.hint();

      // A hand that rests on a touchpad moves the camera a little, and it goes back.
      [0.02, 0.04, 0.02, 0].forEach((position) => engine.say('hallPosition', position));
      const rested = scene.hint();

      engine.say('hallPosition', 0.1);

      expect([flown, rested, scene.hint()]).toEqual(['walk', 'walk', null]);
    });

    it('writes down the quality level', () => {
      engine.say('quality', { level: 'low', reason: 'start' });

      expect(scene.quality()).toBe('low');
    });

    it('keeps the level that the engine found by itself for the next visit, and no other', () => {
      const preferences = TestBed.inject(Preferences);
      engine.say('quality', { level: 'low', reason: 'visitor' });
      engine.say('quality', { level: 'medium', reason: 'lost' });
      const before = preferences.foundLevel();

      engine.say('quality', { level: 'low', reason: 'slow' });

      expect([before, preferences.foundLevel()]).toEqual([null, 'low']);
      preferences.chooseQuality('auto');
    });

    it('knows that nobody stands before a picture that the graphics card has dropped', () => {
      engine.say('arrived', { at: 'hall', position: 0 });

      engine.say('problem', { kind: 'context-lost', detail: 'high' });
      const lost = [scene.picture(), scene.arrived()];
      engine.say('quality', { level: 'medium', reason: 'lost' });
      const back = scene.picture();
      engine.say('problem', { kind: 'context-gone', detail: 'low' });

      expect(lost).toEqual(['lost', null]);
      expect(back).toBe('there');
      expect(scene.picture()).toBe('gone');
    });

    it('remembers a graphics card that has given up, and none that brought the picture back', () => {
      sessionStorage.clear();
      engine.say('problem', { kind: 'context-lost', detail: 'high' });
      engine.say('quality', { level: 'medium', reason: 'lost' });
      const back = new LostCard().times();

      engine.say('problem', { kind: 'context-lost', detail: 'medium' });
      engine.say('problem', { kind: 'context-gone', detail: 'medium' });

      expect([back, new LostCard().times()]).toEqual([0, 1]);
      sessionStorage.clear();
    });

    it('does not take another change of the level for the return of the picture', () => {
      engine.say('problem', { kind: 'context-lost', detail: 'high' });

      engine.say('quality', { level: 'low', reason: 'visitor' });

      expect(scene.picture()).toBe('lost');
    });

    it('writes down what the frames cost, for the ?perf panel', () => {
      const second = {
        frameMs: 6.9,
        slowestFrameMs: 8.3,
        graphicsMs: null,
        drawCalls: 187,
        triangles: 402_113,
        pixels: { width: 1920, height: 1080 },
      };

      engine.say('measured', second);

      expect(tools.measured()).toEqual(second);
    });

    it('hands on every frame, also two that come before the page looks, for the ?bench tour', () => {
      const frames: EngineEvents['frame'][] = [];
      tools.frames.subscribe((frame) => frames.push(frame));

      engine.say('frame', { ms: 16.7, loading: true });
      engine.say('frame', { ms: 33.3, loading: false });

      expect(frames).toEqual([
        { ms: 16.7, loading: true },
        { ms: 33.3, loading: false },
      ]);
    });

    it('collects the problems', () => {
      engine.say('problem', { kind: 'missing-target', detail: 'Bay_04' });
      engine.say('problem', { kind: 'model-failed', detail: 'hall/v1/hall.glb' });

      expect(scene.problems()).toEqual([
        { kind: 'missing-target', detail: 'Bay_04' },
        { kind: 'model-failed', detail: 'hall/v1/hall.glb' },
      ]);
    });
  });
});
