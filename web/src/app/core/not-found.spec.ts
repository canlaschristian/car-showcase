import { TestBed } from '@angular/core/testing';
import { Title } from '@angular/platform-browser';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, Subject, throwError } from 'rxjs';
import { routes } from '../app.routes';
import { catalogue } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { NotFound } from './not-found';

describe('the page for an address with nothing behind it', () => {
  let harness: RouterTestingHarness;

  const open = async (file: Observable<Catalogue>, address = '/garage') => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: CatalogueRepository, useValue: { load: () => file } },
      ],
    });
    harness = await RouterTestingHarness.create();
    await harness.navigateByUrl(address);
  };
  const settled = () => harness.fixture.whenStable();
  const page = () => harness.routeNativeElement as HTMLElement;
  const words = (element: Element | null | undefined) =>
    element?.textContent.replace(/\s+/g, ' ').trim();
  const cars = () => [...page().querySelectorAll('nav a')];
  const wayToTheHall = () => page().querySelector('a.button');
  const withOnly = (count: number): Catalogue => {
    const { showroom, cars, credits } = catalogue;
    return {
      showroom: { bays: showroom.bays.slice(0, count) },
      cars: cars.slice(0, count),
      credits,
    };
  };

  it('says so in its heading, and shows every car as a way on', async () => {
    await open(of(catalogue));
    await settled();

    expect(words(page().querySelector('h1'))).toBe('There is nothing at this address');
    expect(words(page().querySelector('p'))).toBe('These three cars are here:');
    expect(cars().map((car) => [car.getAttribute('href'), words(car)])).toEqual([
      ['/cars/porsche-911-turbo-1975', 'Porsche 911 Turbo 1975 · 260 PS · 5.5 s to 100 $148,000'],
      ['/cars/bmw-m3-1986', 'BMW M3 1986 · 260 PS · 5.5 s to 100 $92,000'],
      ['/cars/mazda-rx7-1992', 'Mazda RX-7 1992 · 260 PS · 5.5 s to 100 $64,000'],
    ]);
  });

  it('leaves out a car that has left the showroom since this page was made', async () => {
    await open(of(catalogue));
    const left = TestBed.createComponent(NotFound);
    left.componentRef.setInput('without', 'bmw-m3-1986');
    await left.whenStable();

    expect(words(left.nativeElement.querySelector('p'))).toBe('These two cars are here:');
    expect(
      [...left.nativeElement.querySelectorAll('nav a')].map((car) => car.getAttribute('href')),
    ).toEqual(['/cars/porsche-911-turbo-1975', '/cars/mazda-rx7-1992']);
  });

  it('leads to the hall', async () => {
    await open(of(catalogue));
    await settled();

    expect(words(wayToTheHall())).toBe('Go to the hall');
    expect(wayToTheHall()?.getAttribute('href')).toBe('/hall');
  });

  it.each([
    [1, 'This car is here:'],
    [2, 'These two cars are here:'],
  ])('counts what stands in the hall: %i', async (count, sentence) => {
    await open(of(withOnly(count)));
    await settled();

    expect(words(page().querySelector('p'))).toBe(sentence);
    expect(cars()).toHaveLength(count);
  });

  it('shows only its heading until the cars have come, or they would push the way to the hall down', async () => {
    const file = new Subject<Catalogue>();
    await open(file);
    harness.detectChanges();

    expect(words(page())).toBe('There is nothing at this address');
    expect(page().classList.contains('coming')).toBe(true);

    file.next(catalogue);
    file.complete();
    await settled();

    expect(cars()).toHaveLength(3);
    expect(page().classList.contains('coming')).toBe(false);
  });

  it('still leads to the hall when the cars do not come', async () => {
    await open(throwError(() => new Error('This file does not come.')));
    await settled();

    expect([...page().children].map(words)).toEqual([
      'There is nothing at this address',
      'Go to the hall',
    ]);
    expect(page().classList.contains('coming')).toBe(false);
  });

  it('names itself in the tab', async () => {
    await open(of(catalogue));

    expect(TestBed.inject(Title).getTitle()).toBe('Not found · Longhall');
  });
});
