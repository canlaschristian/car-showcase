import { Chores, Work } from './chores';

describe('Chores', () => {
  let chores: Chores;
  /** How often a frame was asked for. */
  let woken: number;
  let done: string[];

  /** Work of so many pieces, which writes down each of them, and whether it was given up. */
  function* pieces(name: string, count: number): Work {
    try {
      for (let piece = 1; piece <= count; piece++) {
        done.push(`${name}${piece}`);
        yield;
      }
    } finally {
      done.push(`${name} ends`);
    }
  }

  beforeEach(() => {
    woken = 0;
    done = [];
    chores = new Chores(() => woken++);
  });

  it('does a few pieces in each frame, in the order in which the work came', () => {
    void chores.add(pieces('a', 2), 'always');
    void chores.add(pieces('b', 1), 'always');

    chores.go(2, true);
    const first = [...done];
    chores.go(3, true);

    expect(first).toEqual(['a1', 'a2']);
    expect(done).toEqual(['a1', 'a2', 'a ends', 'b1', 'b ends']);
    expect(chores.waiting).toBe(0);
  });

  it('asks for frames as long as work is left, and then for none', () => {
    void chores.add(pieces('a', 1), 'always');
    const asked = [woken];

    chores.go(1, true);
    asked.push(woken);
    chores.go(1, true);
    asked.push(woken);

    expect(asked).toEqual([1, 2, 2]);
  });

  it('leaves work for a camera that stands until it does, and goes on with the rest', () => {
    void chores.add(pieces('light', 1), 'standing');
    void chores.add(pieces('picture', 1), 'always');

    chores.go(5, false);
    const whileItMoves = [...done];
    chores.go(5, true);

    expect(whileItMoves).toEqual(['picture1', 'picture ends']);
    expect(done).toEqual(['picture1', 'picture ends', 'light1', 'light ends']);
  });

  it('says when work is done, and when it was given up on the way', async () => {
    const stop = new AbortController();
    const whole = chores.add(pieces('a', 1), 'always');
    const givenUp = chores.add(pieces('b', 9), 'standing', stop.signal);
    chores.go(3, true);

    stop.abort();
    // Also while the camera moves: there is nothing left to do but to clear up.
    chores.go(1, false);

    expect(await Promise.all([whole, givenUp])).toEqual([true, false]);
    expect(done).toEqual(['a1', 'a ends', 'b1', 'b ends']);
  });

  it('does not begin work that was given up before its turn', async () => {
    const work = chores.add(pieces('a', 1), 'always', AbortSignal.abort());

    chores.go(1, true);

    expect(await work).toBe(false);
    expect(done).toEqual([]);
  });

  it('fails as the work fails, and goes on with the next', async () => {
    // eslint-disable-next-line require-yield
    function* broken(): Work {
      throw new Error('no graphics card');
    }
    const work = chores.add(broken(), 'always');
    void chores.add(pieces('b', 1), 'always');

    chores.go(2, true);

    await expect(work).rejects.toThrow('no graphics card');
    expect(done).toEqual(['b1']);
  });

  describe('that wait for something', () => {
    let come: () => void;
    let fail: (reason: Error) => void;
    /** Work that waits between its two pieces, as for shaders that the graphics card compiles. */
    function* waits(): Work {
      try {
        done.push('begins');
        yield new Promise<void>((resolve, reject) => {
          come = resolve;
          fail = reject;
        });
        done.push('goes on');
      } finally {
        done.push('ends');
      }
    }

    it('let the others go first, and go on when it has come', async () => {
      const work = chores.add(waits(), 'always');
      void chores.add(pieces('b', 1), 'always');

      chores.go(9, true);
      const meanwhile = [...done];
      const asked = woken;
      chores.go(9, true);
      const askedAgain = woken;
      come();
      await Promise.resolve();
      chores.go(9, true);

      expect(meanwhile).toEqual(['begins', 'b1', 'b ends']);
      // No frame is of any use until then. Then one is asked for.
      expect(askedAgain).toBe(asked);
      expect(woken).toBe(asked + 1);
      expect(await work).toBe(true);
      expect(done.slice(3)).toEqual(['goes on', 'ends']);
    });

    it('fail when it fails', async () => {
      const work = chores.add(waits(), 'always');
      chores.go(1, true);

      fail(new Error('no shader'));

      await expect(work).rejects.toThrow('no shader');
      expect(done).toEqual(['begins', 'ends']);
      expect(chores.waiting).toBe(0);
    });

    it('can be given up meanwhile', async () => {
      const stop = new AbortController();
      const work = chores.add(waits(), 'always', stop.signal);
      chores.go(1, true);

      stop.abort();
      chores.go(1, false);
      come();

      expect(await work).toBe(false);
      expect(done).toEqual(['begins', 'ends']);
    });
  });

  it('gives everything up when the engine goes', async () => {
    const begun = chores.add(pieces('a', 3), 'always');
    const waiting = chores.add(pieces('b', 3), 'standing');
    chores.go(1, true);

    chores.stop();

    expect(await Promise.all([begun, waiting])).toEqual([false, false]);
    expect(done).toEqual(['a1', 'a ends']);
    expect(chores.waiting).toBe(0);
  });
});
