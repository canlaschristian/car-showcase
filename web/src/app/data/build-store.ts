import { computed, inject, Injectable, signal } from '@angular/core';
import { BuildDto, OptionEffectDto } from './api/models';
import { codesOf, linkOf, readLink, UnknownCode, withChoice } from './build-link';
import { CatalogueStore } from './catalogue-store';
import { Choice, choicesOf, effectsOf, priceOf } from './choices';
import { OwnCars } from './own-cars';
import { ShortLink, ShortLinks } from './short-links';

/** What a car showed before the visitor went back to its standard options. */
interface Before {
  /** The codes of an address. */
  codes: string;
  /** The saved build that it showed, with the prices of its day. */
  saved: BuildDto | null;
  /** What this browser had kept of it. */
  kept: string | null;
}

/** One line of the summary: what a group of options adds to the base price. */
export interface Line {
  /** The code of the group. */
  code: string;
  group: string;
  option: string;
  price: number;
}

/**
 * What the visitor builds (docs/page.md): the car in the configurator, and for every car of the hall one
 * chosen option per group. It works out the price, the effects that the engine shows, and the choices for the address.
 * The address is where a choice is kept: the configurator opens the store with it, and writes a choice back into it.
 * This browser keeps what the visitor has made of each car for the next visit, and a short link keeps it in the
 * database.
 */
@Injectable({ providedIn: 'root' })
export class BuildStore {
  private readonly catalogue = inject(CatalogueStore);
  private readonly links = inject(ShortLinks);
  private readonly own = inject(OwnCars);

  /**
   * What the visitor asked for on each car of this visit, as codes of an address: those of its link, and what they
   * chose since. A code that the car does not offer stays among them, because the API can know an option that the
   * file does not have.
   */
  private readonly asked = signal<ReadonlyMap<string, string>>(new Map());
  /** What they had made of each car when this visit began. */
  private readonly before = this.own.choices();
  /**
   * For each car that they have changed by hand: what they have made of it last, and the choices of every address that has
   * been open since.
   */
  private readonly since = new Map(
    [...this.before].map(([slug, codes]) => [slug, new Set([codes])]),
  );
  private readonly current = signal<string | null>(null);
  /** What the cars showed that went back to their standard options, until the next choice for each of them. */
  private readonly resets = signal<ReadonlyMap<string, Before>>(new Map());

  /** The build of the short link that this visit opened last, until the visitor changes something about it. */
  private readonly opened = signal<BuildDto | null>(null);
  private readonly chosen = signal(false);

