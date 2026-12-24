import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

/** The parts of the Meshopt decoder that unpack beside the page. */
export type UnpackAside = Pick<typeof MeshoptDecoder, 'useWorkers' | 'decodeGltfBufferAsync'>;
type Asked = Parameters<UnpackAside['decodeGltfBufferAsync']>;

/** How often it looks after a thread that has work, in ms. */
const LOOK_EVERY_MS = 1000;
/**
 * So many looks in a row without an answer, and the thread has died. These are looks and no time: a page that was busy
 * or asleep for long looks only once then, and the answers that have come meanwhile get their turn before the next look.
 */
const SILENT_LOOKS = 4;

/**
 * Unpacks the shapes of the models in a thread beside the page, because a detailed model takes that longer than a fast
 * screen shows a picture. A thread can die without a word: a phone ends it when memory is short, and a browser may
 * refuse it what it needs. The loading screen would stay for good then. So when it answers nothing for a while, the page
 * does the work itself, which only costs it some late pictures.
 */
export class Unpacker {
  /** What the thread has not answered yet: how the page does each instead. */
  private readonly waiting = new Set<() => void>();
  private silentLooks = 0;
  private looking: ReturnType<typeof setInterval> | null = null;
  private threadLives = true;

  constructor(private readonly decoder: UnpackAside) {
    try {
      decoder.useWorkers(1);
    } catch {
      this.threadLives = false;
    }
  }

  unpack(...asked: Asked): Promise<Uint8Array> {
    // Without a thread the decoder does it on the page.
    const ask = () => this.decoder.decodeGltfBufferAsync(...asked);
    if (!this.threadLives) {
      return ask();
    }
    return new Promise((done, failed) => {
      const onThePage = () => void ask().then(done, failed);
      const answered = () => {
        this.silentLooks = 0;
        this.waiting.delete(onThePage);
        this.restIfDone();
      };
      this.waiting.add(onThePage);
      this.looking ??= setInterval(() => this.look(), LOOK_EVERY_MS);
      ask().finally(answered).then(done, failed);
    });
  }

  private look(): void {
    this.silentLooks++;
    if (this.silentLooks < SILENT_LOOKS) {
      return;
    }
    this.threadLives = false;
    this.decoder.useWorkers(0);
    const left = [...this.waiting];
    this.waiting.clear();
    this.restIfDone();
    for (const onThePage of left) {
      onThePage();
    }
  }

  private restIfDone(): void {
    if (this.waiting.size === 0 && this.looking !== null) {
      clearInterval(this.looking);
      this.looking = null;
      this.silentLooks = 0;
    }
  }
}
