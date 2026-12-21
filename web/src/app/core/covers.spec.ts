import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SceneStore } from '../data/scene-store';
import { Covers } from './covers';

@Component({
  imports: [Covers],
  template: `@if (shown()) {
    <div appCovers>Panel</div>
  }`,
})
class Page {
  readonly shown = signal(true);
}

describe('Covers', () => {
  const box = (left: number, top: number, width: number, height: number) => () =>
    new DOMRect(left, top, width, height);

  /** A window of 1280 by 720 CSS pixels, and a panel at a place in it. */
  const start = async (place: () => DOMRect) => {
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 1280,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 720,
      configurable: true,
    });
    HTMLElement.prototype.getBoundingClientRect = place;
    const page = TestBed.createComponent(Page);
    await page.whenStable();
    return page;
  };

  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).getBoundingClientRect;
  });

  it('says how much a panel on the right takes from the right edge', async () => {
    await start(box(900, 80, 340, 400));

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 380, bottom: 0 });
  });

  it('says how much a panel at the bottom takes from the bottom edge', async () => {
    await start(box(0, 600, 1280, 120));

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 0, bottom: 120 });
  });

  it('says the same for a tall panel at the bottom of a phone, whose top is in the upper half', async () => {
    await start(box(16, 300, 1248, 400));

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 0, bottom: 420 });
  });

  it('says the same for a panel that lies on another at the bottom, and reaches into the lower half', async () => {
    await start(box(16, 200, 1248, 200));

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 0, bottom: 520 });
  });

  it('takes nothing for a panel that stays in the upper half', async () => {
    await start(box(0, 0, 1280, 120));

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 0, bottom: 0 });
  });

  it('gives the space back when the panel goes', async () => {
    const page = await start(box(900, 80, 340, 400));

    page.componentInstance.shown.set(false);
    await page.whenStable();

    expect(TestBed.inject(SceneStore).covered()).toEqual({ right: 0, bottom: 0 });
  });
});
