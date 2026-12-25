import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { of } from 'rxjs';
import { routes } from '../../app.routes';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { Place } from '../../data/place';
import { SceneStore } from '../../data/scene-store';
import { Visits } from '../../data/visits';

describe('Hall', () => {
  let harness: RouterTestingHarness;
  let scene: SceneStore;
  let place: Place;

  beforeEach(async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        { provide: CatalogueRepository, useValue: { load: () => of(catalogue) } },
      ],
    });
    harness = await RouterTestingHarness.create();
    scene = TestBed.inject(SceneStore);
    place = TestBed.inject(Place);
  });

  afterEach(() => localStorage.clear());

  const go = async (address: string) => {
    await harness.navigateByUrl(address);
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;
  const skip = () => page().querySelector<HTMLButtonElement>('button.skip');
  const press = (key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('asks for the hall, and starts in the doorway', async () => {
    await go('/hall');

    expect(place.now()).toEqual({ at: 'hall', position: 0 });
    expect(TestBed.inject(Title).getTitle()).toBe('The hall · Longhall');
    expect(page().querySelector('h1')?.textContent).toBe('The hall');
  });

  it('comes back to where the visitor stood in the hall, not to where the needle went with them', async () => {
    await go('/hall');
    place.standAt(2);
    scene.moveNeedle(4);

    await go('/credits');
    await go('/hall');

    expect(place.now()).toEqual({ at: 'hall', position: 2 });
  });

  it('asks for no hall any more when another page opens', async () => {
    await go('/hall');

    await go('/credits');

    expect(place.now()).toBeNull();
  });

  it('shows the dial with every car, and above it a card about the place where the visitor stands', async () => {
    await go('/hall');
    const title = () => page().querySelector('app-nearest-car h2')?.textContent;
    const titles = [title()];

    scene.moveNeedle(2);
    await harness.fixture.whenStable();
    titles.push(title());

    expect(
      [...page().querySelectorAll('app-dial a')].map((link) => link.getAttribute('href')),
    ).toEqual(['/cars/porsche-911-turbo-1975', '/cars/bmw-m3-1986', '/cars/mazda-rx7-1992']);
    expect(titles).toEqual(['Three cars are waiting', 'BMW M3']);
  });

  it('remembers that the visitor has been here, once they stand in the hall and not while it loads', async () => {
    const visits = TestBed.inject(Visits);

    await go('/hall');
    const loading = visits.beenInTheHall();
    scene.arriveAt({ at: 'hall', position: 0 });
    TestBed.tick();

    expect([loading, visits.beenInTheHall()]).toEqual([false, true]);
  });

  it('remembers no visit without a picture of the hall, so that the next one begins on the street again', async () => {
    await go('/hall');

    scene.drawNothing();
    scene.arriveAt({ at: 'hall', position: 0 });
    TestBed.tick();

    expect(TestBed.inject(Visits).beenInTheHall()).toBe(false);
  });

  it('says how to walk once the visitor stands in the hall, and no more after the first step', async () => {
    const hint = () =>
      [...page().querySelectorAll('.hint > span')].map(({ textContent }) => textContent);
    await go('/hall');
    const loading = hint();

    scene.arriveAt({ at: 'hall', position: 0 });
    await harness.fixture.whenStable();
    const there = hint();
    scene.moveNeedle(1);
    await harness.fixture.whenStable();

    // Which of the two shows is a matter of the screen: one for a mouse and keys, and one for a finger.
    expect(loading).toEqual([]);
    expect(there).toEqual(['Scroll, drag or press ← → to walk', 'Swipe to walk through the hall']);
    expect(hint()).toEqual([]);
  });

  it('says nothing about walking when there is no picture to walk through', async () => {
    await go('/hall');

    scene.drawNothing();
    scene.arriveAt({ at: 'hall', position: 0 });
    await harness.fixture.whenStable();

    expect(page().querySelector('.hint')).toBeNull();
  });

  describe('while the opening plays', () => {
    beforeEach(async () => {
      await go('/hall');
      scene.playOpening('waiting');
      await harness.fixture.whenStable();
    });

    it('shows only the way to skip it, and the card and the dial once it is over', async () => {
      const waits = () => page().querySelector('.walk')?.classList.contains('later');
      const playing = [waits(), skip()?.textContent.trim()];

      scene.playOpening('over');
      await harness.fixture.whenStable();

      expect(playing).toEqual([true, 'Skip the opening']);
      expect([waits(), skip()]).toEqual([false, null]);
    });

    it('shows the dial instead when the hall did not load, and waits for the opening again after "Try again"', async () => {
      const shown = () => [skip() !== null, page().querySelectorAll('.later').length];
      scene.report({ kind: 'model-failed', detail: 'hall/v1/hall.glb' });
      await harness.fixture.whenStable();
      const failed = shown();

      scene.tryAgain();
      await harness.fixture.whenStable();

      expect(failed).toEqual([false, 0]);
      expect(shown()).toEqual([true, 1]);
    });

    it('goes on when only a part of the hall did not load', async () => {
      scene.playOpening('playing');
      scene.report({ kind: 'model-failed', detail: 'bmw/v1/far.glb' });
      await harness.fixture.whenStable();

      expect(skip()).not.toBeNull();
    });

    it('gives the focus to the heading when its button goes, and leaves it alone elsewhere', async () => {
      const endsWithTheFocusOn = async (element: HTMLElement | null) => {
        element?.focus();
        scene.playOpening('over');
        await harness.fixture.whenStable();
        const { activeElement } = document;
        scene.playOpening('waiting');
        await harness.fixture.whenStable();
        return activeElement;
      };
      const heading = page().querySelector('h1');
      const elsewhere = document.body.appendChild(document.createElement('button'));

      // By itself the browser would drop it, and the next Tab would go to the last line, past all cars.
      expect(await endsWithTheFocusOn(skip())).toBe(heading);
      expect(await endsWithTheFocusOn(elsewhere)).toBe(elsewhere);
      elsewhere.remove();
    });

    it('skips it on a click, and on Escape', () => {
      const before = scene.skips();

      skip()?.click();
      const clicked = scene.skips();
      const taken = press('Escape');

      expect([before, clicked, scene.skips()]).toEqual([0, 1, 2]);
      expect(taken).toBe(true);
    });

    it('leaves Escape to the browser when nothing plays, or with another key', async () => {
      const withAlt = press('Escape', { altKey: true });
      scene.playOpening('over');
      await harness.fixture.whenStable();
      const later = press('Escape');

      expect([withAlt, later, scene.skips()]).toEqual([false, false, 0]);
    });
  });
});
