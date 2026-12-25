import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, Subscription } from 'rxjs';
import { BuildDto, OptionEffectDto } from './api/models';
import { isWaiting } from './ask-until-answered';
import { codesOf, linkOf, readLink, UnknownCode, withChoice } from './build-link';
import { BuildRepository, Opening, Saving } from './build-repository';
import { CatalogueStore } from './catalogue-store';
import { Choice, choicesOf, priceOf } from './choices';

/** A build that the visitor has saved, or is saving. */
export interface Save {
  /** Its choices, as an address holds them. */
  codes: string;
  /** The view that its link opens. */
  view: string;
  /** What is known about it now. */
  now: Saving;
}

/** What a car showed before the visitor went back to its standard options. */
interface Before {
  /** The codes of an address. */
  codes: string;
  /** The saved build that it showed, with the prices of its day. */
  saved: BuildDto | null;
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
 * What the visitor builds (section 2.3 of PLAN.md): the car in the configurator, and for every car of this visit
 * one chosen option per group. It works out the price, the effects that the engine shows, and the choices for the
 * address. The address is where a choice is kept: the configurator opens the store with it, and writes a choice
 * back into it. "Save" also keeps a build in the database, behind a short link.
 */
@Injectable({ providedIn: 'root' })
export class BuildStore {
  private readonly catalogue = inject(CatalogueStore);
  private readonly builds = inject(BuildRepository);

  /**
   * What the visitor asked for on each car of this visit, as codes of an address: those of its link, and what they
   * chose since. A code that the car does not offer stays among them, because the API can know an option that the
   * file does not have.
   */
  private readonly asked = signal<ReadonlyMap<string, string>>(new Map());
  private readonly current = signal<string | null>(null);
  /** What the cars showed that went back to their standard options, until the next choice for each of them. */
  private readonly before = signal<ReadonlyMap<string, Before>>(new Map());

  /** The build of the short link that this visit opened last, until the visitor changes something about it. */
  private readonly opened = signal<BuildDto | null>(null);
  /** The save of each car that the visitor has started last, until they close the words about its end. */
  private readonly saves = signal<ReadonlyMap<string, Save>>(new Map());
  /** The cars whose save goes on without a word, because the visitor closed what the page said about it. */
  private readonly silent = signal<ReadonlySet<string>>(new Set());
  /** What each of them waits for. Another save of the same car ends it. */
  private readonly sending = new Map<string, Subscription>();
  /** The ids of the builds that this visit has sent. One build keeps its id, so the database holds it once. */
  private readonly ids = new Map<string, string>();
  /** The builds of this visit that are in the database for sure. */
  private readonly stored = new Map<string, BuildDto>();
  private readonly chosen = signal(false);
  private readonly savedOne = signal(false);

  /** Whether the visitor has chosen an option by hand on this visit, for any car. What a link brings does not count. */
  readonly hasChosen = this.chosen.asReadonly();
  /** Whether a build has been saved on this visit. */
  readonly hasSavedOne = this.savedOne.asReadonly();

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
  readonly effects = computed<readonly OptionEffectDto[]>(() =>
    this.choices().flatMap(({ option }) => option.effects),
  );

  /** The choices for the address, "paint-lagoon-blue.finish-gloss…". Empty without a car. */
  readonly link = computed(() => linkOf(this.choices()));

  /** Whether the car shows its standard options because the visitor went back to them, and nothing came after that. */
  readonly canUndoReset = computed(() => this.before().has(this.current() ?? ''));

  /** What the page says about the last save of this car. Empty before that, and once the visitor has closed it. */
  readonly saving = computed(() => {
    const slug = this.current() ?? '';
    return this.silent().has(slug) ? null : (this.saves().get(slug) ?? null);
  });

  /** Whether the visitor has chosen another option since. */
  readonly changedSinceSave = computed(() => {
    const save = this.saving();
    return save !== null && save.codes !== this.link();
  });

  /**
   * Opens a car with the choices of its address, or with those of this visit when the address has none. An address
   * that says what the car shows already is this page's own, and asks for nothing new.
   */
  open(slug: string, codes: string | undefined): void {
    this.current.set(slug);
    const known = codes === this.asked().get(slug) || codes === this.linkFor(slug);
    if (codes !== undefined && !known) {
      this.ask(slug, codes);
    }
  }

  /** Asks for the saved build of a short link, which wakes the database. */
  find(shareCode: string): Observable<Opening> {
    return this.builds.open(shareCode);
  }

  /** Lets its car open with the choices and the prices of a saved build. */
  openSaved(build: BuildDto): void {
    const { carSlug, viewCode } = build;
    const codes = codesOf(build);
    this.ask(carSlug, codes);
    this.opened.set(build);
    this.stored.set(keyOf(carSlug, codes, viewCode), build);
  }

