import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { Title } from '@angular/platform-browser';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { EMPTY, filter, map, switchMap } from 'rxjs';
import { Destination, Turned } from '../../../showroom/contract';
import { CAR_OPTIONS, CurrentPage, Page } from '../../core/current-page';
import { CarViewDto, OptionGroupDto, OptionPart } from '../../data/api/models';
import { BuildStore } from '../../data/build-store';
import { CatalogueStore } from '../../data/catalogue-store';
import { Place, PlaceOfPage } from '../../data/place';
import { SceneStore } from '../../data/scene-store';
import { seenView, viewOf } from '../../data/views';

/** The words for the parts of a car's options, in the order of the page. The database says which group belongs where. */
const PARTS: Readonly<Record<OptionPart, string>> = {
  paint: 'Paint',
  wheels: 'Wheels',
  light: 'Light',
};

/** Options that belong together, such as the rims and the brake calipers. A phone shows one such part at a time. */
export interface Part {
  code: OptionPart;
  label: string;
  groups: readonly OptionGroupDto[];
  /** Whether the car shows something else in it than its standard options. */
  changed: boolean;
}

/** How the visitor had turned a car when the camera left its view for another one that is not theirs. */
interface Left {
  slug: string;
  view: string;
  turned: Turned;
}

export type AtACar = Extract<Destination, { slug: string }>;

/**
 * Where the visitor is at a car, for the parts of its page: which car, which of its two pages, which view and which
 * options. The address says it, as "?v=side&o=paint-lagoon-blue.finish-gloss…" (docs/page.md), and this
 * keeps the address true. What a visitor changes adds no step to the history.
 */
