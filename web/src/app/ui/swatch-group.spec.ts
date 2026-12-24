import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlOption } from './control-option';
import { SwatchGroup } from './swatch-group';

const PAINTS: ControlOption[] = [
  { code: 'paint-signal-red', label: 'Signal red', swatchHex: '#B5121B', price: 0 },
  { code: 'paint-lagoon-blue', label: 'Lagoon blue', swatchHex: '#0B4F8A', price: 650 },
];

describe('SwatchGroup', () => {
  let group: ComponentFixture<SwatchGroup>;
  const element = () => group.nativeElement as HTMLElement;
  const radios = () => [...element().querySelectorAll<HTMLInputElement>('input[type=radio]')];
  const words = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();
  /** What can be seen of an option: its words without those that only a screen reader reads. */
  const seen = (radio: HTMLInputElement) => {
    const copy = radio.closest('label')!.cloneNode(true) as HTMLElement;
    copy.querySelectorAll('.for-screen-readers').forEach((hidden) => hidden.remove());
    return words(copy);
  };

  beforeEach(async () => {
    group = TestBed.createComponent(SwatchGroup);
    group.componentRef.setInput('name', 'paint');
    group.componentRef.setInput('label', 'Paint');
    group.componentRef.setInput('options', PAINTS);
    group.componentRef.setInput('chosen', 'paint-lagoon-blue');
    await group.whenStable();
  });

  it('is a group of radio buttons named after the group, one for each paint, in its colour', () => {
    expect(words(element().querySelector('legend'))).toBe('Paint');
    expect(radios().map(({ name }) => name)).toEqual(['paint', 'paint']);
    expect(radios().map(({ checked }) => checked)).toEqual([false, true]);
    expect(
      [...element().querySelectorAll<HTMLElement>('label .color')].map(
        ({ style }) => style.backgroundColor,
      ),
    ).toEqual(['rgb(181, 18, 27)', 'rgb(11, 79, 138)']);
  });

  it('shows the name of every paint and what it costs, before the visitor chooses one', () => {
    expect(radios().map(seen)).toEqual(['Signal red', 'Lagoon blue + $650']);
  });

  it('gives each radio button the name of its paint and its price', () => {
    expect(radios().map((radio) => words(radio.closest('label')))).toEqual([
      'Signal red',
      'Lagoon blue + $650',
    ]);
  });

  it('says which paint the visitor chose', () => {
    const chosen: string[] = [];
    group.componentInstance.choose.subscribe((code) => chosen.push(code));

    radios()[0].click();

    expect(chosen).toEqual(['paint-signal-red']);
  });

  it('follows the choice that comes from outside', async () => {
    group.componentRef.setInput('chosen', 'paint-signal-red');
    await group.whenStable();

    expect(radios().map(({ checked }) => checked)).toEqual([true, false]);
  });
});
