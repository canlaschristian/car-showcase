import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ControlOption } from './control-option';
import { Toggle } from './toggle';

const HEADLIGHTS: ControlOption[] = [
  { code: 'headlights-on', label: 'On', price: 0 },
  { code: 'headlights-off', label: 'Off', price: 0 },
];

describe('Toggle', () => {
  let toggle: ComponentFixture<Toggle>;
  const element = () => toggle.nativeElement as HTMLElement;
  const button = () => element().querySelector<HTMLButtonElement>('button')!;
  const chosen: string[] = [];

  const show = async (options: ControlOption[], code: string) => {
    chosen.length = 0;
    toggle = TestBed.createComponent(Toggle);
    toggle.componentRef.setInput('label', 'Headlights');
    toggle.componentRef.setInput('options', options);
    toggle.componentRef.setInput('chosen', code);
    toggle.componentInstance.choose.subscribe((each) => chosen.push(each));
    await toggle.whenStable();
  };

  it('is a switch named after its group, on while the first option of the group is chosen', async () => {
    await show(HEADLIGHTS, 'headlights-on');

    expect(button().getAttribute('role')).toBe('switch');
    expect(button().getAttribute('aria-checked')).toBe('true');
    expect(button().textContent).toContain('Headlights');
  });

  it('chooses the second option when it is switched off, and the first when it is switched on', async () => {
    await show(HEADLIGHTS, 'headlights-on');
    button().click();
    toggle.componentRef.setInput('chosen', 'headlights-off');
    await toggle.whenStable();

    expect(button().getAttribute('aria-checked')).toBe('false');
    button().click();

    expect(chosen).toEqual(['headlights-off', 'headlights-on']);
  });

  it('names the price of its first option in its name, when that costs extra', async () => {
    const sunroof = [
      { code: 'sunroof-open', label: 'Open', price: 500 },
      { code: 'sunroof-closed', label: 'Closed', price: 0 },
    ];

    await show(sunroof, 'sunroof-closed');

    expect(button().textContent?.replace(/\s+/g, ' ')).toContain('Headlights + $500');
  });
});
