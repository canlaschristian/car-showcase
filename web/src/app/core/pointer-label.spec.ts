import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Goal } from '../../showroom/contract';
import { catalogue } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { PointerLabel } from './pointer-label';

describe('PointerLabel', () => {
  let label: ComponentFixture<PointerLabel>;
  let scene: SceneStore;
  const bmw: Goal = { thing: 'car', slug: 'bmw-m3-1986' };
  const mazda: Goal = { thing: 'car', slug: 'mazda-rx7-1992' };
  const element = () => label.nativeElement as HTMLElement;
  const words = () => element().textContent.replace(/\s+/g, ' ').trim();
  const pointAt = async (goal: Goal | null) => {
    scene.pointAt(goal);
    await label.whenStable();
    return words();
  };
  const move = (clientX: number, clientY: number) => {
    window.dispatchEvent(new PointerEvent('pointermove', { clientX, clientY }));
    return element().style.translate;
  };
  const press = async (key: string) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key }));
    await label.whenStable();
    return words();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({
      providers: [{ provide: CatalogueRepository, useValue: { load: () => of(catalogue) } }],
    });
    scene = TestBed.inject(SceneStore);
    label = TestBed.createComponent(PointerLabel);
    document.body.append(element());
    // The test lays it out, because its browser does not.
    element().getBoundingClientRect = () => new DOMRect(0, 0, 120, 30);
    await label.whenStable();
  });

  it('says beside the mouse what a click opens: a car, or from the street the hall', async () => {
    const said = [words()];
    for (const goal of [bmw, mazda, { thing: 'doors' } as const, null]) {
      said.push(await pointAt(goal));
    }

    expect(said).toEqual(['', 'View BMW M3', 'View Mazda RX-7', 'Open the hall', '']);
  });

  it('says nothing about a car that is not in the catalogue', async () => {
    expect(await pointAt({ thing: 'car', slug: 'audi-r8-2015' })).toBe('');
  });

  it('is for whoever sees the mouse, and a screen reader hears nothing of it', () => {
    expect(element().getAttribute('aria-hidden')).toBe('true');
  });

  it('comes where the mouse is, and goes with it', async () => {
    move(200, 300);
    await pointAt(bmw);
    const there = element().style.translate;

    expect([there, move(210, 290)]).toEqual(['216px 316px', '226px 306px']);
  });

  // After a reload the browser says over what the mouse is, and nothing of a move before there is one.
  it('comes also beside a mouse that rests there since before the page came', async () => {
    window.dispatchEvent(new PointerEvent('pointerover', { clientX: 200, clientY: 300 }));

    await pointAt(bmw);

    expect(element().style.translate).toBe('216px 316px');
  });

  // The mouse of a laptop with a touch screen stays where it is while a finger opens a panel.
  it('goes with no finger', async () => {
    move(200, 300);
    await pointAt(bmw);

    window.dispatchEvent(
      new PointerEvent('pointermove', { pointerType: 'touch', clientX: 500, clientY: 400 }),
    );

    expect(element().style.translate).toBe('216px 316px');
  });

  it('changes sides where the window ends', async () => {
    await pointAt(bmw);
    const { innerWidth: width, innerHeight: height } = window;

    expect(move(width - 40, height - 20)).toBe(`${width - 176}px ${height - 66}px`);
  });

  // A click takes the words away and brings them back while the page of the car is being built, and to measure anything
  // then makes the browser lay out that page twice.
  it('is measured when its words change, and not when the same ones come back or it goes', async () => {
    const measure = vi.fn(() => new DOMRect(0, 0, 120, 30));
    element().getBoundingClientRect = measure;
    const measured: number[] = [];

    await pointAt(bmw);
    measured.push(measure.mock.calls.length);
    scene.pointAt(null);
    await pointAt({ ...bmw });
    measured.push(measure.mock.calls.length);
    await pointAt(mazda);
    measured.push(measure.mock.calls.length);
    await pointAt(null);
    measured.push(measure.mock.calls.length);

    expect(measured).toEqual([1, 1, 2, 2]);
  });

  it('goes with Escape, until the mouse points at something else', async () => {
    await pointAt(bmw);
    const said = [await press('a'), await press('Escape')];
    move(400, 300);
    await label.whenStable();
    said.push(words(), await pointAt(mazda));

    expect(said).toEqual(['View BMW M3', '', '', 'View Mazda RX-7']);
  });
});
