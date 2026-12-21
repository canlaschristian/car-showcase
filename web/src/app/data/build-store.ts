import { computed, inject, Injectable, signal } from '@angular/core';
import { OptionEffectDto } from './api/models';
import { linkOf, readLink, UnknownCode } from './build-link';
import { CatalogueStore } from './catalogue-store';
import { Choice, choicesOf, priceOf } from './choices';

/**
 * What the visitor builds (section 2.3 of PLAN.md): the car in the configurator, and for every car of this visit
 * one chosen option per group. It works out the price, the effects that the engine shows, and the choices for the
 * address. The address is where a choice is kept: the configurator opens the store with it, and writes a choice
 * back into it.
 */
@Injectable({ providedIn: 'root' })
export class BuildStore {
  private readonly catalogue = inject(CatalogueStore);

  /** The code of the chosen option, by the code of its group, for each car of this visit. */
  private readonly chosen = signal<ReadonlyMap<string, Readonly<Record<string, string>>>>(
    new Map(),
  );
  private readonly current = signal<string | null>(null);

  /** The car in the configurator. Empty on every other page. */
  readonly slug = this.current.asReadonly();

  /** As the API sent it during this visit, or else as the file has it. */
  readonly car = computed(() => {
    const slug = this.current();
    return slug ? this.catalogue.find(slug) : undefined;
  });

  /** One option for each group of the car: the chosen one, or the default. */
  readonly choices = computed<readonly Choice[]>(() => {
    const car = this.car();
    return car ? choicesOf(car, this.chosen().get(car.card.slug)) : [];
  });

  /** Its base price with the price of every option that it shows. Empty without a car. */
  readonly price = computed(() => {
    const car = this.car();
    return car ? priceOf(car, this.chosen().get(car.card.slug)) : null;
  });

  /** What the engine shows on the car. */
  readonly effects = computed<readonly OptionEffectDto[]>(() =>
    this.choices().flatMap(({ option }) => option.effects),
  );

  /** The choices for the address, "paint-lagoon-blue.finish-gloss…". Empty without a car. */
  readonly link = computed(() => linkOf(this.choices()));

  /**
   * Opens a car with the choices of its address, or with those of this visit when the address has none.
   *
   * @returns The codes of the address that the car does not offer. Their groups show their default.
   */
  open(slug: string, codes: string | undefined): UnknownCode[] {
    this.current.set(slug);
    const car = this.catalogue.find(slug);
    if (!car || codes === undefined) {
      return [];
    }
    const { chosen, unknown } = readLink(car, codes);
    this.remember(slug, chosen);
    return unknown;
  }

  /** Chooses an option of a group of the car in the configurator. */
  choose(group: string, option: string): void {
    const slug = this.current();
    if (slug) {
      this.remember(slug, { ...this.chosen().get(slug), [group]: option });
    }
  }

  /** Goes back to the standard options of the car in the configurator. */
  reset(): void {
    const slug = this.current();
    if (slug) {
      this.remember(slug, {});
    }
  }

  /** The visitor left the configurator. Their choices stay for this visit. */
  close(): void {
    this.current.set(null);
  }

  /** The choices of another car for its address: those of this visit, or its defaults. Empty for no car. */
  linkFor(slug: string): string {
    const car = this.catalogue.find(slug);
    return car ? linkOf(choicesOf(car, this.chosen().get(slug))) : '';
  }

  private remember(slug: string, chosen: Readonly<Record<string, string>>): void {
    this.chosen.update((all) => new Map(all).set(slug, chosen));
  }
}
