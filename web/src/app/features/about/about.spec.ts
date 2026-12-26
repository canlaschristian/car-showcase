import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NEVER, of, throwError } from 'rxjs';
import { CarDto, OptionDto, OptionEffectDto } from '../../data/api/models';
import { carPicture, HALL_PICTURE } from '../../data/car-pictures';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { About } from './about';

describe('About', () => {
  const load = vi.fn();
  const latest = vi.fn();
  let about: ComponentFixture<About>;
  let page: HTMLElement;

  beforeEach(() => {
    load.mockReset().mockReturnValue(of(catalogue));
    latest.mockReset();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CatalogueRepository, useValue: { load, latest } }],
    });
  });

  const open = async () => {
    about = TestBed.createComponent(About);
    page = about.nativeElement;
    await about.whenStable();
  };

  const words = (element: Element | null | undefined) =>
    element?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  const all = <T extends Element = Element>(selector: string, inside: Element = page) => [
    ...inside.querySelectorAll<T>(selector),
  ];
  /** The part of the page below a heading. */
  const part = (heading: string) =>
    all('section').find((section) => words(section.querySelector('h2')) === heading)!;
  const links = (element: Element) =>
    all('a', element).map((link) => [words(link), link.getAttribute('href')]);

  const [porsche, bmw] = catalogue.cars;
  const [red, blue] = porsche.optionGroups[0].options;

  /** A row of OptionEffects that gives a part a colour. */
  const colours = (targetName: string, color: string): OptionEffectDto => ({
    ...red.effects[0],
    targetName,
    color,
  });
  /** The catalogue with other paints for its first car. */
  const withPaints = (...options: OptionDto[]) => {
    const [paint] = porsche.optionGroups;
    const car: CarDto = {
      ...porsche,
      optionGroups: options.length > 0 ? [{ ...paint, options }] : [],
    };
    load.mockReturnValue(of({ ...catalogue, cars: [car, bmw] }));
  };

  describe('the band', () => {
    it('has the title of the page and what Longhall is on a picture of the hall', async () => {
      await open();

      const band = page.querySelector('header')!;
      expect(words(band.querySelector('h1'))).toBe('How it works');
      expect(words(band.querySelector('p'))).toBe(
        'Longhall is a car showroom that runs in the browser. Every paint, rim and price in it is a row in a database.',
      );
      const picture = band.querySelector('img');
      expect(picture?.getAttribute('src')).toBe(HALL_PICTURE);
      expect(picture?.getAttribute('alt')).toBe('');
    });
  });

  describe('the rows of a paint', () => {
    const HEADING = 'Change the row, and the car changes';
    const radios = () => all<HTMLInputElement>('input[type=radio]');
    const pick = async (label: string) => {
      radios()
        .find((radio) => words(radio.closest('label')) === label)!
        .click();
      await about.whenStable();
    };
    const rows = () => all('tbody tr').map((row) => all('td', row).map(words));
    const pictures = () => all<HTMLImageElement>('section img');
    const addresses = () => pictures().map((picture) => picture.getAttribute('src'));
    const comes = async (picture: HTMLImageElement, event: 'load' | 'error' = 'load') => {
      picture.dispatchEvent(new Event(event));
      await about.whenStable();
    };

    it("shows the first car in its own paint, beside that paint's rows in the database", async () => {
      await open();

      expect(addresses()).toEqual([carPicture(porsche.card.slug, red.code)]);
      expect(pictures()[0].alt).toBe('Porsche 911 Turbo in Signal red');
      expect(radios().map((radio) => [words(radio.closest('label')), radio.checked])).toEqual([
        ['Signal red', true],
        ['Lagoon blue', false],
      ]);
      expect(all('thead th').map(words)).toEqual(['Option', 'Part', 'Colour']);
      expect(rows()).toEqual([
        ['paint-signal-red', 'Body_Paint', '#B5121B'],
        ['paint-signal-red', 'Light_Wall', '#B5121B'],
      ]);
    });

    it('takes whichever car comes first, and the paint that it wears', async () => {
      const [paint] = bmw.optionGroups;
      const inBlue = {
        ...bmw,
        optionGroups: [
          {
            ...paint,
            options: [
              { ...red, isDefault: false },
              { ...blue, isDefault: true },
            ],
          },
        ],
      };
      load.mockReturnValue(of({ ...catalogue, cars: [inBlue, porsche] }));

      await open();

      expect(addresses()).toEqual([carPicture(bmw.card.slug, blue.code)]);
      expect(pictures()[0].alt).toBe('BMW M3 in Lagoon blue');
      expect(radios().map(({ checked }) => checked)).toEqual([false, true]);
    });

    it('leads to the page where these rows can be changed, with the paint that is picked', async () => {
      const change = () => all('section a').find((link) => words(link) === 'Change a row yourself');
      await open();
      const inItsOwn = change()?.getAttribute('href');

      await pick('Lagoon blue');

      expect(inItsOwn).toBe('/about/rows');
      expect(change()?.getAttribute('href')).toBe('/about/rows?paint=paint-lagoon-blue');
    });

    it('has the way there before the cars have come, so that nothing moves when they do', () => {
      load.mockReturnValue(NEVER);
      about = TestBed.createComponent(About);
      page = about.nativeElement;
      about.detectChanges();

      expect(all('.demo a').map((link) => [words(link), link.getAttribute('href')])).toEqual([
        ['Change a row yourself', '/about/rows'],
      ]);
    });

    it('gives each value that changes the colour of its row, as a dot', async () => {
      await open();
      await pick('Lagoon blue');

      const dots = all<HTMLElement>('tbody .dot').map((dot) => dot.style.backgroundColor);
      expect(dots).toEqual(['rgb(11, 79, 138)', 'rgb(11, 79, 138)']);
    });

    it('says what a value was that differs from the paint chosen before, and only there', async () => {
      const wall = colours('Light_Wall', '#F2F2F2');
      withPaints(
        { ...red, effects: [red.effects[0], wall] },
        { ...blue, effects: [blue.effects[0], wall] },
      );
      await open();
      expect(all('.changed')).toEqual([]);

      await pick('Lagoon blue');

      expect(rows()).toEqual([
        ['paint-lagoon-blue', 'Body_Paint', '#0B4F8A was #B5121B'],
        ['paint-lagoon-blue', 'Light_Wall', '#F2F2F2'],
      ]);
      expect(all('.changed').map(words)).toEqual(['#0B4F8A']);

      await pick('Signal red');

      expect(rows()[0]).toEqual(['paint-signal-red', 'Body_Paint', '#B5121B was #0B4F8A']);
    });

    it('shows every row of a fifth paint, also one that the paint before did not have, or without a colour', async () => {
      const green: OptionDto = {
        ...blue,
        code: 'paint-moss-green',
        label: 'Moss green',
        effects: [
          colours('Body_Paint', '#1F3B2D'),
          colours('Mirror_Paint', '#1F3B2D'),
          {
            ...red.effects[0],
            action: 'number',
            property: 'roughness',
            color: null,
            number: 0.4,
          },
        ],
      };
      withPaints(red, blue, { ...blue, code: 'a' }, { ...blue, code: 'b' }, green);
      await open();
      expect(radios()).toHaveLength(5);

      await pick('Moss green');

      expect(rows()).toEqual([
        ['paint-moss-green', 'Body_Paint', '#1F3B2D was #B5121B'],
        ['paint-moss-green', 'Mirror_Paint', '#1F3B2D new'],
        ['paint-moss-green', 'Body_Paint', 'roughness 0.4 new'],
      ]);
      expect(all('tbody .dot')).toHaveLength(2);
    });

    it('keeps the picture of the paint before until the new one is there', async () => {
      await open();
      await comes(pictures()[0]);

      await pick('Lagoon blue');

      const [before, next] = pictures();
      expect(addresses()).toEqual([
        carPicture(porsche.card.slug, red.code),
        carPicture(porsche.card.slug, blue.code),
      ]);
      expect([before, next].map((picture) => picture.classList.contains('here'))).toEqual([
        true,
        false,
      ]);
      // A screen reader hears of the car once, in the paint that is chosen.
      expect([before.alt, next.alt]).toEqual(['', 'Porsche 911 Turbo in Lagoon blue']);

      await comes(next);

      expect(next.classList.contains('here')).toBe(true);
    });

    it('lets go of a picture that nobody waits for any more', async () => {
      withPaints(red, blue, { ...blue, code: 'paint-night-black', label: 'Night black' });
      await open();
      await comes(pictures()[0]);

      await pick('Lagoon blue');
      await pick('Night black');

      expect(addresses()).toEqual([
        carPicture(porsche.card.slug, red.code),
        carPicture(porsche.card.slug, 'paint-night-black'),
      ]);

      await pick('Signal red');

      expect(addresses()).toEqual([carPicture(porsche.card.slug, red.code)]);
      expect(pictures()[0].classList.contains('here')).toBe(true);
    });

    it('never leaves the car in another paint than the rows say, also when a picture does not come', async () => {
      await open();
      await comes(pictures()[0]);
      await pick('Lagoon blue');

      await comes(pictures()[1], 'error');

      expect(addresses()).toEqual([carPicture(porsche.card.slug, blue.code)]);
      expect(pictures()[0].alt).toBe('Porsche 911 Turbo in Lagoon blue');
    });

    it('keeps their place while the catalogue is on its way', async () => {
      load.mockReturnValue(NEVER);
      about = TestBed.createComponent(About);
      page = about.nativeElement;
      about.detectChanges();

      expect(part(HEADING)).toBeDefined();
      expect(part(HEADING).querySelector('.picture')).not.toBeNull();
      expect(pictures()).toEqual([]);
      expect(rows()).toEqual([]);
    });

    it('is left out, and only that, without a paint, without a car or without the catalogue', async () => {
      const nothing = [
        () => withPaints(),
        () => load.mockReturnValue(of({ ...catalogue, cars: [] })),
        () => load.mockReturnValue(throwError(() => new Error('This file does not come.'))),
      ];
      for (const comesWithout of nothing) {
        comesWithout();
        TestBed.resetTestingModule();
        TestBed.configureTestingModule({
          providers: [
            provideRouter([]),
            { provide: CatalogueRepository, useValue: { load, latest } },
          ],
        });
        await open();

        expect(part(HEADING)).toBeUndefined();
        expect(all('h2').map(words)).toEqual([
          'Measured, not guessed',
          'What was hard',
          'Who made it',
          'Good to know',
        ]);
      }
    });

    it('asks the API nothing, so that the database can sleep', async () => {
      await open();
      await pick('Lagoon blue');

      expect(load).toHaveBeenCalledOnce();
      expect(latest).not.toHaveBeenCalled();
    });
  });

  it('gives five measured numbers, each with the condition that it holds under', async () => {
    await open();

    const measured = part('Measured, not guessed');
    const terms = all('dt', measured);
    expect(terms.map(words)).toEqual([
      '180 frames a second',
      '55 to 58 frames a second',
      '1.2 MB for the first 3D picture',
      '2,000+ automated tests',
      '$0 a month',
    ]);
    const conditions = terms.map((term) => words(term.nextElementSibling));
    expect(conditions[0]).toContain('Radeon RX 9060 XT');
    expect(conditions[1]).toContain('iPhone 14');
    expect(conditions[2]).toContain('2.2 MB');
    expect(conditions[3]).toContain('SQL Server');
    expect(conditions[4]).toContain('$12 a year');
    expect(links(measured)).toEqual([
      [
        'How each number was measured',
        'https://github.com/canlaschristian/car-showcase/blob/main/docs/performance.md',
      ],
    ]);
  });

  it('tells of three things that were hard', async () => {
    await open();

    expect(all('h3', part('What was hard')).map(words)).toEqual([
      'A database that sleeps',
      'A car that arrives while you walk',
      '78 lamps',
    ]);
  });

  it('says who made it, how, and three ways on', async () => {
    await open();

    const maker = part('Who made it');
    expect(words(maker)).toContain('Christian Canlas');
    expect(words(maker)).toContain(
      "I built it with Claude Code, which wrote most of the code. I made the decisions, chose the design, prepared car models in Blender with Claude's scripts, and tested it on real devices.",
    );
    expect(links(maker)).toEqual([
      ['Write to me on GitHub', 'https://github.com/canlaschristian'],
      [
        'Read the case study',
        'https://github.com/canlaschristian/car-showcase/blob/main/docs/case-study.md',
      ],
      ['See the code', 'https://github.com/canlaschristian/car-showcase'],
    ]);
    expect(all('.main', maker).map(words)).toEqual(['Write to me on GitHub']);
  });

  it('names what inspired it, says what is invented, thanks the artists and claims no car maker', async () => {
    await open();

    const facts = part('Good to know');
    expect(words(facts)).toContain('None of its code, text or pictures is used');
    expect(words(facts)).toContain('Nothing is for sale');
    expect(words(facts)).toContain('non-commercial portfolio project');
    expect(words(facts)).toContain('The prices are invented');
    expect(words(facts)).toContain('not affiliated with or endorsed by any car maker');
    expect(words(facts)).toContain('and it comes down');
    expect(links(facts).slice(0, 3)).toEqual([
      ['Bayline', 'https://github.com/alagappan567/bayline-showcase'],
      ['Credits page', '/credits'],
      ['Issues page', 'https://github.com/canlaschristian/car-showcase/issues'],
    ]);
  });

  it('says what is counted and what is not, with a link to all of it', async () => {
    await open();

    const counted = all('li', part('Good to know')).at(-1)!;
    expect(words(counted.querySelector('h3'))).toBe('What is counted');
    expect(words(counted)).toContain(
      'counts how far visits get, how long the hall took to show, and what fails',
    );
    expect(words(counted)).toContain('the names of the system and the browser');
    expect(words(counted)).toContain('keeps no address and nothing else that says who was here');
    expect(words(counted)).toContain('asks not to be tracked, it notes only what fails');
    expect(links(counted)).toEqual([
      [
        'The decision',
        'https://github.com/canlaschristian/car-showcase/blob/main/docs/adr/0022-the-page-tells-its-own-worker-how-a-visit-goes.md',
      ],
    ]);
  });
});
