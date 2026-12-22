import { Component, computed, inject } from '@angular/core';
import { Router } from '@angular/router';
import { Quality } from '../../showroom/contract';
import { CarDto, CarViewDto, OptionDto } from '../data/api/models';
import { CatalogueStore } from '../data/catalogue-store';
import { effectsOf } from '../data/choices';
import { SceneStore } from '../data/scene-store';

/**
 * The developer panel of "?perf" (section 3.6 of PLAN.md). It shows what the frames cost, switches the level,
 * opens every view of every car and the point outside, tries the paints of each car and names on its light wall,
 * and fades the light walls. A view is an address like any other. The point outside has none until the opening of
 * milestone 9, so that button alone moves the camera without one.
 */
@Component({
  selector: 'app-perf-panel',
  template: `
    <section aria-label="Performance">
      @if (scene.measured(); as second) {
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
            (click)="scene.chosenQuality.set(level.value)"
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
          [attr.aria-pressed]="scene.wallsLit() !== false"
          (click)="scene.wallsLit.set(true)"
        >
          Fade up
        </button>
        <button
          type="button"
          [attr.aria-pressed]="scene.wallsLit() === false"
          (click)="scene.wallsLit.set(false)"
        >
          Fade down
        </button>
      </div>
      <div role="group" aria-label="Places">
        <button type="button" (click)="backToHall()">Hall</button>
        <button type="button" (click)="outside()">Outside</button>
      </div>
    </section>
  `,
  styles: `
    /* The frame of the page puts it after the footer, so that the browser draws it over all of the page. */
    :host {
      position: fixed;
      top: 1rem;
      right: 1rem;
      max-width: calc(100% - 2rem);
      /* Each car adds its buttons, so on a small screen the panel scrolls instead of running off its edge. */
      max-height: calc(100% - 2rem);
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
  private readonly catalogue = inject(CatalogueStore);
  private readonly router = inject(Router);

  /** Medium follows in milestone 10, together with the rule that steps down by itself. */
  protected readonly levels: readonly { value: Quality; label: string }[] = [
    { value: 'high', label: 'High' },
    { value: 'low', label: 'Low' },
  ];

  protected readonly cars = computed(() =>
    this.catalogue.cars().filter((car) => car.views.length > 0),
  );

  /** The widest name that a light wall must hold, as milestone 5 of PLAN.md asks: 16 of the widest letter. */
  protected readonly widestWallText = 'W'.repeat(16);

  /** The paints of a car, which change the colour of the car and of its light wall. */
  protected paintsOf(car: CarDto): readonly OptionDto[] {
    return car.optionGroups.find(({ code }) => code === 'paint')?.options ?? [];
  }

  /** Shows the car in a paint, with the default options of its other groups. */
  protected tryPaint(car: CarDto, paint: OptionDto): void {
    this.scene.tried.set({ slug: car.card.slug, effects: effectsOf(car, { paint: paint.code }) });
  }

  /** Shows a name on the light wall of a car, to see that it fits. */
  protected tryWallText(car: CarDto, text: string): void {
    this.scene.triedWallText.set({ slug: car.card.slug, text });
  }

  protected show(slug: string, view: CarViewDto): void {
    void this.router.navigate(['/cars', slug, 'configure'], { queryParams: { v: view.code } });
  }

  protected backToHall(): void {
    void this.router.navigateByUrl('/hall');
  }

  /** The point 18 m before the doors, where the opening of milestone 9 starts. */
  protected outside(): void {
    this.scene.destination.set({ at: 'entrance' });
  }

  protected ms(value: number): string {
    return `${value.toFixed(1)} ms`;
  }

  protected count(value: number): string {
    return value.toLocaleString('en-US');
  }
}
