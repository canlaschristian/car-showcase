import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  RouteReuseStrategy,
  withComponentInputBinding,
} from '@angular/router';
import { NEVER, of, Subject } from 'rxjs';
import { NullShowroom } from '../../showroom/null-showroom';
import { App } from '../app';
import { routes } from '../app.routes';
import { BuildDto } from '../data/api/models';
import { BuildRepository, Opening } from '../data/build-repository';
import { BuildStore } from '../data/build-store';
import { CatalogueRepository } from '../data/catalogue-repository';
import { OwnCars } from '../data/own-cars';
import { SceneStore } from '../data/scene-store';
import { SEED_CATALOGUE } from '../data/seed.testing';
import { SamePage } from './same-page';
import { START_ENGINE } from './showroom-engine';

const ON_ITS_WAY = 'The car that was made for you is on its way.';
const IS_HERE = 'The car that was made for you is here.';
const DID_NOT_COME = 'The car that was made for you did not come.';
const IS_OPEN = 'This car was made for you. Change it as you like: the link keeps the original.';

const CODES =
  'paint-lagoon-blue.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';

/** The blue Porsche from its side, when it cost less than in the seed files. */
const saved: BuildDto = {
  shareCode: '7kq2m9xt',
  carSlug: 'porsche-911-turbo-1975',
  viewCode: 'side',
  lines: CODES.split('.').map((optionCode) => ({
    groupCode: optionCode.slice(0, optionCode.indexOf('-')),
    optionCode,
    label: optionCode,
    price: optionCode === 'paint-lagoon-blue' ? 600 : 0,
  })),
  basePrice: 140_000,
  totalPrice: 140_600,
  savedAtUtc: '2026-11-03T11:30:00Z',
};
const opened = `/cars/porsche-911-turbo-1975/configure?v=side&o=${CODES}`;

