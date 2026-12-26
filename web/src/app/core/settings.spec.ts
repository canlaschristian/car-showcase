import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Preferences } from '../data/preferences';
import { SceneStore } from '../data/scene-store';
import { letPopoversWork } from '../ui/popover.testing';
import { PREFERS_REDUCED_MOTION } from './reduced-motion';
import { Settings } from './settings';

describe('Settings', () => {
  let settings: ComponentFixture<Settings>;
  let scene: SceneStore;
  let end: () => void;
  const asksForLessMotion = signal(false);

  beforeEach(async () => {
    end = letPopoversWork();
    localStorage.clear();
    asksForLessMotion.set(false);
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: PREFERS_REDUCED_MOTION, useValue: asksForLessMotion },
      ],
    });
    settings = TestBed.createComponent(Settings);
    scene = TestBed.inject(SceneStore);
    await settings.whenStable();
  });

  afterEach(() => {
    end();
    localStorage.clear();
  });

  const element = () => settings.nativeElement as HTMLElement;
  const words = (node: Element | null | undefined) =>
    node?.textContent?.replace(/\s+/g, ' ').trim();
  const panel = () => element().querySelector<HTMLElement>('#settings')!;
  const levels = () => [...panel().querySelectorAll('label')];
  const chosen = () => words(levels().find((level) => level.querySelector('input')!.checked));
  const choose = async (label: string) => {
    levels()
      .find((level) => words(level)?.startsWith(label))
      ?.querySelector('input')
      ?.click();
    await settings.whenStable();
  };
  const glide = () => panel().querySelector<HTMLButtonElement>('[role=switch]')!;
  const describes = (attribute: string, node: Element) =>
    words(element().querySelector(`#${node.getAttribute(attribute)}`));

  it('is a panel with a name, which its button closes', async () => {
    expect(describes('aria-labelledby', panel())).toBe('Settings');
    panel().showPopover();

    panel().querySelector<HTMLElement>('[aria-label=Close]')?.click();

    expect(panel().matches(':popover-open')).toBe(false);
  });

  it('offers three pictures, each with what it does, and leaves the choice to the engine at first', () => {
    expect(levels().map(words)).toEqual([
      'Automatic Fits your device, and goes lower when it is slow',
      'Best Sharpest, with glow and the finest cars',
      'Save battery Softer, without glow',
    ]);
    expect(chosen()).toMatch(/^Automatic/);
  });

  it('gives the picture the level that the visitor chooses, and keeps it for the next visit', async () => {
    await choose('Save battery');

    expect(chosen()).toMatch(/^Save battery/);
    expect(scene.chosenQuality()).toBe('low');
    expect(new Preferences().quality()).toBe('low');

    await choose('Automatic');

    expect(scene.chosenQuality()).toBe('auto');
    expect(new Preferences().quality()).toBe('auto');
  });

  it('says which level the engine has chosen, and where it is on another one than the visitor asked for', async () => {
    const seen: (string | undefined)[] = [];
    scene.drawOn({ level: 'medium', reason: 'start' });
    await settings.whenStable();
    seen.push(chosen());

    await choose('Best');
    scene.drawOn({ level: 'high', reason: 'start' });
    await settings.whenStable();
    seen.push(chosen());
    // The graphics card has dropped the picture, and it came back one level lower.
    scene.drawOn({ level: 'medium', reason: 'start' });
    await settings.whenStable();
    seen.push(chosen());

    expect(seen).toEqual([
      'Automatic, now medium Fits your device, and goes lower when it is slow',
      'Best Sharpest, with glow and the finest cars',
      'Best, now medium Sharpest, with glow and the finest cars',
    ]);
  });

  it('offers the level between them only while it is chosen, as in an address or on an earlier visit', async () => {
    scene.chooseQuality('medium');
    await settings.whenStable();
    expect([levels().length, chosen()]).toEqual([4, 'Medium Between Best and Save battery']);

    await choose('Automatic');

    expect(levels()).toHaveLength(3);
  });

  it('lets the camera fly or not, at first as the visitor asked the system, and keeps their choice', async () => {
    const seen: (string | null | undefined)[][] = [];
    const look = () =>
      seen.push([glide().getAttribute('aria-checked'), describes('aria-describedby', glide())]);
    look();
    asksForLessMotion.set(true);
    await settings.whenStable();
    look();
    glide().click();
    await settings.whenStable();
    look();

    // The name stays the same, or a screen reader would take it for another switch.
    expect(describes('aria-labelledby', glide())).toBe('Glide from place to place');
    expect(seen).toEqual([
      ['true', 'The camera flies to the next car.'],
      ['false', 'The picture changes with a short fade.'],
      ['true', 'The camera flies to the next car.'],
    ]);
    expect(scene.moveStyle()).toBe('fly');
    expect(new Preferences().glide()).toBe(true);
  });

  it('says how to move with a mouse and keys, and how with a finger: the screen shows one of them', () => {
    const lines = (list: string) =>
      [...panel().querySelectorAll(`${list} div`)].map((line) => words(line));

    expect(lines('.with-mouse')).toEqual([
      'Click View a car',
      'Drag Turn the car, or walk through the hall',
      'Wheel Come closer, or walk on',
      '← → The next car',
      'Esc Back to the car, then to the hall',
    ]);
    expect(lines('.with-finger')).toEqual([
      'Tap View a car',
      'Swipe Turn the car, or walk through the hall',
      'Two fingers Come closer',
    ]);
  });
});