@Injectable()
export class AtTheCar {
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);
  private readonly place = inject(Place);
  private readonly scene = inject(SceneStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly page = inject(CurrentPage).now;

  readonly slug = computed(() => this.page()?.slug ?? '');
  /** Whether all options are open, and not the page that tells about the car. */
  readonly configures = computed(() => this.page()?.kind === CAR_OPTIONS);

  private readonly known = computed(() => this.catalogue.find(this.slug()));
  /** The question wakes the API and its database. Only the options need the prices of today, and only a car that exists. */
  private readonly question = computed(() =>
    this.configures() && this.known() ? this.slug() : null,
  );
  /** The car that the API says has left the showroom since the file of this page was made. */
  private readonly gone = toSignal(
    toObservable(this.question).pipe(
      switchMap((slug) =>
        slug === null
          ? EMPTY
          : this.catalogue.refresh(slug).pipe(
              filter(({ state }) => state === 'here' || state === 'gone'),
              map(({ state }) => (state === 'gone' ? slug : null)),
            ),
      ),
    ),
    { initialValue: null },
  );

  /** Empty while the cars are on their way, and for one that is not in the showroom. */
  readonly car = computed(() => (this.gone() === this.slug() ? undefined : this.known()));
  readonly isMissing = computed(() => !this.car() && this.catalogue.state() === 'ready');

  /** Those for which the car has options. */
  readonly parts = computed<readonly Part[]>(() => {
    const groups = this.car()?.optionGroups ?? [];
    const changed = this.build.choices().filter(({ option }) => !option.isDefault);
    return Object.entries(PARTS)
      .map(([code, label]) => ({
        code: code as OptionPart,
        label,
        groups: groups.filter(({ part }) => part === code),
        changed: changed.some(({ group }) => group.part === code),
      }))
      .filter((part) => part.groups.length > 0);
  });
  /** The part that the address opens, by its code. Empty for the first one, and on the page about the car. */
  private readonly asked = computed(() =>
    this.configures() ? (this.page()?.query.get('part') ?? null) : null,
  );
  /** The part whose tab is open, where there is room for only one. */
  readonly part = computed(() => {
    const parts = this.parts();
    return (parts.find(({ code }) => code === this.asked()) ?? parts[0])?.code;
  });

  /**
   * The view and the choices that the address asks for. Back and Forward to the car that is open already ask for nothing:
   * what the visitor has made of it since then stays. Unless they bring another version of the car back that still counts,
   * such as their own after the one of a link.
   */
  private readonly asks = linkedSignal<Page | null, { v: string | null; o: string | null }>({
    source: this.page,
    computation: (page, before) => {
      const [v, o] = ['v', 'o'].map((name) => page?.query.get(name) ?? null);
      const isOpen = page?.again && page.slug === before?.source?.slug;
      const bringsBack = () => o !== null && this.build.bringsBack(this.slug(), o);
      return isOpen && !untracked(bringsBack) ? { v: null, o: null } : { v, o };
    },
  });
  /** The view that the visitor wants, by its code: that of the address, or the last one of this visit to the cars. */
  private readonly wanted = linkedSignal<{ v: string | null }, string | null>({
    source: this.asks,
    computation: ({ v }, before) => v ?? before?.value ?? null,
  });
  /** Their own view of this car: the first one when it does not have the one that they want. */
  private readonly own = computed(() => {
    const views = this.car()?.views ?? [];
    return views.find(({ code }) => code === this.wanted()) ?? views[0];
  });
  /**
   * Another view, by its code, that shows the part whose tab the visitor has opened when their own does not. It ends
   * with the next tab. An address that opens a part shows its own view.
   */
  private readonly detour = linkedSignal<string | null, string | null>({
    source: this.asked,
    computation: (part, before) =>
      before && part !== null ? untracked(() => this.betterViewOf(part)) : null,
  });
  /**
   * Another view, by its code, that shows what the visitor has just chosen and does not see from theirs
   * (out-of-sight.ts). It ends with the place.
   */
  private readonly aside = linkedSignal<string, string | null>({
    source: () => [this.slug(), this.configures(), this.asked()].join(' '),
    computation: () => null,
  });
  /** The view that is not their own, by its code, while the camera stands in one. */
  private readonly other = computed(() => this.aside() ?? this.detour());
  /** The view that the camera shows. */
  readonly view = computed(
    () => this.car()?.views.find(({ code }) => code === this.other()) ?? this.own(),
  );
  /** The one that shows what the visitor sees now, however they have turned the car. */
  readonly seen = computed(() => {
    const [car, view, place] = [this.car(), this.view(), this.placeNow()];
    return car && view && seenView(car.views, view, place ? this.turnedByHand(place) : undefined);
  });

  /**
   * The view that a link to this car opens, by its code: the last one of the whole car that the visitor has chosen, and
   * neither a close one nor one that the camera has gone to by itself.
   */
  readonly viewToShare = linkedSignal<CarViewDto | undefined, string>({
    source: this.own,
    computation: (own, before) => {
      const whole = (this.car()?.views ?? []).filter(({ alongM }) => alongM === 0);
      const last = whole.find(({ code }) => code === before?.value);
      return (whole.find((view) => view === own) ?? last ?? whole[0])?.code ?? '';
    },
  });

  /** The car with its view, and how the visitor has turned it: where this page leads the camera. */
  private readonly goal = signal<PlaceOfPage>('comes', { equal: isSame });
  /** The page whose choices the store has read last. An answer of the API changes the car, and not the address. */
  private read: Page | null = null;
  private left: Left | null = null;

  constructor() {
    this.place.leadTo(this.goal);
    this.followTheAddress();
    this.leadTheCamera();
    this.nameThePage();
    inject(DestroyRef).onDestroy(() => this.build.close());
  }

  /**
   * Shows a view. The view that shows already goes back to how it was before the visitor turned the car: nothing in the
   * address says so, and the press is counted instead.
   */
  look(code: string): void {
    const isOn = code === this.view()?.code;
    this.left = null;
    this.wanted.set(code);
    this.detour.set(null);
    this.aside.set(null);
    if (isOn) {
      this.showAsStored();
    }
  }

  /** Where the visitor stands, with the car as they have turned it. */
  here(): AtACar | null {
    const place = this.placeNow();
    const turned = place && this.turnedByHand(place);
    return place && (turned ? { ...place, turned } : asStored(place));
  }

  /** Shows another view until the visitor goes back. It is not their own, so the address says nothing of it. */
  lookAside(code: string): void {
    const isOn = code === this.view()?.code;
    this.aside.set(code);
    if (isOn) {
      this.showAsStored();
    }
  }

  /** Leads back from there to the place that "here" has told before, which can lie in such a view too. */
  comeBack(place: AtACar): void {
    const { code } = place.view;
    this.aside.set(code === this.own()?.code ? null : code);
    if (this.other() === null) {
      this.left = null;
    }
    this.goal.set(place);
  }

  /**
   * The address decides what the car shows, and what this page writes into it comes back here as well. With the options
   * it holds the view and every choice, so that it can be sent to somebody. On the page about the car it stays short, and
   * only what a link has brought there is kept true.
   */
  private followTheAddress(): void {
    effect(() => {
      const page = this.page();
      if (!page || !this.car()) {
        this.read = null;
        untracked(() => this.build.close());
        return;
      }
      if (this.read !== page) {
        const { o } = this.asks();
        this.read = page;
        untracked(() => this.build.open(this.slug(), o ?? undefined));
      }
      const all = this.configures();
      const now = Object.entries({ v: this.own()?.code, o: this.build.link() }).filter(
        ([name]) => all || page.query.has(name),
      );
      if (now.some(([name, value]) => value !== page.query.get(name))) {
        untracked(() => this.write(Object.fromEntries(now)));
      }
    });
  }

  /** Other parameters stay. */
  private write(now: Params): void {
    const { part, ...before } = this.route.snapshot.queryParams;
    const others = Object.entries(before).filter(([name]) => name !== 'v' && name !== 'o');
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { ...Object.fromEntries(others), ...now, part },
      replaceUrl: true,
      // Where the page scrolls, it stays where the visitor has just chosen something.
      scroll: 'manual',
    });
  }

  private leadTheCamera(): void {
    effect(() => {
      const car = this.car();
      const view = car && viewOf(car, this.view()?.code ?? '');
      const at = this.configures() ? 'configure' : 'car';
      const detours = this.other() !== null;
      const none = this.catalogue.state() === 'loading' ? 'comes' : null;
      untracked(() =>
        this.goal.set(car && view ? this.wayTo({ at, slug: car.card.slug, view }, detours) : none),
      );
    });
  }

  /**
   * The place with the car as the visitor has turned it, when only the page beside it changes, or when they come back
   * from a view that is not theirs.
   */
  private wayTo(place: AtACar, detours: boolean): Destination {
    const before = this.placeNow();
    const from = before?.slug === place.slug ? before : null;
    if (from && isSame(asStored(from), place)) {
      return from;
    }
    const turned = from ? this.turnedByHand(from) : undefined;
    if (from?.view.code === place.view.code) {
      return turned ? { ...place, turned } : place;
    }
    if (detours) {
      this.left ??= from && turned ? { slug: from.slug, view: from.view.code, turned } : null;
      return place;
    }
    const { left } = this;
    this.left = null;
    return left?.slug === place.slug && left.view === place.view.code
      ? { ...place, turned: left.turned }
      : place;
  }

  /** How the visitor has turned the car there. While the camera is on its way, nobody can, and it goes on to its place. */
  private turnedByHand(place: AtACar): Turned | undefined {
    const now = this.scene.turned();
    if (!now) {
      return place.turned;
    }
    const { azimuthDeg, elevationDeg, zoom, byHand } = now;
    return byHand ? { azimuthDeg, elevationDeg, zoom } : undefined;
  }

  /** The view that shows already, as it was before the visitor turned the car. Its name is the same, so the press is counted. */
  private showAsStored(): void {
    const place = this.placeNow();
    if (place) {
      this.goal.set(asStored(place));
      this.place.repeat();
    }
  }

  private placeNow(): AtACar | null {
    const place = this.goal();
    return place && place !== 'comes' && 'slug' in place ? place : null;
  }

  private nameThePage(): void {
    const title = inject(Title);
    effect(() => {
      const state = this.catalogue.state();
      const card = this.car()?.card;
      if (card) {
        const does = this.configures() ? 'Configure the ' : '';
        title.setTitle(`${does}${card.make} ${card.model} · Longhall`);
      } else if (state !== 'loading') {
        title.setTitle(state === 'ready' ? 'No such car · Longhall' : 'Longhall');
      }
      // Until the cars have come, the page keeps the title that the Worker has written (worker/preview.ts).
    });
  }

  /** The first view that shows the most of a part's options. Empty when the visitor's own shows as many. */
  private betterViewOf(part: string): string | null {
    const groups = this.parts().find(({ code }) => code === part)?.groups ?? [];
    const seenIn = ({ code }: { code: string }) =>
      groups.filter(({ shownIn }) => shownIn.includes(code)).length;
    const views = this.car()?.views ?? [];
    const own = this.own();
    const most = Math.max(...views.map(seenIn));
    return !own || seenIn(own) === most
      ? null
      : (views.find((view) => seenIn(view) === most)?.code ?? null);
  }
}

/** The place with the car as the database stores its view, and not as somebody has turned it. */
const asStored = ({ at, slug, view }: AtACar): AtACar => ({ at, slug, view });

const isSame = (one: PlaceOfPage, other: PlaceOfPage): boolean =>
  JSON.stringify(one) === JSON.stringify(other);
