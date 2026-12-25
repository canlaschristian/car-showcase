import { Component, inject } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { letPopoversWork } from '../ui/popover.testing';
import { CurrentPage } from './current-page';
import { GivesWay, SidePanel, SidePanels } from './side-panel';

@Component({
  imports: [SidePanel, GivesWay],
  template: `
    <button popovertarget="settings" [attr.aria-expanded]="panels.open() === 'settings'">
      Settings
    </button>
    <div class="tools" appGivesWay><button popovertarget="share">Share</button></div>
    <button class="elsewhere">Elsewhere</button>
    <div class="left" appGivesWay>Views</div>
    <div class="right" appGivesWay><button>Options</button></div>
    <section id="settings" appSidePanel #settings="appSidePanel">
      <h2 tabindex="-1">Settings</h2>
      <button class="close" (click)="settings.close()">Close</button>
    </section>
    <section id="share" appSidePanel><h2 tabindex="-1">Share</h2></section>
  `,
})
class Page {
  protected readonly panels = inject(SidePanels);
}

describe('SidePanel', () => {
  let page: ComponentFixture<Page>;
  let end: () => void;

  const find = (selector: string) =>
    (page.nativeElement as HTMLElement).querySelector<HTMLElement>(selector)!;
  const settled = async () => {
    // The browser tells of a panel that has opened or closed a moment later.
    await new Promise((later) => setTimeout(later));
    await page.whenStable();
  };
  const click = async (selector: string) => {
    find(selector).focus();
    find(selector).click();
    await settled();
  };
  const press = (key: string) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    document.body.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const open = () => TestBed.inject(SidePanels).open();
  const SETTINGS = '[popovertarget=settings]';

  beforeEach(async () => {
    end = letPopoversWork();
    const boxes: Record<string, DOMRect> = {
      settings: new DOMRect(966, 52, 400, 700),
      share: new DOMRect(966, 0, 400, 752),
      tools: new DOMRect(1200, 0, 160, 52),
      left: new DOMRect(200, 650, 500, 44),
      right: new DOMRect(966, 52, 400, 700),
    };
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return boxes[this.id || this.className] ?? new DOMRect();
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'hall', children: [] },
          { path: 'cars/:slug', children: [] },
        ]),
      ],
    });
    TestBed.inject(CurrentPage);
    page = TestBed.createComponent(Page);
    document.body.append(page.nativeElement);
    await page.whenStable();
  });

  afterEach(() => {
    end();
    delete (HTMLElement.prototype as Partial<HTMLElement>).getBoundingClientRect;
  });

  it('is a dialog that stays open until somebody closes it, and gives its heading the focus', async () => {
    const settings = find('#settings');
    expect([settings.getAttribute('popover'), settings.getAttribute('role')]).toEqual([
      'manual',
      'dialog',
    ]);

    await click(SETTINGS);

    expect(open()).toBe('settings');
    expect(document.activeElement).toBe(find('#settings h2'));
    expect(find(SETTINGS).getAttribute('aria-expanded')).toBe('true');
  });

  it.each([
    ['its button', () => find('.close').click()],
    ['Escape', () => press('Escape')],
    ['the button that opened it', () => find(SETTINGS).click()],
  ])('closes with %s, and gives the focus back to the button that opened it', async (_, close) => {
    await click(SETTINGS);
    find('.close').focus();

    close();
    await settled();

    expect(open()).toBeNull();
    expect(document.activeElement).toBe(find(SETTINGS));
  });

  it('gives it back also when the panel has lain over that button, which takes no focus until then', async () => {
    const button = find('[popovertarget=share]');
    await click('[popovertarget=share]');
    const covered = find('.tools').inert;
    const seen: boolean[] = [];
    button.addEventListener('focus', () => seen.push(find('.tools').inert));

    press('Escape');
    await settled();

    expect([covered, seen]).toEqual([true, [false]]);
  });

  it('leaves the focus where it is by now, when somebody closes it from there', async () => {
    await click(SETTINGS);
    find('.elsewhere').focus();

    press('Escape');
    await settled();

    expect(document.activeElement).toBe(find('.elsewhere'));
  });

  it('keeps Escape from the page while it is open, and only then', async () => {
    const before = press('Escape');
    await click(SETTINGS);
    const whileOpen = press('Escape');
    await settled();

    expect([before, whileOpen, press('Escape')]).toEqual([false, true, false]);
  });

  it('gives way to another one', async () => {
    await click(SETTINGS);

    await click('[popovertarget=share]');

    expect(open()).toBe('share');
    expect(find('#settings').matches(':popover-open')).toBe(false);
    expect(document.activeElement).toBe(find('#share h2'));
  });

  it('takes what it covers from the mouse, the keyboard and a screen reader, and nothing else', async () => {
    const inert = () => ['.left', '.right'].map((part) => find(part).inert);
    const seen = [inert()];

    await click(SETTINGS);
    seen.push(inert());
    press('Escape');
    await settled();
    seen.push(inert());

    expect(seen).toEqual([
      [false, false],
      [false, true],
      [false, false],
    ]);
  });

  it('stays from car to car, and closes when another kind of page opens', async () => {
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/cars/bmw-m3-1986');
    await click(SETTINGS);

    await router.navigateByUrl('/cars/mazda-rx7-1992');
    await settled();
    const atTheNextCar = open();
    await router.navigateByUrl('/hall');
    await settled();

    expect([atTheNextCar, open()]).toEqual(['settings', null]);
  });
});
