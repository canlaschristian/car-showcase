import { Component, computed, DestroyRef, effect, inject, linkedSignal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Covers } from '../../core/covers';
import { CurrentPage } from '../../core/current-page';
import { keyForThePage } from '../../core/keys';
import { PictureFloor } from '../../core/picture-floor';
import { GivesWay } from '../../core/side-panel';
import { WayUp } from '../../core/way-up';
import { OptionDto, OptionEffectDto } from '../../data/api/models';
import { CatalogueStore } from '../../data/catalogue-store';
import { Choice, choicesOf } from '../../data/choices';
import { valueOf } from '../../data/effects';
import { paintOf, paintsOf } from '../../data/paints';
import { SceneStore } from '../../data/scene-store';
import { firstViewOf } from '../../data/views';
import { Icon } from '../../ui/icon';
import { OptionTiles } from '../../ui/option-tiles';

/** What the visitor has written into a row. */
interface Written {
  /** As it stands in the field. */
  text: string;
  /** The last colour that stood there. */
  color: string;
  /** Whether they have left the field although no colour stands in it. */
  isWrong: boolean;
}

/** What the database takes for a colour (its rule CK_OptionEffects_ColorHex). Here its sign may be missing. */
const COLOUR = /^#?([0-9a-f]{6})$/i;

/** The colour in a text, written as the database has it. Empty when there is none. */
function colourIn(text: string): string | null {
  const [, digits] = COLOUR.exec(text.trim()) ?? [];
  return digits ? `#${digits.toUpperCase()}` : null;
}

/**
 * "/about/rows": the rows of a paint beside the car that they paint, to change them (section 2.3 of PLAN.md). The car
 * follows a new colour at once. Nothing of it is sent or kept, and what the visitor has made of the car stays as it is:
 * this page shows the standard car, on which both rows are to be seen.
 */
