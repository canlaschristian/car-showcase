import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dial, DialStop } from './dial';

describe('Dial', () => {
  let dial: ComponentFixture<Dial>;
  const element = () => dial.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
  const stops: DialStop[] = [
    {
      make: 'Porsche',
      model: '911 Turbo',
      year: 1975,
      position: 1,
      link: ['/cars', 'porsche-911-turbo-1975'],
    },
    { make: 'BMW', model: 'M3', year: 1986, position: 2, link: ['/cars', 'bmw-m3-1986'] },
    { make: 'Mazda', model: 'RX-7', year: 1992, position: 3, link: ['/cars', 'mazda-rx7-1992'] },
  ];
  const ahead = () => words(element().querySelector('[aria-current=true]'));

  const show = async (position: number) => {
    dial.componentRef.setInput('position', position);
    await dial.whenStable();
  };

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    dial = TestBed.createComponent(Dial);
    dial.componentRef.setInput('stops', stops);
    await show(0);
  });

  it('names every car with its year, in the order of the hall, and leads to its page', () => {
    const links = [...element().querySelectorAll('a')];

    expect(links.map((link) => [words(link), link.getAttribute('href')])).toEqual([
      ['Porsche 911 Turbo 1975', '/cars/porsche-911-turbo-1975'],
      ['BMW M3 1986', '/cars/bmw-m3-1986'],
      ['Mazda RX-7 1992', '/cars/mazda-rx7-1992'],
    ]);
  });

  it('gives each car the place of its bay, so that an empty bay leaves a gap', async () => {
    dial.componentRef.setInput(
      'stops',
      stops.filter(({ model }) => model !== 'M3'),
    );
    await dial.whenStable();

    const places = [...element().querySelectorAll('li')].map((stop) => stop.style.gridColumn);
    expect(places).toEqual(['1', '3']);
    expect(element().querySelector<HTMLElement>('.line')?.style.getPropertyValue('--places')).toBe(
      '3',
    );
  });

  it('marks the car ahead, once the visitor is nearer to it than to the place before', async () => {
    const marked = [ahead()];

    for (const position of [0.6, 1.4, 2.4, 3]) {
      await show(position);
      marked.push(ahead());
    }

    expect(marked).toEqual([
      null,
      'Porsche 911 Turbo 1975',
      'Porsche 911 Turbo 1975',
      'BMW M3 1986',
      'Mazda RX-7 1992',
    ]);
  });

  it('moves its mark with the visitor: in from the doors, and no further than the last car', async () => {
    const mark = () => element().querySelector<HTMLElement>('.here')?.style.transform;
    const places = [mark()];

    for (const position of [1, 1.5, 4.2]) {
      await show(position);
      places.push(mark());
    }

    expect(places).toEqual([
      'translateX(-100%)',
      'translateX(0%)',
      'translateX(50%)',
      'translateX(200%)',
    ]);
  });

  it('walks on and back one car at a time, for whoever cannot scroll or drag', async () => {
    const steps: number[] = [];
    dial.componentInstance.walk.subscribe((step) => steps.push(step));
    const button = (name: string) =>
      element().querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)!;
    const idle = () =>
      ['Walk back', 'Walk on'].map((name) => button(name).getAttribute('aria-disabled'));

    // At the doors there is no way back, and at the last car none on. The button stays, and with it the focus.
    const atTheDoors = idle();
    button('Walk back').click();
    button('Walk on').click();
    await show(2);
    const between = idle();
    button('Walk back').click();
    await show(3);
    button('Walk on').click();

    expect([atTheDoors, between, idle()]).toEqual([
      ['true', null],
      [null, null],
      [null, 'true'],
    ]);
    expect(steps).toEqual([1, -1]);
  });
});
