import { EngineEvents, FileSizes } from '../contract';

/**
 * How much has come of the files that the visitor waits for, for the loading bar. The page knows how large they are,
 * because its build has written it down. Where it does not, as on the development server, each file says so with its
 * first bytes, and until the last one has, nobody knows the total.
 */
export class Downloads {
  private sizes: FileSizes = {};
  private waited: readonly string[] = [];
  private readonly files = new Map<string, { loaded: number; total: number }>();
  /** What it said last. */
  private said: EngineEvents['progress'] = { loaded: 0, total: 0 };

  constructor(private readonly tell: (progress: EngineEvents['progress']) => void) {}

  /** @param sizes In bytes, of files by their names below /models/. */
  know(sizes: FileSizes): void {
    this.sizes = sizes;
  }

  /** What the visitor waits for from now on. A file that nobody has asked for yet counts too. */
  waitFor(files: readonly string[]): void {
    this.waited = files;
    this.say();
  }

  /** So many bytes of a file are there, of so many as the server says, or 0 when it does not. */
  count(file: string, loaded: number, total: number): void {
    this.files.set(file, { loaded, total });
    this.say();
  }

  private say(): void {
    const all = this.waited.map((file) => {
      const { loaded, total } = this.files.get(file) ?? { loaded: 0, total: 0 };
      const size = this.sizes[file] ?? total;
      return { loaded: size > 0 ? Math.min(loaded, size) : loaded, size };
    });
    const loaded = all.reduce((sum, file) => sum + file.loaded, 0);
    const total = all.some(({ size }) => size === 0)
      ? 0
      : all.reduce((sum, { size }) => sum + size, 0);
    if (loaded !== this.said.loaded || total !== this.said.total) {
      this.said = { loaded, total };
      this.tell(this.said);
    }
  }
}
