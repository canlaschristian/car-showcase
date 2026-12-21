import { afterNextRender, DestroyRef, Directive, ElementRef, inject } from '@angular/core';
import { SceneStore } from '../data/scene-store';

/**
 * Tells the engine how much of the picture a panel takes, so that the car stays whole in the middle of what is
 * free (section 2.4 of PLAN.md). A panel in the right half takes the space from its left side to the right edge.
 * Any other panel that reaches into the lower half takes the space from its top to the bottom edge, also when its
 * top is in the upper half: the card on a phone is that tall, and the panel of the configurator lies on its bar
 * there. The canvas fills the window.
 */
@Directive({ selector: '[appCovers]' })
export class Covers {
  constructor() {
    const element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
    const scene = inject(SceneStore);
    const panel = Symbol('panel');
    const measure = () => {
      const box = element.getBoundingClientRect();
      const { clientWidth: width, clientHeight: height } = document.documentElement;
      scene.cover(panel, {
        right: box.left > width / 2 ? Math.round(Math.max(0, width - box.left)) : 0,
        bottom:
          box.left <= width / 2 && box.bottom > height / 2
            ? Math.round(Math.max(0, height - box.top))
            : 0,
      });
    };
    let observer: ResizeObserver | null = null;
    afterNextRender(() => {
      measure();
      // A panel grows with its text, and moves with the window.
      observer = typeof ResizeObserver === 'function' ? new ResizeObserver(measure) : null;
      observer?.observe(element);
      addEventListener('resize', measure);
      addEventListener('scroll', measure, { passive: true });
    });
    inject(DestroyRef).onDestroy(() => {
      observer?.disconnect();
      removeEventListener('resize', measure);
      removeEventListener('scroll', measure);
      scene.uncover(panel);
    });
  }
}
