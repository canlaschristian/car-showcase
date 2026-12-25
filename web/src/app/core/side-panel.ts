import {
  afterNextRender,
  afterRenderEffect,
  booleanAttribute,
  Component,
  computed,
  DestroyRef,
  Directive,
  ElementRef,
  inject,
  Injectable,
  Injector,
  input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SceneStore } from '../data/scene-store';
import { Icon } from '../ui/icon';
import { CurrentPage } from './current-page';

/** Two boxes that share less than this, in CSS pixels, only touch. */
const TOUCHES = 4;

/** Whether one box lies over a part of another. */
export const covers = (one: DOMRect, other: DOMRect) =>
  Math.min(one.right, other.right) - Math.max(one.left, other.left) > TOUCHES &&
  Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > TOUCHES;

/**
 * Which panel lies open over the right side of the page: the settings, or the sharing of a car. It stays until somebody
 * closes it, because the car beside it can be turned and looked at meanwhile, also from car to car. It closes when
 * another kind of page opens, and when another panel does.
 */
@Injectable({ providedIn: 'root' })
export class SidePanels {
  private readonly shown = signal<HTMLElement | null>(null);

  /** The id of the open panel. */
  readonly open = computed(() => this.shown()?.id ?? null);

  /** Where it lies in the window. Empty while none is open. */
  readonly box = signal<DOMRect | null>(null);

  constructor() {
    const measure = () => this.box.set(this.shown()?.getBoundingClientRect() ?? null);
    addEventListener('resize', measure);
    inject(DestroyRef).onDestroy(() => removeEventListener('resize', measure));
    inject(CurrentPage)
      .changed.pipe(takeUntilDestroyed())
      .subscribe(({ before, now }) => {
        if (before?.kind !== now.kind) {
          this.close();
        }
      });
  }

  close(): void {
    this.shown()?.hidePopover();
  }

  /** A panel has opened or closed. */
  tell(panel: HTMLElement, isOpen: boolean): void {
    if (isOpen || this.shown() === panel) {
      this.shown.set(isOpen ? panel : null);
      this.box.set(isOpen ? panel.getBoundingClientRect() : null);
    }
  }
}

/**
 * A panel of SidePanels: a heading, a button that closes it, and what stands inside. Buttons open it by its id
 * ("popovertarget"), and its heading takes the focus.
 */
@Component({
  selector: 'app-side-panel',
  imports: [Icon],
  template: `
    <div class="head">
      <h2 [id]="titleId" tabindex="-1">{{ heading() }}</h2>
      <button
        type="button"
        class="button quiet icon"
        aria-label="Close"
        title="Close"
        (click)="close()"
      >
        <app-icon name="close" />
      </button>
    </div>
    <div class="inside"><ng-content /></div>
  `,
  styleUrl: './side-panel.scss',
  host: {
    popover: 'manual',
    role: 'dialog',
    '[attr.aria-labelledby]': 'titleId',
    '[class.at-a-car]': 'atACar()',
    '(beforetoggle)': 'changes($event)',
    '(toggle)': 'changed($event)',
    '(window:keydown.escape)': 'escape($event)',
  },
})
export class SidePanel {
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);
  private readonly panels = inject(SidePanels);
  private readonly scene = inject(SceneStore);
  /** What gets the focus back. */
  private opener: Element | null = null;

  readonly heading = input.required<string>();
  protected readonly titleId = `${this.element.id}-title`;
  /** Then it lies over the panel of the car, and is as high and as wide as that one. */
  protected readonly atACar = computed(() => 'slug' in (this.scene.destination() ?? {}));

  constructor() {
    // The browser tells of a panel that closes a moment later. One that goes away with its page no longer hears that.
    inject(DestroyRef).onDestroy(() => this.panels.tell(this.element, false));
  }

  protected close(): void {
    this.element.hidePopover();
  }

  protected changes({ newState }: ToggleEvent): void {
    if (newState === 'open') {
      // Safari gives a button no focus when it is clicked.
      const opener = `[popovertarget="${this.element.id}"]`;
      this.opener = document.activeElement?.closest(opener) ?? document.querySelector(opener);
      this.panels.close();
    }
  }

  protected changed({ newState }: ToggleEvent): void {
    const isOpen = newState === 'open';
    this.panels.tell(this.element, isOpen);
    if (isOpen) {
      this.element.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    } else {
      // By then the page takes the focus again where the panel has lain.
      afterNextRender(() => this.giveBack(), { injector: this.injector });
    }
  }

  protected escape(event: Event): void {
    const isOnTop = ![...document.querySelectorAll<HTMLElement>('[popover]')].some(
      (other) => other !== this.element && other.matches(':popover-open'),
    );
    if (this.panels.open() === this.element.id && isOnTop && !event.defaultPrevented) {
      event.preventDefault();
      this.close();
    }
  }

  private giveBack(): void {
    const { activeElement } = document;
    const isNowhere = activeElement === document.body || this.element.contains(activeElement);
    if (isNowhere && this.opener instanceof HTMLElement) {
      this.opener.focus({ preventScroll: true });
    }
  }
}

/**
 * A part of the page over which such a panel can lie. While it does, nobody reaches what they do not see: not with the
 * mouse, not with the keyboard, and not with a screen reader.
 */
@Directive({ selector: '[appGivesWay]', host: { '[inert]': 'givesWay()' } })
export class GivesWay {
  /** A frame around several such parts leaves it to them. */
  readonly appGivesWay = input(true, { transform: booleanAttribute });
  private readonly panels = inject(SidePanels);
  private readonly isCovered = signal(false);

  /** It ends together with the panel, and not one picture later: the button that opened the panel can lie in here. */
  protected readonly givesWay = computed(
    () => this.appGivesWay() && this.panels.box() !== null && this.isCovered(),
  );

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    afterRenderEffect({
      read: () => {
        const panel = this.panels.box();
        this.isCovered.set(panel !== null && covers(panel, element.getBoundingClientRect()));
      },
    });
  }
}
