import { Component, computed, DOCUMENT, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Quality } from '../../showroom/contract';
import { CarDto, CarViewDto, OptionDto } from '../data/api/models';
import { CatalogueStore } from '../data/catalogue-store';
import { choicesOf } from '../data/choices';
import { DeveloperTools } from '../data/developer-tools';
import { paintsOf } from '../data/paints';
import { SceneStore } from '../data/scene-store';

/**
 * The developer panel of "?perf" (section 3.6 of PLAN.md). It shows what the frames cost, switches the level,
 * opens every view of every car and the street, tries the paints of each car and names on its light wall, fades the
 * light walls and drops the picture. A view is an address like any other, and so are the hall and the street.
 */
@Component({
  selector: 'app-perf-panel',
  template: `
    <section aria-label="Performance">
      @if (tools.measured(); as second) {
        <dl>
          <dt>Frame</dt>
          <dd>{{ ms(second.frameMs) }}, slowest {{ ms(second.slowestFrameMs) }}</dd>
          <dt>Graphics</dt>
          <dd>{{ second.graphicsMs === null ? 'not available' : ms(second.graphicsMs) }}</dd>
          <dt>Draw calls</dt>
          <dd>{{ count(second.drawCalls) }}</dd>
          <dt>Triangles</dt>
          <dd>{{ count(second.triangles) }}</dd>
        </dl>
      } @else {
        <p>Measuring…</p>
      }
      <div role="group" aria-label="Level">
        @for (level of levels; track level.value) {
          <button
            type="button"
            [attr.aria-pressed]="scene.quality() === level.value"
            (click)="scene.chooseQuality(level.value)"
          >
            {{ level.label }}
          </button>
        }
      </div>
      @for (car of cars(); track car.card.slug) {
        <div role="group" [attr.aria-label]="car.card.make + ' ' + car.card.model">
          @for (view of car.views; track view.code) {
            <button type="button" (click)="show(car.card.slug, view)">{{ view.label }}</button>
          }
        </div>
        <div
          role="group"
          [attr.aria-label]="'Paint of the ' + car.card.make + ' ' + car.card.model"
        >
          @for (paint of paintsOf(car); track paint.code) {
            <button type="button" (click)="tryPaint(car, paint)">{{ paint.label }}</button>
          }
        </div>
        <div
          role="group"
          [attr.aria-label]="'Wall text of the ' + car.card.make + ' ' + car.card.model"
        >
          @for (text of [car.card.wallText, widestWallText]; track $index) {
            <button type="button" (click)="tryWallText(car, text)">{{ text }}</button>
          }
        </div>
      }
      <div role="group" aria-label="Light walls">
        <button
          type="button"
          [attr.aria-pressed]="tools.wallsLit() !== false"
          (click)="tools.lightWalls(true)"
        >
          Fade up
        </button>
        <button
          type="button"
          [attr.aria-pressed]="tools.wallsLit() === false"
          (click)="tools.lightWalls(false)"
        >
          Fade down
        </button>
      </div>
      <div role="group" aria-label="Places">
        <button type="button" (click)="goTo('/hall')">Hall</button>
        <button type="button" (click)="goTo('/')">Outside</button>
      </div>
      <div role="group" aria-label="Graphics card">
        <button type="button" (click)="dropPicture()">Drop the picture</button>
      </div>
    </section>
  `,
  styles: `
    /* The frame of the page puts it after the footer, so that the browser draws it over all of the page. */
    :host {
      position: fixed;
      top: calc(var(--bar) + 1rem);
      right: 1rem;
      max-width: calc(100% - 2rem);
      /* Each car adds its buttons, so on a small screen the panel scrolls instead of running off its edge. */
      max-height: calc(100% - var(--bar) - 2rem);
      overflow-y: auto;
    }

    section {
      display: grid;
      gap: 0.5rem;
      padding: 0.75rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: rgb(from var(--panel) r g b / 85%);
      /* The page's own digits of one width have a nought with a slash. */
      font-family: system-ui, sans-serif;
      font-size: 0.75rem;
      font-variant-numeric: tabular-nums;
    }

    dl {
      display: grid;
      grid-template-columns: auto auto;
      gap: 0.125rem 1rem;
      margin: 0;
    }

    dt {
      color: var(--muted);
    }

    dd,
    p {
      margin: 0;
    }

    [role='group'] {
      display: flex;
      flex-wrap: wrap;
      gap: 0.25rem;
    }

    button {
      padding: 0.25rem 0.5rem;
      border: 1px solid var(--lines);
      border-radius: 0.25rem;
      background: var(--panel);
      color: var(--text);
      font: inherit;
      cursor: pointer;
    }

    [aria-pressed='true'] {
      border-color: var(--accent);
      color: var(--accent);
    }
  `,
})
export class PerfPanel {
  protected readonly scene = inject(SceneStore);
  protected readonly tools = inject(DeveloperTools);
  private readonly catalogue = inject(CatalogueStore);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  protected readonly levels: readonly { value: Quality; label: string }[] = [
    { value: 'high', label: 'High' },
    { value: 'medium', label: 'Medium' },
    { value: 'low', label: 'Low' },
  ];

  protected readonly cars = computed(() =>
    this.catalogue.cars().filter((car) => car.views.length > 0),
  );

  /** The widest name that a light wall must hold, as milestone 5 of PLAN.md asks: 16 of the widest letter. */
  protected readonly widestWallText = 'W'.repeat(16);

  /** The paints of a car, which change the colour of the car and of its light wall. */
  protected paintsOf(car: CarDto): readonly OptionDto[] {
    return paintsOf(car)?.options ?? [];
  }

  /** Shows the car in a paint, with the default options of its other groups. */
  protected tryPaint(car: CarDto, paint: OptionDto): void {
    this.scene.tryOn({ slug: car.card.slug, choices: choicesOf(car, { paint: paint.code }) });
  }

  /** Shows a name on the light wall of a car, to see that it fits. */
  protected tryWallText(car: CarDto, text: string): void {
    this.tools.tryWallText(car.card.slug, text);
  }

  protected show(slug: string, view: CarViewDto): void {
    void this.router.navigate(['/cars', slug, 'configure'], { queryParams: { v: view.code } });
  }

  /** From the street into the hall this plays the opening. */
  protected goTo(address: '/' | '/hall'): void {
    void this.router.navigateByUrl(address);
  }

  /**
   * Lets the graphics card drop everything that it holds for the page, as a phone's does that runs out of memory. The
   * browser brings it back 2 s later.
   */
  protected dropPicture(): void {
    const canvas = this.document.querySelector('canvas');
    const card = canvas?.getContext('webgl2')?.getExtension('WEBGL_lose_context');
    card?.loseContext();
    setTimeout(() => card?.restoreContext(), 2000);
  }

  protected ms(value: number): string {
    return `${value.toFixed(1)} ms`;
  }

  protected count(value: number): string {
    return value.toLocaleString('en-US');
  }
}
