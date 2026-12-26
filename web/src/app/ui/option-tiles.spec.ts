import { ComponentFixture, TestBed } from '@angular/core/testing';
import { OptionTiles, Tile } from './option-tiles';

const PAINTS: Tile[] = [
  {
    code: 'paint-signal-red',
    label: 'Signal red',
    price: 0,
    look: { kind: 'plain', color: '#B5121B' },
  },
  {
    code: 'paint-lagoon-blue',
    label: 'Lagoon blue',
    price: 650,
    look: { kind: 'plain', color: '#0B4F8A' },
  },
];

const more = (count: number): Tile[] =>
  Array.from({ length: count }, (_, index) => ({ ...PAINTS[0], code: `paint-${index}` }));

describe('OptionTiles', () => {
  let group: ComponentFixture<OptionTiles>;
  const element = () => group.nativeElement as HTMLElement;
  const radios = () => [...element().querySelectorAll<HTMLInputElement>('input[type=radio]')];
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const looks = () => [...element().querySelectorAll<HTMLElement>('label .look')];

  const show = async (inputs: Record<string, unknown>) => {
    for (const [name, value] of Object.entries(inputs)) {
      group.componentRef.setInput(name, value);
    }
    await group.whenStable();
  };

  beforeEach(async () => {
    group = TestBed.createComponent(OptionTiles);
    await show({
      name: 'paint',
      label: 'Paint',
      options: PAINTS,
      chosen: 'paint-lagoon-blue',
    });
  });

  it('is a group of radio buttons under its heading, with the chosen one checked', () => {
    const set = element().querySelector('[role=radiogroup]');
    const heading = element().querySelector('h2');

    expect(set?.getAttribute('aria-labelledby')).toBe(heading?.id);
    expect(words(heading)).toBe('Paint');
    expect(radios().map(({ name }) => name)).toEqual(['paint', 'paint']);
    expect(radios().map(({ checked }) => checked)).toEqual([false, true]);
  });

  it('gives each option its name, and its price when it costs something', () => {
    expect(radios().map((radio) => words(radio.closest('label')))).toEqual([
      'Signal red',
      'Lagoon blue + $650',
    ]);
  });

  it('says which option the visitor chose', () => {
    const chosen: string[] = [];
    group.componentInstance.choose.subscribe((code) => chosen.push(code));

    radios()[0].click();

    expect(chosen).toEqual(['paint-signal-red']);
  });

  it('follows the choice that comes from outside', async () => {
    await show({ chosen: 'paint-signal-red' });

    expect(radios().map(({ checked }) => checked)).toEqual([true, false]);
  });

  it('has a short heading for little room, which a screen reader does not read', async () => {
    await show({ label: 'Brake calipers', brief: 'Calipers' });

    const brief = element().querySelector('h2 [aria-hidden=true]');
    expect(words(brief)).toBe('Calipers');
    expect(words(brief?.previousElementSibling)).toBe('Brake calipers');
  });

  it('puts the look of an option above its name where there are many in a row', async () => {
    const sideBySide = () => !element().querySelector('.tiles.above');
    await show({ options: more(3) });
    const three = sideBySide();
    await show({ options: more(4) });

    expect([three, sideBySide()]).toEqual([true, false]);
  });

  describe('how an option looks', () => {
    it('is a colour', () => {
      expect(looks().map(({ style }) => style.getPropertyValue('--color'))).toEqual([
        '#B5121B',
        '#0B4F8A',
      ]);
    });

    it('is the paint of the car with a shine as sharp and as broad as the numbers of its rows', async () => {
      await show({
        options: [
          { ...PAINTS[0], look: { kind: 'shine', color: '#B5121B', clear: 1, metal: 0.7 } },
          { ...PAINTS[1], look: { kind: 'shine', color: '#B5121B', clear: 0, metal: 0 } },
        ],
      });

      expect(
        looks().map(({ classList, style }) => [
          classList.contains('shine'),
          style.getPropertyValue('--color'),
          style.getPropertyValue('--clear'),
          style.getPropertyValue('--metal'),
        ]),
      ).toEqual([
        [true, '#B5121B', '1', '0.7'],
        [true, '#B5121B', '0', '0'],
      ]);
    });

    it('is a wall with stripes', async () => {
      await show({ options: [{ ...PAINTS[0], look: { kind: 'stripes', color: '#D8232D' } }] });

      expect(looks()[0].classList).toContain('stripes');
    });

    it('is a picture without words of its own, because the name stands beside it', async () => {
      await show({ options: [{ ...PAINTS[0], look: { kind: 'picture', url: '/rims.webp' } }] });

      const [picture] = looks() as HTMLImageElement[];
      expect([picture.getAttribute('src'), picture.alt]).toEqual(['/rims.webp', '']);
    });

    it('is nothing for an option of which the page knows none', async () => {
      await show({ options: [{ ...PAINTS[0], look: null }] });

      expect(looks()).toEqual([]);
    });
  });
});
