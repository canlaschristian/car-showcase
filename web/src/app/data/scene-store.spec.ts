import { TestBed } from '@angular/core/testing';
import { SceneStore } from './scene-store';

describe('SceneStore', () => {
  let scene: SceneStore;

  beforeEach(() => (scene = TestBed.inject(SceneStore)));

  it('knows that a file did not load', () => {
    expect(scene.failed()).toBe(false);

    scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });

    expect(scene.failed()).toBe(true);
  });

  it('does not take a wrong name in the data for a failed download', () => {
    scene.report({ kind: 'missing-target', detail: 'Body_Paint' });

    expect(scene.failed()).toBe(false);
  });

  it('forgets the failed downloads for the next try, and nothing else', () => {
    scene.report({ kind: 'missing-target', detail: 'Body_Paint' });
    scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });

    scene.tryAgain();

    expect(scene.failed()).toBe(false);
    expect(scene.problems()).toEqual([{ kind: 'missing-target', detail: 'Body_Paint' }]);
    expect(scene.attempts()).toBe(1);
  });
});
