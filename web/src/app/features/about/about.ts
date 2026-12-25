import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { OptionDto, OptionEffectDto } from '../../data/api/models';
import { carPicture, HALL_PICTURE } from '../../data/car-pictures';
import { CatalogueStore } from '../../data/catalogue-store';
import { SegmentedControl } from '../../ui/segmented-control';

interface Picture {
  src: string;
  alt: string;
}

/** What a row does to its target: mostly the colour that it gives. */
const valueOf = ({ color, assetPath, property, action, number }: OptionEffectDto): string =>
  color ?? assetPath ?? `${property ?? action} ${number ?? ''}`.trim();

/** Whether two rows change the same thing, so that their values can be compared. */
const changesTheSame = (one: OptionEffectDto, other: OptionEffectDto): boolean =>
  one.targetKind === other.targetKind &&
  one.targetName === other.targetName &&
  one.action === other.action &&
  one.property === other.property;

/**
 * How the showroom works, for whoever wants to look behind it (section 2.3 of PLAN.md): the rows of one paint beside
 * the car that they paint, what was measured, what was hard, and who made it. The rows come from the catalogue file and
 * the car is a picture (e2e/car-pictures.mjs), so this page loads no model and lets the database sleep.
 */
@Component({
  selector: 'app-about',
  imports: [RouterLink, SegmentedControl],
  host: { '[class.failed]': "state() === 'failed'" },
  templateUrl: './about.html',
  styleUrl: './about.css',
})
export class About {
  private readonly catalogue = inject(CatalogueStore);

  protected readonly state = this.catalogue.state;
  protected readonly hall = HALL_PICTURE;

  /** The first car of the hall, and the paints that it comes in. */
  private readonly car = computed(() => this.catalogue.cars().at(0));
  protected readonly group = computed(() =>
    this.car()?.optionGroups.find(({ code, options }) => code === 'paint' && options.length > 0),
  );

  /** What the visitor has picked, and the paint that the car wore until then. */
  private readonly picked = signal<{ code: string; before: OptionDto | null } | null>(null);
  protected readonly paint = computed(() => {
    const options = this.group()?.options ?? [];
    const { code } = this.picked() ?? {};
    return (
      options.find((option) => option.code === code) ??
      options.find(({ isDefault }) => isDefault) ??
      options.at(0) ??
      null
    );
  });

  /** The paints without their prices, which are no rows of this table. */
  protected readonly choices = computed(() =>
    (this.group()?.options ?? []).map(({ code, label }) => ({ code, label, price: 0 })),
  );

  /** The rows of the paint in OptionEffects, and at each value that differs what the paint before had there. */
  protected readonly rows = computed(() => {
    const before = this.picked()?.before?.effects;
    return (this.paint()?.effects ?? []).map((effect) => {
      const value = valueOf(effect);
      const other = before?.find((row) => changesTheSame(row, effect));
      const was = other && valueOf(other);
      return {
        target: effect.targetName,
        color: effect.color,
        value,
        mark: !before || was === value ? '' : was ? `was ${was}` : 'new',
      };
    });
  });

  private readonly picture = computed<Picture | null>(() => {
    const car = this.car()?.card;
    const paint = this.paint();
    return car && paint
      ? {
          src: carPicture(car.slug, paint.code),
          alt: `${car.make} ${car.model} in ${paint.label}`,
        }
      : null;
  });

  /** The picture that the visitor sees and, over it, the one that is on its way. */
  protected readonly pictures = linkedSignal<Picture | null, (Picture & { here: boolean })[]>({
    source: this.picture,
    computation: (next, previous) => {
      const seen = previous?.value.filter(({ here }) => here).slice(-1) ?? [];
      return !next || seen[0]?.src === next.src ? seen : [...seen, { ...next, here: false }];
    },
  });

  protected pick(code: string): void {
    this.picked.set({ code, before: this.paint() });
  }

  protected arrive(src: string): void {
    this.pictures.update((pictures) =>
      pictures.map((picture) => (picture.src === src ? { ...picture, here: true } : picture)),
    );
  }

  /** Its words take the place of a picture that does not come. The one before shows another paint, so it goes. */
  protected fail(src: string): void {
    this.arrive(src);
    this.pictures.update((pictures) => pictures.slice(-1));
  }
}
