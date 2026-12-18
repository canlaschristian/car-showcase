import { AdditiveBlending, BufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';
import { LightBank } from './lights';

/** How far the glow reaches beyond a lamp, in metres, before the corner directions shorten it. */
const SPREAD = 0.25;
/** How bright the glow is at the lamp. Above about 1 it would look like a second lamp. */
const STRENGTH = 0.6;

/**
 * A glow around the lamps that costs almost nothing, for a quality level without bloom (section 2.4 of
 * PLAN.md: "the strips get a painted glow"). Bloom would make the glow from the finished picture.
 *
 * The lamps are drawn a second time, widened across the hall along the direction of each corner, but never
 * along the hall, where the glow would only reach into the rib. A strip lies on the inner edge of its rib, so
 * the glow spreads from the strip towards the middle of the hall and fades to nothing at its edge. Its light
 * is added to the picture, so it darkens nothing. The shape is the lamps' own, so each lamp's brightness
 * comes along, and the glow costs no memory.
 *
 * @param along The direction of the hall, in the space of the lamps' shape.
 */
export function paintedGlow(
  lamps: LightBank,
  along: Vector3,
): Mesh<BufferGeometry, ShaderMaterial> {
  const material = new ShaderMaterial({
    name: `${lamps.mesh.name}_Glow`,
    uniforms: {
      along: { value: along.clone().normalize() },
      spread: { value: SPREAD },
      strength: { value: STRENGTH },
    },
    vertexColors: true,
    vertexShader: /* glsl */ `
      uniform vec3 along;
      uniform float spread;
      varying float vReach;
      varying float vLevel;

      void main() {
        vLevel = color.r;
        // The part of the corner's direction that lies across the hall. A corner on the side of a strip that
        // faces the doors has none, and stays where it is. A corner on its inner edge moves inwards.
        vec3 across = normal - dot(normal, along) * along;
        vReach = length(across);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position + across * spread, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float strength;
      varying float vReach;
      varying float vLevel;

      void main() {
        // 1 at the strip, 0 at the edge of the glow. The edge of a strip has about .71: the middle of two sides.
        float fade = 1. - clamp(vReach / .71, 0., 1.);
        gl_FragColor = vec4(vec3(strength * vLevel * fade * fade), 1.);
      }
    `,
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
  });
  const glow = new Mesh(lamps.mesh.geometry, material);
  glow.name = material.name;
  glow.visible = false;
  return glow;
}