  /** Whether the visitor has chosen an option by hand on this visit, for any car. What a link brings does not count. */
  readonly hasChosen = this.chosen.asReadonly();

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
    return car ? readLink(car, this.codesFor(car.card.slug)) : { chosen: {}, unknown: [] };
  });

  /** One option for each group of the car: the chosen one, or the default. */
  readonly choices = computed<readonly Choice[]>(() => {
    const car = this.car();
    return car ? choicesOf(car, this.found().chosen) : [];
  });

  /** The codes that the visitor asked for and the car does not offer. Their groups show their default. */
  readonly unknown = computed<readonly UnknownCode[]>(() => this.found().unknown);

  /** The saved build that the car shows, with the prices of its day. Empty when the prices are those of the car. */
  readonly saved = computed(() => {
    const opened = this.opened();
    return opened?.carSlug === this.current() ? opened : null;
  });

  /**
   * What the choices add to the base price. A saved build keeps the lines of its day, also for an option that has
   * left the car since, so that they still make up its total.
   */
  readonly lines = computed<readonly Line[]>(() => {
    const saved = this.saved();
    if (!saved) {
      return this.choices().map(({ group, option }) => ({
        code: group.code,
        group: group.label,
        option: option.label,
        price: option.price,
      }));
    }
    const groups = this.car()?.optionGroups ?? [];
    return saved.lines.map(({ groupCode, label, price }) => ({
      code: groupCode,
      group: groups.find(({ code }) => code === groupCode)?.label ?? groupCode,
      option: label,
      price,
    }));
  });

  readonly basePrice = computed(
    () => this.saved()?.basePrice ?? this.car()?.card.basePrice ?? null,
  );

  /** Its base price with the price of every option that it shows. Empty without a car. */
  readonly price = computed(() => {
    const car = this.car();
    return car ? (this.saved()?.totalPrice ?? priceOf(car, this.found().chosen)) : null;
  });

  /** What the engine shows on the car. */
  readonly effects = computed<readonly OptionEffectDto[]>(() => effectsOf(this.choices()));

  /** The choices for the address, "paint-lagoon-blue.finish-gloss…". Empty without a car. */
  readonly link = computed(() => linkOf(this.choices()));

  /** Whether the car shows its standard options because the visitor went back to them, and nothing came after that. */
  readonly canUndoReset = computed(() => this.resets().has(this.current() ?? ''));

  /**
   * Opens a car with the choices of its address, or with those of this visit when the address has none. An address
   * that says what the car shows already is this page's own, and asks for nothing new.
   */
  open(slug: string, codes: string | undefined): void {
    this.current.set(slug);
    if (codes === undefined) {
      return;
    }
    if (codes !== this.asked().get(slug) && codes !== this.linkFor(slug)) {
      this.ask(slug, codes);
    }
    this.since.get(slug)?.add(codes);
  }

  /**
   * Whether the choices of an address that the browser has kept bring back another version of the car than it shows. One
   * from before the last change by hand does not count: what the visitor has made of the car since then counts more.
   */
  bringsBack(slug: string, codes: string): boolean {
    return codes !== this.linkFor(slug) && (this.since.get(slug)?.has(codes) ?? true);
  }

  /** Lets its car open with the choices and the prices of a saved build. */
  openSaved(build: BuildDto): void {
    this.ask(build.carSlug, codesOf(build));
    this.opened.set(build);
    this.links.learn(build);
  }

  /** Chooses an option of a group of the car in the configurator. */
  choose(group: string, option: string): void {
    const car = this.car();
    if (car) {
      const { slug } = car.card;
      this.ask(slug, withChoice(car, this.codesFor(slug), group, option));
      this.keep(slug);
      this.chosen.set(true);
    }
  }

  /** Goes back to the standard options of the car in the configurator, until `undoReset` or another choice. */
  reset(): void {
    const slug = this.current();
    if (slug) {
      const before = {
        codes: this.codesFor(slug) ?? '',
        saved: this.saved(),
        kept: this.own.choices().get(slug) ?? null,
      };
      this.ask(slug, '');
      this.keep(slug);
      this.resets.update((all) => new Map(all).set(slug, before));
    }
  }

  /** Shows again what the car showed before the visitor went back to its standard options. */
  undoReset(): void {
    const slug = this.current() ?? '';
    const before = this.resets().get(slug);
    if (!before) {
      return;
    }
    if (before.saved) {
      this.openSaved(before.saved);
    } else {
      this.ask(slug, before.codes);
    }
    this.own.keepChoices(slug, before.kept);
    this.changedByHand(slug);
  }

  /** The short link of what the car shows, in this view. Empty until somebody has asked for one. */
  shortLinkIn(view: string): ShortLink | null {
    const slug = this.current();
    const price = this.price();
    return slug && price !== null ? this.links.of({ slug, view, codes: this.link() }, price) : null;
  }

  /** Asks for one. It keeps the prices of today. */
  makeShortLink(view: string): void {
    const slug = this.current();
    if (slug && this.car()) {
      this.endSavedPrices(slug);
      this.links.make({ slug, view, codes: this.link() });
    }
  }

  /** The visitor left the pages of the car. Their choices stay. */
  close(): void {
    this.current.set(null);
  }

  /** What any car shows: the choices of the visitor, or its defaults. Empty for no car. */
  choicesFor(slug: string): readonly Choice[] {
    const car = this.catalogue.find(slug);
    return car ? choicesOf(car, readLink(car, this.codesFor(slug)).chosen) : [];
  }

  /** The same for its address. */
  linkFor(slug: string): string {
    return linkOf(this.choicesFor(slug));
  }

  /** What it costs with them today. */
  priceFor(slug: string): number | null {
    const car = this.catalogue.find(slug);
    return car ? priceOf(car, readLink(car, this.codesFor(slug)).chosen) : null;
  }

  /**
   * What the visitor asks for on a car, on this visit or on an earlier one. An option of an earlier visit that has left
   * the car since does not count, because no link asks for it.
   */
  private codesFor(slug: string): string | undefined {
    const asked = this.asked().get(slug);
    const before = this.before.get(slug);
    const car = this.catalogue.find(slug);
    return (
      asked ?? (car && before ? linkOf(choicesOf(car, readLink(car, before).chosen)) : undefined)
    );
  }

  private ask(slug: string, codes: string): void {
    this.asked.update((all) => new Map(all).set(slug, codes));
    this.resets.update((all) => new Map([...all].filter(([other]) => other !== slug)));
    this.endSavedPrices(slug);
  }

  /**
   * This browser keeps the car as the visitor has made it by hand, and forgets one that is standard. What only a link has
   * brought does not take the place of their own.
   */
  private keep(slug: string): void {
    const choices = this.choicesFor(slug);
    const isStandard = choices.every(({ option }) => option.isDefault);
    this.own.keepChoices(slug, isStandard ? null : linkOf(choices));
    this.changedByHand(slug);
  }

  private changedByHand(slug: string): void {
    this.since.set(slug, new Set([this.linkFor(slug)]));
  }

  /** From now on the car costs what it costs today: the visitor has changed it, or wants a link of their own. */
  private endSavedPrices(slug: string): void {
    if (this.opened()?.carSlug === slug) {
      this.opened.set(null);
    }
  }
}
