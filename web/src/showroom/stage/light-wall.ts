import { Color, Mesh, Object3D, PlaneGeometry, ShaderMaterial, Texture, Vector3 } from 'three';
import type { Motion } from '../effects/glides';
import { AS_DRAWN, NamedWall, NamePlace } from './name-place';
import { NAME_MIDDLE, STRIPE_SHARE, WallPattern } from './wall-pattern';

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

/** How quickly the name glides to a new place: fast at first, and softly at the end, within a move to another view. */
const NAME_GLIDE_MS = 160;
/** Nearer than this to its place, in scale and in metres, the name stands there. */
const NAME_NEAR = 0.001;

const samePlace = (one: NamePlace, other: NamePlace) =>
  one.scale === other.scale && one.offsetM === other.offsetM;

/**
 * The looks of the option "Light wall" (section 2.6 of PLAN.md), by the number of its effect: 0 the colour of the
 * paint, 1 white, 2 stripes. Each is a share of what the shader shows, and the shares always add up to one.
 */
const LOOKS: readonly Vector3[] = [
  new Vector3(1, 0, 0),
  new Vector3(0, 1, 0),
  new Vector3(0, 0, 1),
];
const PAINT = 0;
/** The white wall: as white as the wall of Night black, a little below full white. */
const WHITE = new Color('#F2F2F2');
/** How much of the colour the dark bands of the striped wall keep. */
const BAND = 0.3;
/** How much of its colour the striped wall throws on the hall: a third of it lies in the bands. */
const STRIPED_LIGHT = 1 - STRIPE_SHARE * (1 - BAND);

/**
 * The wall that has stepped back behind its car (car-light.ts): a pool of light low behind the car, and little light far
 * from it, so that the outline of the car stands before the brightest place. The numbers were chosen by eye, on five
 * cars in four paints.
 */
const POOL = {
  /** Where its middle is, as a share of the wall's height from the floor. */
  height: 0.16,
  /** How much of the wall's light is left in it, and what of that lies in the middle and far away. */
  light: 0.6,
  middle: 3.6,
  far: 0.1,
  /** From here to there the light falls off, in heights of the wall. */
  from: 0.05,
  to: 0.7,
  /** How far the letters on the colour of the paint go towards white: as a sign that glows in this colour. */
  letters: 0.35,
};

/**
 * One change of look: its share glides from 0 to 1, and the looks follow from what the wall showed to the new one,
 * so that their shares add up to one all the way. A newer change stops this one where it is and goes on from there.
 */
class LookChange {
  /** False once a newer change has taken over: then this one writes nothing more. */
  active = true;
  private now = 0;

  constructor(
    private readonly looks: Vector3,
    private readonly from: Vector3,
    readonly to: number,
  ) {}

  get share(): number {
    return this.now;
  }

