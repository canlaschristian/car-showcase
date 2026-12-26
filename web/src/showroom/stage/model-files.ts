import { Object3D, Texture } from 'three';
import { Problems } from '../problems';
import { Downloads } from './downloads';
import { LoadModel, LoadPicture } from './load-model';

/** Where the models are on the server. A file in there never changes, so browsers keep it for a year. */
const MODELS = '/models/';

/** The folder of a file below /models/, for the files that lie next to it. */
export function folderOf(file: string): string {
  return file.slice(0, file.lastIndexOf('/') + 1);
}

/** The file of the light model in the folder of a car. */
export const farOf = (folder: string) => `${folder}/far.glb`;

/**
 * Fetches files below /models/, and counts them for the loading screen. One that does not come is reported, and the
 * answer is empty. When it comes later, that is told too.
 */
export class ModelFiles {
  constructor(
    private readonly loadModel: LoadModel,
    private readonly loadPicture: LoadPicture,
    private readonly downloads: Downloads,
    private readonly problems: Problems,
  ) {}

  /** @param signal Gives the model up. Nobody reports that it did not come then. */
  async model(file: string, signal?: AbortSignal): Promise<Object3D | null> {
    try {
      const model = await this.loadModel(MODELS + file, this.countOf(file), signal);
      this.problems.here(file);
      return model;
    } catch (cause) {
      if (!signal?.aborted) {
        this.problems.notHere(file, cause);
      }
      return null;
    }
  }

  async picture(file: string): Promise<Texture | null> {
    try {
      const picture = await this.loadPicture(MODELS + file, this.countOf(file));
      this.problems.here(file);
      return picture;
    } catch (cause) {
      this.problems.notHere(file, cause);
      return null;
    }
  }

  private countOf(file: string): (loaded: number, total: number) => void {
    return (loaded, total) => this.downloads.count(file, loaded, total);
  }
}