describe('A car that somebody has made for the visitor', () => {
  /** What the page asked the database for, and the answers that a test gives. */
  let questions: { code: string; answer: Subject<Opening> }[];
  let page: HTMLElement;
  let settled: () => Promise<void>;
  let router: Router;

  beforeEach(async () => {
    localStorage.clear();
    questions = [];
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: RouteReuseStrategy, useClass: SamePage },
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(SEED_CATALOGUE), latest: () => NEVER },
        },
        {
          provide: BuildRepository,
          useValue: {
            open: (code: string) => {
              const answer = new Subject<Opening>();
              questions.push({ code, answer });
              return answer;
            },
          },
        },
        { provide: START_ENGINE, useValue: () => Promise.resolve(new NullShowroom()) },
      ],
    });
    const app = TestBed.createComponent(App);
    page = app.nativeElement;
    // Only a part of the document gets the focus.
    document.body.append(page);
    router = TestBed.inject(Router);
    router.setUpLocationChangeListener();
    settled = async () => {
      await new Promise((next) => setTimeout(next));
      await app.whenStable();
    };
    await go('/b/7kq2m9xt');
  });

  afterEach(() => {
    page.remove();
    localStorage.clear();
  });

  const go = async (address: string) => {
    await router.navigateByUrl(address);
    await settled();
  };
  const answer = async (opening: Opening) => {
    questions.at(-1)!.answer.next(opening);
    await settled();
  };
  const line = () => page.querySelector<HTMLElement>('app-shared-car-line')!;
  const says = () => line().querySelector('[role=status]')!.textContent.replace(/\s+/g, ' ').trim();
  const button = (name: string) =>
    [...page.querySelectorAll<HTMLElement>('button, a')].find(
      (each) => (each.getAttribute('aria-label') ?? each.textContent).trim() === name,
    );
  const click = async (name: string) => {
    const it = button(name);
    if (!it) {
      throw new Error(`There is no "${name}".`);
    }
    it.focus();
    it.click();
    await settled();
  };
  const lookAround = () => click('Look around the hall meanwhile');

  it('comes while the visitor looks around the hall, and a line on every page says so', async () => {
    expect(says()).toBe('');
    await answer({ state: 'waking' });

    await lookAround();

    expect([router.url, says()]).toEqual(['/hall', ON_ITS_WAY]);
    await go('/about');
    expect(says()).toBe(ON_ITS_WAY);
    expect(questions).toHaveLength(1);
    expect(questions[0].answer.observed).toBe(true);
  });

  it('is offered once it is here, and opens as it was made, at the price of its day', async () => {
    await lookAround();

    await answer({ state: 'here', build: saved });

    // It takes nobody away from what they look at.
    expect([router.url, says()]).toEqual(['/hall', IS_HERE]);
    await click('Open it');
    expect(router.url).toBe(opened);
    expect(page.querySelector('.total [aria-live]')?.textContent).toContain('$140,600');
    expect(says()).toBe(IS_OPEN);

    // Back leads to where they were.
    TestBed.inject(Location).back();
    await settled();
    expect(router.url).toBe('/hall');
  });

  describe('and is one that the visitor has made their own of', () => {
    const own = CODES.replace('lagoon-blue', 'night-black');
    const theirs = `/cars/porsche-911-turbo-1975/configure?v=front&o=${own}`;
    const step = async (where: 'back' | 'forward') => {
      TestBed.inject(Location)[where]();
      await settled();
    };

    /** They have made a black one, look at its front, and open the blue one from the line. */
    beforeEach(async () => {
      await lookAround();
      await go('/cars/porsche-911-turbo-1975/configure?v=front');
      TestBed.inject(BuildStore).choose('paint', 'paint-night-black');
      await settled();
      expect(router.url).toBe(theirs);

      await answer({ state: 'here', build: saved });
      await click('Open it');
      expect(router.url).toBe(opened);
    });

    it('gives way to that one with Back, and is there again with Forward', async () => {
      await step('back');

      expect(router.url).toBe(theirs);
      expect(TestBed.inject(BuildStore).link()).toBe(own);
      expect(says()).toBe('');

      await step('forward');
      expect(router.url).toBe(opened);
      expect(TestBed.inject(BuildStore).link()).toBe(CODES);
    });

    it('stays as they have changed it since, with Back too', async () => {
      const changed = CODES.replace('caliper-black', 'caliper-red');
      TestBed.inject(BuildStore).choose('caliper', 'caliper-red');
      await settled();

      await step('back');

      expect(router.url).toBe(`/cars/porsche-911-turbo-1975/configure?v=side&o=${changed}`);
    });
  });

  it('opens at another car too, without the part of the options that is open there', async () => {
    await lookAround();
    await go('/cars/bmw-m3-1986/configure?quality=low&part=wheels');

    await answer({ state: 'here', build: saved });
    await click('Open it');

    expect(router.url).toBe(`/cars/porsche-911-turbo-1975/configure?quality=low&v=side&o=${CODES}`);
  });

  it('opens by itself for whoever waits on the page of the link, or comes back to it', async () => {
    await lookAround();
    await answer({ state: 'waking' });
    await go('/b/7kq2m9xt');
    expect(questions).toHaveLength(1);
    // The page of the link says it itself.
    expect(says()).toBe('');

    await answer({ state: 'here', build: saved });

    expect([router.url, says()]).toEqual([opened, IS_OPEN]);
  });

  it.each<[string, () => Promise<unknown>]>([
    ['the first choice', () => click('Reset')],
    ['a press on the cross', () => click('Close')],
    ['another car', () => go('/cars/bmw-m3-1986/configure')],
    ['another page', () => go('/hall')],
  ])('says that it may be changed until %s', async (_, act) => {
    await answer({ state: 'here', build: saved });
    expect(says()).toBe(IS_OPEN);

    await act();

    expect(says()).toBe('');
    // Also when the visitor comes back to the car, which still is the one that was made for them.
    await go('/cars/porsche-911-turbo-1975/configure');
    expect(says()).toBe('');
  });

  it('goes on saying so when only the address follows the view or the options', async () => {
    await answer({ state: 'here', build: saved });

    await router.navigate([], { queryParams: { v: 'rear' }, queryParamsHandling: 'merge' });
    await settled();

    expect(says()).toBe(IS_OPEN);
  });

  it('is called nothing special when this browser has made the link itself', async () => {
    TestBed.inject(OwnCars).keepLink({ ...saved, shareCode: 'mine2222' });

    await go('/b/mine2222');

    expect(questions).toHaveLength(1);
    expect([router.url, says()]).toEqual([opened, '']);
    expect(TestBed.inject(BuildStore).saved()?.shareCode).toBe('mine2222');
  });

  it('leaves the visitor alone after a press on the cross, until there is something new', async () => {
    await lookAround();
    await answer({ state: 'waking' });

    await click('Close');
    expect(says()).toBe('');
    // The cross that had the focus is gone.
    expect(document.activeElement).toBe(page.querySelector('h1'));
    await answer({ state: 'database-waking' });
    expect(says()).toBe('');

    await answer({ state: 'here', build: saved });
    expect(says()).toBe(IS_HERE);
    await click('Close');
    expect(says()).toBe('');
  });

  it.each<[string, Opening, string]>([
    ['nobody answers', { state: 'gave-up' }, 'The database does not answer.'],
    ['no car has this link', { state: 'unknown' }, 'There is no car behind this link'],
    [
      'its car has left the showroom',
      { state: 'here', build: { ...saved, carSlug: 'audi-quattro-1980' } },
      'The car behind this link is no longer in the showroom',
    ],
  ])('says that it did not come when %s, and why on the page of the link', async (_, end, why) => {
    await lookAround();

    await answer(end);

    expect(says()).toBe(DID_NOT_COME);
    await click('See why');
    expect([router.url, says()]).toEqual(['/b/7kq2m9xt', '']);
    expect(page.querySelector('main')?.textContent).toContain(why);
    expect(questions).toHaveLength(1);

    // Whoever has read it there does not hear of it again.
    await go('/hall');
    expect(says()).toBe('');
  });

  it('does not say that it did not come to somebody who has read so on the page of the link', async () => {
    await answer({ state: 'unknown' });
    expect(page.querySelector('main')?.textContent).toContain('There is no car behind this link');

    await go('/hall');
    expect(says()).toBe('');
    await go('/about');
    expect(says()).toBe('');
  });

  it('says so when it did not come the second time either', async () => {
    await answer({ state: 'gave-up' });
    await click('Try again');
    await go('/hall');
    expect(says()).toBe(ON_ITS_WAY);

    await answer({ state: 'gave-up' });

    expect(says()).toBe(DID_NOT_COME);
  });

  it('gives way to the car of the next link', async () => {
    await answer({ state: 'waking' });
    await lookAround();
    await click('Close');

    await go('/b/other234');
    await lookAround();

    expect(questions.map(({ code, answer }) => [code, answer.observed])).toEqual([
      ['7kq2m9xt', false],
      ['other234', true],
    ]);
    expect(says()).toBe(ON_ITS_WAY);
  });

  it('does not open on the page of the next link once it is here', async () => {
    await lookAround();
    await answer({ state: 'here', build: saved });

    await go('/b/other234');

    expect(router.url).toBe('/b/other234');
    expect(questions.map(({ code }) => code)).toEqual(['7kq2m9xt', 'other234']);
  });

  it('is told in the middle of what the panel beside the picture leaves free', async () => {
    await lookAround();

    TestBed.inject(SceneStore).cover(Symbol(), { top: 0, right: 400, bottom: 0 });
    await settled();

    expect(line().style.right).toBe('400px');
  });

  it('is told to a screen reader in a line that was there before', async () => {
    const status = line().querySelector('[role=status]');
    await lookAround();
    await answer({ state: 'here', build: saved });

    expect(line().querySelector('[role=status]')).toBe(status);
    // The buttons beside it are no part of what is read out.
    expect(status?.querySelector('button, a')).toBeNull();
  });

  it('gets the focus with the car when the visitor opens it from the page of another one', async () => {
    await lookAround();
    await go('/cars/bmw-m3-1986/configure');
    await answer({ state: 'here', build: saved });

    await click('Open it');

    expect(document.activeElement).toBe(page.querySelector('h1'));
    expect(page.querySelector('h1')?.textContent).toBe('Configure the Porsche 911 Turbo');
  });

  it('has the middle of the picture for itself while it is on its way', async () => {
    // On every other page over the hall a browser without WebGL 2 gets words there, and so does a car that did not load.
    const words = () => page.querySelector('app-showroom-canvas p')?.textContent;
    const scene = TestBed.inject(SceneStore);
    scene.report({ kind: 'model-failed', detail: 'bmw-m3-1986/v1/far.glb: no answer' });
    scene.drawNothing();
    await settled();
    expect(words()).toBeUndefined();

    await lookAround();

    expect(words()).toContain('This browser cannot draw the hall in 3D');
  });
});
