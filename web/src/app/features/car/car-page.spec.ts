import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { NEVER } from 'rxjs';
import { Turned } from '../../../showroom/contract';
import { CarDto, OptionDto } from '../../data/api/models';
import { catalogue, VIEWS } from '../../data/catalogue.testing';
import { SEED_CARS, SEED_CATALOGUE } from '../../data/seed.testing';
import { viewOf } from '../../data/views';
import { openTheSite, Site, words } from './car-page.testing';

const BMW = '/cars/bmw-m3-1986';
const PORSCHE = '/cars/porsche-911-turbo-1975';
const [, bmw] = catalogue.cars;

describe('The page of a car', () => {
  let site: Site;
  const title = () => TestBed.inject(Title).getTitle();

  // The browser keeps what a visitor makes, and each test is a visitor of its own.
  beforeEach(() => localStorage.clear());

  afterEach(() => localStorage.clear());

  it('shows the car as the visitor has made it on an earlier visit', async () => {
    localStorage.setItem('longhall.cars', '{"bmw-m3-1986": "paint-lagoon-blue"}');
    site = await openTheSite(catalogue);

    await site.go(`${BMW}/configure?v=side`);

    expect(site.router.url).toBe(`${BMW}/configure?v=side&o=paint-lagoon-blue`);
    expect(site.radio('Lagoon blue + $650')?.checked).toBe(true);
  });

  describe('with a few cars', () => {
    beforeEach(async () => {
      site = await openTheSite(catalogue);
    });

    /** The option that the car shows in the group of its paint. */
    const paint = () =>
      site.build.choices().find(({ group }) => group.code === 'paint')?.option.code;
    /** The BMW with other paints than in the file. */
    const paints = bmw.optionGroups[0].options;
    const withPaints = (options: OptionDto[]): CarDto => ({
      ...bmw,
      optionGroups: [{ ...bmw.optionGroups[0], options }],
    });
    /** The view buttons that are marked. */
    const marked = () =>
      site
        .all('[aria-label=Views] button')
        .filter((button) => button.getAttribute('aria-pressed') === 'true')
        .map(words);
    /** The visitor has turned the car, and the engine says so. */
    const turn = async (turned: Turned) => {
      site.scene.seeFrom({ ...turned, byHand: true, ends: [] });
      await site.settled();
    };
    const TURNED: Turned = { azimuthDeg: 20, elevationDeg: 10, zoom: 0.4 };

    it('stops the camera at the car in its first view', async () => {
      await site.go(BMW);

      expect(site.place.now()).toEqual({
        at: 'car',
        slug: 'bmw-m3-1986',
        view: viewOf(bmw, 'three-quarter'),
      });
      expect(title()).toBe('BMW M3 · Longhall');
    });

    it('stops it there with the options too, in the view that the address names', async () => {
      await site.go(`${BMW}/configure?v=side`);

      expect(site.place.now()).toEqual({
        at: 'configure',
        slug: 'bmw-m3-1986',
        view: viewOf(bmw, 'side'),
      });
      expect(title()).toBe('Configure the BMW M3 · Longhall');
    });

    it('starts the options in the first view when the address names none, or one that the car does not have', async () => {
      await site.go(`${BMW}/configure`);
      const none = site.place.now();
      await site.go(`${PORSCHE}/configure?v=underneath`);

      expect(none).toMatchObject({ at: 'configure', view: viewOf(bmw, 'three-quarter') });
      expect(site.place.now()).toMatchObject({ view: { code: 'three-quarter' } });
      // The address names the view that the camera shows.
      expect(site.router.url).toBe(`${PORSCHE}/configure?v=three-quarter&o=paint-signal-red`);
    });

    it('takes the first view and the first choices of an address that holds them twice', async () => {
      await site.go(`${BMW}/configure?v=side&v=top&o=paint-lagoon-blue&o=paint-signal-red`);

      expect(site.place.now()).toMatchObject({ view: { code: 'side' } });
      expect(paint()).toBe('paint-lagoon-blue');
    });

    it('goes up with Escape: from the options to the car, and from there to the hall', async () => {
      await site.go(`${BMW}/configure?v=rear`);

      await site.press('Escape');
      const car = site.router.url;
      await site.press('Escape');

      expect([car, site.router.url]).toEqual([BMW, '/hall']);
    });

    it('leaves Escape to a field that has the focus', async () => {
      await site.go(BMW);
      const field = document.body.appendChild(document.createElement('input'));

      await site.press('Escape', field);
      field.remove();

      expect(site.router.url).toBe(BMW);
    });

    it('does nothing at a number or a letter, which speech control presses for many a word', async () => {
      await site.go(`${BMW}/configure?v=side`);
      const before = site.router.url;

      for (const key of ['1', '2', '5', 'v', 'r', 's']) {
        await site.press(key);
      }

      expect(site.router.url).toBe(before);
      expect(site.place.now()).toMatchObject({ view: { code: 'side' } });
    });

    it.each(['', '/configure?v=side&o=paint-signal-red'])(
      'says so for a car that is not in the showroom, at /cars/…%s',
      async (end) => {
        await site.go(`/cars/lada-niva-1977${end}`);

        expect(site.text('h1')).toBe('This car is not in the showroom');
        expect(title()).toBe('No such car · Longhall');
        expect(site.place.now()).toBeNull();
        expect(site.questions).toEqual({});
      },
    );

    it('asks for no car any more when another page opens', async () => {
      await site.go(`${BMW}/configure`);

      await site.go('/credits');

      expect(site.place.now()).toBeNull();
      expect(site.build.slug()).toBeNull();
    });

    describe('its address', () => {
      it('holds the view and every choice of the options, without a new step in the history', async () => {
        const navigate = vi.spyOn(site.router, 'navigate');

        await site.go(`${BMW}/configure`);

        expect(site.router.url).toBe(`${BMW}/configure?v=three-quarter&o=paint-signal-red`);
        expect(navigate.mock.calls.at(-1)?.[1]).toMatchObject({
          replaceUrl: true,
          // On a low window the page scrolls, and stays where it is.
          scroll: 'manual',
        });
      });

      it('stays short on the page that tells about the car, also after a choice there', async () => {
        await site.go(BMW);

        await site.click(site.radio('Lagoon blue + $650'));

        expect(paint()).toBe('paint-lagoon-blue');
        expect(site.router.url).toBe(BMW);
      });

      it('keeps true there what a link brought: its view and its choices', async () => {
        await site.go(`${BMW}?o=paint-lagoon-blue&quality=low`);
        expect([paint(), site.router.url]).toEqual([
          'paint-lagoon-blue',
          `${BMW}?o=paint-lagoon-blue&quality=low`,
        ]);

        await site.click(site.radio('Signal red'));

        expect(site.router.url).toBe(`${BMW}?quality=low&o=paint-signal-red`);
      });

      it('shows the choices that it names, and keeps its other parameters', async () => {
        await site.go(`${BMW}/configure?quality=low&v=side&o=paint-lagoon-blue`);

        await site.click(site.radio('Signal red'));

        expect(site.router.url).toBe(`${BMW}/configure?quality=low&v=side&o=paint-signal-red`);
      });

      it('keeps the choices of a car when the visitor goes to the next car and back', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-lagoon-blue`);

        await site.go('/cars/mazda-rx7-1992/configure?v=side');
        expect(site.router.url).toBe('/cars/mazda-rx7-1992/configure?v=side&o=paint-signal-red');
        expect(site.build.linkFor('bmw-m3-1986')).toBe('paint-lagoon-blue');

        await site.go(`${BMW}/configure?v=side`);
        expect(paint()).toBe('paint-lagoon-blue');
      });

      it('keeps what the visitor has made of the car when the browser goes back to its options', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-signal-red`);
        await site.go(BMW);
        await site.click(site.radio('Lagoon blue + $650'));
        await site.click(site.view('Front'));

        // The browser brings the address of before.
        TestBed.inject(Location).back();
        await site.settled();

        expect(paint()).toBe('paint-lagoon-blue');
        expect(site.place.now()).toMatchObject({ view: { code: 'front' } });
        expect(site.router.url).toBe(`${BMW}/configure?v=front&o=paint-lagoon-blue`);
      });

      it('keeps the view that the visitor has chosen since, also when they have changed nothing else', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-signal-red`);
        await site.go(BMW);
        await site.click(site.view('Front'));

        TestBed.inject(Location).back();
        await site.settled();

        expect(site.router.url).toBe(`${BMW}/configure?v=front&o=paint-signal-red`);
      });
    });

    describe('a link that asks for what the car does not have', () => {
      it('shows the standard option of its group, and says so', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-gold`);

        expect(paint()).toBe('paint-signal-red');
        expect(site.router.url).toBe(`${BMW}/configure?v=side&o=paint-signal-red`);
        expect(site.text('.notice')).toBe(
          'This link asks for paint-gold, which the M3 does not have. Paint shows Signal red, its standard option.',
        );
      });

      it('says so on the page about the car as well, where a chat leads to', async () => {
        await site.go(`${BMW}?o=paint-lagoon-blue.sunroof-open`);

        expect(paint()).toBe('paint-lagoon-blue');
        expect(site.text('.notice')).toBe(
          'This link asks for sunroof-open, which the M3 does not have.',
        );
      });

      it('still says what it shows instead once the API has answered with the car of today', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-gold`);

        // The API's car is another object than the file's, as a copy is.
        await site.answer('bmw-m3-1986', {
          state: 'here',
          car: structuredClone(bmw),
          apiCommit: '3ff66f4',
        });

        expect(site.text('.notice')).toBe(
          'This link asks for paint-gold, which the M3 does not have. Paint shows Signal red, its standard option.',
        );
      });

      it('shows an option that only the API knows once it has answered, and takes the words back', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-gold`);

        await site.answer('bmw-m3-1986', {
          state: 'here',
          car: withPaints([...paints, { ...paints[0], code: 'paint-gold', isDefault: false }]),
          apiCommit: 'd5b1c86',
        });

        expect(paint()).toBe('paint-gold');
        expect(site.router.url).toBe(`${BMW}/configure?v=side&o=paint-gold`);
        expect(site.page().querySelector('.notice')).toBeNull();
      });

      it('says so when the API has withdrawn an option of the address that this page has written', async () => {
        // Without a view: the page adds one to the address, before the API has answered.
        await site.go(`${BMW}/configure?o=paint-lagoon-blue`);

        await site.answer('bmw-m3-1986', {
          state: 'here',
          car: withPaints([paints[0]]),
          apiCommit: 'd5b1c86',
        });

        expect(paint()).toBe('paint-signal-red');
        expect(site.router.url).toBe(`${BMW}/configure?v=three-quarter&o=paint-signal-red`);
        expect(site.text('.notice')).toBe(
          'This link asks for paint-lagoon-blue, which the M3 does not have. Paint shows Signal red, its standard option.',
        );
      });

      it('names three of the options that the car does not have, and counts the others', async () => {
        await site.go(`${BMW}/configure?o=sunroof-open.tow-bar.roof-rack.ski-box.spoiler-tall`);

        expect(site.text('.notice')).toBe(
          'This link asks for sunroof-open, tow-bar, roof-rack and 2 more, which the M3 does not have.',
        );
      });

      it('cuts a name that would fill the panel', async () => {
        await site.go(`${BMW}/configure?o=paint-${'gold'.repeat(400)}`);

        expect(site.text('.notice')).toBe(
          'This link asks for paint-goldgoldgoldgoldgoldgold…, which the M3 does not have. Paint shows Signal red, its standard option.',
        );
      });
    });

    describe('its views', () => {
      it('have a button each, and the one that shows is marked', async () => {
        await site.go(`${BMW}/configure?v=side`);

        expect(VIEWS.every(({ label }) => site.view(label))).toBe(true);
        expect(marked()).toEqual(['Side']);
      });

      it('have a short name for a long one where there is little room, which no screen reader reads', async () => {
        await site.go(BMW);

        const brief = site
          .all('[aria-label=Views] button')
          .map((button) => words(button.querySelector('[aria-hidden=true]')));
        expect(brief).toEqual(['¾', undefined, undefined, undefined, undefined, undefined]);
      });

      it('change in the address of the options, without a new step in the history', async () => {
        await site.go(`${BMW}/configure?v=side&o=paint-signal-red`);
        const navigate = vi.spyOn(site.router, 'navigate');

        await site.click(site.view('Front'));

        expect(site.router.url).toBe(`${BMW}/configure?v=front&o=paint-signal-red`);
        expect(navigate.mock.calls[0][1]).toMatchObject({ replaceUrl: true });
        expect(site.place.now()).toMatchObject({ view: { code: 'front' } });
      });

      it('change on the page about the car too, whose address stays as it is', async () => {
        await site.go(BMW);

        await site.click(site.view('Rear'));

        expect(site.place.now()).toMatchObject({ at: 'car', view: { code: 'rear' } });
        expect([marked(), site.router.url]).toEqual([['Rear'], BMW]);
      });

      it('stay when the visitor opens the other tab or the next car', async () => {
        await site.go(BMW);
        await site.click(site.view('Rear'));

        await site.click(site.tab('Options'));
        const options = site.router.url;
        await site.click(site.tab('The car'));
        const car = site.place.now();
        await site.go(PORSCHE);

        expect(options).toBe(`${BMW}/configure?v=rear&o=paint-signal-red`);
        expect(car).toMatchObject({ at: 'car', view: { code: 'rear' } });
        expect(site.place.now()).toMatchObject({
          slug: 'porsche-911-turbo-1975',
          view: { code: 'rear' },
        });
      });

      it('stay as the database stores them when nobody has turned the car', async () => {
        await site.go(BMW);
        // The camera has arrived, and the engine says how it stands.
        site.scene.arriveAt(site.place.now()!);
        site.scene.seeFrom({ ...TURNED, byHand: false, ends: [] });

        await site.click(site.tab('Options'));

        expect(site.place.now()).not.toHaveProperty('turned');
        expect(marked().join()).toContain('Three-quarter');
      });

      it('begin at the first one again for a visitor who comes back from the hall', async () => {
        await site.go(BMW);
        await site.click(site.view('Rear'));

        await site.go('/hall');
        await site.go(BMW);

        expect(site.place.now()).toMatchObject({ view: { code: 'three-quarter' } });
      });

      it('are none in a browser that cannot draw in 3D, because its picture shows only one', async () => {
        site.scene.drawNothing();
        await site.go(`${BMW}/configure?v=side`);

        expect(site.all('[aria-label=Views]')).toEqual([]);
      });

      describe('of a car that the visitor has turned', () => {
        it('have no mark, because none of them shows', async () => {
          await site.go(BMW);

          await turn(TURNED);

          expect(marked()).toEqual([]);
        });

        it('lead back at the press of the last one, whose address stays as it is', async () => {
          await site.go(`${BMW}/configure?v=side&o=paint-signal-red`);
          await turn(TURNED);
          const before = site.place.repeats();

          await site.click(site.view('Side'));

          expect(site.place.repeats()).toBe(before + 1);
          expect(site.place.now()).toEqual({
            at: 'configure',
            slug: 'bmw-m3-1986',
            view: viewOf(bmw, 'side'),
          });
          expect(site.router.url).toBe(`${BMW}/configure?v=side&o=paint-signal-red`);
        });

        it('leave it as it stands when the other tab opens, and lead back from there too', async () => {
          await site.go(BMW);
          await turn(TURNED);

          await site.click(site.tab('Options'));

          const view = viewOf(bmw, 'three-quarter');
          expect(site.place.now()).toEqual({
            at: 'configure',
            slug: 'bmw-m3-1986',
            view,
            turned: TURNED,
          });

          await site.click(site.view('Three-quarter'));

          expect(site.place.now()).toEqual({ at: 'configure', slug: 'bmw-m3-1986', view });
        });

        it('leave it alone when the answer of the API brings a new car', async () => {
          await site.go(`${BMW}/configure`);
          await turn(TURNED);
          const before = site.place.now();

          await site.answer('bmw-m3-1986', {
            state: 'here',
            car: structuredClone(bmw),
            apiCommit: '3ff66f4',
          });

          expect(site.place.now()).toBe(before);
        });

        it('show the next car as its view says', async () => {
          await site.go(BMW);
          await turn(TURNED);

          await site.go(PORSCHE);

          expect(site.place.now()).not.toHaveProperty('turned');
        });
      });
    });

    describe('its two tabs', () => {
      const current = () =>
        site.all('.tabs [aria-current=page]:not(.part)').map((tab) => words(tab));

      it('lead from what the page tells about the car to its options and back', async () => {
        await site.go(BMW);
        const panel = site.page().querySelector('.panel');
        expect(current()).toEqual(['The car']);

        await site.click(site.tab('Options'));
        expect(current()).toEqual(['Options']);
        expect(site.text('h1')).toBe('Configure the BMW M3');

        await site.click(site.tab('The car'));
        expect([current(), site.router.url]).toEqual([['The car'], BMW]);
        // One frame for both, which stays.
        expect(site.page().querySelector('.panel')).toBe(panel);
      });

      it('leave a click with a key or another button to the browser, which opens a tab or a window', async () => {
        await site.go(`${BMW}/configure`);
        const before = site.router.url;
        const left: boolean[] = [];
        const listen = (event: Event) => {
          left.push(!event.defaultPrevented);
          // The browser of the tests can open neither.
          event.preventDefault();
        };
        document.addEventListener('click', listen);

        const ways = [
          { ctrlKey: true },
          { metaKey: true },
          { shiftKey: true },
          { altKey: true },
          { button: 1 },
        ];
        for (const way of ways) {
          const click = new MouseEvent('click', { bubbles: true, cancelable: true, ...way });
          site.tab('The car')!.dispatchEvent(click);
        }
        document.removeEventListener('click', listen);
        await site.settled();

        expect(left).toEqual(ways.map(() => true));
        expect(site.router.url).toBe(before);
      });

      it('begin at the top of what they open, also with the next car', async () => {
        await site.go(BMW);
        const inside = site.page().querySelector('.inside')!;
        const after = async (change: Promise<void>) => {
          await change;
          const top = inside.scrollTop;
          inside.scrollTop = 120;
          return top;
        };
        inside.scrollTop = 120;

        const tops = [
          await after(site.click(site.tab('Options'))),
          await after(site.click(site.radio('Lagoon blue + $650'))),
          await after(site.go('/cars/mazda-rx7-1992/configure')),
        ];

        // A choice moves nothing.
        expect(tops).toEqual([0, 120, 0]);
      });

      it('are named after the car for a screen reader', async () => {
        await site.go(BMW);

        expect(site.page().querySelector('nav.tabs')?.getAttribute('aria-label')).toBe('BMW M3');
      });
    });

    describe('the API', () => {
      it('is asked for the prices of today when the options open, and not before', async () => {
        await site.go(BMW);
        expect(site.questions).toEqual({});

        await site.click(site.tab('Options'));

        expect(site.questions['bmw-m3-1986'].observed).toBe(true);
        // The page works from the file until it answers.
        expect(site.build.price()).toBe(92_000);
      });

      it('brings its prices, about which the page says nothing', async () => {
        await site.go(`${BMW}/configure`);
        const before = words(site.page().querySelector('.panel'));
        const dearer = { ...bmw, card: { ...bmw.card, basePrice: 93_000 } };

        await site.answer('bmw-m3-1986', { state: 'waking' });
        expect(words(site.page().querySelector('.panel'))).toBe(before);
        await site.answer('bmw-m3-1986', { state: 'here', car: dearer, apiCommit: '3ff66f4' });

        expect(site.build.price()).toBe(93_000);
        expect(words(site.page().querySelector('.panel'))).toBe(
          before?.replace('$92,000', '$93,000'),
        );
      });

      it('is asked for the next car when the visitor goes there, and no more for the last one', async () => {
        await site.go(`${BMW}/configure`);

        await site.go('/cars/mazda-rx7-1992/configure');

        expect(site.questions['bmw-m3-1986'].observed).toBe(false);
        expect(site.questions['mazda-rx7-1992'].observed).toBe(true);
      });

      it('is asked only once for a car, also when its answer changes the price', async () => {
        await site.go(`${BMW}/configure`);
        const first = site.questions['bmw-m3-1986'];

        await site.answer('bmw-m3-1986', { state: 'here', car: { ...bmw }, apiCommit: '3ff66f4' });

        expect(site.questions['bmw-m3-1986']).toBe(first);
      });

      it('is not asked any more when the visitor leaves the options', async () => {
        await site.go(`${BMW}/configure`);

        await site.go(BMW);

        expect(site.questions['bmw-m3-1986'].observed).toBe(false);
      });

      it('can say that the car has left the showroom since this page was made', async () => {
        await site.go(`${BMW}/configure`);

        await site.answer('bmw-m3-1986', { state: 'gone' });

        expect(site.text('h1')).toBe('This car is not in the showroom');
        expect(title()).toBe('No such car · Longhall');
        expect(site.place.now()).toBeNull();
        // The file of this page still has it, but it is no way on.
        expect(site.all('nav a').map((car) => car.getAttribute('href'))).toEqual([
          PORSCHE,
          '/cars/mazda-rx7-1992',
        ]);
      });
    });
  });

  it('keeps the title that the Worker has written until the cars have come', async () => {
    site = await openTheSite(NEVER);
    TestBed.inject(Title).setTitle('BMW M3 · Longhall');

    // Nothing settles while they are on their way.
    await site.router.navigateByUrl(BMW);
    TestBed.tick();

    expect(title()).toBe('BMW M3 · Longhall');
    expect([site.place.now(), site.place.overHall()]).toEqual([null, true]);
  });

  describe('the parts of its options, which have a tab each on a phone', () => {
    const [porsche] = SEED_CARS;
    const at = `${PORSCHE}/configure`;
    /** What a screen reader says for the tab of each part. */
    const parts = () =>
      site.all('.tabs .part').map((tab) => tab.getAttribute('aria-label') ?? words(tab));
    const open = () =>
      site.all('.tabs .part[aria-current=page], app-car-options .open').map((part) => {
        return part.getAttribute('aria-label') ?? words(part);
      });
    const camera = () => site.place.now();

    beforeEach(async () => {
      site = await openTheSite(SEED_CATALOGUE);
    });

    it('are those for which the car has options, in the order of the page', async () => {
      await site.go(at);

      expect(parts()).toEqual(['Paint', 'Wheels', 'Light']);
      expect(open()).toEqual(['Paint', 'Paint']);
    });

    it('stand in the address, but for the first', async () => {
      await site.go(`${at}?v=side`);

      await site.click(site.tab('Light'));
      expect([open(), site.router.url]).toEqual([
        ['Light', 'Light'],
        expect.stringMatching(/\?v=side&o=[^&]+&part=light$/),
      ]);

      await site.click(site.tab('Paint'));
      expect([open(), site.router.url]).toEqual([
        ['Paint', 'Paint'],
        expect.stringMatching(/\?v=side&o=[^&]+$/),
      ]);
    });

    it('add a step to the history when they lead away from the page about the car, and none among themselves', async () => {
      await site.go(PORSCHE);
      const navigate = vi.spyOn(site.router, 'navigateByUrl');

      await site.click(site.tab('Wheels'));
      const first = navigate.mock.calls[0][1];
      navigate.mockClear();
      await site.click(site.tab('Light'));

      expect(first?.replaceUrl ?? false).toBe(false);
      expect(navigate.mock.calls[0][1]?.replaceUrl).toBe(true);
    });

    it('begin with the first for an address that names one that the car does not have', async () => {
      await site.go(`${at}?part=roof`);

      expect(open()).toEqual(['Paint', 'Paint']);
    });

    it('say which of them the visitor has changed', async () => {
      await site.go(`${at}?o=rims-mesh`);

      expect(parts()).toEqual(['Paint', 'Wheels, changed', 'Light']);
      expect(site.all('.tabs .part').map((tab) => words(tab))).toEqual([
        'Paint',
        'Wheels',
        'Light',
      ]);
    });

    it('bring the camera to what cannot be seen from its view, and back to that view', async () => {
      await site.go(`${at}?v=three-quarter`);
      const turned: Turned = { azimuthDeg: 20, elevationDeg: 10, zoom: 0.4 };
      site.scene.seeFrom({ ...turned, byHand: true, ends: [] });

      // The brake calipers are seen only from close by.
      await site.click(site.tab('Wheels'));
      expect(camera()).toMatchObject({ view: { code: 'detail' } });
      expect(site.router.url).toContain('v=three-quarter');

      await site.click(site.tab('Paint'));
      expect(camera()).toEqual({
        at: 'configure',
        slug: 'porsche-911-turbo-1975',
        view: viewOf(porsche, 'three-quarter'),
        turned,
      });
    });

    it('bring it back on the page about the car as well', async () => {
      await site.go(`${at}?v=front`);
      await site.click(site.tab('Wheels'));

      await site.click(site.tab('The car'));

      expect(camera()).toMatchObject({ at: 'car', view: { code: 'front' } });
    });

    it('leave it where it is when its view shows as much of them as any other', async () => {
      // The headlights are seen from the front, and the tail lights from the rear: no view shows both.
      await site.go(`${at}?v=rear`);

      await site.click(site.tab('Light'));
      expect(camera()).toMatchObject({ view: { code: 'rear' } });

      await site.go(`${at}?v=top`);
      await site.click(site.tab('Light'));
      expect(camera()).toMatchObject({ view: { code: 'three-quarter' } });
    });

    it('leave it in the view of a link that opens one of them', async () => {
      await site.go(`${at}?v=side&part=wheels`);

      expect(camera()).toMatchObject({ view: { code: 'side' } });
    });

    it('give way to the view that the visitor chooses then', async () => {
      await site.go(`${at}?v=three-quarter`);
      await site.click(site.tab('Wheels'));

      await site.click(site.view('Side'));

      expect(camera()).toMatchObject({ view: { code: 'side' } });
      expect(site.router.url).toContain('v=side');
    });

    it('stay open, with their view, when the visitor goes on to the next car', async () => {
      await site.go(`${at}?v=three-quarter`);
      await site.click(site.tab('Wheels'));

      await site.go('/cars/bmw-m3-1986/configure?v=three-quarter&part=wheels');

      expect(open()).toEqual(['Wheels', 'Wheels']);
      expect(camera()).toMatchObject({ slug: 'bmw-m3-1986', view: { code: 'detail' } });
    });
  });
});