  /** Chooses an option of a group of the car in the configurator. */
  choose(group: string, option: string): void {
    const car = this.car();
    if (car) {
      const { slug } = car.card;
      this.ask(slug, withChoice(car, this.asked().get(slug), group, option));
      this.chosen.set(true);
    }
  }

  /** Goes back to the standard options of the car in the configurator, until `undoReset` or another choice. */
  reset(): void {
    const slug = this.current();
    if (slug) {
      const before = { codes: this.asked().get(slug) ?? '', saved: this.saved() };
      this.ask(slug, '');
      this.before.update((all) => new Map(all).set(slug, before));
    }
  }

  /** Shows again what the car showed before the visitor went back to its standard options. */
  undoReset(): void {
    const slug = this.current() ?? '';
    const before = this.before().get(slug);
    if (before?.saved) {
      this.openSaved(before.saved);
    } else if (before) {
      this.ask(slug, before.codes);
    }
  }

  /**
   * Whether there is nothing to save, because the page says that what the car shows in this view is saved already, or
   * on its way. The view counts, because the link opens in it.
   */
  hasSaved(view: string): boolean {
    const save = this.saving();
    return (
      save?.view === view &&
      !this.changedSinceSave() &&
      (save.now.state === 'saved' || isWaiting(save.now))
    );
  }

  /**
   * Saves what the car shows in this view, and tries again until the database is awake, whatever the visitor changes
   * meanwhile. A build that this visit has sent before keeps its id, and one that is stored for sure is not sent. Nor
   * is one that is on its way in silence: the page speaks about it again.
   */
  save(view: string): void {
    const slug = this.current();
    if (!slug || !this.car()) {
      return;
    }
    this.speak(slug);
    if (this.hasSaved(view)) {
      return;
    }
    const codes = this.link();
    const key = keyOf(slug, codes, view);
    const tell = (now: Saving) => {
      this.saves.update((all) => new Map(all).set(slug, { codes, view, now }));
      if (!isWaiting(now)) {
        this.speak(slug);
      }
    };
    this.sending.get(slug)?.unsubscribe();
    const stored = this.stored.get(key);
    if (stored) {
      tell({ state: 'saved', build: stored });
      return;
    }
    this.endSavedPrices(slug);
    const id = this.ids.get(key) ?? crypto.randomUUID();
    this.ids.set(key, id);
    const optionCodes = this.choices().map(({ option }) => option.code);
    const answers = this.builds.save(id, { carSlug: slug, optionCodes, viewCode: view });
    this.sending.set(
      slug,
      answers.subscribe((now) => {
        if (now.state === 'saved') {
          this.stored.set(key, now.build);
          this.savedOne.set(true);
        }
        tell(now);
      }),
    );
  }

  /**
   * The visitor has read what the page says about the save of this car. One that is on its way goes on all the same,
   * and speaks again when it ends: with its link, or with the reason why there is none.
   */
  closeSave(): void {
    const slug = this.current();
    const save = this.saving();
    if (!slug || !save) {
      return;
    }
    if (isWaiting(save.now)) {
      this.silent.update((all) => new Set(all).add(slug));
    } else {
      this.saves.update((all) => without(all, slug));
    }
  }

  /** The visitor left the configurator. Their choices stay for this visit. */
  close(): void {
    this.current.set(null);
  }

  /** What any car shows: the choices of this visit, or its defaults. Empty for no car. */
  choicesFor(slug: string): readonly Choice[] {
    const car = this.catalogue.find(slug);
    return car ? choicesOf(car, readLink(car, this.asked().get(slug)).chosen) : [];
  }

  /** The same for its address. */
  linkFor(slug: string): string {
    return linkOf(this.choicesFor(slug));
  }

  /** What it costs with them today. */
  priceFor(slug: string): number | null {
    const car = this.catalogue.find(slug);
    return car ? priceOf(car, readLink(car, this.asked().get(slug)).chosen) : null;
  }

  /** Ends the silence that a visitor asked for. */
  private speak(slug: string): void {
    this.silent.update((all) => new Set([...all].filter((car) => car !== slug)));
  }

  private ask(slug: string, codes: string): void {
    this.asked.update((all) => new Map(all).set(slug, codes));
    this.before.update((all) => without(all, slug));
    this.endSavedPrices(slug);
  }

  /**
   * From now on the car costs what it costs today: the visitor has changed it, or saves it anew. Saved at these
   * prices it is another build, also when the visitor goes back to the options of the one that was opened.
   */
  private endSavedPrices(slug: string): void {
    const opened = this.opened();
    if (opened?.carSlug === slug) {
      this.opened.set(null);
      this.stored.delete(keyOf(slug, codesOf(opened), opened.viewCode));
    }
  }
}

/** The same map for all cars but one. */
const without = <T>(all: ReadonlyMap<string, T>, slug: string): ReadonlyMap<string, T> =>
  new Map([...all].filter(([other]) => other !== slug));

/** One key for each build: another view is another build. */
const keyOf = (slug: string, codes: string, view: string) => `${slug} ${view} ${codes}`;
