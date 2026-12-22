import { computed, inject, Injectable, signal } from '@angular/core';
import { OptionEffectDto } from './api/models';
import { linkOf, readLink, UnknownCode, withChoice } from './build-link';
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

  /**
   * What the visitor asked for on each car of this visit, as codes of an address: those of its link, and what they
   * chose since. A code that the car does not offer stays among them, because the API can know an option that the
   * file does not have.
   */
  private readonly asked = signal<ReadonlyMap<string, string>>(new Map());
  private readonly current = signal<string | null>(null);

  /** The car in the configurator. Empty on every other page. */
  readonly slug = this.current.asReadonly();

  /** As the API sent it during this visit, or else as the file has it. */
  readonly car = computed(() => {
    const slug = this.current();
    return slug ? this.catalogue.find(slug) : undefined;
  });

  /** What was asked for, as the car offers it now. */
  private readonly found = computed(() => {
    const car = this.car();
    return car ? readLink(car, this.asked().get(car.card.slug)) : { chosen: {}, unknown: [] };
  });

  /** One option for each group of the car: the chosen one, or the default. */
  readonly choices = computed<readonly Choice[]>(() => {
    const car = this.car();
    return car ? choicesOf(car, this.found().chosen) : [];
  });

  /** The codes that the visitor asked for and the car does not offer. Their groups show their default. */
  readonly unknown = computed<readonly UnknownCode[]>(() => this.found().unknown);

  /** Its base price with the price of every option that it shows. Empty without a car. */
  readonly price = computed(() => {
    const car = this.car();
    return car ? priceOf(car, this.found().chosen) : null;
  });

  /** What the engine shows on the car. */
  readonly effects = computed<readonly OptionEffectDto[]>(() =>
    this.choices().flatMap(({ option }) => option.effects),
  );

  /** The choices for the address, "paint-lagoon-blue.finish-gloss…". Empty without a car. */
  readonly link = computed(() => linkOf(this.choices()));

  /**
   * Opens a car with the choices of its address, or with those of this visit when the address has none. An address
   * that says what the car shows already is this page's own, and asks for nothing new.
   */
  open(slug: string, codes: string | undefined): void {
    this.current.set(slug);
    if (codes !== undefined && codes !== this.linkFor(slug)) {
      this.ask(slug, codes);
    }
  }

  /** Chooses an option of a group of the car in the configurator. */
  choose(group: string, option: string): void {
    const car = this.car();
    if (car) {
      const { slug } = car.card;
      this.ask(slug, withChoice(car, this.asked().get(slug), group, option));
    }
  }

  /** Goes back to the standard options of the car in the configurator. */
  reset(): void {
    const slug = this.current();
    if (slug) {
      this.ask(slug, '');
    }
  }

  /** The visitor left the configurator. Their choices stay for this visit. */
  close(): void {
    this.current.set(null);
  }

  /** The choices of another car for its address: those of this visit, or its defaults. Empty for no car. */
  linkFor(slug: string): string {
    const car = this.catalogue.find(slug);
    return car ? linkOf(choicesOf(car, readLink(car, this.asked().get(slug)).chosen)) : '';
  }

  private ask(slug: string, codes: string): void {
    this.asked.update((all) => new Map(all).set(slug, codes));
  }
}
