import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { catalogue } from '../../data/catalogue.testing';
import { CatalogueRepository } from '../../data/catalogue-repository';
import { CarList } from './car-list';

describe('CarList', () => {
  const load = vi.fn();
  const latest = vi.fn();

  beforeEach(() => {
    load.mockReset().mockReturnValue(of(catalogue));
    latest.mockReset();
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CatalogueRepository, useValue: { load, latest } }],
    });
  });

  const open = async () => {
    const list = TestBed.createComponent(CarList);
    await list.whenStable();
    return list.nativeElement as HTMLElement;
  };

  it('lists the cars in the order of the bays, each with a link to its page', async () => {
    const page = await open();

    const links = [...page.querySelectorAll('li a')];
    expect(links.map((link) => link.textContent.trim())).toEqual([
      'Porsche 911 Turbo',
      'BMW M3',
      'Mazda RX-7',
    ]);
    expect(links[1].getAttribute('href')).toBe('/cars/bmw-m3-1986/configure');
  });

  it('shows year, headline figures and base price of each car', async () => {
    const page = await open();

    const words = page.querySelector('li')?.textContent;
    expect(words).toContain('1975');
    expect(words).toContain('Power');
    expect(words).toContain('260\u00a0PS');
    expect(words).toContain('$148,000');
  });

  it('leads into the hall', async () => {
    const page = await open();

    const link = page.querySelector('.lead a');
    expect(link?.textContent.trim()).toBe('Look into the hall');
    expect(link?.getAttribute('href')).toBe('/hall');
  });

  it('asks the API nothing, so that the database can sleep', async () => {
    await open();

    expect(load).toHaveBeenCalledOnce();
    expect(latest).not.toHaveBeenCalled();
  });
});
