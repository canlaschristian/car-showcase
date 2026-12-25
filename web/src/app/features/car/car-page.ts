import {
  afterRenderEffect,
  Component,
  computed,
  ElementRef,
  inject,
  untracked,
  viewChild,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { keyForThePage } from '../../core/keys';
import { NotFound } from '../../core/not-found';
import { GivesWay } from '../../core/side-panel';
import { WayUp } from '../../core/way-up';
import { BuildStore } from '../../data/build-store';
import { AtTheCar } from './at-the-car';
import { CarFoot } from './car-foot';
import { CarOptions } from './car-options';
import { CarStory } from './car-story';
import { CarViews } from './car-views';
import { linkNotice } from './link-notice';
import { OutOfSight } from './out-of-sight';
import { Share } from './share';

/**
 * A car in the hall (section 1.1 of PLAN.md), with its two pages in one frame: "/cars/<slug>" tells about it, and
 * "/cars/<slug>/configure" has all its options. A panel holds the one or the other, with a tab for each. On an upright
 * phone it lies along the bottom, and there every part of the options has a tab of its own. All tabs are in the page, and
 * the styles say which of them a window shows.
 */
@Component({
  selector: 'app-car-page',
  imports: [RouterLink, NotFound, Covers, GivesWay, CarViews, CarStory, CarOptions, CarFoot, Share],
  providers: [AtTheCar, OutOfSight],
  templateUrl: './car-page.html',
  styleUrl: './car-page.scss',
  host: { '(window:keydown.escape)': 'escape($event)' },
})
export class CarPage {
  protected readonly at = inject(AtTheCar);
  private readonly build = inject(BuildStore);
  private readonly wayUp = inject(WayUp);
  private readonly inside = viewChild<ElementRef<HTMLElement>>('inside');

  protected readonly path = computed(() => `/cars/${this.at.slug()}`);
  protected readonly notice = computed(() => {
    const model = this.at.car()?.card.model;
    return model ? linkNotice(this.build.unknown(), this.build.choices(), model) : '';
  });

  constructor() {
    // Another page of the car, another part or another car begins at its top.
    afterRenderEffect(() => {
      this.at.slug();
      this.at.configures();
      this.at.part();
      const inside = untracked(this.inside);
      if (inside) {
        inside.nativeElement.scrollTop = 0;
      }
    });
  }

  /** The tab leads up, as Escape does: where the visitor comes from this page, it goes back to it. */
  protected goToTheCar(event: MouseEvent): void {
    // With a key or another button the browser opens the link in a tab or a window of its own.
    if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) {
      return;
    }
    event.preventDefault();
    this.wayUp.go(this.path());
  }

  /** Escape leads up: from the options to the car, and from there to the hall. */
  protected escape(event: Event): void {
    if (keyForThePage(event as KeyboardEvent)) {
      event.preventDefault();
      this.wayUp.go(this.at.configures() ? this.path() : '/hall');
    }
  }
}
