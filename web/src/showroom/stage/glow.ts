import {
  AdditiveBlending,
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
} from 'three';
import { LAMP_BEAM, LightBank } from './lights';

/** How far the glow reaches beyond a lamp, in metres: about as far as bloom draws it on High. */
const SPREAD = 0.12;
/** How bright the glow is at the lamp. Above about 1 it would look like a second lamp. */
const STRENGTH = 0.4;

/**
 * A glow around the lamps that costs almost nothing, for a quality level without bloom (section 2.4 of
 * PLAN.md). Bloom would make the glow from the finished picture.
 *
 * Every lamp of the hall is flat. The glow draws each lamp once more, with a rim around it in the lamp's own
 * plane, SPREAD wide: at the lamp the glow has its full strength, and it fades to nothing at the outer edge of
 * the rim. It faces the way its lamp faces, so it shows only where the lamp shows. Its light is added to the
 * picture, so it darkens nothing. All lamps together are one mesh, and the lamp bank keeps each lamp's
 * brightness in it.
 */
export function paintedGlow(lamps: LightBank): Mesh<BufferGeometry, ShaderMaterial> {
  const places: number[] = [];
  const reach: number[] = [];
  const centres: number[] = [];
  const axes: number[] = [];
  const cones: number[] = [];
  const order: number[] = [];
  const corners: { first: number; count: number }[] = [];
  for (let lamp = 0; lamp < lamps.count; lamp++) {
    const first = places.length / 3;
    const { inner, outer } = rectanglesOf(lamps.cornersOf(lamp));
    for (const corner of inner) {
      places.push(corner.x, corner.y, corner.z);
      reach.push(0);
    }
    for (const corner of outer) {
      places.push(corner.x, corner.y, corner.z);
      reach.push(1);
    }
    // A lens glows only where its light goes, as the lamp itself does.
    const { centre, axis, cone } = lamps.beamOf(lamp);
    for (let corner = 0; corner < 8; corner++) {
      centres.push(...centre.toArray());
      axes.push(...axis.toArray());
      cones.push(...cone);
    }
    // The lamp, and four pieces of rim between its sides and the outer edge. Each turns left, seen from in front.
    order.push(first, first + 1, first + 2, first, first + 2, first + 3);
    for (let side = 0; side < 4; side++) {
      const next = (side + 1) % 4;
      const [a, b] = [first + side, first + next];
      const [outA, outB] = [first + 4 + side, first + 4 + next];
      order.push(outA, outB, b, outA, b, a);
    }
    corners.push({ first, count: 8 });
  }
  const colours = new Float32BufferAttribute(new Float32Array(places.length), 3);
  const geometry = new BufferGeometry()
    .setAttribute('position', new Float32BufferAttribute(places, 3))
    .setAttribute('reach', new Float32BufferAttribute(reach, 1))
    .setAttribute('lampCentre', new Float32BufferAttribute(centres, 3))
    .setAttribute('lampAxis', new Float32BufferAttribute(axes, 3))
    .setAttribute('lampCone', new Float32BufferAttribute(cones, 2))
    .setAttribute('color', colours)
    .setIndex(order);
  lamps.follow(colours, corners);

  const material = new ShaderMaterial({
    name: `${lamps.mesh.name}_Glow`,
    uniforms: { strength: { value: STRENGTH } },
    vertexColors: true,
    vertexShader: /* glsl */ `
      attribute float reach;
      varying float vFade;
      varying float vLevel;
      ${LAMP_BEAM}

      void main() {
        vLevel = color.r * lampBeam();
        vFade = 1. - reach;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float strength;
      varying float vFade;
      varying float vLevel;

      void main() {
        gl_FragColor = vec4(vec3(strength * vLevel * vFade * vFade), 1.);
      }
    `,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    // The glow lies in the plane of its lamp. Without this, the two would take turns in front of each other.
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const glow = new Mesh(geometry, material);
  glow.name = material.name;
  glow.visible = false;
  return glow;
}

/**
 * The rectangle that a flat lamp fills in its own plane, and the one SPREAD larger around it, each as four
 * corners that turn left as seen from in front of the lamp. Its sides run along the side of its triangles that
 * gives the smallest rectangle: for a lamp of four corners, along its own sides and never across its diagonal.
 *
 * @param lamp The corners of the lamp's triangles, three after three.
 */
function rectanglesOf(lamp: readonly Vector3[]): { inner: Vector3[]; outer: Vector3[] } {
  const facing = facingOf(lamp);
  const origin = lamp[0];
  let best: { along: Vector3; across: Vector3; box: number[]; area: number } | null = null;
  for (let corner = 0; corner < lamp.length; corner++) {
    const next = corner - (corner % 3) + ((corner + 1) % 3);
    const along = lamp[next].clone().sub(lamp[corner]);
    along.addScaledVector(facing, -along.dot(facing));
    if (along.lengthSq() < 1e-12) {
      continue;
    }
    along.normalize();
    // Along, across and facing make a turn to the left, so that the corners below turn left as well.
    const across = facing.clone().cross(along);
    const us = lamp.map((point) => point.clone().sub(origin).dot(along));
    const vs = lamp.map((point) => point.clone().sub(origin).dot(across));
    const box = [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)];
    const area = (box[2] - box[0]) * (box[3] - box[1]);
    if (!best || area < best.area - 1e-9) {
      best = { along, across, box, area };
    }
  }
  if (!best) {
    // A lamp without area: a point, around which the rim is a square.
    best = {
      along: new Vector3(1, 0, 0),
      across: new Vector3(0, 0, 1),
      box: [0, 0, 0, 0],
      area: 0,
    };
  }
  const { along, across, box } = best;
  const rectangle = ([minU, minV, maxU, maxV]: number[]) =>
    [
      [minU, minV],
      [maxU, minV],
      [maxU, maxV],
      [minU, maxV],
    ].map(([u, v]) => origin.clone().addScaledVector(along, u).addScaledVector(across, v));
  const [minU, minV, maxU, maxV] = box;
  return {
    inner: rectangle(box),
    outer: rectangle([minU - SPREAD, minV - SPREAD, maxU + SPREAD, maxV + SPREAD]),
  };
}

/** The side that a flat lamp shows: the side from which the corners of its first triangle with an area turn left. */
function facingOf(lamp: readonly Vector3[]): Vector3 {
  for (let first = 0; first + 2 < lamp.length; first += 3) {
    const [a, b, c] = [lamp[first], lamp[first + 1], lamp[first + 2]];
    const facing = c.clone().sub(b).cross(a.clone().sub(b));
    if (facing.lengthSq() > 1e-12) {
      return facing.normalize();
    }
  }
  return new Vector3(0, -1, 0);
}
