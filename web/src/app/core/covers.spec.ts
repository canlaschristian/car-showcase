import { Component, signal, Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { SceneStore } from '../data/scene-store';
import { Covers } from './covers';

@Component({
  imports: [Covers],
  template: `@if (shown()) {
    <section [style.position]="pinned() ? 'fixed' : null"><div appCovers>Panel</div></section>
  }`,
})
class Page {
  readonly shown = signal(true);
  readonly pinned = signal(false);
}

/** The bar on top lies over every picture, and says itself where it counts. */
@Component({ imports: [Covers], template: `<header [appCovers]="atCar()">Bar</header>` })
class Bar {
  readonly atCar = signal(false);
}

describe('Covers', () => {
  const box = (left: number, top: number, width: number, height: number) => () =>
    new DOMRect(left, top, width, height);

  /** A window of 1280 by 720 CSS pixels, and a panel at a place in it. */
  const start = async <T>(place: () => DOMRect, of: Type<T>) => {
    Object.defineProperty(document.documentElement, 'clientWidth', {
      value: 1280,
      configurable: true,
    });
    Object.defineProperty(document.documentElement, 'clientHeight', {
      value: 720,
      configurable: true,
    });
    HTMLElement.prototype.getBoundingClientRect = place;
    const page = TestBed.createComponent(of);
    await page.whenStable();
    return page;
  };

  const covered = () => TestBed.inject(SceneStore).covered();

  const scrollTo = (y: number) => {
    Object.defineProperty(window, 'scrollY', { value: y, configurable: true });
    dispatchEvent(new Event('scroll'));
  };

  afterEach(() => {
    delete (HTMLElement.prototype as Partial<HTMLElement>).getBoundingClientRect;
    scrollTo(0);
  });

  it('says how much a panel on the right takes from the right edge', async () => {
    await start(box(900, 80, 340, 400), Page);

    expect(covered()).toEqual({ top: 0, right: 380, bottom: 0 });
  });

  it('says the same for a panel that takes more than half of a small window', async () => {
    await start(box(600, 52, 680, 668), Page);

    expect(covered()).toEqual({ top: 0, right: 680, bottom: 0 });
  });

  it('says how much a panel at the bottom takes from the bottom edge', async () => {
    await start(box(0, 600, 1280, 120), Page);

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 120 });
  });

  it('says the same for words in the middle of a very wide window, which begin behind a third of it', async () => {
    await start(box(480, 560, 320, 160), Page);

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 160 });
  });

  it('says the same for a tall panel at the bottom of a phone, whose top is in the upper half', async () => {
    await start(box(16, 300, 1248, 400), Page);

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 420 });
  });

  it('says the same for a panel that lies on another at the bottom', async () => {
    await start(box(16, 400, 1248, 100), Page);

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 320 });
  });

  it('says the same for one in the upper half of a small phone, whose other panels take the lower half', async () => {
    await start(box(16, 250, 1248, 46), Page);

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 470 });
  });

  it('says how much a bar takes from the top edge, and only where it counts', async () => {
    const page = await start(box(0, 0, 1280, 52), Bar);
    const inTheHall = covered();

    page.componentInstance.atCar.set(true);
    await page.whenStable();
    const atTheCar = covered();
    page.componentInstance.atCar.set(false);
    await page.whenStable();

    expect(atTheCar).toEqual({ top: 52, right: 0, bottom: 0 });
    expect([inTheHall, covered()]).toEqual(Array(2).fill({ top: 0, right: 0, bottom: 0 }));
  });

  describe('on a page that scrolls over the picture', () => {
    // Its panel begins at 500 px. Scrolled by 200 px it shows at 300 px.
    const scrolled = box(0, 300, 1280, 900);

    it('takes what a panel covers before anybody scrolls, so the picture stays where it is', async () => {
      scrollTo(200);

      await start(scrolled, Page);

      expect(covered()).toEqual({ top: 0, right: 0, bottom: 220 });
    });

    it('takes what a panel covers that stays in its place there', async () => {
      const page = await start(scrolled, Page);
      page.componentInstance.pinned.set(true);
      await page.whenStable();
      scrollTo(200);
      dispatchEvent(new Event('resize'));

      expect(covered()).toEqual({ top: 0, right: 0, bottom: 420 });
    });
  });

  it('gives the space back when the panel goes', async () => {
    const page = await start(box(900, 80, 340, 400), Page);

    page.componentInstance.shown.set(false);
    await page.whenStable();

    expect(covered()).toEqual({ top: 0, right: 0, bottom: 0 });
  });
});
