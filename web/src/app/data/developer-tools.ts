import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { EngineEvents } from '../../showroom/contract';

/**
 * What the two tools for developers know and ask for: the panel of "?perf" and the tour of "?bench". A visitor never
 * opens them, so none of it stands among what the page knows about the picture (scene-store.ts).
 */
@Injectable({ providedIn: 'root' })
export class DeveloperTools {
  private readonly state = {
    measuring: signal(false),
    benching: signal(false),
    measured: signal<EngineEvents['measured'] | null>(null),
    wallsLit: signal<boolean | null>(null),
    triedWallText: signal<{ slug: string; text: string } | null>(null),
  };
  private readonly drawn = new Subject<EngineEvents['frame']>();

  /** True when the engine was started to measure its frames, as "?perf" asks: then the panel shows them. */
  readonly measuring = this.state.measuring.asReadonly();

  /** True when it was started to measure the tour of "?bench". */
  readonly benching = this.state.benching.asReadonly();

  /** What the frames of the last second cost. Only while the engine measures them for the ?perf panel. */
  readonly measured = this.state.measured.asReadonly();

  /**
   * Every frame of an engine that measures, for the ?bench tour. Each of them counts, and none may make the page look
   * for changes, so they are events and no signal.
   */
  readonly frames = this.drawn.asObservable();

  /**
   * Whether the ?perf panel lit the light walls or faded them down. Empty: as the engine decides, which lights
   * them in the hall (section 2.4 of PLAN.md).
   */
  readonly wallsLit = this.state.wallsLit.asReadonly();

  /** A name that the ?perf panel tries on the light wall of a car, such as the widest that a wall must hold. */
  readonly triedWallText = this.state.triedWallText.asReadonly();

  /** The address asks for one of them, or for none. */
  open({ perf, bench }: { perf: boolean; bench: boolean }): void {
    this.state.measuring.set(perf);
    this.state.benching.set(bench);
  }

  measure(second: EngineEvents['measured']): void {
    this.state.measured.set(second);
  }

  count(frame: EngineEvents['frame']): void {
    this.drawn.next(frame);
  }

  lightWalls(lit: boolean): void {
    this.state.wallsLit.set(lit);
  }

  /** The engine follows its rule for the light walls again after every move. */
  leaveWalls(): void {
    this.state.wallsLit.set(null);
  }

  tryWallText(slug: string, text: string): void {
    this.state.triedWallText.set({ slug, text });
  }
}
