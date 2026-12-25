import { EngineEvents } from './contract';

type Problem = EngineEvents['problem'];

/** What went wrong: the page hears of it, and the tests read the list. */
export class Problems {
  /** Everything so far, such as "model-failed: stand-in/v1/far.glb: offline". */
  readonly list: string[] = [];
  /** What the hall lacks, and what the options looked for in vain. */
  private readonly missing = new Set<string>();

  constructor(private readonly tell: (problem: Problem) => void) {}

  report(kind: Problem['kind'], detail: string): void {
    this.list.push(`${kind}: ${detail}`);
    this.tell({ kind, detail });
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
