import { FileLoader, Group, ImageLoader, LoaderUtils, Texture } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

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

/** Whether a worker unpacks the shapes of the models, beside the page. */
let unpacksAside = false;

/**
 * Reads a GLB file. Its shapes are compressed with Meshopt, so the loader needs that decoder. It works in a thread of
 * its own, because a detailed model takes it longer than a fast screen shows a picture.
 */
export const loadGlb: LoadModel = async (url, progress, signal) => {
  if (!unpacksAside) {
    unpacksAside = true;
    MeshoptDecoder.useWorkers(1);
  }
  const bytes = await fetchBytes(url, progress, signal);
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const file = await loader.parseAsync(bytes, LoaderUtils.extractUrlBase(url));
  return file.scene;
};

/**
 * Fetches a file as plain data. The loader of Three.js answers two calls for one file with one download, so a file that
 * is asked for again right after it was given up would fail with the first call.
 */
async function fetchBytes(
  url: string,
  progress: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const answer = await fetch(url, { signal });
  if (!answer.ok || !answer.body) {
    throw new Error(`${url} answered ${answer.status}.`);
  }
  const total = Number(answer.headers.get('Content-Length')) || 0;
  const parts: BlobPart[] = [];
  let loaded = 0;
  const reader = answer.body.getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    loaded += part.value.length;
    progress(loaded, total);
  }
  return new Blob(parts).arrayBuffer();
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
