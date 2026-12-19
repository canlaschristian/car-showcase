import { FileLoader, Group, ImageLoader, Texture } from 'three';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Fetches a model. While the file comes, "progress" is told how many bytes are there and how many the file
 * has. The second number is 0 when the server does not say it.
 */
export type LoadModel = (
  url: string,
  progress: (loaded: number, total: number) => void,
) => Promise<Group>;

/** Fetches a picture, such as the picture of light of a hall. "progress" is told as for a model. */
export type LoadPicture = (
  url: string,
  progress: (loaded: number, total: number) => void,
) => Promise<Texture>;

/** Reads a GLB file. Its shapes are compressed with Meshopt, so the loader needs that decoder. */
export const loadGlb: LoadModel = async (url, progress) => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const file = await loader.loadAsync(url, (event) =>
    progress(event.loaded, event.lengthComputable ? event.total : 0),
  );
  return file.scene;
};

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
