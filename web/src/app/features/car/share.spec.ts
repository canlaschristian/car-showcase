import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { Notes } from '../../core/notes';
import { SidePanels } from '../../core/side-panel';
import { BuildDto } from '../../data/api/models';
import { Saving } from '../../data/build-repository';
import { SEED_CATALOGUE } from '../../data/seed.testing';
import { ShortLinks } from '../../data/short-links';
import { letPopoversWork } from '../../ui/popover.testing';
import { openTheSite, Site, words } from './car-page.testing';

const PORSCHE = '/cars/porsche-911-turbo-1975';
const OPTIONS = `${PORSCHE}/configure`;
const STANDARD =
  'paint-signal-red.finish-gloss.rims-original.caliper-black.headlights-on.taillights-on.accent-white.wall-match';
const BLUE = STANDARD.replace('signal-red', 'lagoon-blue');

/** The blue Porsche from its side, as the database holds it. */
const saved: BuildDto = {
  shareCode: '7kq2m9xt',
  carSlug: 'porsche-911-turbo-1975',
  viewCode: 'side',
  lines: BLUE.split('.').map((optionCode) => ({
    groupCode: optionCode.slice(0, optionCode.indexOf('-')),
    optionCode,
    label: optionCode === 'paint-lagoon-blue' ? 'Lagoon blue' : optionCode,
    price: optionCode === 'paint-lagoon-blue' ? 650 : 0,
  })),
  basePrice: 148_000,
  totalPrice: 148_650,
  savedAtUtc: '2026-12-22T11:30:00Z',
};

