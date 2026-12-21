import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlOption } from './control-option';
import { SegmentedControl } from './segmented-control';

const FINISHES: ControlOption[] = [
  { code: 'finish-gloss', label: 'Gloss', price: 0 },
  { code: 'finish-metallic', label: 'Metallic', price: 900 },
  { code: 'finish-matte', label: 'Matte', price: 2100 },
];

describe('SegmentedControl', () => {
  let control: ComponentFixture<SegmentedControl>;
  const element = () => control.nativeElement as HTMLElement;
  const radios = () => [...element().querySelectorAll<HTMLInputElement>('input[type=radio]')];
  const words = (node: Element | null) => node?.textContent?.replace(/\s+/g, ' ').trim();

  beforeEach(async () => {
    control = TestBed.createComponent(SegmentedControl);
    control.componentRef.setInput('name', 'finish');
    control.componentRef.setInput('label', 'Finish');
    control.componentRef.setInput('options', FINISHES);
    control.componentRef.setInput('chosen', 'finish-gloss');
    await control.whenStable();
  });

  it('is a group of radio buttons, each with its name and the price of a dearer one', () => {
    expect(words(element().querySelector('legend'))).toBe('Finish');
    expect(radios().map((radio) => words(radio.closest('label')))).toEqual([
      'Gloss',
      'Metallic + $900',
      'Matte + $2,100',
    ]);
    expect(radios().map(({ name }) => name)).toEqual(['finish', 'finish', 'finish']);
    expect(radios().map(({ checked }) => checked)).toEqual([true, false, false]);
  });

  it('says which one the visitor chose, and follows the choice that comes from outside', async () => {
    const chosen: string[] = [];
    control.componentInstance.choose.subscribe((code) => chosen.push(code));

    radios()[2].click();
    control.componentRef.setInput('chosen', 'finish-matte');
    await control.whenStable();

    expect(chosen).toEqual(['finish-matte']);
    expect(radios().map(({ checked }) => checked)).toEqual([false, false, true]);
  });
});
