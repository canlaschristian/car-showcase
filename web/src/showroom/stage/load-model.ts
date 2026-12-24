import { FileLoader, Group, ImageLoader, LoaderUtils, Texture } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Unpacker } from './unpacker';

/**
 * Fetches a model. While the file comes, "progress" is told how many bytes are there and how many the file
 * has. The second number is 0 when the server does not say it. The signal ends a download that nobody needs any more,
 * which then fails.
 */
export type LoadModel = (
  url: string,
  progress: (loaded: number, total: number) => void,
  signal?: AbortSignal,
) => Promise<Group>;

/** Fetches a picture, such as the picture of light of a hall. "progress" is told as for a model. */
export type LoadPicture = (
  url: string,
  progress: (loaded: number, total: number) => void,
) => Promise<Texture>;

/**
 * Whether a copy packed with gzip lies beside each model, which "npm run build" makes (tools/pack-models.mjs). The
 * development server has none. See "define" in angular.json.
 */
declare const MODELS_ARE_PACKED: boolean;

/** So many bytes are unpacked in one go, which takes a slow phone about 1.5 ms. */
const PIECE = 128 * 1024;

/** Made with the first model. */
let unpacker: Unpacker | null = null;

/** Reads a GLB file. Its shapes are compressed with Meshopt, so the loader needs that decoder. */
export const loadGlb: LoadModel = async (url, progress, signal) => {
  const shapes = (unpacker ??= new Unpacker(MeshoptDecoder));
  const bytes = await fetchBytes(url, progress, signal);
  const loader = new GLTFLoader().setMeshoptDecoder({
    ...MeshoptDecoder,
    decodeGltfBufferAsync: (...asked) => shapes.unpack(...asked),
  });
  const file = await loader.parseAsync(bytes, LoaderUtils.extractUrlBase(url));
  return file.scene;
};

/**
 * Fetches a model as plain data. The loader of Three.js answers two calls for one file with one download, so a file
 * that is asked for again right after it was given up would fail with the first call.
 *
 * @param packed Whether to fetch the packed copy beside the model. It is unpacked while it comes, in pieces, so that no
 * frame waits for the whole of it. The browser may bring it in one go, as it does with what it has kept.
 */
export async function fetchBytes(
  url: string,
  progress: (loaded: number, total: number) => void,
  signal?: AbortSignal,
  packed = MODELS_ARE_PACKED,
): Promise<ArrayBuffer> {
  const file = packed ? `${url}.gz` : url;
  const answer = await fetch(file, { signal });
  if (!answer.ok || !answer.body) {
    throw new Error(`${file} answered ${answer.status}.`);
  }
  const total = Number(answer.headers.get('Content-Length')) || 0;
  let loaded = 0;
  const parts = answer.body.pipeThrough(
    new TransformStream<Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>>({
      async transform(part, on) {
        loaded += part.length;
        progress(loaded, total);
        for (let start = 0; start < part.length; start += PIECE) {
          on.enqueue(part.subarray(start, start + PIECE));
          await letThePageGoOn();
        }
      },
    }),
  );
  // Where a server says that a file is packed, the browser has unpacked it already.
  const unpacks = packed && !answer.headers.has('Content-Encoding');
  return new Response(
    unpacks ? parts.pipeThrough(new DecompressionStream('gzip')) : parts,
  ).arrayBuffer();
}

/**
 * Reads a picture file: first as data, so that its download is told like that of a model, and then as an image.
 * What the picture means, and so how it is to be read, is for the one who uses it to set.
 */
export const readPicture: LoadPicture = async (url, progress) => {
  const data = (await new FileLoader()
    .setResponseType('blob')
    .loadAsync(url, (event) =>
      progress(event.loaded, event.lengthComputable ? event.total : 0),
    )) as unknown as Blob;
  const address = URL.createObjectURL(data);
  try {
    const picture = new Texture(await new ImageLoader().loadAsync(address));
    picture.needsUpdate = true;
    return picture;
  } finally {
    URL.revokeObjectURL(address);
  }
};

/** Lets the browser do what waits, such as a frame. A timer would take a second in a tab that nobody sees. */
function letThePageGoOn(): Promise<void> {
  return new Promise((goOn) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      goOn();
    };
    port2.postMessage(null);
  });
}
