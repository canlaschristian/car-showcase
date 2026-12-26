import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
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

    // The still picture and the button "Walk in" show long before there is a hall to walk through.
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
