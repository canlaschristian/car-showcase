/**
 * How far the camera opens up, as a camera does at blue hour: the street is lit a hundred times less than the
 * hall, and a photographer opens up 8 times there and 2 times inside (docs/hall-brief.md). The hall's file
 * writes the two numbers and where the hall begins, which is in the doorway. The painter multiplies every colour
 * of the picture by the number, after the bloom and before the tone mapping.
 *
 * The camera closes down on its way in from the street. Until 25 December 2026 it did so only over the last 6 m:
 * so the lit brick and the windows of the front swept past at their brightest, so often in a second that the
 * opening broke the rule about flashing light in its strictest reading (docs/performance.md, "Flashes").
 */
export interface Exposure {
  /** The factor in the hall. */
  inside: number;
  /** The factor in front of the hall. */
  outside: number;
  /** Where the camera starts to close down, on the street, as the z of three.js, which points out of the doors. */
  fromZ: number;
  /** Where it has reached the factor of the hall. */
  toZ: number;
}

/**
 * This share of the way from the street to the doors is still to come when the camera has closed down. From there on
 * it sees little else than the hall.
 */
const LEFT_TO_THE_DOORS = 1 / 3;

/** A positive number that the file wrote, or nothing. */
const positive = (written: Record<string, unknown>, key: string): number | null => {
  const value = written[key];
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
};

/** A number that the file wrote, or nothing. */
const finite = (written: Record<string, unknown>, key: string): number | null => {
  const value = written[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
};

/** The z of three.js for a y of Blender: Blender's y runs into the hall, and three.js' z out of it. */
const zOf = (y: number) => 0 - y; // 0 - y and not -y, which turns 0 into -0

/**
 * The exposure that the custom properties of the hall's scene give, or nothing when they give none, or none that
 * a camera can use. They also hold `from_y_m`, a place 6 m before the doors, which only Blender's own pictures still
 * read (assets/blender/render_views.py).
 *
 * @param streetZ Where the camera stands on the street, as the z of three.js.
 */
export function exposureOf(written: Record<string, unknown>, streetZ: number): Exposure | null {
  const exposure = written['exposure'];
  if (typeof exposure !== 'object' || exposure === null) {
    return null;
  }
  const given = exposure as Record<string, unknown>;
  const inside = positive(given, 'inside');
  const outside = positive(given, 'outside');
  const begins = finite(given, 'to_y_m');
  if (inside === null || outside === null || begins === null || zOf(begins) >= streetZ) {
    return null;
  }
  const doorsZ = zOf(begins);
  const toZ = doorsZ + (streetZ - doorsZ) * LEFT_TO_THE_DOORS;
  return { inside, outside, fromZ: streetZ, toZ };
}

/**
 * The factor for a camera at `z`. Between the two places it turns as smoothly as a camera's dial, the same
 * number of stops for each equal part of the way, but starting and ending gently. Without an exposure it is 1.
 */
export function exposureAt(z: number, exposure: Exposure | null): number {
  if (!exposure) {
    return 1;
  }
  const { inside, outside, fromZ, toZ } = exposure;
  const way = Math.min(Math.max((z - fromZ) / (toZ - fromZ), 0), 1);
  const soft = way * way * (3 - 2 * way);
  // The two powers give each factor exactly at its end, where exp and log would be off in the last digit.
  return inside ** soft * outside ** (1 - soft);
}
