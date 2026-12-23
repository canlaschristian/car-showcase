import { UnpackAside, Unpacker } from './unpacker';

/** A thread that answers only when the test lets it, and a page that unpacks at once when it has no thread. */
class ScriptedDecoder implements UnpackAside {
  threads: number[] = [];
  /** What waits for the thread. */
  readonly asked: {
    size: number;
    answer: (data: Uint8Array) => void;
    fail: (why: Error) => void;
  }[] = [];
  onThePage = 0;
  /** Whether this browser refuses the thread. */
  refuses = false;

  useWorkers(count: number): void {
    if (this.refuses) {
      throw new Error('Refused.');
    }
    this.threads.push(count);
  }

  decodeGltfBufferAsync(_count: number, size: number): Promise<Uint8Array> {
    if (!this.threads.at(-1)) {
      this.onThePage++;
      return Promise.resolve(new Uint8Array([size, 0]));
    }
    return new Promise((answer, fail) => this.asked.push({ size, answer, fail }));
  }
}

describe('Unpacker', () => {
  let decoder: ScriptedDecoder;
  let unpacker: Unpacker;
  /** What came out, by the size that was asked for: 1 at its end tells that the thread did it. */
  let came: string[];
  const ask = (size: number) =>
    unpacker.unpack(1, size, new Uint8Array(), 'ATTRIBUTES').then(
      (data) => came.push(data.join(' ')),
      (why: Error) => came.push(why.message),
    );
  const answer = (which: number) => {
    const { size, answer } = decoder.asked[which];
    answer(new Uint8Array([size, 1]));
  };

  beforeEach(() => {
    vi.useFakeTimers();
    decoder = new ScriptedDecoder();
    unpacker = new Unpacker(decoder);
    came = [];
  });

  afterEach(() => vi.useRealTimers());

  it('lets one thread beside the page do the work', async () => {
    void ask(4);
    void ask(8);
    answer(0);
    answer(1);
    await vi.advanceTimersByTimeAsync(0);

    expect(came).toEqual(['4 1', '8 1']);
    expect(decoder.threads).toEqual([1]);
    expect(decoder.onThePage).toBe(0);
  });

  it('does the work on the page when the thread has died: what waits, and all that comes after', async () => {
    void ask(4);
    void ask(8);
    await vi.advanceTimersByTimeAsync(3000);
    const early = [...came];
    await vi.advanceTimersByTimeAsync(2000);
    void ask(12);
    await vi.advanceTimersByTimeAsync(0);

    expect(early).toEqual([]);
    expect(came).toEqual(['4 0', '8 0', '12 0']);
    expect(decoder.threads).toEqual([1, 0]);
  });

  it('takes a thread that still answers for alive, however long the last one waits', async () => {
    for (const size of [4, 8, 12]) {
      void ask(size);
    }

    for (const which of [0, 1, 2]) {
      await vi.advanceTimersByTimeAsync(3000);
      answer(which);
    }
    await vi.advanceTimersByTimeAsync(60_000);

    expect(came).toEqual(['4 1', '8 1', '12 1']);
    expect(decoder.threads).toEqual([1]);
  });

  it('gives a thread that rested the same time again', async () => {
    void ask(4);
    answer(0);
    await vi.advanceTimersByTimeAsync(60_000);

    void ask(8);
    await vi.advanceTimersByTimeAsync(3000);
    answer(1);
    await vi.advanceTimersByTimeAsync(0);

    expect(came).toEqual(['4 1', '8 1']);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('hands on that a file is broken', async () => {
    void ask(4);
    decoder.asked[0].fail(new Error('Malformed buffer data'));
    await vi.advanceTimersByTimeAsync(0);

    expect(came).toEqual(['Malformed buffer data']);
  });

  it('does the work on the page from the start where the browser refuses the thread', async () => {
    decoder = new ScriptedDecoder();
    decoder.refuses = true;
    unpacker = new Unpacker(decoder);

    await ask(4);

    expect(came).toEqual(['4 0']);
  });
});
