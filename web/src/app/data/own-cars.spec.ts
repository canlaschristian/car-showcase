import { BuildDto } from './api/models';
import { OwnCars } from './own-cars';

/** A saved build with a link of its own. */
const saved = (shareCode: string, totalPrice = 148_650): BuildDto => ({
  shareCode,
  carSlug: 'porsche-911-turbo-1975',
  viewCode: 'side',
  lines: [
    { groupCode: 'paint', optionCode: 'paint-lagoon-blue', label: 'Lagoon blue', price: 650 },
  ],
  basePrice: 148_000,
  totalPrice,
  savedAtUtc: '2026-12-25T11:30:00Z',
});

describe('OwnCars', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  /** The page of the next visit. */
  const nextVisit = () => new OwnCars();
  const codes = (cars: OwnCars) => cars.links().map(({ shareCode }) => shareCode);

  it('has nothing on the first visit', () => {
    expect([...new OwnCars().choices()]).toEqual([]);
    expect(new OwnCars().links()).toEqual([]);
  });

  it('keeps the choices of each car for the next visit, and forgets a car that is standard again', () => {
    const cars = new OwnCars();
    cars.keepChoices('porsche-911-turbo-1975', 'paint-lagoon-blue.rims-mesh');
    cars.keepChoices('bmw-m3-1986', 'paint-night-black');
    const both = [...nextVisit().choices()];

    cars.keepChoices('porsche-911-turbo-1975', null);

    expect(both).toEqual([
      ['porsche-911-turbo-1975', 'paint-lagoon-blue.rims-mesh'],
      ['bmw-m3-1986', 'paint-night-black'],
    ]);
    expect([...nextVisit().choices()]).toEqual([['bmw-m3-1986', 'paint-night-black']]);

    cars.keepChoices('bmw-m3-1986', null);
    expect(localStorage).toHaveLength(0);
  });

  it('leaves alone what another tab has kept meanwhile', () => {
    const [here, there] = [new OwnCars(), new OwnCars()];

    there.keepChoices('bmw-m3-1986', 'paint-night-black');
    there.keepLink(saved('bbbbbbbb'));
    here.keepChoices('porsche-911-turbo-1975', 'paint-lagoon-blue');
    here.keepLink(saved('aaaaaaaa'));

    expect([...nextVisit().choices().keys()]).toEqual(['bmw-m3-1986', 'porsche-911-turbo-1975']);
    expect(codes(nextVisit())).toEqual(['aaaaaaaa', 'bbbbbbbb']);
  });

  it('keeps the short links with the builds behind them, the newest first', () => {
    const cars = new OwnCars();

    cars.keepLink(saved('aaaaaaaa'));
    cars.keepLink(saved('bbbbbbbb', 150_450));

    expect(cars.links()).toEqual([saved('bbbbbbbb', 150_450), saved('aaaaaaaa')]);
    expect(nextVisit().links()).toEqual(cars.links());
  });

  it('keeps each link once, and the last ten', () => {
    const cars = new OwnCars();
    for (const digit of '0123456789a') {
      cars.keepLink(saved(digit.repeat(8)));
    }
    cars.keepLink(saved('22222222'));

    expect(codes(nextVisit())).toEqual(
      ['2', 'a', '9', '8', '7', '6', '5', '4', '3', '1'].map((digit) => digit.repeat(8)),
    );
  });

  it.each([
    ['no JSON', 'oh no'],
    ['another kind of value', '7'],
    ['nothing', 'null'],
    ['a list with something else in it', '[null, 7, {"shareCode": "aaaaaaaa"}, "x"]'],
  ])('takes %s in the storage for nothing', (_, text) => {
    localStorage.setItem('longhall.cars', text);
    localStorage.setItem('longhall.links', text);

    expect([...nextVisit().choices()]).toEqual([]);
    expect(nextVisit().links()).toEqual([]);
  });

  it('reads the rest where only a part of it is of use', () => {
    localStorage.setItem('longhall.cars', '{"bmw-m3-1986": "rims-turbo", "audi-r8-2015": 7}');
    const [good, { lines, ...without }] = [saved('aaaaaaaa'), saved('bbbbbbbb')];
    localStorage.setItem(
      'longhall.links',
      JSON.stringify([{ ...without, lines: [{ price: 1 }] }, without, good]),
    );

    expect(lines).toHaveLength(1);
    expect([...nextVisit().choices()]).toEqual([['bmw-m3-1986', 'rims-turbo']]);
    expect(nextVisit().links()).toEqual([good]);
  });

  it('lasts as long as the visit in a browser that keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('not allowed');
    });
    const cars = new OwnCars();

    cars.keepChoices('bmw-m3-1986', 'rims-turbo');
    cars.keepLink(saved('aaaaaaaa'));
    cars.keepLink(saved('bbbbbbbb'));

    expect(codes(cars)).toEqual(['bbbbbbbb', 'aaaaaaaa']);
  });
});
