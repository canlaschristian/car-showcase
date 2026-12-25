import { MathUtils, Vector3 } from 'three';
import { CarView } from '../contract';
import { CarPlace } from './car-view';
import { Shot, UP } from './shot';

/** A view of a car as numbers, without its name: the lens may be wider than that of the database. */
export interface Orbit {
  /** 0 looks straight at the light wall, positive turns towards the car's nose. */
  azimuthDeg: number;
  elevationDeg: number;
  distanceM: number;
  targetHeightM: number;
  /** How far the point it looks at lies from the middle of the car, towards its nose. */
  alongM: number;
  lensDeg: number;
}

/** How far the visitor may turn a car by hand (section 2.4 of PLAN.md). */
export const LIMITS = {
  /** Around the car, to either side of 0°. Behind the car stands its light wall. */
  aroundDeg: 100,
  lowestDeg: 3,
  highestDeg: 80,
  /** The camera never rises above this: the higher it looks, the closer it comes. */
  ceilingM: 5,
  /** Zooming narrows the lens down to this, and a lens that is hardly wider down to this share of it. */
  narrowestLensDeg: 20,
  narrowestShare: 0.6,
};

export const orbitOf = (view: CarView): Orbit => ({
  azimuthDeg: view.azimuthDeg,
  elevationDeg: view.elevationDeg,
  distanceM: view.distanceM,
  targetHeightM: view.targetHeightM,
  alongM: 0,
  lensDeg: view.fovDeg,
});

/**
 * The shot of a view of a car. An angle of 0° looks straight at the light wall, and positive angles turn towards
 * the car's nose, on both sides of the hall. The camera comes closer where it would rise above 5 m.
 */
export function orbitShot(place: CarPlace, orbit: Orbit): Shot {
  const out = flat(place.out);
  // Along the car towards its nose, exactly square to "out", so that the distance comes out right.
  const nose = flat(place.nose);
  const along = nose.addScaledVector(out, -nose.dot(out)).normalize();

  const around = MathUtils.degToRad(orbit.azimuthDeg);
  const up = MathUtils.degToRad(orbit.elevationDeg);
  const direction = out
    .multiplyScalar(Math.cos(around))
    .addScaledVector(along, Math.sin(around))
    .multiplyScalar(Math.cos(up))
    .addScaledVector(UP, Math.sin(up));

  const target = place.at
    .clone()
    .addScaledVector(along, orbit.alongM)
    .addScaledVector(UP, orbit.targetHeightM);
  const at = target.clone().addScaledVector(direction, underTheCeiling(orbit));
  return { at, target, lensDeg: orbit.lensDeg };
}

/** The view on the way from one to another: 0 is the first, 1 the other. */
export function blendOrbits(from: Orbit, to: Orbit, share: number): Orbit {
  const blend = (key: keyof Orbit) => MathUtils.lerp(from[key], to[key], share);
  return {
    azimuthDeg: blend('azimuthDeg'),
    elevationDeg: blend('elevationDeg'),
    distanceM: blend('distanceM'),
    targetHeightM: blend('targetHeightM'),
    alongM: blend('alongM'),
    lensDeg: blend('lensDeg'),
  };
}

/** A view turned by hand, as far as the limits allow. */
export function turned(orbit: Orbit, azimuthDeg: number, elevationDeg: number): Orbit {
  return {
    ...orbit,
    azimuthDeg: MathUtils.clamp(azimuthDeg, -LIMITS.aroundDeg, LIMITS.aroundDeg),
    elevationDeg: MathUtils.clamp(elevationDeg, LIMITS.lowestDeg, LIMITS.highestDeg),
  };
}

/** A view whose lens the visitor has narrowed: 0 not at all, 1 as far as it goes. */
export function zoomed(orbit: Orbit, zoom: number): Orbit {
  const { narrowestLensDeg, narrowestShare } = LIMITS;
  const narrowest = Math.min(narrowestLensDeg, narrowestShare * orbit.lensDeg);
  return { ...orbit, lensDeg: MathUtils.lerp(orbit.lensDeg, narrowest, zoom) };
}

/** The distance of the camera from the point it looks at, short enough that it stays below 5 m. */
function underTheCeiling(orbit: Orbit): number {
  const rise = Math.sin(MathUtils.degToRad(orbit.elevationDeg));
  return rise <= 0
    ? orbit.distanceM
    : Math.min(orbit.distanceM, (LIMITS.ceilingM - orbit.targetHeightM) / rise);
}

/** The same direction along the floor, one long. */
const flat = (direction: Vector3) => direction.clone().setY(0).normalize();
