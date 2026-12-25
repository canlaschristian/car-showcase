import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { withoutTheBmw } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { HallDial } from './hall-dial';

describe('HallDial', () => {
  /** Each car of the dial, and how far along it stands. */
  const stopsOf = async (file: Catalogue) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogueRepository, useValue: { load: () => of(file) } },
      ],
    });
    const dial = TestBed.createComponent(HallDial);
    await dial.whenStable();
    return [...(dial.nativeElement as HTMLElement).querySelectorAll('li')].map((stop) => [
      stop.textContent.trim(),
      Math.round(parseFloat(stop.style.left)),
    ]);
  };

  it('keeps each car at its bay, where the needle meets it, also when the bay before it is empty', async () => {
    expect(await stopsOf(withoutTheBmw)).toEqual([
      ['Porsche 911 Turbo', 33],
      ['Mazda RX-7', 100],
    ]);
  });

  // The engine moves the needle, and it knows the bays by their names in the hall file alone.
  it('takes the place of a bay from its name, and not from its number in the database', async () => {
    const bays = withoutTheBmw.showroom.bays.map((bay, index) => ({ ...bay, sequence: index + 1 }));

    expect(await stopsOf({ ...withoutTheBmw, showroom: { bays } })).toEqual([
      ['Porsche 911 Turbo', 33],
      ['Mazda RX-7', 100],
    ]);
  });
});
