import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { catalogue, withoutTheBmw } from '../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../data/catalogue-repository';
import { SceneStore } from '../data/scene-store';
import { HallDial } from './hall-dial';

describe('HallDial', () => {
  const show = async (file: Catalogue) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogueRepository, useValue: { load: () => of(file) } },
      ],
    });
    const dial = TestBed.createComponent(HallDial);
    await dial.whenStable();
    return dial.nativeElement as HTMLElement;
  };
  /** Each car of the dial, and the place where it stands on it. */
  const stopsOf = (dial: HTMLElement) =>
    [...dial.querySelectorAll('li')].map((stop) => [
      stop.textContent.replace(/\s+/g, ' ').trim(),
      stop.style.gridColumn,
    ]);

  it('keeps each car at its bay, where the mark meets it, also when the bay before it is empty', async () => {
    expect(stopsOf(await show(withoutTheBmw))).toEqual([
      ['Porsche 911 Turbo 1975', '1'],
      ['Mazda RX-7 1992', '3'],
    ]);
  });

  // The engine moves the mark, and it knows the bays by their names in the hall file alone.
  it('takes the place of a bay from its name, and not from its number in the database', async () => {
    const bays = withoutTheBmw.showroom.bays.map((bay, index) => ({ ...bay, sequence: index + 1 }));

    expect(stopsOf(await show({ ...withoutTheBmw, showroom: { bays } }))).toEqual([
      ['Porsche 911 Turbo 1975', '1'],
      ['Mazda RX-7 1992', '3'],
    ]);
  });

  it('hands a step to the engine, which knows where the visitor stands', async () => {
    const dial = await show(catalogue);
    const scene = TestBed.inject(SceneStore);
    scene.arriveAt({ at: 'hall', position: 0 });

    dial.querySelector<HTMLElement>('[aria-label="Walk on"]')?.click();

    expect(scene.step()).toEqual({ by: 1 });
  });

  it('shows nothing while there are no cars to walk to', async () => {
    const dial = await show({ ...catalogue, showroom: { bays: [] }, cars: [] });

    expect(dial.children).toHaveLength(0);
  });
});
