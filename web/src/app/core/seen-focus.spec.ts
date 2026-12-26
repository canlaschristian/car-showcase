import { TestBed } from '@angular/core/testing';
import { letPopoversWork } from '../ui/popover.testing';
import { SeenFocus } from './seen-focus';

describe('SeenFocus', () => {
  let end: () => void;
  const find = (id: string) => document.getElementById(id)!;
  const isOpen = (id: string) => find(id).matches(':popover-open');
  /** What the browser draws next, after it has scrolled to what has the focus. */
  const nextPicture = () => new Promise(requestAnimationFrame);

  beforeEach(() => {
    end = letPopoversWork();
    document.body.innerHTML = `
      <button id="under"></button>
      <button id="beside"></button>
      <button id="touching"></button>
      <button id="lower"></button>
      <div id="list" popover="auto"><button id="car"></button></div>
      <div id="settings" popover="manual"><button id="switch"></button></div>`;
    const boxes: Record<string, [left: number, top: number, width: number, height: number]> = {
      list: [100, 52, 400, 300],
      car: [110, 60, 380, 44],
      settings: [966, 52, 400, 500],
      switch: [980, 100, 370, 44],
      under: [120, 200, 100, 44],
      beside: [600, 200, 100, 44],
      touching: [497, 200, 100, 44],
      lower: [1200, 900, 100, 44],
    };
    for (const [id, box] of Object.entries(boxes)) {
      find(id).getBoundingClientRect = () => new DOMRect(...box);
    }
    TestBed.inject(SeenFocus);
  });

  afterEach(() => {
    end();
    document.body.innerHTML = '';
  });

  it('closes a list that lies over what gets the focus, and leaves the focus there', async () => {
    find('list').showPopover();

    find('under').focus();
    await nextPicture();

    expect(isOpen('list')).toBe(false);
    expect(document.activeElement).toBe(find('under'));
  });

  it('leaves it open as long as the focus is in it, beside it or only at its edge', async () => {
    find('list').showPopover();
    find('settings').showPopover();

    for (const id of ['car', 'switch', 'beside', 'touching']) {
      find(id).focus();
      await nextPicture();

      expect([id, isOpen('list'), isOpen('settings')]).toEqual([id, true, true]);
    }
  });

  it('leaves a panel open that opens over the button that has opened it', async () => {
    find('under').focus();
    find('list').showPopover();
    await nextPicture();

    expect(isOpen('list')).toBe(true);
  });

  it('looks where the focus is once the browser has scrolled to it, and closes only what lies there', async () => {
    find('list').showPopover();
    find('settings').showPopover();

    find('lower').focus();
    find('lower').getBoundingClientRect = () => new DOMRect(1200, 500, 100, 44);
    await nextPicture();

    expect([isOpen('list'), isOpen('settings')]).toEqual([true, false]);
  });

  it('looks once more after that picture, because Safari can scroll only then', async () => {
    find('settings').showPopover();

    find('lower').focus();
    await nextPicture();
    expect(isOpen('settings')).toBe(true);

    find('lower').getBoundingClientRect = () => new DOMRect(1200, 500, 100, 44);
    await new Promise((resolve) => setTimeout(resolve));

    expect(isOpen('settings')).toBe(false);
  });
});
