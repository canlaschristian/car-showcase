import { Group } from 'three';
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

/** Reads a GLB file. Its shapes are compressed with Meshopt, so the loader needs that decoder. */
export const loadGlb: LoadModel = async (url, progress) => {
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const file = await loader.loadAsync(url, (event) =>
    progress(event.loaded, event.lengthComputable ? event.total : 0),
  );
  return file.scene;
};