  set share(share: number) {
    this.now = share;
    if (this.active) {
      this.looks.lerpVectors(this.from, LOOKS[this.to], share);
    }
  }
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * The colours of the wall. Its picture holds the name in red, the stripes in green and the seams in blue. Its three
 * looks are mixed by their shares, so that one glides into the other.
 */
const FRAGMENT = /* glsl */ `
  uniform sampler2D pattern;
  uniform vec3 color;
  uniform vec3 looks;
  uniform float open;
  uniform float brightness;
  uniform float behind;
  uniform float ratio;
  uniform float nameScale;
  uniform float nameShift;
  varying vec2 vUv;

  // The middle of the name, where the canvas drew it.
  const vec2 DRAWN_AT = vec2(0.5, ${(1 - NAME_MIDDLE).toFixed(3)});
  const vec3 WHITE = vec3(${WHITE.r.toFixed(4)});

  void main() {
    vec3 shapes = texture2D(pattern, vUv).rgb;
    // The name shrinks around its middle and moves along the wall here, so its picture is drawn only once.
    float name = texture2D(pattern, DRAWN_AT + (vUv - DRAWN_AT - vec2(nameShift, 0.0)) / nameScale).r;
    // The panels glow, and the seams between them less.
    float seams = mix(1.0, 0.45, shapes.b);
    // A light colour, such as yellow, gets letters of a deep shade of itself.
    float light = smoothstep(0.35, 0.45, dot(color, vec3(0.2126, 0.7152, 0.0722)));
    // On the colour of the paint, plain or striped, the letters are white, or of the deep shade.
    vec3 inkOnColor = mix(vec3(1.0), color * 0.15, light);
    vec3 plain = mix(color * seams, inkOnColor, name);
    vec3 striped = mix(color * mix(1.0, ${BAND.toFixed(2)}, shapes.g) * seams, inkOnColor, name);
    // On white, the letters take the colour of the paint, or its deep shade.
    vec3 white = mix(WHITE * seams, mix(color, color * 0.15, light), name);
    vec3 glow = plain * looks.x + white * looks.y + striped * looks.z;
    // Behind its car, the light lies in a pool under the name.
    float away = length((vUv - vec2(0.5 + nameShift, ${POOL.height.toFixed(2)})) * vec2(ratio, 1.0));
    float pool = ${POOL.light.toFixed(2)} * mix(
      ${POOL.middle.toFixed(2)}, ${POOL.far.toFixed(2)},
      smoothstep(${POOL.from.toFixed(2)}, ${POOL.to.toFixed(2)}, away)
    );
    // The letters on the colour of the paint glow in it, and stay as bright on the screen as in the hall, although the
    // camera closes down by a stop.
    vec3 sign = mix(color, vec3(1.0), ${POOL.letters.toFixed(2)}) * exp2(behind);
    vec3 pooled = mix(color * seams * pool, sign, name) * looks.x
      + (white * looks.y + striped * looks.z) * pool;
    // A wall that is off is a dark panel, not a hole in the hall. The last pass of the picture turns this light
    // into the colours of the screen, so the shader ends here (appendix B of PLAN.md).
    vec3 off = vec3(mix(0.008, 0.006, behind));
    gl_FragColor = vec4(off + mix(glow, pooled, behind) * (open * brightness), 1.0);
  }
`;

/** A wall without a picture, with which the shader of all of them can be made before the first one comes. */
export const sampleWall = (): LightWall =>
  new LightWall(PLANNED, {
    texture: new Texture(),
    nameShare: 1,
    nameHeightShare: 1,
    typeface: 'none',
  });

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
  /** The shares of its three looks that the shader shows. */
  private readonly looks = LOOKS[PAINT].clone();
  private change?: LookChange;
  private lookTo = PAINT;
  /** The colour of the light that it throws on the hall, made again when it is asked for. */
  private readonly lightNow = new Color();
  private pattern: WallPattern;
  private readonly brightness: number;
  private readonly size: { widthM: number; heightM: number };
  /** How far the fade has come, from 0 to 1, before easing. */
  private shown = 0;
  private target = 0;
  /** How long it still waits before it fades, in ms. */
  private waitMs = 0;
  /** Where the name stands now, and where it glides. */
  private nameShown: NamePlace = AS_DRAWN;
  private nameTarget: NamePlace = AS_DRAWN;

