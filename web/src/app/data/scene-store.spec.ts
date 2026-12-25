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

  it.each(['model-failed', 'engine-failed'] as const)(
    'knows of a %s that something did not load',
    (kind) => {
      expect(scene.failed()).toBe(false);

      scene.report({ kind, detail: 'offline' });

      expect(scene.failed()).toBe(true);
    },
  );

  it.each(['missing-target', 'flaw'] as const)(
    'does not take a %s for a failed download: the picture stands without it',
    (kind) => {
      scene.report({ kind, detail: 'Body_Paint' });

      expect(scene.failed()).toBe(false);
    },
  );

  it('forgets the failed downloads for the next try, and nothing else', () => {
    scene.report({ kind: 'missing-target', detail: 'Body_Paint' });
    scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });
    scene.report({ kind: 'engine-failed', detail: 'offline' });

    scene.tryAgain();

    expect(scene.failed()).toBe(false);
    expect(scene.problems()).toEqual([{ kind: 'missing-target', detail: 'Body_Paint' }]);
    expect(scene.attempts()).toBe(1);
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
      expect(scene.covered()).toEqual({ right: 0, bottom: 0 });
    });

    it('is the most that any panel takes at each edge', () => {
      const card = Symbol('card');
      const dial = Symbol('dial');

      scene.cover(card, { right: 360, bottom: 0 });
      scene.cover(dial, { right: 0, bottom: 96 });
      scene.cover(card, { right: 380, bottom: 40 });

      expect(scene.covered()).toEqual({ right: 380, bottom: 96 });
    });

    it('forgets a panel that has gone', () => {
      const card = Symbol('card');
      const dial = Symbol('dial');
      scene.cover(card, { right: 360, bottom: 0 });
      scene.cover(dial, { right: 0, bottom: 96 });

      scene.uncover(card);

      expect(scene.covered()).toEqual({ right: 0, bottom: 96 });
    });
  });
});
