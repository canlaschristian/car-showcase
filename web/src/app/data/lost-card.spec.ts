import { LostCard } from './lost-card';

describe('LostCard', () => {
  beforeEach(() => sessionStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
  });

  it('knows how often the graphics card has given up in this tab, also after the page was loaded again', () => {
    const times = [new LostCard().times()];

    for (let loss = 0; loss < 2; loss++) {
      new LostCard().gaveUp();
      times.push(new LostCard().times());
    }

    expect(times).toEqual([0, 1, 2]);
    // The next visit may find the card well again.
    expect(localStorage.length).toBe(0);
  });

  it('forgets it when the visitor wants to begin anew', () => {
    new LostCard().gaveUp();

    new LostCard().forget();

    expect(new LostCard().times()).toBe(0);
    expect(sessionStorage.length).toBe(0);
  });

  it('counts from the start again when somebody has changed it by hand', () => {
    sessionStorage.setItem('longhall.lost-card', 'often');

    expect(new LostCard().times()).toBe(0);
  });

  it('knows of nothing in a browser that keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('not allowed');
    });
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('not allowed');
    });
    const card = new LostCard();

    card.gaveUp();
    card.forget();

    expect(card.times()).toBe(0);
  });
});
