import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dial, DialStop } from './dial';

describe('Dial', () => {
  let dial: ComponentFixture<Dial>;
  const element = () => dial.nativeElement as HTMLElement;
  const stops: DialStop[] = [
    { label: 'Porsche 911 Turbo', position: 1, link: ['/cars', 'porsche-911-turbo-1975'] },
    { label: 'BMW M3', position: 2, link: ['/cars', 'bmw-m3-1986'] },
    { label: 'Mazda RX-7', position: 3, link: ['/cars', 'mazda-rx7-1992'] },
  ];
  /** Where something stands on the dial, as a share of its width. */
  const at = (node: Element | null) => (node as HTMLElement | null)?.style.left;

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

  it('names every car at its place in the hall, from the doors to the last car', () => {
    const links = [...element().querySelectorAll('a')];

    expect(links.map((link) => link.textContent?.trim())).toEqual([
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/cars/porsche-911-turbo-1975',
      '/cars/bmw-m3-1986',
      '/cars/mazda-rx7-1992',
    ]);
    expect(links.map((link) => at(link.closest('li')))).toEqual(['33.333%', '66.667%', '100%']);
  });

  it('moves its needle with the visitor, and no further than the last car', async () => {
    const needle = () => at(element().querySelector('.needle'));
    const places = [needle()];

    await show(1.5);
    places.push(needle());
    await show(4.2);
    places.push(needle());

    expect(places).toEqual(['0%', '50%', '100%']);
  });

  it('marks the car ahead, once the visitor is nearer to it than to the place before', async () => {
    const ahead = () => element().querySelector('[aria-current=true]')?.textContent?.trim() ?? null;
    const marked = [ahead()];

    await show(0.6);
    marked.push(ahead());
    await show(2.4);
    marked.push(ahead());

    expect(marked).toEqual([null, 'Porsche 911 Turbo', 'BMW M3']);
  });

  it('gives a narrow screen one name: that of the nearest car, which at the doors is the first', async () => {
    const named = () =>
      [...element().querySelectorAll('.named')].map((stop) => stop.textContent?.trim());
    const shown = [named()];

    // Halfway between two cars neither is ahead, and the name of the last one stays.
    for (const position of [1.5, 1.6, 3]) {
      await show(position);
      shown.push(named());
    }

    expect(shown).toEqual([
      ['Porsche 911 Turbo'],
      ['Porsche 911 Turbo'],
      ['BMW M3'],
      ['Mazda RX-7'],
    ]);
  });
});
