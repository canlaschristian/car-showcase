import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { Settings } from './settings';

describe('Settings', () => {
  let settings: ComponentFixture<Settings>;
  let scene: SceneStore;

  beforeEach(async () => {
    localStorage.clear();
    settings = TestBed.createComponent(Settings);
    scene = TestBed.inject(SceneStore);
    await settings.whenStable();
  });

  afterEach(() => localStorage.clear());

  const element = () => settings.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const opener = () => element().querySelector<HTMLButtonElement>('button[popovertarget]')!;
  const menu = () => element().querySelector<HTMLElement>('[popover]')!;
  const levels = () => [...menu().querySelectorAll('label')];
  const chosen = () => words(levels().find((level) => level.querySelector('input')!.checked));
  const choose = async (label: string) => {
    levels()
      .find((level) => words(level) === label)
      ?.querySelector('input')
      ?.click();
    await settings.whenStable();
  };
  const numberKeys = () => menu().querySelector<HTMLButtonElement>('[role=switch]')!;
  /** What the browser does when the menu opens or closes. The browser of the unit tests has no popovers. */
  const toggle = async (newState: 'open' | 'closed') => {
    menu().dispatchEvent(Object.assign(new Event('toggle'), { newState }));
    await settings.whenStable();
  };

  it('is a button that opens a menu with a name', async () => {
    expect(words(opener())).toBe('Settings');
    expect(opener().getAttribute('popovertarget')).toBe(menu().id);
    expect(opener().getAttribute('aria-expanded')).toBe('false');
    expect(menu().getAttribute('role')).toBe('dialog');
    const title = document.getElementById(menu().getAttribute('aria-labelledby')!);
    expect(words(title ?? menu().querySelector('h2'))).toBe('Settings');

    await toggle('open');
    expect(opener().getAttribute('aria-expanded')).toBe('true');
    await toggle('closed');
    expect(opener().getAttribute('aria-expanded')).toBe('false');
  });

  it('offers the three levels, and leaves the choice to the engine at first', () => {
    expect(levels().map(words)).toEqual(['Automatic', 'High', 'Medium', 'Low']);
    expect(chosen()).toBe('Automatic');
  });

  it('gives the picture the level that the visitor chooses, and keeps it for the next visit', async () => {
    await choose('Low');

    expect(chosen()).toBe('Low');
    expect(scene.chosenQuality()).toBe('low');
    expect(new Preferences().quality()).toBe('low');

    await choose('Automatic');

    expect(scene.chosenQuality()).toBe('auto');
    expect(new Preferences().quality()).toBe('auto');
  });

  it('marks a level that came from elsewhere, such as the address', async () => {
    scene.chosenQuality.set('medium');
    await settings.whenStable();

    expect(chosen()).toBe('Medium');
  });

  it('says which level the picture is on, because the engine may have dropped one', async () => {
    const hint = () => words(menu().querySelector('.hint'));
    // No picture yet, so there is no level to name.
    expect(hint()).toBe('A lower level is faster and saves battery.');

    scene.quality.set('medium');
    await settings.whenStable();

    expect(hint()).toBe('Now on Medium. A lower level is faster and saves battery.');
  });

  it('says what the number keys do in the name of their switch, and not in the words that a screen reader passes by', () => {
    const parts = [...numberKeys().children];
    const heard = parts.filter((part) => part.getAttribute('aria-hidden') !== 'true');

    expect(heard.map(words)).toEqual(['Keys 1 to 5 choose the view']);
    // Whether it is on, the switch says itself.
    expect(parts.map(words)).toEqual(['Keys 1 to 5 choose the view', 'On', '']);
  });

  it('switches the number keys off and on again, and keeps that for the next visit', async () => {
    expect(numberKeys().getAttribute('aria-checked')).toBe('true');

    numberKeys().click();
    await settings.whenStable();

    expect(numberKeys().getAttribute('aria-checked')).toBe('false');
    expect(new Preferences().numberKeys()).toBe(false);

    numberKeys().click();
    await settings.whenStable();
    expect(new Preferences().numberKeys()).toBe(true);
  });
});
