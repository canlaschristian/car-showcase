/** What the hall has of the detailed models, by the positions of their cars: 1 is the car in the first bay. */
export interface Details {
  /** Those that stand in their bays, on the level of now. */
  there: readonly number[];
  /** Those that stand in their bays from another level, until the ones of this level replace them. */
  old: readonly number[];
  /** Those on their way. */
  coming: readonly number[];
  /** Those that did not come. They wait for "Try again". */
  failed: readonly number[];
}

/** What to do about the detailed models now. */
export interface DetailPlan {
  fetch: number[];
  /** They are on their way, and nobody needs them any more. */
  cancel: number[];
  /** They stand in their bays, and the visitor has left them behind. */
  free: number[];
}

/**
 * Plans the detailed models (sections 2.4 and 2.9 of PLAN.md): that of the car that the visitor is at or heads for
 * comes at once, and those of its neighbours one after another once the hall is quiet, first the one further in. What
 * is on its way for any other car is given up. A model that stands two cars away or more is freed, but only when the
 * hall is quiet, so that no car changes before the eyes of a visitor who flies away from it.
 *
 * @param stop The position of that car.
 * @param cars The positions that have a car.
 * @param quiet Whether the camera stands and no other work waits.
 */
export function planDetails(
  stop: number,
  cars: readonly number[],
  { there, old, coming, failed }: Details,
  quiet: boolean,
): DetailPlan {
  const near = [stop, stop + 1, stop - 1].filter((position) => cars.includes(position));
  const far = (position: number) => !near.includes(position);
  const [first] = near.filter(
    (position) => ![...there, ...coming, ...failed].some((other) => other === position),
  );
  const fetches = first === stop || (first !== undefined && quiet && coming.length === 0);
  return {
    fetch: fetches ? [first] : [],
    cancel: coming.filter(far),
    free: quiet ? [...there, ...old].filter(far) : [],
  };
}
