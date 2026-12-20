import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of, Subject } from 'rxjs';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { SceneBridge } from './scene-bridge';
import { OptionEffect } from '../../showroom/contract';
import { effectsOf } from '../data/chosen-effects';

/** The colours that effects give, in a few words. */
const colours = (effects: readonly OptionEffect[]) =>
  effects.map(({ targetName, color }) => `${targetName} ${color}`).join(', ');

const threeCars =
  'load porsche-911-turbo-1975 at Bay_01, bmw-m3-1986 at Bay_02, mazda-rx7-1992 at Bay_03';

describe('SceneBridge', () => {
  let engine: ScriptedShowroom;
  let scene: SceneStore;
  let bridge: SceneBridge;

  const start = (file = of(catalogue)) => {
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => file } }],
    });
    engine = new ScriptedShowroom();
    scene = TestBed.inject(SceneStore);
    bridge = TestBed.inject(SceneBridge);
  };
  const told = (start: string) => engine.told.filter((command) => command.startsWith(start));

  describe('commands', () => {
    it('sends the engine to the place of the address', () => {
      start();
      scene.destination.set({ at: 'hall', position: 0 });

      bridge.attach(engine);
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 0']);
    });

    it('sends it on when the address names another place', () => {
      start();
      scene.destination.set({ at: 'hall', position: 0 });
      bridge.attach(engine);
      TestBed.tick();

      scene.destination.set({ at: 'hall', position: 2 });
      TestBed.tick();

      expect(told('go to')).toEqual(['go to hall 0', 'go to hall 2']);
    });

    it('does not send it twice to a place that the address only repeats', () => {
      start();
      scene.destination.set({ at: 'hall', position: 2 });
      bridge.attach(engine);
      TestBed.tick();

      scene.destination.set({ at: 'hall', position: 2 });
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

    it('lets the engine try the options that the ?perf panel chose for a car', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      const blue = effectsOf(catalogue.cars[1], { paint: 'paint-lagoon-blue' });

      scene.tried.set({ slug: 'bmw-m3-1986', effects: blue });
      TestBed.tick();

      expect(told('change')).toEqual(['change bmw-m3-1986']);
      expect(engine.chosen.get('bmw-m3-1986')).toEqual(blue);
    });

    it('hands over the name that the ?perf panel tries on the light wall of a car', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      scene.triedWallText.set({ slug: 'bmw-m3-1986', text: 'WWWWWWWWWWWWWWWW' });
      TestBed.tick();

      expect(told('load')).toHaveLength(2);
      expect(engine.loaded.map(({ wallText }) => wallText)).toEqual([
        '911 TURBO',
        'WWWWWWWWWWWWWWWW',
        'RX-7',
      ]);
    });

    it('leaves the light walls to the engine until the ?perf panel fades them', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();
      const untouched = engine.told.filter((command) => command.includes('walls'));

      scene.wallsLit.set(false);
      TestBed.tick();
      scene.wallsLit.set(true);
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

    it('leaves the level to the engine until one is chosen', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      expect(told('quality')).toEqual([]);
    });

    it('sends the level that was chosen, also to an engine that comes later', () => {
      start();
      scene.chosenQuality.set('low');
      bridge.attach(engine);
      TestBed.tick();

      scene.chosenQuality.set('high');
      TestBed.tick();

      expect(told('quality')).toEqual(['quality low', 'quality high']);
    });

    it('tells an engine nothing more after it was taken away', () => {
      start();
      bridge.attach(engine);
      TestBed.tick();

      bridge.detach();
      scene.destination.set({ at: 'hall', position: 1 });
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

    it('writes down where in the hall the visitor is', () => {
      engine.say('hallPosition', 2.5);

      expect(scene.hallPosition()).toBe(2.5);
    });

    it('writes down the quality level', () => {
      engine.say('quality', { level: 'low', reason: 'start' });

      expect(scene.quality()).toBe('low');
    });

    it('writes down what the frames cost, for the ?perf panel', () => {
      const second = {
        frameMs: 6.9,
        slowestFrameMs: 8.3,
        graphicsMs: null,
        drawCalls: 187,
        triangles: 402_113,
      };

      engine.say('measured', second);

      expect(scene.measured()).toEqual(second);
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