  constructor(spec: WallSpec, pattern: WallPattern) {
    this.pattern = pattern;
    this.brightness = spec.brightness;
    this.size = { widthM: spec.widthM, heightM: spec.heightM };
    // Its foot lies on the point, and a plane faces its own +Z: there the hall's file turns the point to the hall.
    const shape = new PlaneGeometry(spec.widthM, spec.heightM).translate(0, spec.heightM / 2, 0);
    const material = new ShaderMaterial({
      name: 'Light_Wall',
      uniforms: {
        pattern: { value: pattern.texture },
        color: { value: this.color },
        looks: { value: this.looks },
        open: { value: 0 },
        brightness: { value: spec.brightness },
        behind: { value: 0 },
        ratio: { value: spec.widthM / spec.heightM },
        nameScale: { value: 1 },
        nameShift: { value: 0 },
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
    return this.shown !== this.target || !samePlace(this.nameShown, this.nameTarget);
  }

  /** Where its name stands now, and how large it is. */
  get name(): NamePlace {
    return this.nameShown;
  }

  /** How far it has stepped back behind its car (car-light.ts): 0 as it stands in the hall, 1 at the car. */
  get behind(): number {
    return this.mesh.material.uniforms['behind'].value as number;
  }

  set behind(share: number) {
    this.mesh.material.uniforms['behind'].value = share;
  }

  /**
   * How bright it glows now, as the radiance of the white wall whose light bake.py baked: its brightness times how
   * far it has faded up, and less of it behind its car. Its light on the hall follows this.
   */
  get radiance(): number {
    return this.brightness * this.open * (1 - this.behind * (1 - POOL.light));
  }

  /** The shares of its three looks that it shows now: the colour of the paint, white, stripes. */
  get shares(): readonly number[] {
    return this.looks.toArray();
  }

  /** The look that it shows, or glides to: 0 the colour of the paint, 1 white, 2 stripes. */
  get mode(): number {
    return this.lookTo;
  }

  /**
   * The colour of the light that it throws on the hall, as the mean of its look: the paint's colour, white, or the
   * paint's colour less its dark bands. bake.py baked the light of a white wall, which this colours.
   */
  get light(): Color {
    const { x: plain, y: white, z: striped } = this.looks;
    const colour = plain + striped * STRIPED_LIGHT;
    const { r, g, b } = this.color;
    return this.lightNow.setRGB(
      r * colour + WHITE.r * white,
      g * colour + WHITE.g * white,
      b * colour + WHITE.b * white,
    );
  }

  /**
   * Takes another look: at once, or gliding from the one that it shows. A number that names no look gives the
   * colour of the paint.
   */
  look(mode: number, motion: Motion): void {
    const to = Number.isInteger(mode) && mode >= 0 && mode < LOOKS.length ? mode : PAINT;
    if (to === this.lookTo) {
      return;
    }
    this.lookTo = to;
    if (this.change) {
      this.change.active = false;
    }
    this.change = new LookChange(this.looks, this.looks.clone(), to);
    motion.number(this.change, 'share', 1);
  }

  /** How its name came out: the share of the width that it takes, and the typeface that drew it. */
  get drawn(): Pick<WallPattern, 'nameShare' | 'typeface'> {
    return { nameShare: this.pattern.nameShare, typeface: this.pattern.typeface };
  }

  /**
   * Fades up to full brightness or down to off, from where the wall is now.
   *
   * @param afterMs So long the wall waits first. A later call counts instead of this one, also while it waits.
   */
  fade(to: 'up' | 'down', afterMs = 0): void {
    this.target = to === 'up' ? 1 : 0;
    this.waitMs = afterMs;
  }

  /**
   * Gives the name another size and place: at once, or gliding there. A dark wall takes it at once, where nobody
   * sees it glide.
   */
  placeName(place: NamePlace, how: 'glide' | 'at once'): void {
    this.nameTarget = place;
    if (how === 'at once' || this.open === 0) {
      this.showName(place);
    }
  }

  /**
   * Shows the name as it was drawn, in the middle of the wall, until the function that this returns puts it back: a
   * picture of light shows the wall as it stands in the hall, whatever part of it the camera sees.
   */
  nameAsDrawn(): () => void {
    const shown = this.nameShown;
    this.showName(AS_DRAWN);
    return () => this.showName(shown);
  }

  /** Where the wall stands and how its name was drawn, for placing the name in a picture. */
  named(): NamedWall {
    this.mesh.updateWorldMatrix(true, false);
    return {
      matrixWorld: this.mesh.matrixWorld,
      ...this.size,
      name: { widthShare: this.pattern.nameShare, heightShare: this.pattern.nameHeightShare },
    };
  }

  advance(elapsedMs: number): void {
    const step = Math.max(0, elapsedMs - this.waitMs) / FADE_MS;
    this.waitMs = Math.max(0, this.waitMs - elapsedMs);
    if (this.shown !== this.target) {
      this.shown =
        this.target > this.shown
          ? Math.min(this.target, this.shown + step)
          : Math.max(this.target, this.shown - step);
      this.mesh.material.uniforms['open'].value = this.open;
    }
    if (!samePlace(this.nameShown, this.nameTarget)) {
      const share = 1 - Math.exp(-elapsedMs / NAME_GLIDE_MS);
      const next = {
        scale: this.nameShown.scale + (this.nameTarget.scale - this.nameShown.scale) * share,
        offsetM:
          this.nameShown.offsetM + (this.nameTarget.offsetM - this.nameShown.offsetM) * share,
      };
      const near =
        Math.abs(this.nameTarget.scale - next.scale) < NAME_NEAR &&
        Math.abs(this.nameTarget.offsetM - next.offsetM) < NAME_NEAR;
      this.showName(near ? this.nameTarget : next);
    }
  }

  private showName(place: NamePlace): void {
    this.nameShown = place;
    const { uniforms } = this.mesh.material;
    uniforms['nameScale'].value = place.scale;
    uniforms['nameShift'].value = place.offsetM / this.size.widthM;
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
