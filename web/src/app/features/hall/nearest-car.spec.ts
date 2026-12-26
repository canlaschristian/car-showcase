import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { catalogue, withoutTheBmw } from '../../data/catalogue.testing';
import { Catalogue, CatalogueRepository } from '../../data/catalogue-repository';
import { SceneStore } from '../../data/scene-store';
import { NearestCar } from './nearest-car';

describe('NearestCar', () => {
  let card: ComponentFixture<NearestCar>;
  let scene: SceneStore;

  const show = async (file: Catalogue = catalogue) => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: CatalogueRepository, useValue: { load: () => of(file) } },
      ],
    });
    card = TestBed.createComponent(NearestCar);
    document.body.append(card.nativeElement);
    scene = TestBed.inject(SceneStore);
    await card.whenStable();
  };
  const standAt = async (position: number) => {
    scene.moveNeedle(position);
    await card.whenStable();
  };
  const element = () => card.nativeElement as HTMLElement;
  const way = () => element().querySelector<HTMLElement>('.button')!;
  const says = () =>
    [...element().querySelectorAll('h2, p, .button')].map((each) =>
      each.textContent.replace(/\s+/g, ' ').trim(),
    );

  it('says in the doorway how many cars wait and which one is the first, and walks to it', async () => {
    await show();

    expect(says()).toEqual([
      'Three cars are waiting',
      'The first is the Porsche 911 Turbo of 1975',
      'Walk in',
    ]);

    scene.arriveAt({ at: 'hall', position: 0 });
    way().click();

    expect(scene.step()).toEqual({ by: 1 });
  });

  it('says that a press counts while the hall still loads', async () => {
    await show();

    way().click();
    await card.whenStable();
    const waits = says();
    scene.arriveAt({ at: 'hall', position: 0 });
    await card.whenStable();

    expect(waits).toEqual([
      'Three cars are waiting',
      'You will walk in after the hall has loaded.',
      'Walk in',
    ]);
    expect(says()[1]).toBe('The first is the Porsche 911 Turbo of 1975');
  });

  it('names the car before which the visitor stands, with what it costs at least, and leads to it', async () => {
    await show();

    await standAt(2);

    expect(says()).toEqual(['BMW M3', '1986 · 260 PS · from $92,000', 'See the car']);
    // A link has to say where it leads also without the heading above it.
    expect(way().getAttribute('aria-label')).toBe('See the car: BMW M3');
    expect(way().getAttribute('href')).toBe('/cars/bmw-m3-1986');
  });

  it('changes halfway to the next car', async () => {
    await show();
    const names: string[] = [];

    for (const position of [0.4, 0.6, 1.4, 1.6, 3.2]) {
      await standAt(position);
      names.push(says()[0]);
    }

    expect(names).toEqual([
      'Three cars are waiting',
      'Porsche 911 Turbo',
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
  });

  it('leads past a bay whose car has left', async () => {
    await show(withoutTheBmw);
    await standAt(2);

    expect(says()).toEqual([
      'This bay is empty',
      'The next car is the Mazda RX-7 of 1992',
      'Walk on',
    ]);
    scene.arriveAt({ at: 'hall', position: 2 });
    way().click();

    expect(scene.step()).toEqual({ by: 1 });
  });

  it('leads back from an empty bay at the end of the hall', async () => {
    const { bays } = catalogue.showroom;
    await show({
      ...catalogue,
      showroom: { bays: bays.slice(0, 2) },
      cars: catalogue.cars.slice(0, 2),
    });
    await standAt(3);

    expect(says()).toEqual([
      'This bay is empty',
      'The last car is the BMW M3 of 1986',
      'Walk back',
    ]);
    scene.arriveAt({ at: 'hall', position: 3 });
    way().click();

    expect(scene.step()).toEqual({ by: -1 });
  });

  it('keeps the focus on its way on, whatever that is', async () => {
    await show();
    way().focus();
    const focused: boolean[] = [];

    for (const position of [1, 2, 0]) {
      await standAt(position);
      focused.push(document.activeElement === way());
    }

    expect(focused).toEqual([true, true, true]);
  });

  it('takes the focus from nobody', async () => {
    await show();
    const elsewhere = document.body.appendChild(document.createElement('button'));
    elsewhere.focus();

    await standAt(1);

    expect(document.activeElement).toBe(elsewhere);
    elsewhere.remove();
  });

  it('shows nothing while there are no cars', async () => {
    await show({ ...catalogue, showroom: { bays: [] }, cars: [] });

    expect(element().children).toHaveLength(0);
  });
});