@Component({
  selector: 'app-paint-rows',
  imports: [RouterLink, Covers, GivesWay, Icon, OptionTiles, PictureFloor],
  templateUrl: './paint-rows.html',
  styleUrl: './paint-rows.scss',
  host: { '(window:keydown.escape)': 'escape($event)' },
})
export class PaintRows {
  private readonly catalogue = inject(CatalogueStore);
  protected readonly scene = inject(SceneStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly wayUp = inject(WayUp);
  private readonly page = inject(CurrentPage).now;

  protected readonly state = this.catalogue.state;
  /** The same car as on "How it works". */
  private readonly car = computed(() => this.catalogue.cars().at(0));
  protected readonly paints = computed(() => paintsOf(this.car()));
  /** The one that the address names, or the one in which the car comes. */
  protected readonly paint = computed(() =>
    paintOf(this.paints(), this.page()?.query.get('paint')),
  );
  protected readonly tiles = computed(() =>
    (this.paints()?.options ?? []).map(({ code, label, swatchHex }) => ({
      code,
      label,
      // Prices stand in another table.
      price: 0,
      look: swatchHex ? ({ kind: 'plain', color: swatchHex } as const) : null,
    })),
  );

  /** By the place of the row among those of the paint. Another paint begins as the database has it. */
  private readonly written = linkedSignal<OptionDto | null, ReadonlyMap<number, Written>>({
    source: this.paint,
    computation: () => new Map(),
  });
  protected readonly rows = computed(() =>
    (this.paint()?.effects ?? []).map((effect, place) => {
      const { color: stored } = effect;
      const { text, color, isWrong } = this.written().get(place) ?? {
        text: stored ?? '',
        color: stored ?? '',
        isWrong: false,
      };
      const was = stored && color !== stored ? `was ${stored}` : '';
      return {
        place,
        part: effect.targetName,
        stored,
        text,
        color,
        isWrong,
        value: valueOf(effect),
        note: isWrong ? `Write it like ${color}` : was,
      };
    }),
  );
  protected readonly hasChanged = computed(() =>
    this.rows().some(({ stored, text, color }) => stored && (color !== stored || !colourIn(text))),
  );

  /** The place of the row that the visitor has changed last. */
  private readonly last = linkedSignal({ source: this.paint, computation: () => 0 });
  /** The row that the statement is about: the last one, and before any change the first one with a colour. */
  protected readonly row = computed(() => {
    const colours = this.rows().filter(({ stored }) => stored);
    return colours.find(({ place }) => place === this.last()) ?? colours.at(0);
  });

  /** For a screen reader. The next letter or paint takes the words away. */
  protected readonly says = linkedSignal<ReadonlyMap<number, Written>, string>({
    source: this.written,
    computation: () => '',
  });

  /** What the car shows: its standard options, in this paint with these colours. */
  private readonly choices = computed<readonly Choice[]>(() => {
    const [car, group, paint] = [this.car(), this.paints(), this.paint()];
    if (!car || !group || !paint) {
      return [];
    }
    const written = this.written();
    const effects = paint.effects.map((effect, place): OptionEffectDto => ({
      ...effect,
      color: (written.get(place) ?? effect).color,
    }));
    const isOther = effects.some(({ color }, place) => color !== paint.effects[place].color);
    const option = isOther
      ? { ...paint, label: `${paint.label} with other colours`, effects }
      : paint;
    return choicesOf(car, { [group.code]: paint.code }).map((choice) =>
      choice.group === group ? { group, option } : choice,
    );
  });

  constructor() {
    effect(() => {
      const [car, choices] = [this.car(), this.choices()];
      this.scene.tried.set(car && choices.length > 0 ? { slug: car.card.slug, choices } : null);
    });
    effect(() => {
      const car = this.paint() ? this.car() : undefined;
      const view = car && firstViewOf(car);
      this.scene.placeComes.set(this.state() === 'loading');
      this.scene.destination.set(car && view ? { at: 'car', slug: car.card.slug, view } : null);
    });
    inject(DestroyRef).onDestroy(() => {
      this.scene.tried.set(null);
      this.scene.destination.set(null);
      this.scene.placeComes.set(false);
    });
  }

  /** The address names the paint, so that a link can. It is no step in the history. */
  protected pick(code: string): void {
    const isStandard = this.paints()?.options.find((option) => option.code === code)?.isDefault;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { paint: isStandard ? null : code },
      queryParamsHandling: 'merge',
      replaceUrl: true,
      // On a low window the page scrolls, and stays where it is.
      scroll: 'manual',
    });
  }

  /** With every letter. Until it is a colour the car keeps the one before. */
  protected write(place: number, { target }: Event): void {
    const text = (target as HTMLInputElement).value;
    this.put(place, { text, color: colourIn(text) ?? this.colourOf(place), isWrong: false });
  }

  /** The browser sends every colour on which the mouse stops for a moment. */
  protected choose(place: number, { target }: Event): void {
    const color = (target as HTMLInputElement).value.toUpperCase();
    this.put(place, { text: color, color, isWrong: false });
  }

  /** The visitor has written it. */
  protected read(place: number): void {
    const { text, part, color } = this.rows()[place];
    const isWrong = !colourIn(text);
    this.put(place, { text: isWrong ? text : color, color, isWrong });
    if (isWrong) {
      this.says.set(`${part}: write the colour like ${color}.`);
    }
  }

  protected putBack(): void {
    if (this.hasChanged()) {
      this.written.set(new Map());
      this.says.set('The rows are as in the database again.');
    }
  }

  protected escape(event: Event): void {
    if (keyForThePage(event as KeyboardEvent)) {
      event.preventDefault();
      this.wayUp.go('/about');
    }
  }

  private colourOf(place: number): string {
    return this.rows()[place].color;
  }

  private put(place: number, written: Written): void {
    this.written.update((all) => new Map(all).set(place, written));
    this.last.set(place);
  }
}
