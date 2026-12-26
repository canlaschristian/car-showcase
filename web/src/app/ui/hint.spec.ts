import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Gesture } from '../data/scene-store';
import { Hint } from './hint';

describe('Hint', () => {
  let hint: ComponentFixture<Hint>;
  const element = () => hint.nativeElement as HTMLElement;
  /** The words for a mouse and those for a finger. Which of them show is a matter of the screen. */
  const words = () =>
    ['.with-mouse', '.with-finger'].map((each) =>
      element().querySelector(each)?.textContent.replace(/\s+/g, ' ').trim(),
    );
  const show = async (gesture: Gesture | null) => {
    hint.componentRef.setInput('gesture', gesture);
    await hint.whenStable();
    return words();
  };

  beforeEach(() => {
    hint = TestBed.createComponent(Hint);
  });

  it.each([
    ['walk', ['Scroll to walk', 'Swipe to walk']],
    ['view', ['Click a car to view it', 'Tap a car to view it']],
    ['turn', ['Drag to rotate', 'Swipe to rotate']],
    ['zoom', ['Scroll to zoom', 'Pinch to zoom']],
  ] as const)('says "%s" in a few words, for a mouse and for a finger', async (gesture, both) => {
    expect(await show(gesture)).toEqual(both);
  });

  it('draws the gesture beside its words, and a screen reader reads only these', async () => {
    await show('turn');

    const signs = [...element().querySelectorAll('svg')];
    expect(signs.map((sign) => sign.getAttribute('aria-hidden'))).toEqual(['true', 'true']);
    expect(signs.every((sign) => sign.querySelector('path') !== null)).toBe(true);
  });

  it('shows one gesture after the other, and nothing when there is none to teach', async () => {
    const before = await show(null);
    await show('walk');
    await show('view');
    const lines = element().querySelectorAll('p').length;
    const after = await show(null);

    expect([before, lines, after]).toEqual([[undefined, undefined], 1, [undefined, undefined]]);
  });

  it('says something else in the place of a gesture, such as why nothing happens yet', async () => {
    await show('walk');
    const lines = () => [...element().querySelectorAll('p')].map((p) => p.textContent.trim());

    hint.componentRef.setInput('words', 'You will walk in later.');
    await hint.whenStable();

    expect(lines()).toEqual(['You will walk in later.']);
    expect(element().querySelector('svg')).toBeNull();
  });

  it('lets its signs stand still for whoever asked for less motion', async () => {
    await show('walk');
    const isStill = () => element().querySelector('p')!.classList.contains('calm');
    const before = isStill();

    hint.componentRef.setInput('still', true);
    await hint.whenStable();

    expect([before, isStill()]).toEqual([false, true]);
  });
});
