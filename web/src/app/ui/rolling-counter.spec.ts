import { ComponentFixture, TestBed } from '@angular/core/testing';
import { RollingCounter } from './rolling-counter';

describe('RollingCounter', () => {
  let counter: ComponentFixture<RollingCounter>;
  const element = () => counter.nativeElement as HTMLElement;
  /** How far each wheel has turned, in digits: each digit is 1 em high. */
  const turned = () =>
    [...element().querySelectorAll<HTMLElement>('.strip')].map(
      (strip) => -Number(/translateY\((-?[\d.]+)em\)/.exec(strip.style.transform)?.[1] ?? NaN) + 0,
    );
  const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

  const show = async (value: number, instant = false) => {
    counter = TestBed.createComponent(RollingCounter);
    counter.componentRef.setInput('value', value);
    counter.componentRef.setInput('unit', 'PS');
    counter.componentRef.setInput('instant', instant);
    await counter.whenStable();
  };

  it('reads as the number and its unit', async () => {
    await show(260);

    expect(element().textContent?.replace(/\s+/g, ' ')).toContain('260 PS');
    expect(element().querySelector('[aria-hidden=true]')).not.toBeNull();
  });

  it('starts at nought and rolls up, the lower digits round more often, as on an odometer', async () => {
    await show(260);
    const start = turned();

    await nextFrame();
    await nextFrame();
    await counter.whenStable();

    expect(start).toEqual([0, 0, 0]);
    // 2; then 1 turn and 6; then 2 turns and 0.
    expect(turned()).toEqual([2, 16, 20]);
  });

  it('shows the number at once for a visitor who asked for less motion', async () => {
    await show(260, true);

    expect(turned()).toEqual([2, 16, 20]);
  });

  it('marks the last digit, which the page shows in the accent colour', async () => {
    await show(260);

    const wheels = [...element().querySelectorAll('.wheel')];
    expect(wheels.map((wheel) => wheel.classList.contains('last'))).toEqual([false, false, true]);
  });
});
