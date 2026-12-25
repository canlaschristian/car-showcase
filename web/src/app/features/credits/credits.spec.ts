import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of, Subject } from 'rxjs';
import { CreditDto } from '../../data/api/models';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { Credits } from './credits';

describe('Credits', () => {
  const load = vi.fn();
  const latest = vi.fn();
  const standIn: CreditDto = {
    carSlug: null,
    title: 'Car Concept',
    author: 'Eric Chadwick, Darmstadt Graphics Group GmbH',
    sourceUrl: 'https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/CarConcept',
    licence: 'CC-BY-4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    changesMade:
      'Stands in for the Porsche until its own model is ready. Parts renamed, logos removed.',
  };
  const ofPorsche: CreditDto = {
    carSlug: 'porsche-911-turbo-1975',
    title: 'FREE 1975 Porsche 911 (930) Turbo',
    author: 'Lionsharp Studios',
    sourceUrl: 'https://sketchfab.com/3d-models/8568d9d14a994b9cae59499f0dbed21e',
    licence: 'CC-BY-4.0',
    licenceUrl: 'https://creativecommons.org/licenses/by/4.0/',
    changesMade: 'Badges covered, parts renamed, compressed.',
  };

  beforeEach(() => {
    load.mockReset().mockReturnValue(of({ ...catalogue, credits: [ofPorsche, standIn] }));
    latest.mockReset();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CatalogueRepository, useValue: { load, latest } }],
    });
  });

  const open = async () => {
    const credits = TestBed.createComponent(Credits);
    await credits.whenStable();
    return credits.nativeElement as HTMLElement;
  };
  const words = (element: Element | null | undefined) =>
    element?.textContent.replace(/\s+/g, ' ').trim();
  /** Each fact about a model as its term and its words. */
  const factsOf = (model: Element) =>
    [...model.querySelectorAll('dt')].map((term) => [words(term), words(term.nextElementSibling)]);

  it('shows each car with its picture, and thanks the artist of its model in the first line', async () => {
    const page = await open();

    const [card] = page.querySelectorAll('li');
    expect(card.querySelector('img')?.getAttribute('src')).toBe(
      '/stills/porsche-911-turbo-1975.webp',
    );
    expect(words(card.querySelector('h2'))).toBe('Porsche 911 Turbo, 1975');
    expect([...card.querySelectorAll('p')].map(words)).toEqual([
      'FREE 1975 Porsche 911 (930) Turbo by Lionsharp Studios, CC BY 4.0',
      'What was changed Badges covered, parts renamed, compressed.',
    ]);
  });

  it('lists a model that is no car of the hall below the cars, by its title', async () => {
    const page = await open();

    const models = [...page.querySelectorAll('li')];
    expect(models.map((model) => words(model.querySelector('h2')))).toEqual([
      'Porsche 911 Turbo, 1975',
      'Car Concept',
    ]);
    expect(models[1].querySelector('img')).toBeNull();
    expect(factsOf(models[1])).toEqual([
      ['Author', 'Eric Chadwick, Darmstadt Graphics Group GmbH'],
      ['Source', 'github.com'],
      ['Licence', 'CC BY 4.0'],
      [
        'Changes',
        'Stands in for the Porsche until its own model is ready. Parts renamed, logos removed.',
      ],
    ]);
  });

  it('links to the page of each model and to its licence', async () => {
    const page = await open();

    const linksOf = (model: Element) =>
      [...model.querySelectorAll('a')].map((link) => [words(link), link.href]);
    const licence = ['CC BY 4.0', 'https://creativecommons.org/licenses/by/4.0/'];
    expect([...page.querySelectorAll('li')].map(linksOf)).toEqual([
      [[ofPorsche.title, ofPorsche.sourceUrl], licence],
      [['github.com', standIn.sourceUrl], licence],
    ]);
  });

  it('keeps room for the models only while they are on their way', async () => {
    const file = new Subject<never>();
    load.mockReturnValue(file);
    const credits = TestBed.createComponent(Credits);
    const list = () => (credits.nativeElement as HTMLElement).querySelector('ul')!;

    credits.detectChanges();
    expect(list().classList.contains('coming')).toBe(true);

    file.error(new Error('This file does not come.'));
    await credits.whenStable();
    expect(list().classList.contains('coming')).toBe(false);
  });

  // There is no picture of it, and no name that this page could know.
  it('lists the model of a car that is not in the hall by its title too', async () => {
    const ofNobody = { ...ofPorsche, carSlug: 'porsche-959-1987', title: 'Porsche 959' };
    load.mockReturnValue(of({ ...catalogue, credits: [ofNobody] }));

    const page = await open();

    const [model] = page.querySelectorAll('li');
    expect(words(model.querySelector('h2'))).toBe('Porsche 959');
    expect(model.querySelector('img')).toBeNull();
    expect(factsOf(model)[0]).toEqual(['Author', 'Lionsharp Studios']);
  });

  it('asks the API nothing, so that the database can sleep', async () => {
    await open();

    expect(load).toHaveBeenCalledOnce();
    expect(latest).not.toHaveBeenCalled();
  });

  it('leads back to the hall', async () => {
    const page = await open();

    expect(page.querySelector('a[href="/hall"]')?.textContent.trim()).toBe('Back to the hall');
  });
});
