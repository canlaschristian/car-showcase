import { Visits } from './visits';

describe('Visits', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('knows whoever has been in the hall, also after the page has closed', () => {
    const before = new Visits().beenInTheHall();

    new Visits().inTheHall();

    expect([before, new Visits().beenInTheHall()]).toEqual([false, true]);
  });

  it('knows nobody in a browser that keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('not allowed');
    });
    const visits = new Visits();

    visits.inTheHall();

    expect(visits.beenInTheHall()).toBe(false);
  });
});
