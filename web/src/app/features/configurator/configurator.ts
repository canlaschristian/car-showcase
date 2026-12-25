import {
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
  viewChild,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { of, switchMap } from 'rxjs';
import { Covers } from '../../core/covers';
import { CAR_STEPS, keyForThePage } from '../../core/keys';
import { NotFound } from '../../core/not-found';
import { CarDto } from '../../data/api/models';
import { firstOf } from '../../data/build-link';
import { BuildStore } from '../../data/build-store';
import { LatestCar } from '../../data/catalogue-repository';
import { CatalogueStore } from '../../data/catalogue-store';
import { PAGE_COMMIT } from '../../data/page-commit';
import { Preferences } from '../../data/preferences';
import { SceneStore } from '../../data/scene-store';
import { viewOf } from '../../data/views';
import { dayOf } from '../../ui/day';
import { FigurePipe } from '../../ui/figure-pipe';
import { PricePipe } from '../../ui/price-pipe';
import { SegmentedControl } from '../../ui/segmented-control';
import { Sheet } from '../../ui/sheet';
import { SwatchGroup } from '../../ui/swatch-group';
import { Toggle } from '../../ui/toggle';
import { SaveStatus } from './save-status';

const lastUpdate = 'Prices of the last update.';

/**
 * What the configurator says about its prices while it asks the API for the car. Each fits on one line of the panel:
 * a second line would push the options down, away from the mouse that aims at one.
 */
const NEWS: Record<LatestCar['state'], string> = {
  asking: 'Asking for the prices of today.',
  waking: `${lastUpdate} The API is waking up.`,
  'database-waking': `${lastUpdate} The database is waking up.`,
  unreachable: `${lastUpdate} Trying to reach the API.`,
  here: 'These are the prices of today.',
  'used-up': `${lastUpdate} The database is off this month.`,
  'gave-up': `${lastUpdate} The API does not answer.`,
  gone: '',
};

/** "a", "a and b", "a, b and c". */
const listed = (words: readonly string[]) =>
  words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;

/** A link can ask for thousands of options that the car does not have. So many of them the page names, and so much of each. */
const NAMED = 3;
const LETTERS = 30;

/** The first codes, each short enough for a line, and how many more there are. */
const named = (codes: readonly string[]) => [
  ...codes
    .slice(0, NAMED)
    .map((code) => (code.length > LETTERS ? `${code.slice(0, LETTERS)}…` : code)),
  ...(codes.length > NAMED ? [`${codes.length - NAMED} more`] : []),
];

/**
 * The configurator of a car (section 1.1 of PLAN.md): a panel with a control for every group of options, the
 * specifications, a summary of the price and "Save", and a bar with the views and the neighbouring cars. The
 * address holds the view and every choice, as "?v=side&o=paint-lagoon-blue.finish-gloss…", and changing them adds
 * no step to the history (section 2.3). The car comes from the file at once, and the configurator asks the API for
 * its prices of today.
 */
@Component({
  selector: 'app-configurator',
  imports: [
    RouterLink,
    NotFound,
    Covers,
    Sheet,
    SwatchGroup,
    SegmentedControl,
    Toggle,
    PricePipe,
    FigurePipe,
    SaveStatus,
  ],
  templateUrl: './configurator.html',
  styleUrl: './configurator.css',
  host: { '(window:keydown)': 'key($event)' },
})
export class Configurator {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly pageCommit = inject(PAGE_COMMIT);
  private readonly preferences = inject(Preferences);
  protected readonly scene = inject(SceneStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  /** From the address. */
  readonly slug = input.required<string>();
  /** The view from the address, as "?v=side". */
  readonly v = input(undefined, { transform: firstOf });
  /** The choices from the address, as "?o=paint-lagoon-blue.finish-gloss…". */
  readonly o = input(undefined, { transform: firstOf });

  private readonly known = computed(() => this.catalogue.find(this.slug()));
  /** Only a car that exists is worth waking the API for. */
  private readonly question = computed(() => (this.known() ? this.slug() : null));
  private readonly latest = toSignal<LatestCar, LatestCar>(
    toObservable(this.question).pipe(
      switchMap((slug) =>
        slug === null ? of<LatestCar>({ state: 'asking' }) : this.catalogue.refresh(slug),
      ),
    ),
    { initialValue: { state: 'asking' } },
  );

  protected readonly car = computed(() =>
    this.latest().state === 'gone' ? undefined : this.known(),
  );
  /** A deploy or a roll back can change only the page or only the API. Then the line names the API's version. */
  protected readonly news = computed(() => {
    const saved = this.build.saved();
    if (saved) {
      return `Saved on ${dayOf(saved.savedAtUtc)}, at the price of that day.`;
    }
    const latest = this.latest();
    return latest.state === 'here' && latest.apiCommit !== this.pageCommit
      ? `Prices of today, from version ${latest.apiCommit} of the API.`
      : NEWS[latest.state];
  });

  /** Whether that line says nothing new: the prices are those of today, or on their way. */
  protected readonly quiet = computed(
    () => !this.build.saved() && ['asking', 'here', 'gone'].includes(this.latest().state),
  );

  protected readonly neighbours = computed(() => this.catalogue.neighbours(this.slug()));
  /** In the order of the database, which is the order of the keys 1 to 5. */
  protected readonly views = computed(() => this.car()?.views ?? []);
  /** Those to choose from. A browser that cannot draw in 3D shows a picture, and that has only one. */
  protected readonly offered = computed(() => (this.scene.canDraw() ? this.views() : []));
  /** The view of the address, or the first one when the address names none that the car has. */
  protected readonly view = computed(
    () => this.views().find(({ code }) => code === this.v()) ?? this.views()[0],
  );
  protected readonly ready = computed(() => this.catalogue.state() === 'ready');

  /** The configurators of the neighbouring cars, in the same view and with the choices of this visit. */
  protected readonly ways = computed(() => {
    const v = this.view()?.code;
    const way = (car?: CarDto) =>
      car && { slug: car.card.slug, address: { v, o: this.build.linkFor(car.card.slug) } };
    const { previous, next } = this.neighbours();
    return { previous: way(previous), next: way(next) };
  });

  /** The code of the option that the car shows, by the code of its group. */
  protected readonly chosen = computed(
    () => new Map(this.build.choices().map(({ group, option }) => [group.code, option.code])),
  );
  /** One line for each group of options, with the option that the car shows and its price. */
  protected readonly summary = this.build.lines;
  protected readonly basePrice = this.build.basePrice;
  protected readonly total = this.build.price;
  /** Whether every group shows its standard option. */
  protected readonly standard = computed(() =>
    this.build.choices().every(({ option }) => option.isDefault),
  );
  /** Whether the panel says already that this very build is saved, or on its way. */
  protected readonly nothingToSave = computed(() => {
    const view = this.view()?.code;
    return view === undefined || this.build.hasSaved(view);
  });
  /** Figures can come from several pages, but mostly they share one. */
  protected readonly sources = computed(() => {
    const addresses = new Set(this.car()?.specs.map(({ sourceUrl }) => sourceUrl));
    return [...addresses].map((url) => ({
      url,
      name: new URL(url).hostname.replace(/^www\./, ''),
    }));
  });
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  /** The address that the store has read last. The API's answer changes the car, and not the address. */
  private address?: { slug: string; o: string | undefined };

  /** Says which codes of a shared address the car does not offer, and what it shows instead. */
  protected readonly notice = computed(() => {
    const unknown = this.build.unknown();
    const card = this.car()?.card;
    if (unknown.length === 0 || !card) {
      return '';
    }
    const instead = this.build
      .choices()
      .filter(
        // By code: the API's answer brings new objects for the same groups.
        ({ group, option }) =>
          option.isDefault && unknown.some((code) => code.group?.code === group.code),
      )
      .map(({ group, option }) => ` ${group.label} shows ${option.label}, its standard option.`);
    const codes = listed(named(unknown.map(({ code }) => code)));
    return `This link asks for ${codes}, which the ${card.model} does not have.${instead.join('')}`;
  });

  constructor() {
    const title = inject(Title);
    effect(() => {
      const car = this.car();
      const view = car && this.view() && viewOf(car, this.view()!.code);
      this.scene.destination.set(
        car && view ? { at: 'configure', slug: car.card.slug, view } : null,
      );
      this.scene.placeComes.set(this.catalogue.state() === 'loading');
      const name = car
        ? `Configure the ${car.card.make} ${car.card.model}`
        : this.ready() && 'No such car';
      title.setTitle(name ? `${name} · Longhall` : 'Longhall');
    });
    // The address decides what the car shows. What this page writes into it comes back here as well.
    effect(() => {
      const car = this.car();
      const slug = this.slug();
      const o = this.o();
      const v = this.v();
      const view = this.view()?.code;
      untracked(() => this.read(car, slug, o, v, view));
    });
    inject(DestroyRef).onDestroy(() => {
      this.scene.destination.set(null);
      this.scene.placeComes.set(false);
      this.build.close();
    });
  }

  /**
   * Shows a view. The view that is shown already goes back to how it was before the visitor turned it: the
   * address stays the same, so the router does nothing, and the press is counted instead.
   */
  protected choose(code: string): void {
    if (code === this.view()?.code) {
      this.scene.viewPresses.update((presses) => presses + 1);
      return;
    }
    this.write(code, this.build.link());
  }

  /** Chooses an option: the car changes at once, and the address follows. */
  protected pick(group: string, option: string): void {
    this.build.choose(group, option);
    this.write(this.view()?.code, this.build.link());
  }

  /** Goes back to the standard option of every group, unless every group has it already. */
  protected reset(): void {
    if (this.standard()) {
      return;
    }
    this.build.reset();
    this.write(this.view()?.code, this.build.link());
  }

  protected save(): void {
    const view = this.view()?.code;
    if (view !== undefined) {
      this.build.save(view);
    }
  }

  /**
   * The keys 1 to 5 show the views, unless the visitor has switched them off, the arrows open the neighbouring car, and
   * Escape goes back to the car. In the panel the arrows stay with the browser: they move between the options of a
   * group, or scroll the panel. Only its heading has no use for them, and it has the focus on every way in
   * (core/page-focus.ts).
   */
  protected key(event: KeyboardEvent): void {
    if (!keyForThePage(event)) {
      return;
    }
    const chosen =
      this.preferences.numberKeys() && /^[1-9]$/.test(event.key)
        ? this.offered()[Number(event.key) - 1]
        : undefined;
    const { target } = event;
    const inPanel =
      target instanceof Element &&
      target.localName !== 'h1' &&
      !!this.panel()?.nativeElement.contains(target);
    const step = inPanel ? undefined : CAR_STEPS[event.key];
    if (chosen) {
      event.preventDefault();
      this.choose(chosen.code);
    } else if (step) {
      const { previous, next } = this.ways();
      const to = step === 1 ? next : previous;
      event.preventDefault();
      if (to) {
        void this.router.navigate(['/cars', to.slug, 'configure'], { queryParams: to.address });
      }
    } else if (event.key === 'Escape') {
      event.preventDefault();
      void this.router.navigate(['/cars', this.slug()]);
    }
  }

  /**
   * Opens the car of the address with its choices, and writes the view and every choice back when the address
   * lacks one, names a view that the car does not have, or an option that it does not offer.
   */
  private read(
    car: CarDto | undefined,
    slug: string,
    o: string | undefined,
    v: string | undefined,
    view: string | undefined,
  ): void {
    if (!car) {
      this.address = undefined;
      this.build.close();
      return;
    }
    if (this.address?.slug !== slug || this.address.o !== o) {
      this.address = { slug, o };
      this.build.open(slug, o);
    }
    const link = this.build.link();
    if (o !== link || v !== view) {
      this.write(view, link);
    }
  }

  /** Changes view and choices in the address, without a new step in the history. Other parameters stay. */
  private write(v: string | undefined, o: string): void {
    const others = Object.entries(this.route.snapshot.queryParams).filter(
      ([name]) => name !== 'v' && name !== 'o',
    );
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...Object.fromEntries(others), v, o },
      replaceUrl: true,
    });
  }
}
