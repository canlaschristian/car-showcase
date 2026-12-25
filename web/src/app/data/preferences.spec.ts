import { Preferences } from './preferences';

describe('Preferences', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it('leaves the level to the engine and the moves of the camera to the system, until somebody chooses', () => {
    const { quality, glide } = new Preferences();

    expect([quality(), glide()]).toEqual(['auto', null]);
  });

  it('keeps what the visitor chose for the next visit', () => {
    const now = new Preferences();
    now.chooseQuality('low');
    now.chooseGlide(false);

    const next = new Preferences();
    expect([now.quality(), now.glide()]).toEqual(['low', false]);
    expect([next.quality(), next.glide()]).toEqual(['low', false]);

    next.chooseQuality('auto');
    next.chooseGlide(true);
    // The system may ask for less motion, so this is a choice as well.
    expect([new Preferences().quality(), new Preferences().glide()]).toEqual(['auto', true]);
  });

  it('takes a level that it does not know for no choice, as after a change of their names', () => {
    localStorage.setItem('longhall.quality', 'ultra');

    expect(new Preferences().quality()).toBe('auto');
  });

  describe('the level that the engine found by itself', () => {
    const on = (day: string) => vi.setSystemTime(new Date(`${day}T10:00:00Z`));

    beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));

    afterEach(() => vi.useRealTimers());

    it('is where the next visit starts, and no choice of the visitor', () => {
      on('2026-12-25');
      expect(new Preferences().foundLevel()).toBeNull();
      new Preferences().keepFoundLevel('low');

      on('2027-01-23');
      expect(new Preferences().foundLevel()).toBe('low');
      expect(new Preferences().quality()).toBe('auto');
    });

    it('lets the engine try one level higher after thirty days, and the next one after sixty', () => {
      on('2026-12-25');
      new Preferences().keepFoundLevel('low');

      on('2027-01-24');
      expect(new Preferences().foundLevel()).toBe('medium');
      on('2027-02-23');
      expect(new Preferences().foundLevel()).toBeNull();
    });

    it('counts from the day on which it was found last', () => {
      on('2026-12-25');
      new Preferences().keepFoundLevel('low');
      on('2027-01-24');
      new Preferences().keepFoundLevel('low');

      on('2027-02-20');
      expect(new Preferences().foundLevel()).toBe('low');
    });

    it('is forgotten when no lower level had helped, and when the visitor lets the engine choose anew', () => {
      const preferences = new Preferences();
      preferences.keepFoundLevel('low');
      preferences.keepFoundLevel('high');
      expect(new Preferences().foundLevel()).toBeNull();

      preferences.keepFoundLevel('medium');
      preferences.chooseQuality('auto');
      expect(new Preferences().foundLevel()).toBeNull();
      expect(localStorage.length).toBe(0);
    });

    it('counts for nothing when somebody has changed it by hand', () => {
      for (const kept of ['ultra 2026-12-25', 'low', 'low soon', '']) {
        localStorage.setItem('longhall.found-level', kept);
        expect(new Preferences().foundLevel()).toBeNull();
      }
    });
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
    preferences.chooseGlide(false);

    expect([preferences.quality(), preferences.glide()]).toEqual(['medium', false]);
  });
});
