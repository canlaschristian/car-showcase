import type { CarDto } from '../src/app/data/api/models';
import type { Env } from './index';

/** Once the file has come. Each deploy starts this Worker anew, so the cars never get old. */
let known: readonly CarDto[] | undefined;

/** The cars of the catalogue file, for the page of a car. Null for every other page, and when the file did not come. */
export async function carsFor(url: URL, files: Env['ASSETS']): Promise<readonly CarDto[] | null> {
  if (!url.pathname.startsWith('/cars/')) {
    return null;
  }
  try {
    return (known ??= await read(url, files));
  } catch {
    // The page comes all the same, and says what is wrong.
    return null;
  }
}

async function read(url: URL, files: Env['ASSETS']): Promise<readonly CarDto[]> {
  const file = await files.fetch(new URL('/catalogue/catalogue.json', url));
  return ((await file.json()) as { cars: CarDto[] }).cars;
}
