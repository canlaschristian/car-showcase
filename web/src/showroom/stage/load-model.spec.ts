import { fetchBytes, loadGlb } from './load-model';

const HALL = '/models/hall/v3/hall.glb';

/** The smallest GLB there is: a head, and one empty scene of this name in words. */
function madeUpGlb(name: string): Uint8Array<ArrayBuffer> {
  const words = JSON.stringify({ asset: { version: '2.0' }, scene: 0, scenes: [{ name }] });
  const json = new TextEncoder().encode(words.padEnd(Math.ceil(words.length / 4) * 4));
  const file = new Uint8Array(20 + json.length);
  const head = new DataView(file.buffer);
  [0x46546c67, 2, file.length, json.length, 0x4e4f534a].forEach((number, place) =>
    head.setUint32(4 * place, number, true),
  );
  file.set(json, 20);
  return file;
}

const unpacked = madeUpGlb('Hall');
let packed: Uint8Array<ArrayBuffer>;
/** What the server has, by address, what else it says about a file, and how many bytes come at a time. */
let files: Record<string, Uint8Array<ArrayBuffer>>;
let says: Record<string, string>;
let atATime: number;
/** What the page asked for. */
let asked: string[];

beforeEach(async () => {
  const packing = new Response(unpacked).body!.pipeThrough(new CompressionStream('gzip'));
  packed = new Uint8Array(await new Response(packing).arrayBuffer());
  files = { [HALL]: unpacked, [`${HALL}.gz`]: packed };
  says = {};
  atATime = 40;
  asked = [];
  vi.stubGlobal('fetch', (url: string, { signal }: RequestInit = {}) => {
    asked.push(url);
    signal?.throwIfAborted();
    const file = files[url];
    return Promise.resolve(
      file
        ? new Response(inParts(file), {
            headers: { 'Content-Length': String(file.length), ...says },
          })
        : new Response('Not found', { status: 404 }),
    );
  });
});

afterEach(() => vi.unstubAllGlobals());

/** A file as a network brings it. */
function inParts(file: Uint8Array<ArrayBuffer>): ReadableStream<Uint8Array<ArrayBuffer>> {
  let sent = 0;
  return new ReadableStream({
    pull(line) {
      line.enqueue(file.slice(sent, (sent += atATime)));
      if (sent >= file.length) {
        line.close();
      }
    },
  });
}

describe('loadGlb', () => {
  it('fetches the packed copy that the build puts beside a model, and reads the model in it', async () => {
    const model = await loadGlb(HALL, () => undefined);

    expect(asked).toEqual([`${HALL}.gz`]);
    expect(model.name).toBe('Hall');
  });
});

describe('fetchBytes', () => {
  const none = () => undefined;

  it('counts the bytes that come over the line, so that the loading bar ends when the file is there', async () => {
    const told: [number, number][] = [];

    const bytes = await fetchBytes(HALL, (...numbers) => told.push(numbers), undefined, true);

    expect(new Uint8Array(bytes)).toEqual(unpacked);
    expect(told.length).toBeGreaterThan(1);
    expect(told[0]).toEqual([40, packed.length]);
    expect(told.at(-1)).toEqual([packed.length, packed.length]);
  });

  it('unpacks a file that comes in one go, as from the memory of the browser, in pieces between which the page goes on', async () => {
    const large = new Uint8Array(1_000_000);
    files = { [`${HALL}.gz`]: large };
    atATime = large.length;
    // What the page does beside it, turn by turn, and in which of its turns each piece was unpacked.
    let turn = 0;
    const page = new MessageChannel();
    page.port1.onmessage = () => {
      turn++;
      page.port2.postMessage(null);
    };
    page.port2.postMessage(null);
    const unpackedIn: number[] = [];
    vi.stubGlobal(
      'DecompressionStream',
      class extends TransformStream {
        constructor() {
          super({
            transform(piece, on) {
              unpackedIn.push(turn);
              on.enqueue(piece);
            },
          });
        }
      },
    );

    const bytes = await fetchBytes(HALL, none, undefined, true);
    page.port1.close();

    expect(bytes.byteLength).toBe(large.length);
    expect(unpackedIn.length).toBeGreaterThanOrEqual(5);
    expect(new Set(unpackedIn).size).toBeGreaterThanOrEqual(unpackedIn.length - 1);
  });

  it('takes the file as it is where the build made no packed copy, as on the development server', async () => {
    const told: [number, number][] = [];

    const bytes = await fetchBytes(HALL, (...numbers) => told.push(numbers), undefined, false);

    expect(asked).toEqual([HALL]);
    expect(new Uint8Array(bytes)).toEqual(unpacked);
    expect(told.at(-1)).toEqual([unpacked.length, unpacked.length]);
  });

  it('unpacks nothing twice, when the server says how the file is packed and so the browser has unpacked it', async () => {
    files[`${HALL}.gz`] = unpacked;
    says = { 'Content-Encoding': 'gzip' };

    const bytes = await fetchBytes(HALL, none, undefined, true);

    expect(new Uint8Array(bytes)).toEqual(unpacked);
  });

  it('fails when the file is missing, or when only a part of it came', async () => {
    files = { [`${HALL}.gz`]: packed.slice(0, packed.length - 20) };

    await expect(fetchBytes('/models/none.glb', none, undefined, true)).rejects.toThrow(
      '/models/none.glb.gz answered 404.',
    );
    await expect(fetchBytes(HALL, none, undefined, true)).rejects.toThrow();
  });

  it('ends a download that nobody needs any more', async () => {
    const giveUp = new AbortController();
    giveUp.abort();

    await expect(fetchBytes(HALL, none, giveUp.signal, true)).rejects.toThrow('aborted');
  });
});
