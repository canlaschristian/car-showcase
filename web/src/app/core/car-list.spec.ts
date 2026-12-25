import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { BuildStore } from '../data/build-store';
import { catalogue, VIEWS } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { CarList } from './car-list';

describe('CarList', () => {
  let list: ComponentFixture<CarList>;

  const show = async (file: Catalogue = catalogue) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'cars/:slug/configure', children: [] }]),
        { provide: CatalogueRepository, useValue: { load: () => of(file) } },
      ],
    });
    list = TestBed.createComponent(CarList);
    await list.whenStable();
  };
  const links = () => [...(list.nativeElement as HTMLElement).querySelectorAll('a')];
  const words = (element: Element) => element.textContent.replace(/\s+/g, ' ').trim();
  const pictures = () => links().map((link) => link.querySelector('img')!);

  it('tells the cars apart by the year, two figures and the price', async () => {
    await show();

    expect(links().map((link) => [link.getAttribute('href'), words(link)])).toEqual([
      ['/cars/porsche-911-turbo-1975', 'Porsche 911 Turbo 1975 · 260 PS · 5.5 s to 100 $148,000'],
      ['/cars/bmw-m3-1986', 'BMW M3 1986 · 260 PS · 5.5 s to 100 $92,000'],
      ['/cars/mazda-rx7-1992', 'Mazda RX-7 1992 · 260 PS · 5.5 s to 100 $64,000'],
    ]);
  });

  it('shows each car small, and only once somebody sees it. A screen reader passes it by: the name follows', async () => {
    await show();

    expect(pictures().map((picture) => picture.getAttribute('src'))).toEqual([
      '/preview/cars-v1/small/porsche-911-turbo-1975-paint-signal-red.webp',
      '/preview/cars-v1/small/bmw-m3-1986-paint-signal-red.webp',
      '/preview/cars-v1/small/mazda-rx7-1992-paint-signal-red.webp',
    ]);
    expect(
      pictures().map((picture) => [picture.getAttribute('alt'), picture.getAttribute('loading')]),
    ).toEqual(Array(3).fill(['', 'lazy']));
  });

  it('shows a car as the visitor made it on this visit, with its paint and its price, and says so', async () => {
    await show();

    TestBed.inject(BuildStore).open('bmw-m3-1986', 'paint-lagoon-blue');
    await list.whenStable();

    expect(words(links()[1])).toBe('BMW M3 1986 · 260 PS · 5.5 s to 100 $92,650 as you made it');
    expect(pictures()[1].getAttribute('src')).toContain('/bmw-m3-1986-paint-lagoon-blue.webp');
    expect(words(links()[0])).not.toContain('as you made it');
  });

  it('marks the car where the visitor is, and keeps to the kind of page', async () => {
    await show();

    await TestBed.inject(Router).navigateByUrl('/cars/bmw-m3-1986/configure?v=side');
    TestBed.inject(SceneStore).destination.set({
      at: 'configure',
      slug: 'bmw-m3-1986',
      view: VIEWS[2],
    });
    await list.whenStable();

    expect(links().map((link) => link.getAttribute('aria-current'))).toEqual([null, 'page', null]);
    expect(links()[2].getAttribute('href')).toBe(
      '/cars/mazda-rx7-1992/configure?v=side&o=paint-signal-red',
    );
  });

  it('leaves a figure out that a car does not have', async () => {
    const [porsche, ...others] = catalogue.cars;
    const headline = porsche.card.headline.filter(({ key }) => key !== 'zero-to-100');

    await show({
      ...catalogue,
      cars: [{ ...porsche, card: { ...porsche.card, headline } }, ...others],
    });

    expect(words(links()[0])).toBe('Porsche 911 Turbo 1975 · 260 PS $148,000');
  });

  it('leaves out a car that has left the showroom since', async () => {
    await show();

    list.componentRef.setInput('without', 'bmw-m3-1986');
    await list.whenStable();

    expect(links().map((link) => link.querySelector('strong')?.textContent)).toEqual([
      'Porsche 911 Turbo',
      'Mazda RX-7',
    ]);
  });
});
