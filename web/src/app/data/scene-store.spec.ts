import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { CarView, Destination } from '../../showroom/contract';
import { PREFERS_REDUCED_MOTION } from '../core/reduced-motion';
import { Preferences } from './preferences';
import { SceneStore } from './scene-store';

describe('SceneStore', () => {
  let scene: SceneStore;
  const reduced = signal(false);

  afterEach(() => localStorage.clear());

  beforeEach(() => {
    localStorage.clear();
    reduced.set(false);
    TestBed.configureTestingModule({
      providers: [{ provide: PREFERS_REDUCED_MOTION, useValue: reduced }],
    });
    scene = TestBed.inject(SceneStore);
  });

  it.each([
    { kind: 'engine-failed', detail: 'It did not come: TypeError: Failed to fetch' },
    { kind: 'model-failed', detail: 'hall/v3/hall.glb: TypeError: Failed to fetch' },
  ] as const)('knows from $detail that the hall did not load', (problem) => {
    expect(scene.failed()).toBe(false);

    scene.report(problem);

    expect(scene.failed()).toBe(true);
    expect(scene.notLoaded()).toEqual([problem]);
  });

  it.each([
    'bmw-m3-1986/v1/far.glb: TypeError: Failed to fetch',
    'hall/v3/light.webp: Error: Not Found',
    'rims/mesh/v1/rim.glb: TypeError: Failed to fetch',
  ])('knows from %s that something is missing, without which the hall goes on', (detail) => {
    scene.report({ kind: 'model-failed', detail });

    expect(scene.failed()).toBe(false);
    expect(scene.notLoaded()).toEqual([{ kind: 'model-failed', detail }]);
  });

  it.each(['missing-target', 'flaw'] as const)(
    'does not take a %s for a failed download: the picture stands without it',
    (kind) => {
      scene.report({ kind, detail: 'Body_Paint' });

      expect(scene.failed()).toBe(false);
      expect(scene.notLoaded()).toEqual([]);
    },
  );

  it('forgets the failed downloads for the next try, and nothing else', () => {
    scene.report({ kind: 'missing-target', detail: 'Body_Paint' });
    scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });
    scene.report({ kind: 'engine-failed', detail: 'offline' });

    scene.tryAgain();

    expect(scene.failed()).toBe(false);
    expect(scene.notLoaded()).toEqual([]);
    expect(scene.problems()).toEqual([{ kind: 'missing-target', detail: 'Body_Paint' }]);
    expect(scene.attempts()).toBe(1);
  });

  it('forgets a file that had not come once it is there, however often it had failed, and no other', () => {
    const [far, lite] = ['bmw-m3-1986/v1/far.glb', 'bmw-m3-1986/v1/lite.glb'];
    for (const file of [far, lite, far]) {
      scene.report({ kind: 'model-failed', detail: `${file}: TypeError: Failed to fetch` });
    }

    scene.solve(far);

    expect(scene.notLoaded().map(({ detail }) => detail)).toEqual([
      `${lite}: TypeError: Failed to fetch`,
    ]);
  });

  describe('a step through the hall', () => {
    const inTheHall = { at: 'hall', position: 0 } as const;

    it('is taken at once by a visitor who stands there', () => {
      scene.arriveAt(inTheHall);

      scene.walk(1);

      expect([scene.step(), scene.stepAhead()]).toEqual([{ by: 1 }, null]);
    });

    // The still picture and the arrows of the dial show long before there is a hall to walk through.
    it('waits for the hall while that still loads, and is one step however often they press', () => {
      scene.walk(1);
      scene.walk(1);
      const before = [scene.step(), scene.stepAhead()];

      scene.arriveAt(inTheHall);

      expect(before).toEqual([null, 1]);
      expect([scene.step(), scene.stepAhead()]).toEqual([{ by: 1 }, null]);
    });

    it('is taken once: the next arrival brings none', () => {
      scene.walk(1);
      scene.arriveAt(inTheHall);
      const step = scene.step();

      scene.arriveAt({ at: 'hall', position: 1 });

      expect(scene.step()).toBe(step);
    });

    it('is forgotten when the visitor goes elsewhere instead', () => {
      scene.walk(1);

      scene.forgetStep();
      scene.arriveAt(inTheHall);

      expect([scene.step(), scene.stepAhead()]).toEqual([null, null]);
    });
  });

  describe('the gesture that the picture teaches', () => {
    const view: CarView = {
      code: 'three-quarter',
      azimuthDeg: 34,
      elevationDeg: 5,
      distanceM: 7,
      targetHeightM: 0.6,
      fovDeg: 32,
      alongM: 0,
    };
    const inTheHall: Destination = { at: 'hall', position: 0 };
    const atTheBmw: Destination = { at: 'car', slug: 'bmw-m3-1986', view };
    const atTheMazda: Destination = { at: 'car', slug: 'mazda-rx7-1992', view };
    const stored = { azimuthDeg: 34, elevationDeg: 5, zoom: 0, byHand: false, ends: [] };
    /** The camera goes there, and the engine says how the car stands, as it does after each arrival at one. */
    const goTo = (place: Destination) => {
      scene.depart(place);
      const onTheWay = scene.hint();
      scene.arriveAt(place);
      if ('slug' in place) {
        scene.seeFrom(stored);
      }
      return [onTheWay, scene.hint()];
    };
    const drag = () => scene.seeFrom({ ...stored, azimuthDeg: 20, byHand: true });
    const zoom = () => scene.seeFrom({ ...stored, zoom: 0.3, byHand: true });

    it('is none while the hall loads, on the street, and where nothing can be drawn', () => {
      const hints = [scene.hint()];

      hints.push(...goTo({ at: 'entrance' }));
      scene.drawNothing();
      hints.push(...goTo(inTheHall));

      expect(hints).toEqual([null, null, null, null, null]);
    });

    it('is in the hall the walk until the first step, and then the way to a car until the first one', () => {
      const hints = [goTo(inTheHall)];
      scene.moveNeedle(1);
      hints.push([scene.hint()]);
      goTo(atTheBmw);
      hints.push(goTo({ at: 'hall', position: 2 }));

      expect(hints).toEqual([[null, 'walk'], ['view'], [null, null]]);
    });

    it('is still the walk for whoever went to a car without one, and nothing after it', () => {
      goTo(inTheHall);
      goTo(atTheBmw);

      const back = goTo({ at: 'hall', position: 2 });
      scene.moveNeedle(3);

      expect([back, scene.hint()]).toEqual([[null, 'walk'], null]);
    });

    // The walk takes such a movement back, wherever the visitor stands (STEP).
    it('is still the walk after a hand has only rested on a touchpad', () => {
      goTo(atTheBmw);
      goTo({ at: 'hall', position: 2 });

      scene.moveNeedle(2.03);
      const resting = scene.hint();
      scene.moveNeedle(1.8);

      expect([resting, scene.hint()]).toEqual(['walk', 'view']);
    });

    // A link leads straight to a car, and so says nothing about the way there from the hall.
    it('is the way to a car also for whoever has come from one', () => {
      goTo(atTheBmw);
      goTo(inTheHall);

      scene.moveNeedle(1);

      expect(scene.hint()).toBe('view');
    });

    it('is at a car the turn until somebody has turned it, and then how to come closer', () => {
      const hints: unknown[] = goTo(atTheBmw);
      drag();
      hints.push(scene.hint());
      zoom();
      hints.push(scene.hint());

      expect(hints).toEqual([null, 'turn', 'zoom', null]);
    });

    it('stays the turn for whoever has only come closer, and says nothing more about that', () => {
      goTo(atTheBmw);
      zoom();
      const closer = scene.hint();
      scene.seeFrom({ ...stored, azimuthDeg: 20, zoom: 0.3, byHand: true });

      expect([closer, scene.hint()]).toEqual(['turn', null]);
    });

    // The wheel zooms out no further than the view shows the car, and a swipe to the side zooms nothing at all.
    it('stays the turn after a turn of the wheel that has changed nothing', () => {
      goTo(atTheBmw);

      scene.seeFrom({ ...stored, byHand: true });

      expect([scene.hint(), scene.ownTurns()]).toEqual(['turn', 0]);
    });

    it('stays how to come closer from the story of a car to its options, because the car stays', () => {
      goTo(atTheBmw);
      drag();

      expect(goTo({ ...atTheBmw, at: 'configure' })).toEqual([null, 'zoom']);
    });

    it('is no more how to come closer once the visitor goes on, or finds the buttons for it', () => {
      const awayAndBack = () => {
        goTo(inTheHall);
        goTo(atTheBmw);
      };
      const goesOn = [
        () => goTo(atTheMazda),
        awayAndBack,
        () => scene.lookAround(),
        () => scene.openPad(),
      ];
      const after = goesOn.map((next) => {
        TestBed.resetTestingModule();
        scene = TestBed.inject(SceneStore);
        goTo(atTheBmw);
        drag();
        const before = scene.hint();
        next();
        return [before, scene.hint()];
      });

      expect(after).toEqual(Array(4).fill(['zoom', null]));
    });
  });

  it('flies, and cuts with a short fade for a visitor who asked the system for less motion', () => {
    const styles = [scene.moveStyle()];

    reduced.set(true);
    styles.push(scene.moveStyle());

    expect(styles).toEqual(['fly', 'cut']);
  });

  it('does what the visitor has chosen in the settings, whatever the system asks for', () => {
    const preferences = TestBed.inject(Preferences);
    const styles: string[] = [];

    for (const [glides, asksForLess] of [
      [true, true],
      [false, false],
    ]) {
      preferences.chooseGlide(glides);
      reduced.set(asksForLess);
      styles.push(scene.moveStyle());
    }

    expect(styles).toEqual(['fly', 'cut']);
  });

  describe('the space that panels take over the picture', () => {
    it('is nothing until a panel says what it takes', () => {
      expect(scene.covered()).toEqual({ top: 0, right: 0, bottom: 0 });
    });

    it('is the most that any panel takes at each edge', () => {
      const card = Symbol('card');
      const dial = Symbol('dial');
      const bar = Symbol('bar');

      scene.cover(card, { top: 0, right: 360, bottom: 0 });
      scene.cover(dial, { top: 0, right: 0, bottom: 96 });
      scene.cover(bar, { top: 52, right: 0, bottom: 0 });
      scene.cover(card, { top: 0, right: 380, bottom: 40 });

      expect(scene.covered()).toEqual({ top: 52, right: 380, bottom: 96 });
    });

    it('forgets a panel that has gone', () => {
      const card = Symbol('card');
      const dial = Symbol('dial');
      scene.cover(card, { top: 0, right: 360, bottom: 0 });
      scene.cover(dial, { top: 0, right: 0, bottom: 96 });

      scene.uncover(card);

      expect(scene.covered()).toEqual({ top: 0, right: 0, bottom: 96 });
    });
  });
});
