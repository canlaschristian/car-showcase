import { Location } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { NEVER, Observable, throwError } from 'rxjs';
import { OptionEffectDto } from '../../data/api/models';
import { Catalogue } from '../../data/catalogue-repository';
import { choicesOf, effectsOf } from '../../data/choices';
import { SEED_CATALOGUE } from '../../data/seed.testing';
import { firstViewOf } from '../../data/views';
import { openTheSite, Site, words } from '../car/car-page.testing';

const PAGE = '/about/rows';
const [porsche] = SEED_CATALOGUE.cars;
const { slug } = porsche.card;

describe('PaintRows', () => {
  let site: Site;

  // The browser keeps what a visitor makes, and each test is a visitor of its own.
  beforeEach(() => localStorage.clear());

  afterEach(() => localStorage.clear());

  const open = async (
    address = PAGE,
    file: Catalogue | Observable<Catalogue> = SEED_CATALOGUE,
  ): Promise<void> => {
    site = await openTheSite(file);
    await site.go(address);
  };
  /** The rows of the table: the part, what stands below it, and the colour. */
  const rows = () =>
    site
      .all('tbody tr')
      .map((row) => [
        words(row.querySelector('.part')),
        words(row.querySelector('.note')),
        row.querySelector<HTMLInputElement>('input[type=text]')?.value,
        row.querySelector<HTMLInputElement>('input[type=color]')?.value,
      ]);
  const field = (part: string, type: 'text' | 'color' = 'text') =>
    site
      .all('tbody tr')
      .find((row) => words(row.querySelector('.part')) === part)!
      .querySelector<HTMLInputElement>(`input[type=${type}]`)!;
  /** Writes into a field, letter by letter as far as the page can tell. */
  const write = async (part: string, text: string, type: 'text' | 'color' = 'text') => {
    field(part, type).value = text;
    field(part, type).dispatchEvent(new Event('input', { bubbles: true }));
    await site.settled();
  };
  /** The visitor leaves the field or presses Enter. */
  const leave = async (part: string) => {
    field(part).dispatchEvent(new Event('change', { bubbles: true }));
    await site.settled();
  };
  const putBack = () => site.button('Put it back')!;
  const spoken = () => site.text('.panel [role=status]');
  /** The colours that the car shows: its own, and that of its light wall. */
  const shown = () => {
    const colourOf = (part: string) =>
      effectsOf(site.scene.tried()?.choices ?? []).find(
        ({ targetName, action }) => targetName === part && action === 'color',
      )?.color;
    return [colourOf('Body_Paint'), colourOf('Light_Wall')];
  };

  it('shows the first car of the hall in its first view, as it comes', async () => {
    await open();

    expect(site.scene.destination()).toEqual({ at: 'car', slug, view: firstViewOf(porsche) });
    expect(site.scene.tried()?.slug).toBe(slug);
    expect(effectsOf(site.scene.tried()!.choices)).toEqual(effectsOf(choicesOf(porsche)));
    expect(site.text('h1')).toBe('Change a row');
    expect(TestBed.inject(Title).getTitle()).toBe('Change a row · Longhall');
  });

  it('has the rows of its paint as the database has them', async () => {
    await open();

    expect(site.text('caption')).toBe(
      'Its rows in the table OptionEffects. Change a colour, and the car follows.',
    );
    expect(rows()).toEqual([
      ['Body_Paint', '', '#B5121B', '#b5121b'],
      ['Light_Wall', '', '#D8232D', '#d8232d'],
    ]);
    expect(putBack().getAttribute('aria-disabled')).toBe('true');
  });

  it('names every field for a screen reader, with the part that it colours', async () => {
    await open();

    expect(site.all('tbody input').map((input) => input.getAttribute('aria-label'))).toEqual([
      'Pick a colour for Body_Paint',
      'Colour of Body_Paint',
      'Pick a colour for Light_Wall',
      'Colour of Light_Wall',
    ]);
  });

  describe('a colour that somebody writes', () => {
    beforeEach(() => open());

    it('is on the car with the letter that makes it one, and the other row stays', async () => {
      await write('Body_Paint', '#0B4F8');
      const before = shown();
      await write('Body_Paint', '#0B4F8A');

      expect(before).toEqual(['#B5121B', '#D8232D']);
      expect(shown()).toEqual(['#0B4F8A', '#D8232D']);
      expect(rows()[0]).toEqual(['Body_Paint', 'was #B5121B', '#0B4F8A', '#0b4f8a']);
      expect(rows()[1]).toEqual(['Light_Wall', '', '#D8232D', '#d8232d']);
    });

    it('may lack its sign and have small letters, and stands there as the database writes it', async () => {
      await write('Light_Wall', ' 4c945c ');
      const meanwhile = field('Light_Wall').value;
      await leave('Light_Wall');

      expect(shown()).toEqual(['#B5121B', '#4C945C']);
      // Nothing changes under the hand of whoever still writes.
      expect(meanwhile).toBe(' 4c945c ');
      expect(field('Light_Wall').value).toBe('#4C945C');
    });

    it.each(['#12', '', 'red', '#0B4F8A00', '#0B4F8G'])(
      'is none when the database would not take it: "%s"',
      async (text) => {
        await write('Body_Paint', '#0B4F8A');

        await write('Body_Paint', text);
        const meanwhile = [rows()[0][1], field('Body_Paint').getAttribute('aria-invalid')];
        await leave('Body_Paint');

        // Whoever still writes is not told that it is wrong.
        expect(meanwhile).toEqual(['was #B5121B', null]);
        expect(rows()[0]).toEqual(['Body_Paint', 'Write it like #0B4F8A', text, '#0b4f8a']);
        expect(field('Body_Paint').getAttribute('aria-invalid')).toBe('true');
        expect(spoken()).toBe('Body_Paint: write the colour like #0B4F8A.');
        // The car keeps the last one that was one.
        expect(shown()).toEqual(['#0B4F8A', '#D8232D']);
      },
    );

    it('is right again with the next letter that makes it one', async () => {
      await write('Body_Paint', '#12');
      await leave('Body_Paint');

      await write('Body_Paint', '#123456');

      expect(rows()[0]).toEqual(['Body_Paint', 'was #B5121B', '#123456', '#123456']);
      expect(field('Body_Paint').getAttribute('aria-invalid')).toBeNull();
      expect(spoken()).toBe('');
    });

    it('is tied to the words below its part', async () => {
      await write('Body_Paint', '#0B4F8A');

      const note = field('Body_Paint').getAttribute('aria-describedby')!;
      expect(words(site.page().querySelector(`#${note}`))).toBe('was #B5121B');
    });
  });

  it('takes a colour from the browser, which has small letters', async () => {
    await open();

    await write('Light_Wall', '#4c945c', 'color');

    expect(shown()).toEqual(['#B5121B', '#4C945C']);
    expect(rows()[1]).toEqual(['Light_Wall', 'was #D8232D', '#4C945C', '#4c945c']);
  });

  it('puts the rows back, also one where no colour stands', async () => {
    await open();
    await write('Light_Wall', '#4C945C');
    await write('Body_Paint', '#12');
    await leave('Body_Paint');
    const before = putBack().getAttribute('aria-disabled');

    await site.click(putBack());

    expect(before).toBeNull();
    expect(rows()).toEqual([
      ['Body_Paint', '', '#B5121B', '#b5121b'],
      ['Light_Wall', '', '#D8232D', '#d8232d'],
    ]);
    expect(shown()).toEqual(['#B5121B', '#D8232D']);
    // The button keeps its place and the focus.
    expect(putBack().getAttribute('aria-disabled')).toBe('true');
    expect(spoken()).toBe('The rows are as in the database again.');
  });

  it('can put back a field that somebody has only emptied', async () => {
    await open();
    await write('Light_Wall', '');

    await site.click(putBack());

    expect(rows()[1]).toEqual(['Light_Wall', '', '#D8232D', '#d8232d']);
  });

  it('has nothing to put back once somebody has written the old colour again, and says nothing then', async () => {
    await open();
    await write('Body_Paint', '#0B4F8A');

    await write('Body_Paint', '#b5121b');
    await site.click(putBack());

    expect(putBack().getAttribute('aria-disabled')).toBe('true');
    expect(rows()[0][1]).toBe('');
    expect(spoken()).toBe('');
  });

  describe('the paints of the car', () => {
    it('stand above, each with its colour and without its price', async () => {
      await open();

      const names = site.all('app-option-tiles label').map(words);
      expect(names).toEqual([
        'Signal red',
        'Paper white',
        'Night black',
        'Lagoon blue',
        'Viper green',
      ]);
      expect(site.radio('Signal red')?.checked).toBe(true);
      expect(site.page().querySelectorAll('app-option-tiles .look')).toHaveLength(5);
    });

    it('show their own rows, as the database has them, without a step in the history', async () => {
      await open('/about');
      await site.go(PAGE);
      await write('Body_Paint', '#123456');
      const navigate = vi.spyOn(site.router, 'navigate');

      await site.click(site.radio('Lagoon blue'));
      const blue = [site.router.url, rows(), shown()];
      TestBed.inject(Location).back();
      await site.settled();

      // On a low window the page scrolls, and stays where it is.
      expect(navigate.mock.calls[0][1]).toMatchObject({ scroll: 'manual' });
      expect(blue).toEqual([
        `${PAGE}?paint=paint-lagoon-blue`,
        [
          ['Body_Paint', '', '#0B4F8A', '#0b4f8a'],
          ['Light_Wall', '', '#1E78D2', '#1e78d2'],
        ],
        ['#0B4F8A', '#1E78D2'],
      ]);
      expect(site.router.url).toBe('/about');
    });

    it('forget what somebody has changed about the one before', async () => {
      await open();
      await write('Body_Paint', '#123456');

      await site.click(site.radio('Lagoon blue'));
      await site.click(site.radio('Signal red'));

      expect(site.router.url).toBe(PAGE);
      expect(shown()).toEqual(['#B5121B', '#D8232D']);
    });

    it('keep what else stands in the address', async () => {
      await open(`${PAGE}?quality=low`);

      await site.click(site.radio('Lagoon blue'));

      expect(site.router.url).toBe(`${PAGE}?quality=low&paint=paint-lagoon-blue`);
    });

    it.each([
      ['paint-viper-green', '#4C945C'],
      ['paint-salmon-silver', '#B5121B'],
      ['paint-lagoon-blue&paint=paint-night-black', '#0B4F8A'],
    ])('open with ?paint=%s', async (paint, color) => {
      await open(`${PAGE}?paint=${paint}`);

      expect(shown()[0]).toBe(color);
      expect(rows()[0][2]).toBe(color);
    });
  });

  it('shows the standard car, whatever the visitor has made of theirs, and leaves that alone', async () => {
    localStorage.setItem('longhall.cars', `{"${slug}": "paint-night-black.rims-mesh.wall-white"}`);
    await open();

    await write('Body_Paint', '#123456');

    const mine = site.build.choicesFor(slug).map(({ option }) => option.code);
    expect(mine).toEqual(expect.arrayContaining(['paint-night-black', 'rims-mesh', 'wall-white']));
    const standard = choicesOf(porsche).map(({ option }) => option.code);
    expect(site.scene.tried()?.choices.map(({ option }) => option.code)).toEqual(standard);
    expect(localStorage.getItem('longhall.cars')).toBe(
      `{"${slug}": "paint-night-black.rims-mesh.wall-white"}`,
    );
  });

  it('does not promise that the car follows where the browser draws none', async () => {
    await open();
    site.scene.canDraw.set(false);
    await site.settled();

    expect(site.text('caption')).toBe('Its rows in the table OptionEffects.');
    await write('Body_Paint', '#123456');
    expect(rows()[0][1]).toBe('was #B5121B');
  });

  it('tells a screen reader what the car has now', async () => {
    await open();

    await write('Body_Paint', '#123456');

    const paint = site.scene.tried()?.choices.find(({ group }) => group.code === 'paint');
    expect(paint?.option.label).toBe('Signal red with other colours');
  });

  it('asks nobody, keeps nothing, and gives the car back when the visitor leaves', async () => {
    await open();
    await write('Body_Paint', '#123456');

    await site.go('/about');

    expect(site.scene.tried()).toBeNull();
    expect(site.scene.destination()).toBeNull();
    expect(site.questions).toEqual({});
    expect(site.sent).toEqual([]);
    expect(localStorage.getItem('longhall.cars')).toBeNull();
  });

  it('says that nobody else sees it, and how it would be for everybody', async () => {
    await open();

    const all = words(site.page().querySelector('.inside'))!;
    expect(all).toContain('Only you see it. Nothing of it is sent or kept.');
    expect(all).toContain(
      'Changing it for everybody takes one line in option-groups.json. The next deploy writes it into SQL Server, and ' +
        'no code changes.',
    );
  });

  describe('the car beside the rows', () => {
    const turnButton = () => site.all('[aria-label="Turn and zoom"]')[0];
    const pad = () => site.all('app-turn-pad')[0];

    it('can be turned with buttons, for whoever cannot drag it', async () => {
      await open();
      const steps: unknown[] = [];
      site.scene.turns.subscribe((step) => steps.push(step));

      await site.click(turnButton());
      await site.click(pad().querySelector<HTMLElement>('[aria-label="Turn left"]'));

      expect(pad().hidden).toBe(false);
      expect(steps).toEqual([{ way: 'left', share: 1 }]);
    });

    it('takes Escape for its open buttons first, and only then for the way out', async () => {
      await open();
      await site.click(turnButton());

      await site.press('Escape', turnButton());
      const first = [pad().hidden, site.router.url];
      await site.press('Escape', turnButton());

      expect(first).toEqual([true, PAGE]);
      expect(site.router.url).toBe('/about');
    });

    it('says how to turn it by hand, until somebody has done so', async () => {
      await open();
      site.scene.arrived.set(site.scene.destination());
      await site.settled();
      const before = site.text('.hint .with-mouse');
      site.scene.lookedAround.set(true);
      await site.settled();

      expect(before).toBe('Drag the car to turn it');
      expect(site.text('.hint')).toBeUndefined();
    });
  });

  describe('the same in SQL', () => {
    const sql = () => site.page().querySelector('pre')?.textContent?.trim();

    it('is one statement for the row that somebody has changed last', async () => {
      await open(`${PAGE}?paint=paint-viper-green`);
      const first = sql();
      await write('Light_Wall', '#123456');
      const wall = sql();
      await write('Body_Paint', '#abcdef');

      expect(first).toBe(
        [
          'UPDATE OptionEffects',
          "SET ColorHex = '#4C945C'",
          "WHERE TargetName = 'Body_Paint'",
          'AND OptionId = (SELECT Id FROM Options',
          "  WHERE Code = 'paint-viper-green');",
        ].join('\n'),
      );
      expect(wall).toContain("SET ColorHex = '#123456'\nWHERE TargetName = 'Light_Wall'");
      expect(sql()).toContain("SET ColorHex = '#ABCDEF'\nWHERE TargetName = 'Body_Paint'");
    });

    it('never holds anything that is no colour', async () => {
      await open();

      await write('Body_Paint', "'; DROP TABLE Cars; --");

      expect(sql()).toContain("SET ColorHex = '#B5121B'");
    });
  });

  it('shows a row that holds no colour as it is', async () => {
    const [group] = porsche.optionGroups;
    const rough: OptionEffectDto = {
      ...group.options[0].effects[0],
      action: 'number',
      property: 'roughness',
      color: null,
      number: 0.4,
    };
    const options = group.options.map((option) => ({
      ...option,
      effects: [rough, ...option.effects],
    }));
    const car = { ...porsche, optionGroups: [{ ...group, options }] };
    await open(PAGE, { ...SEED_CATALOGUE, cars: [car] });

    expect(site.all('tbody tr').map(words)[0]).toBe('Body_Paint roughness 0.4');
    // The statement is about a row with a colour.
    expect(words(site.page().querySelector('pre'))).toContain("SET ColorHex = '#B5121B'");
  });

  describe('the way out', () => {
    it('is Escape, and leads back to How it works', async () => {
      await open('/about');
      await site.go(PAGE);

      const taken = await site.press('Escape');

      expect([taken, site.router.url]).toEqual([true, '/about']);
    });

    it('is not Escape while somebody writes', async () => {
      await open();

      await site.press('Escape', field('Body_Paint'));

      expect(site.router.url).toBe(PAGE);
    });

    it('stands at the end of the words too', async () => {
      await open();

      const links = site.all<HTMLAnchorElement>('.inside a');
      expect(links.at(-1)?.getAttribute('href')).toBe('/about');
      expect(words(links.at(-1))).toBe('Back to How it works');
    });
  });

  it('keeps the place of the hall until the cars are here', async () => {
    site = await openTheSite(NEVER);

    // Nothing settles while they are on their way.
    await site.router.navigateByUrl(PAGE);
    TestBed.tick();

    expect(site.scene.placeComes()).toBe(true);
    expect(site.page().querySelector('.panel, h1')).toBeNull();

    await site.router.navigateByUrl('/credits');
    TestBed.tick();
    expect(site.scene.placeComes()).toBe(false);
  });

  it('has only its title when the cars do not come, below the words that say so', async () => {
    await open(
      PAGE,
      throwError(() => new Error('no file')),
    );

    expect(site.scene.overHall()).toBe(false);
    expect(words(site.page())).toBe('Change a row');
  });

  it('says so when the first car has no paint to choose', async () => {
    await open(PAGE, { ...SEED_CATALOGUE, cars: [{ ...porsche, optionGroups: [] }] });

    expect(site.scene.overHall()).toBe(false);
    expect(site.text('h1')).toBe('Change a row');
    expect(site.scene.tried()).toBeNull();
  });
});
