import { EngineEvents } from './contract';

type Problem = EngineEvents['problem'];

/** What went wrong: the page hears of it, and the tests read the list. */
export class Problems {
  /** Everything so far, such as "model-failed: stand-in/v1/far.glb: offline". */
  readonly list: string[] = [];
  /** What the hall lacks, and what the options looked for in vain. */
  private readonly missing = new Set<string>();
  /** The files that have not come yet, although somebody asked for them. */
  private readonly lost = new Set<string>();

  /** @param tellSolved Hears of each file that has come after all. */
  constructor(
    private readonly tell: (problem: Problem) => void,
    private readonly tellSolved: (file: string) => void,
  ) {}

  report(kind: Problem['kind'], detail: string): void {
    this.list.push(`${kind}: ${detail}`);
    this.tell({ kind, detail });
  }

  /** A file did not come. The next time that somebody asks for it, it may. */
  notHere(file: string, cause: unknown): void {
    this.lost.add(file);
    this.report('model-failed', `${file}: ${cause}`);
  }

  here(file: string): void {
    if (this.lost.delete(file)) {
      this.tellSolved(file);
    }
  }

  /** Something without which the picture still stands went wrong. Only the report hears of it. */
  flaw(what: string, cause: unknown): void {
    this.report('flaw', `${what}: ${cause}`);
  }

  /**
   * Reports once what the hall lacks, however often somebody asks for it, and what an option looks for in vain, once
   * for each place. The rest still works.
   */
  lacks(target: string, place = ''): void {
    const detail = place ? `${target} in ${place}` : target;
    if (!this.missing.has(detail)) {
      this.missing.add(detail);
      this.report('missing-target', detail);
    }
  }
}
