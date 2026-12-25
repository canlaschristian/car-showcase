import { CarDto } from './api/models';
import { Choice } from './choices';
import { PAINT } from './paints';

/**
 * The still pictures that stand before the canvas until the 3D picture shows the same, and in its place where a browser
 * cannot draw one. `node e2e/take-stills.mjs v1` takes them, and src/index.html lays each exactly where the engine draws
 * the same. A new look gets a new version with a folder of its own, which index.html names too.
 */
const FOLDER = '/stills/v1';

/**
 * How far each car reaches to each side in its first view, in metres on a wall one metre before the camera, with the
 * margin of the engine (showroom/camera/lens.ts). Where the page leaves the picture less width, the engine takes a wider
 * lens, and the still picture gets smaller. e2e/first-picture.spec.ts compares both, and take-stills.mjs measures them.
 */
const REACHES: Readonly<Record<string, number>> = {
  'porsche-911-turbo-1975': 0.4189,
  'bmw-m3-1986': 0.4108,
  'mazda-rx7-1992': 0.4269,
  'audi-r8-2015': 0.4798,
  'lancia-delta-integrale-1993': 0.4002,
};

export interface CarStill {
  address: string;
  reaches: number;
}

/** A car in one of its paints, in its first view and with every other option as it is by default. */
export function stillOfCar(slug: string, paint: string): CarStill | null {
  const reaches = REACHES[slug];
  return reaches ? { address: `${FOLDER}/${slug}-${paint}.webp`, reaches } : null;
}

/**
 * The one that shows a car as the 3D picture will, with these choices and in this view. Null when none does. An option
 * that does not show in this view may be any.
 */
export function stillLike(car: CarDto, choices: readonly Choice[], view: string): CarStill | null {
  const paint = choices.find(({ group }) => group.code === PAINT);
  const shows = ({ group, option }: Choice) =>
    group === paint?.group
      ? group.options.includes(option)
      : option.isDefault || !group.shownIn.includes(view);
  return paint && view === car.views[0]?.code && choices.every(shows)
    ? stillOfCar(car.card.slug, paint.option.code)
    : null;
}
