import { Preferences } from './preferences';

describe('Preferences', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('leaves the level to the engine and the number keys on, until somebody chooses', () => {
    const { quality, numberKeys } = new Preferences();

    expect([quality(), numberKeys()]).toEqual(['auto', true]);
  });

  it('keeps what the visitor chose for the next visit', () => {
    const now = new Preferences();
    now.chooseQuality('low');
    now.switchNumberKeys(false);

    const next = new Preferences();
    expect([now.quality(), now.numberKeys()]).toEqual(['low', false]);
    expect([next.quality(), next.numberKeys()]).toEqual(['low', false]);

    next.chooseQuality('auto');
    next.switchNumberKeys(true);
    expect([new Preferences().quality(), new Preferences().numberKeys()]).toEqual(['auto', true]);
  });

  it('takes a level that it does not know for no choice, as after a change of their names', () => {
    localStorage.setItem('longhall.quality', 'ultra');

    expect(new Preferences().quality()).toBe('auto');
  });

  it('holds for this visit in a browser that keeps nothing', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('full');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('not allowed');
    });
    const preferences = new Preferences();

    preferences.chooseQuality('medium');
    preferences.switchNumberKeys(false);

    expect([preferences.quality(), preferences.numberKeys()]).toEqual(['medium', false]);
  });
});
