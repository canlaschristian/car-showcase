import { afterRenderEffect, DestroyRef, Directive, ElementRef, inject, input } from '@angular/core';
import { SceneStore } from '../data/scene-store';

/**
 * A panel that begins behind this share of the window's width lies beside the picture, when it ends nearer to the right
 * edge than this share. The words on the street begin there too in a very wide window, but they lie in its middle.
 */
const BESIDE = 1 / 3;

/**
 * Tells the engine how much of the picture a part of the page takes, so that the car stays whole in the middle of what
 * is free (section 2.4 of PLAN.md). A panel beside the picture takes the space from its left side to the right edge. A
 * part that begins at the top edge, as the bar does, takes it down to its foot. Any other one takes it from its top to
 * the bottom edge, as the views, the panel and the last line of a phone do, which lie on each other. The canvas fills
 * the window.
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
      const beside = box.left > width * BESIDE && box.right > width * (1 - BESIDE);
      const onTop = !beside && box.top + scrolled < 1;
      const px = (free: number) => Math.round(Math.max(0, free));
      scene.cover(panel, {
        top: onTop ? px(box.bottom + scrolled) : 0,
        right: beside ? px(width - box.left) : 0,
        bottom: beside || onTop ? 0 : px(height - box.top - scrolled),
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
