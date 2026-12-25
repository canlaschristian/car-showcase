/**
 * The pictures of the cars that a page or a chat shows without the hall. `node e2e/car-pictures.mjs v1` takes them.
 * Chats keep their copy of a picture for weeks, so a new look gets a new version with a folder of its own, and the old
 * folder stays for one more release.
 */
const FOLDER = '/preview/cars-v1';

/** A car in one of its paints, before its light wall: 1200 × 630 pixels, the size that chats ask for. */
export const carPicture = (slug: string, paint: string): string => `${FOLDER}/${slug}-${paint}.jpg`;

/** The same, small and closer to the car, for a list of cars: 192 × 112 pixels, twice as many as it shows. */
export const smallCarPicture = (slug: string, paint: string): string =>
  `${FOLDER}/small/${slug}-${paint}.webp`;

/** The hall with all its cars, wide and low, for the top of a page: 1920 × 704 pixels. */
export const HALL_PICTURE = `${FOLDER}/hall.webp`;
