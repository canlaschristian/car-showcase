import { TestBed } from '@angular/core/testing';
import { LoadingScreen } from './loading-screen';

describe('LoadingScreen', () => {
  const show = async (progress: { loaded: number; total: number } | null) => {
    const screen = TestBed.createComponent(LoadingScreen);
    screen.componentRef.setInput('progress', progress);
    await screen.whenStable();
    const page = screen.nativeElement as HTMLElement;
    return {
      bar: page.querySelector('[role=progressbar]'),
      words: page.textContent.replace(/\s+/g, ' ').trim(),
    };
  };

  it('shows in whole percent how much has arrived', async () => {
    const { bar, words } = await show({ loaded: 1, total: 3 });

    expect(bar?.getAttribute('aria-valuenow')).toBe('33');
    expect(words).toBe('33 %');
  });

  it('invents no number before the first one has come', async () => {
    const { bar, words } = await show(null);

    expect(bar).not.toBeNull();
    expect(bar?.hasAttribute('aria-valuenow')).toBe(false);
    expect(words).toBe('Loading');
  });

  it('invents no number when the size of the files is unknown', async () => {
    const { bar, words } = await show({ loaded: 5000, total: 0 });

    expect(bar?.hasAttribute('aria-valuenow')).toBe(false);
    expect(words).toBe('Loading');
  });

  it('never shows more than 100 %, also when a file is larger than it said', async () => {
    const { bar, words } = await show({ loaded: 12, total: 10 });

    expect(bar?.getAttribute('aria-valuenow')).toBe('100');
    expect(words).toBe('100 %');
  });

  it('says what the bar is for', async () => {
    const { bar } = await show(null);

    expect(bar?.getAttribute('aria-label')).toBe('Loading the hall');
  });
});
