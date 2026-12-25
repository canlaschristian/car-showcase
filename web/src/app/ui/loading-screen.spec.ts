import { TestBed } from '@angular/core/testing';
import { LoadingScreen } from './loading-screen';

describe('LoadingScreen', () => {
  const show = async (progress: { loaded: number; total: number } | null, forCars = false) => {
    const screen = TestBed.createComponent(LoadingScreen);
    screen.componentRef.setInput('progress', progress);
    screen.componentRef.setInput('forCars', forCars);
    await screen.whenStable();
    const page = screen.nativeElement as HTMLElement;
    const bar = page.querySelector('[role=progressbar]');
    return {
      bar,
      width: page.querySelector<HTMLElement>('.arrived')?.style.width,
      words: [...page.querySelectorAll('p span')].map(({ textContent }) => textContent),
      spoken: ['aria-label', 'aria-valuenow', 'aria-valuetext'].map((name) =>
        bar?.getAttribute(name),
      ),
    };
  };

  it('says what it loads and how much of it has come, in megabytes', async () => {
    const { width, words } = await show({ loaded: 512_345, total: 812_345 });

    expect(words).toEqual(['Loading the hall', '0.5 of 0.8 MB']);
    expect(width).toBe('63%');
  });

  it('says it to a screen reader too, once', async () => {
    const { bar, spoken } = await show({ loaded: 512_345, total: 812_345 });

    expect(spoken).toEqual(['Loading the hall', '63', '0.5 of 0.8 MB']);
    expect(bar?.parentElement?.querySelector('p')?.getAttribute('aria-hidden')).toBe('true');
  });

  it('names the cars when the hall is there already and only they are missing', async () => {
    const { words } = await show({ loaded: 1_300_000, total: 2_200_000 }, true);

    expect(words).toEqual(['Loading the cars', '1.3 of 2.2 MB']);
  });

  it('invents no number before the first one has come, and shows a piece of the bar', async () => {
    const { words, spoken, width } = await show(null);

    expect(words).toEqual(['Loading the hall']);
    expect(spoken).toEqual(['Loading the hall', null, null]);
    // The width of the piece comes from the styles.
    expect(width).toBe('');
  });

  it('invents no number when the size of the files is unknown', async () => {
    const { words, spoken } = await show({ loaded: 5000, total: 0 });

    expect(words).toEqual(['Loading the hall']);
    expect(spoken).toEqual(['Loading the hall', null, null]);
  });

  it('says what still happens once every file is here, because the bar stands still then', async () => {
    const { words, spoken, width } = await show({ loaded: 812_345, total: 812_345 });

    expect(words).toEqual(['Switching on the lamps']);
    expect(spoken).toEqual(['Switching on the lamps', '100', null]);
    expect(width).toBe('100%');
  });

  it('never shows more than there is, also when a file is larger than it said', async () => {
    const { words, width } = await show({ loaded: 12, total: 10 });

    expect(words).toEqual(['Switching on the lamps']);
    expect(width).toBe('100%');
  });
});