describe('Share', () => {
  let site: Site;
  let end: () => void;
  let onThePhone: boolean;
  let written: string[];
  let refuses: boolean;

  beforeEach(() => {
    end = letPopoversWork();
    localStorage.clear();
    onThePhone = false;
    written = [];
    refuses = false;
    const writeText = async (text: string) => {
      if (refuses) {
        throw new DOMException('no', 'NotAllowedError');
      }
      written.push(text);
    };
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(hover: none)' && onThePhone,
    }));
  });

  afterEach(() => {
    end();
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Reflect.deleteProperty(navigator, 'clipboard');
    Reflect.deleteProperty(navigator, 'share');
    localStorage.clear();
  });

  const open = async (address: string, file = SEED_CATALOGUE) => {
    site = await openTheSite(of(file));
    await site.go(address);
  };
  /** Opens the panel with its button in the foot. */
  const share = () => site.click(site.button('Share'));
  const panel = () => site.page().querySelector<HTMLElement>('#share')!;
  const inIt = <T extends HTMLElement>(selector: string) => panel().querySelector<T>(selector)!;
  const buttonIn = (name: string) =>
    [...panel().querySelectorAll('button')].find((button) => words(button)?.startsWith(name));
  const isOpen = () => TestBed.inject(SidePanels).open() === 'share';
  /** What a screen reader gets, part by part: "Copied" on a button is only for the eye. */
  const read = (selector: string) => {
    const copy = inIt(selector).cloneNode(true) as HTMLElement;
    copy.querySelectorAll('[aria-hidden=true]').forEach((node) => node.remove());
    return [...copy.children].map(words).join(' ');
  };
  /** The last word about the build that was sent last, or about an earlier one. */
  const answer = async (saving: Saving, sent = site.sent.at(-1)!) => {
    sent.answer.next(saving);
    await site.settled();
  };
  const long = (view: string, codes: string) => `${location.origin}${OPTIONS}?v=${view}&o=${codes}`;
  const counted = () => {
    const shared = vi.spyOn(TestBed.inject(Notes), 'linkShared');
    return () => shared.mock.calls.length;
  };

  it('opens from the foot of the options, and stands for the car that shows', async () => {
    await open(OPTIONS);
    const before = isOpen();

    await share();

    expect([before, isOpen()]).toEqual([false, true]);
    expect(site.button('Share')?.getAttribute('aria-expanded')).toBe('true');
    expect(words(inIt('h2'))).toBe('Share this 911 Turbo');
    expect(site.button('Save')).toBeUndefined();
  });

  it('is not on the page that tells about the car, where all options come first', async () => {
    await open(PORSCHE);

    expect(site.button('Share')).toBeUndefined();
    expect(site.page().querySelector('#share')).toBeNull();
  });

  it.each([
    ['the standard car by its paint', STANDARD, 'Signal red paint $148,000'],
    [
      'everything that the visitor has chosen, and its price',
      'paint-lagoon-blue.finish-metallic.rims-mesh.taillights-off',
      'Lagoon blue paint, metallic finish, mesh rims, tail lights off $151,350',
    ],
  ])('names %s', async (_, codes, expected) => {
    await open(`${OPTIONS}?o=${codes}`);

    expect(words(inIt('.what'))).toBe(expected);
  });

  describe('the long link', () => {
    const address = () => inIt<HTMLAnchorElement>('.address');

    it('is there at once, with every option and the view', async () => {
      await open(`${OPTIONS}?v=rear&o=paint-lagoon-blue`);

      expect(address().href).toBe(long('rear', BLUE));
      expect(words(inIt('.state'))).toBe('It works at once, for you and for whoever opens it.');
      expect(site.sent).toEqual([]);
    });

    it('opens the whole car, also while the visitor looks at a wheel', async () => {
      await open(`${OPTIONS}?v=rear&o=paint-lagoon-blue`);

      await site.click(site.view('Detail'));

      expect(site.router.url).toContain('v=detail');
      expect(address().href).toBe(long('rear', BLUE));
    });

    it('opens the first view of the whole car for whoever has come to a wheel', async () => {
      await open(`${OPTIONS}?v=detail&o=paint-lagoon-blue`);

      expect(address().href).toBe(long('three-quarter', BLUE));
    });

    it('is copied by a press, which the button says for a moment', async () => {
      await open(`${OPTIONS}?v=side&o=paint-lagoon-blue`);
      await share();
      const shared = counted();
      const button = buttonIn('Copy link')!;
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      button.click();
      await vi.advanceTimersByTimeAsync(0);
      const then = [button.querySelector('.done')?.classList.contains('shows'), spoken()];
      await vi.advanceTimersByTimeAsync(2600);
      const later = [button.querySelector('.done')?.classList.contains('shows'), spoken()];

      expect(written).toEqual([long('side', BLUE)]);
      expect(then).toEqual([true, 'Copied.']);
      expect(later).toEqual([false, '']);
      expect(shared()).toBe(1);
    });

    it('stays for the hand where the browser refuses to copy', async () => {
      refuses = true;
      await open(OPTIONS);
      const shared = counted();
      const refused = 'Your browser refused to copy. Hold the link or right-click it.';

      await site.click(buttonIn('Copy link'));

      expect([words(inIt('.state')), spoken()]).toEqual([refused, refused]);
      expect(shared()).toBe(0);

      refuses = false;
      await site.click(buttonIn('Copy link'));

      expect(words(inIt('.state'))).toMatch(/^It works at once/);
    });

    it('goes to the list of people and apps of a phone', async () => {
      const sent: ShareData[] = [];
      let answers = () => Promise.resolve();
      const send = (data: ShareData) => {
        sent.push(data);
        return answers();
      };
      Object.assign(navigator, { share: send });
      await open(`${OPTIONS}?v=side&o=paint-lagoon-blue`);
      const onAComputer = buttonIn('Send with');
      onThePhone = true;
      await site.go('/hall');
      await site.go(`${OPTIONS}?v=side&o=paint-lagoon-blue`);
      const shared = counted();

      await site.click(buttonIn('Send with'));
      const once = shared();
      // The visitor has closed the list.
      answers = () => Promise.reject(new DOMException('no', 'AbortError'));
      await site.click(buttonIn('Send with'));

      expect(onAComputer).toBeUndefined();
      expect(sent[0]).toEqual({
        title: 'Porsche 911 Turbo in Lagoon blue',
        url: long('side', BLUE),
      });
      expect([once, shared()]).toEqual([1, 1]);
      expect(words(inIt('.state'))).toMatch(/^It works at once/);
    });
  });

  describe('a short link', () => {
    const block = () => read('.short');
    const button = () => inIt<HTMLButtonElement>('.short button');
    const make = () => site.click(buttonIn('Make a short link'));

    beforeEach(() => open(`${OPTIONS}?v=side&o=paint-lagoon-blue`));

    it('comes only when somebody asks for it, and says before what it takes', async () => {
      expect(block()).toBe(
        "Make a short link It keeps today's price in a database that sleeps. Making it and opening it can take two " +
          'minutes.',
      );

      await make();

      expect(site.sent.map((each) => each.build)).toEqual([
        { carSlug: 'porsche-911-turbo-1975', optionCodes: BLUE.split('.'), viewCode: 'side' },
      ]);
    });

    it('is copied with the button that has made it, which so keeps the focus', async () => {
      await share();
      const before = button();
      before.focus();
      const shared = counted();
      await make();
      await answer({ state: 'asking' });
      const meanwhile = [block(), before.getAttribute('aria-disabled')];

      await answer({ state: 'saved', build: saved });

      const short = `${location.host}/b/7kq2m9xt`;
      expect(meanwhile).toEqual(['Make a short link The short link is on its way.', 'true']);
      expect(block()).toBe(`Copy short link ${short} Whoever opens it may wait two minutes.`);
      expect(inIt<HTMLAnchorElement>('.short a').href).toBe(`${location.origin}/b/7kq2m9xt`);
      expect(spoken()).toBe(`The short link is ${short}.`);
      expect(button()).toBe(before);
      expect(document.activeElement).toBe(before);

      await site.click(before);

      expect(written).toEqual([`${location.origin}/b/7kq2m9xt`]);
      expect(shared()).toBe(1);
      // The long one stays.
      expect(inIt<HTMLAnchorElement>('.address').href).toBe(long('side', BLUE));
    });

    it('says that it is copied for its own moment, also right after the long one', async () => {
      await make();
      await answer({ state: 'saved', build: saved });
      const says = () =>
        [buttonIn('Copy link')!, button()].map((each) =>
          each.querySelector('.done')?.classList.contains('shows'),
        );
      vi.useFakeTimers({ toFake: ['setTimeout'] });

      buttonIn('Copy link')!.click();
      await vi.advanceTimersByTimeAsync(2000);
      const first = says();
      button().click();
      // The moment of the long one is over now.
      await vi.advanceTimersByTimeAsync(600);
      const then = says();
      await vi.advanceTimersByTimeAsync(2000);

      expect(first).toEqual([true, false]);
      expect(then).toEqual([false, true]);
      expect(says()).toEqual([false, false]);
    });

    it.each<[Saving, string]>([
      [
        { state: 'waking' },
        'The short link is on its way. That can take two minutes. You may close this: it will be here.',
      ],
      [
        { state: 'database-waking' },
        'The short link is on its way. That can take two minutes. You may close this: it will be here.',
      ],
      [{ state: 'unreachable' }, 'The database does not answer yet. Trying again.'],
      [{ state: 'limit' }, 'Ten short links a minute is the limit. This one follows in a minute.'],
      [
        { state: 'refused', why: 'The car has no option "rims-mesh".' },
        'This car cannot be saved. The car has no option "rims-mesh".',
      ],
      [
        { state: 'used-up' },
        'Short links are back on 1 January, when the free database opens again. The long link works.',
      ],
    ])('says what it waits for, or why there is none: %o', async (state, expected) => {
      vi.setSystemTime(new Date('2026-12-25T10:00:00Z'));
      await make();

      await answer(state);

      expect(block()).toBe(`Make a short link ${expected}`);
      expect(spoken()).toBe(expected);
      expect(button().getAttribute('aria-disabled')).toBe('true');
      await site.click(button());
      expect(site.sent).toHaveLength(1);
    });

    it('can be asked for again once the page has given up', async () => {
      await make();
      await answer({ state: 'gave-up' });
      const gaveUp = block();

      await site.click(buttonIn('Try again'));

      expect(gaveUp).toBe('Try again Short links do not work at the moment. Your long link does.');
      expect(site.sent.map(({ id }) => id)).toEqual([site.sent[0].id, site.sent[0].id]);
    });

    it('says which price it keeps when the car costs something else by now', async () => {
      await site.go('/hall');
      site.build.openSaved({ ...saved, totalPrice: 140_600, savedAtUtc: '2026-11-03T11:30:00Z' });

      await site.go(`${OPTIONS}?v=side&o=${BLUE}`);

      // Whoever opens the long link sees the price of today.
      expect(words(inIt('.what'))).toBe('Lagoon blue paint $148,650');
      expect(block()).toBe(
        `Copy short link ${location.host}/b/7kq2m9xt It keeps the price of 3 Nov 2026, $140,600. Whoever opens ` +
          'it may wait two minutes.',
      );
    });
  });

  describe('the button in the foot', () => {
    const news = () => site.page().querySelector('app-car-foot .mark.on');
    const says = () => site.all('app-car-foot [role=status]').map(words).join('');

    it('has a dot once a short link is here that nobody has seen', async () => {
      await open(OPTIONS);
      await share();
      await site.click(buttonIn('Make a short link'));
      await answer({ state: 'database-waking' });
      await site.press('Escape');
      const waits = news();

      await answer({ state: 'saved', build: saved });
      const came = [site.button('Share')?.getAttribute('aria-label'), says()];
      const shows = news();
      await share();

      expect(waits).toBeNull();
      expect(shows).not.toBeNull();
      expect(came).toEqual(['Share, the short link is here', 'Share: the short link is here.']);
      expect(news()).toBeNull();
      expect(TestBed.inject(ShortLinks).news()).toBeNull();
    });

    it('has none for a link that comes while the panel is open', async () => {
      await open(OPTIONS);
      await share();
      await site.click(buttonIn('Make a short link'));

      await answer({ state: 'saved', build: saved });
      await site.press('Escape');

      expect(news()).toBeNull();
    });

    it('says so when no link has come', async () => {
      await open(OPTIONS);
      await site.click(buttonIn('Make a short link'));

      await answer({ state: 'gave-up' });

      expect(site.button('Share')?.getAttribute('aria-label')).toBe(
        'Share, no short link has come',
      );
    });
  });

  describe('the short links of the visitor', () => {
    const bmw: BuildDto = {
      ...saved,
      shareCode: 'bbbbbbbb',
      carSlug: 'bmw-m3-1986',
      totalPrice: 92_000,
      savedAtUtc: '2026-11-03T11:30:00Z',
    };
    const keep = (...builds: BuildDto[]) =>
      localStorage.setItem('longhall.links', JSON.stringify(builds));
    const list = () => [...panel().querySelectorAll<HTMLElement>('.others li')];

    it('stand below, each with its car, its price and its day, except the one of this car', async () => {
      keep(saved, bmw);

      await open(`${OPTIONS}?v=side&o=${BLUE}`);

      expect(list().map(words)).toEqual(['BMW M3 $92,000, 3 Nov 2026']);
      expect(list()[0].querySelector('a')?.getAttribute('href')).toBe('/b/bbbbbbbb');
      expect(list()[0].querySelector('img')?.getAttribute('src')).toContain(
        'bmw-m3-1986-paint-lagoon-blue',
      );
      expect(buttonIn('Copy short link')).toBeDefined();

      const button = list()[0].querySelector('button')!;
      expect(button.getAttribute('aria-label')).toBe('Copy the short link of the BMW M3');
      await site.click(button);

      expect(written).toEqual([`${location.origin}/b/bbbbbbbb`]);
      expect(spoken()).toBe('Copied.');
    });

    it('stand there from the moment on when somebody asks for one, whatever they look at then', async () => {
      await open(`${OPTIONS}?v=side&o=${BLUE}`);
      await site.click(buttonIn('Make a short link'));
      await answer({ state: 'database-waking' });
      const itself = list();

      await site.click(site.radio('Mesh + $1,800'));

      expect(itself).toEqual([]);
      expect(words(inIt('.short'))).toMatch(/^Make a short link It keeps today's price/);
      expect(list().map(words)).toEqual(['Porsche 911 Turbo On its way']);
      expect(list()[0].querySelector('button')).toBeNull();
    });

    it('leave out a car that has left the showroom', async () => {
      keep(bmw);

      await open(OPTIONS, {
        ...SEED_CATALOGUE,
        cars: SEED_CATALOGUE.cars.filter(({ card }) => card.slug !== 'bmw-m3-1986'),
      });

      expect(panel().querySelector('.others')).toBeNull();
    });
  });

  it('says what this browser keeps, and that nobody else does', async () => {
    await open(OPTIONS);

    expect(words(inIt('.kept'))).toBe(
      'This browser keeps your cars as you made them. No account, and nothing about you is stored.',
    );
  });

  /** What a screen reader gets to hear in the panel. */
  const spoken = () => words(inIt('[role=status]'));
});
