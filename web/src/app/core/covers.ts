import { afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { SceneStore } from '../data/scene-store';

/** A panel that begins behind this share of the window's width lies beside the picture. */
const BESIDE = 1 / 3;

/**
 * Tells the engine how much of the picture a part of the page takes, so that the car stays whole in the middle of what
 * is free (section 2.4 of PLAN.md). A panel beside the picture takes the space from its left side to the right edge. Any
 * other part takes it from its top to the bottom edge when it reaches into the lower half, as the views, the panel and
 * the last line of a phone do, which lie on each other, and else from the top edge to its foot, as the bar on top does.
 * The canvas fills the window.
 */
@Directive({ selector: '[appCovers]' })
export class Covers {
  /** Whether the car has to keep clear of it now. */
  readonly counts = input(true, { alias: 'appCovers', transform: isNotFalse });

  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const scene = inject(SceneStore);
    const panel = Symbol('panel');
    const measure = () => {
      if (!this.counts()) {
        scene.uncover(panel);
        return;
      }
      const box = element.getBoundingClientRect();
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      // Where it lies before anybody scrolls: a page scrolls over the picture, which stays where it is.
      const scrolled = isPinned(element) ? 0 : scrollY;
      const beside = box.left > width * BESIDE;
      const below = !beside && box.bottom + scrolled > height / 2;
      const px = (free: number) => Math.round(Math.max(0, free));
      scene.cover(panel, {
        top: beside || below ? 0 : px(box.bottom + scrolled),
        right: beside ? px(width - box.left) : 0,
        bottom: below ? px(height - box.top - scrolled) : 0,
      });
    };
    afterRenderEffect(measure);
    // A panel grows with its text, and moves with the window.
    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
    observer?.observe(element);
    addEventListener('resize', measure);
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      removeEventListener('resize', measure);
      scene.uncover(panel);
    });
  }
}

function isNotFalse(value: boolean | ''): boolean {
  return value !== false;
}

/** Whether it stays where it is when the page scrolls. */
function isPinned(element: Element | null): boolean {
  return (
    !!element && (getComputedStyle(element).position === 'fixed' || isPinned(element.parentElement))
  );
}
