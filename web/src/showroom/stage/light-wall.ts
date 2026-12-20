import { Color, Mesh, Object3D, PlaneGeometry, ShaderMaterial } from 'three';
import { WallPattern } from './wall-pattern';

/**
 * What hall.py writes on the point of a light wall, Wall_Bay_01 and the others: its size in metres, and how
 * brightly it glows when it is open, as the hall counts the brightness of its lamps: the radiance of a white
 * wall, in W/(m²·sr). bake.py bakes each wall's light on the hall at radiance 1, and the engine multiplies that
 * by this and by the wall's colour, so the wall lights the hall as brightly as it glows.
 */
export interface WallSpec {
  widthM: number;
  heightM: number;
  brightness: number;
}

/**
 * The light wall of the plan (section 3.3 of PLAN.md), for a point that does not say it. At 0.5 and the hall's
 * exposure of 2, a wall shows its colour on the screen as the seed data names it. A Wall_Light lamp of 65 W over
 * 8.8 × 4.7 m would glow as brightly: 65 / (π · 41.4) = 0.5.
 */
const PLANNED: WallSpec = { widthM: 8.8, heightM: 4.7, brightness: 0.5 };

export function wallSpec(point: Object3D): WallSpec {
  const read = (key: string, planned: number) => {
    const value: unknown = point.userData[key];
    return typeof value === 'number' && value > 0 ? value : planned;
  };
  return {
    widthM: read('width_m', PLANNED.widthM),
    heightM: read('height_m', PLANNED.heightM),
    brightness: read('brightness', PLANNED.brightness),
  };
}

/** How long a wall takes to fade up or down (section 2.3 of PLAN.md). */
const FADE_MS = 1100;

/** Starts slowly and lands softly. */
const ease = (t: number) => t * t * (3 - 2 * t);

const VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * The colours of the wall. Its picture holds the name in red, the stripes in green and the seams in blue. The
 * two other looks of the wall option, white and stripes, follow with its number handler in milestone 7.
 */
const FRAGMENT = /* glsl */ `
  uniform sampler2D pattern;
  uniform vec3 color;
  uniform float open;
  uniform float brightness;
  varying vec2 vUv;

  void main() {
    vec3 shapes = texture2D(pattern, vUv).rgb;
    // The panels glow in the colour of the paint, and the seams between them less.
    vec3 glow = color * mix(1.0, 0.45, shapes.b);
    // White letters on a dark colour, letters of a deep shade of the colour on a light one, such as yellow.
    float light = dot(color, vec3(0.2126, 0.7152, 0.0722));
    vec3 ink = mix(vec3(1.0), color * 0.15, smoothstep(0.35, 0.45, light));
    glow = mix(glow, ink, shapes.r);
    // A wall that is off is a dark panel, not a hole in the hall. The last pass of the picture turns this light
    // into the colours of the screen, so the shader ends here (appendix B of PLAN.md).
    gl_FragColor = vec4(vec3(0.008) + glow * (open * brightness), 1.0);
  }
`;

/**
 * A light wall (section 2.4 of PLAN.md): a plane just in front of the brick behind a car, with the car's name.
 * The canvas draws its shapes once; the colour and the brightness are numbers in its shader, so a new paint or a
 * fade sends no picture to the graphics card. Put its mesh on the point Wall_Bay_NN of the hall: it stands on
 * the floor there and faces the hall.
 */
export class LightWall {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  /** The colour of the paint's light wall. The shader reads it, so an effect only changes this colour. */
  readonly color = new Color(1, 1, 1);
  private pattern: WallPattern;
  private readonly brightness: number;
  /** How far the fade has come, from 0 to 1, before easing. */
  private shown = 0;
  private target = 0;

  constructor(spec: WallSpec, pattern: WallPattern) {
    this.pattern = pattern;
    this.brightness = spec.brightness;
    // Its foot lies on the point, and a plane faces its own +Z: there the hall's file turns the point to the hall.
    const shape = new PlaneGeometry(spec.widthM, spec.heightM).translate(0, spec.heightM / 2, 0);
    const material = new ShaderMaterial({
      name: 'Light_Wall',
      uniforms: {
        pattern: { value: pattern.texture },
        color: { value: this.color },
        open: { value: 0 },
        brightness: { value: spec.brightness },
      },
      vertexShader: VERTEX,
      fragmentShader: FRAGMENT,
    });
    this.mesh = new Mesh(shape, material);
    this.mesh.name = 'Light_Wall';
  }

  /** How bright the wall glows: 0 is off, 1 is full. */
  get open(): number {
    return ease(this.shown);
  }

  get moving(): boolean {
    return this.shown !== this.target;
  }

  /**
   * How bright it glows now, as the radiance of the white wall whose light bake.py baked: its brightness times how
   * far it has faded up. Its light on the hall follows this.
   */
  get radiance(): number {
    return this.brightness * this.open;
  }

  /** How its name came out: the share of the width that it takes, and the typeface that drew it. */
  get drawn(): Omit<WallPattern, 'texture'> {
    return { nameShare: this.pattern.nameShare, typeface: this.pattern.typeface };
  }

  /** Fades up to full brightness or down to off, from where the wall is now. */
  fade(to: 'up' | 'down'): void {
    this.target = to === 'up' ? 1 : 0;
  }

  advance(elapsedMs: number): void {
    if (!this.moving) {
      return;
    }
    const step = elapsedMs / FADE_MS;
    this.shown =
      this.target > this.shown
        ? Math.min(this.target, this.shown + step)
        : Math.max(this.target, this.shown - step);
    this.mesh.material.uniforms['open'].value = this.open;
  }

  /** Shows a new picture, for a new name. The old picture is freed. */
  usePattern(pattern: WallPattern): void {
    this.pattern.texture.dispose();
    this.pattern = pattern;
    this.mesh.material.uniforms['pattern'].value = pattern.texture;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.pattern.texture.dispose();
  }
}
