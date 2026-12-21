import { PricePipe } from './price-pipe';

describe('PricePipe', () => {
  it('writes a price in whole dollars', () => {
    const price = new PricePipe();

    expect([148_000, 650, 0, 1_234_567].map((each) => price.transform(each))).toEqual([
      '$148,000',
      '$650',
      '$0',
      '$1,234,567',
    ]);
  });

  it('writes nothing for no price', () => {
    expect([null, undefined].map((each) => new PricePipe().transform(each))).toEqual(['', '']);
  });
});
