import { computed, inject, Injectable, signal } from '@angular/core';
import { Observable, of } from 'rxjs';
import { BuildDto } from './api/models';
import { isWaiting } from './ask-until-answered';
import { codesIn, codesOf } from './build-link';
import { BuildRepository, Opening, Saving } from './build-repository';
import { OwnCars } from './own-cars';

/** What a link opens: a car with these choices, as codes of an address, in this view. */
export interface CarToShare {
  slug: string;
  view: string;
  codes: string;
}

/** The short link of a car, or what is known about it on its way. */
export interface ShortLink extends CarToShare {
  now: Saving;
}

/**
 * The short links that the visitor has asked for. Behind each stands a saved build in the database, which may have to
 * wake up for it first. So each goes on by itself, whatever the visitor does meanwhile. This browser keeps the last ones
 * with their builds (own-cars.ts).
 */
@Injectable({ providedIn: 'root' })
export class ShortLinks {
  private readonly builds = inject(BuildRepository);
  private readonly own = inject(OwnCars);

  /** Those of this visit, by what they open, in the order in which the visitor has asked for them. */
  private readonly asked = signal<ReadonlyMap<string, ShortLink>>(new Map());
  /** The builds that somebody else has saved, and whose links this visit has opened. */
  private readonly opened = signal<readonly BuildDto[]>([]);
  /** The ids that this visit has sent. One build keeps its id, so the database holds it once. */
  private readonly ids = new Map<string, string>();
  private readonly ended = signal<string | null>(null);
  private readonly madeOne = signal(false);

  /** Whether one has come on this visit. */
  readonly hasMadeOne = this.madeOne.asReadonly();

  /** The last one whose wait has ended, with a link or without, until the visitor has read it. */
  readonly news = computed(() => this.asked().get(this.ended() ?? '') ?? null);

  /** The last ones of this browser, the newest first. Before them stand those on their way. */
  readonly all = computed<readonly ShortLink[]>(() => [
    ...[...this.asked().values()].filter(({ now }) => isWaiting(now)).reverse(),
    ...this.own.links().map(linkOf),
  ]);

  /**
   * The one of this car, or what is known about it. A link keeps the prices of its day. So one of an earlier visit, or of
   * somebody else, is that of another car when this one costs something else now.
   */
  of(car: CarToShare, price: number): ShortLink | null {
    const known = [...this.opened(), ...this.own.links()].find(
      (build) => build.totalPrice === price && keyOf(linkOf(build)) === keyOf(car),
    );
    return this.asked().get(keyOf(car)) ?? (known ? linkOf(known) : null);
  }

  /**
   * Saves a car, and tries again until the database is awake. One that is on its way or here already is not sent again.
   */
  make({ slug, view, codes }: CarToShare): void {
    const car = { slug, view, codes };
    const key = keyOf(car);
    const before = this.asked().get(key)?.now;
    if (before && (before.state === 'saved' || isWaiting(before))) {
      return;
    }
    const id = this.ids.get(key) ?? crypto.randomUUID();
    this.ids.set(key, id);
    this.builds
      .save(id, { carSlug: slug, optionCodes: codesIn(codes), viewCode: view })
      .subscribe((now) => {
        this.asked.update((all) => new Map(all).set(key, { ...car, now }));
        if (now.state === 'saved') {
          this.own.keepLink(now.build);
          this.madeOne.set(true);
        }
        if (!isWaiting(now)) {
          this.ended.set(key);
        }
      });
  }

  haveReadNews(): void {
    this.ended.set(null);
  }

  /** Asks for the build of a short link, which wakes the database. This browser has those that it has made itself. */
  find(shareCode: string): Observable<Opening> {
    // As somebody types it from paper, or copies it with the full stop of its sentence (ShareCode.cs reads it so, too).
    const code = shareCode.toLowerCase().replace(/[^0-9a-z]/g, '');
    const build = this.own.links().find((each) => each.shareCode === code);
    return build ? of({ state: 'here', build }) : this.builds.open(shareCode);
  }

  /** A short link of somebody else has opened this build: so the car has a link already. */
  learn(build: BuildDto): void {
    this.opened.update((builds) => [build, ...builds.filter((each) => each !== build)]);
  }
}

const linkOf = (build: BuildDto): ShortLink => ({
  slug: build.carSlug,
  view: build.viewCode,
  codes: codesOf(build),
  now: { state: 'saved', build },
});

const keyOf = ({ slug, view, codes }: CarToShare): string => `${slug} ${view} ${codes}`;
