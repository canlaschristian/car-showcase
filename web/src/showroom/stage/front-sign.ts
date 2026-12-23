import { CanvasTexture, Mesh, Object3D, PlaneGeometry, ShaderMaterial, Texture } from 'three';
import { WIDE_TYPEFACE } from './wall-pattern';

/** What the sign over the gate says: the name of the showroom. */
export const SIGN_TEXT = 'LONGHALL';

/** The space for the letters, in metres, as hall.py writes it on the point of the sign, Sign_Front. */
export interface SignSpec {
  widthM: number;
  heightM: number;
}

/** The sign of the plan (section 3.3 of PLAN.md), for a point that does not say it. */
const PLANNED: SignSpec = { widthM: 7, heightM: 1 };

export function signSpec(point: Object3D): SignSpec {
  const read = (key: string, planned: number) => {
    const value: unknown = point.userData[key];
    return typeof value === 'number' && value > 0 ? value : planned;
  };
  return {
    widthM: read('width_m', PLANNED.widthM),
    heightM: read('height_m', PLANNED.heightM),
  };
}

/** The picture of the sign. Red holds its letters, green the light that they throw on the brick. */
export interface SignPattern {
  texture: Texture;
  /** The typeface that the letters were drawn in: the wide Mona Sans, or "substitute" when it did not come. */
  typeface: string;
}

/** Draws the picture of the sign, with HALO_M around the space for its letters. */
export type DrawSign = (text: string, spec: SignSpec) => Promise<SignPattern>;

/** So far around its letters the sign throws light on the brick, in metres. */
export const HALO_M = 0.9;
/** The letters stand so far before the brick, in metres. */
const BEFORE_THE_BRICK_M = 0.08;

const PIXELS_PER_M = 128;
const WEIGHT = 800;
/** The space between two letters, as a share of the size of the type: letters that glow need more air. */
const TRACKING = 0.07;
/** The light on the brick, near the letters and farther away: how far it is blurred, in metres, and how strong it is. */
const HALO = [
  { blurM: 0.3, strength: 0.75 },
  { blurM: 0.9, strength: 0.6 },
];

/**
 * The size of type, in pixels, at which the letters fill the space of the sign: its whole width, unless they would then
 * be higher than the space.
 *
 * @param measured The letters at a size of 100 pixels: how wide they are together, with the space between them, and how
 *   high.
 */
export function fitSign(
  measured: { width: number; height: number },
  space: { width: number; height: number },
): number {
  return 100 * Math.min(space.width / measured.width, space.height / measured.height);
}

/** Draws the sign in the browser. The typeface comes first, as for the names on the light walls. */
export const drawFrontSign: DrawSign = async (text, { widthM, heightM }) => {
  const font = (sizePx: number) => `${WEIGHT} ${sizePx}px "${WIDE_TYPEFACE}", sans-serif`;
  const faces = await document.fonts.load(font(100), text).catch(() => []);

  const canvas = document.createElement('canvas');
  canvas.width = Math.round((widthM + 2 * HALO_M) * PIXELS_PER_M);
  canvas.height = Math.round((heightM + 2 * HALO_M) * PIXELS_PER_M);
  const pen = canvas.getContext('2d');
  if (!pen) {
    throw new Error('This browser cannot draw on a canvas.');
  }
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, canvas.width, canvas.height);

  // Letter by letter, because Safari cannot space the letters of a canvas.
  const letters = [...text];
  const widthAt = (sizePx: number) =>
    letters.reduce((sum, letter) => sum + pen.measureText(letter).width, 0) +
    (letters.length - 1) * TRACKING * sizePx;
  pen.font = font(100);
  const size = fitSign(
    { width: widthAt(100), height: pen.measureText(text).actualBoundingBoxAscent },
    { width: widthM * PIXELS_PER_M, height: heightM * PIXELS_PER_M },
  );
  pen.font = font(size);
  const from = (canvas.width - widthAt(size)) / 2;
  const baseline = (canvas.height + pen.measureText(text).actualBoundingBoxAscent) / 2;
  const write = (shift: number) => {
    let x = from + shift;
    for (const letter of letters) {
      pen.fillText(letter, x, baseline);
      x += pen.measureText(letter).width + TRACKING * size;
    }
  };

  // Each shape adds its own channel, so that the light goes on under the letters.
  pen.globalCompositeOperation = 'lighter';
  // The light is the shadow of letters that stand beside the picture. Safari cannot blur in any other way.
  for (const { blurM, strength } of HALO) {
    pen.shadowColor = `rgb(0 255 0 / ${strength})`;
    pen.shadowBlur = blurM * PIXELS_PER_M;
    pen.shadowOffsetX = canvas.width * 2;
    pen.fillStyle = '#0f0';
    write(-canvas.width * 2);
  }
  pen.shadowColor = 'transparent';
  pen.fillStyle = '#f00';
  write(0);

  return {
    texture: new CanvasTexture(canvas),
    typeface: faces.length > 0 ? WIDE_TYPEFACE : 'substitute',
  };
};

const VERTEX = /* glsl */ `
  varying vec2 vUv;

  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

/**
 * The colours of the sign, as the brightness of what glows in the hall: the camera opens up 8 times on the street, so
 * that the letters are a warm white there. They hide the brick behind them, and their light is added to it.
 */
const FRAGMENT = /* glsl */ `
  uniform sampler2D pattern;
  varying vec2 vUv;

  const vec3 LETTERS = vec3(0.19, 0.165, 0.13);
  const vec3 LIGHT = vec3(0.075, 0.044, 0.02);

  void main() {
    vec2 shapes = texture2D(pattern, vUv).rg;
    float light = shapes.g * shapes.g * (1.0 - shapes.r);
    // What it adds to the picture, and how much of the brick the letters hide (premultiplied alpha).
    gl_FragColor = vec4(LETTERS * shapes.r + LIGHT * light, shapes.r);
  }
`;

/**
 * The sign over the gate, with letters that glow and light the brick around them. Put its mesh on the point Sign_Front
 * of the hall, which is the middle of the sign and faces the street.
 */
export class FrontSign {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;

  constructor(
    { widthM, heightM }: SignSpec,
    private readonly pattern: SignPattern,
  ) {
    const shape = new PlaneGeometry(widthM + 2 * HALO_M, heightM + 2 * HALO_M);
    shape.translate(0, 0, BEFORE_THE_BRICK_M);
    this.mesh = new Mesh(
      shape,
      new ShaderMaterial({
        name: 'Front_Sign',
        uniforms: { pattern: { value: pattern.texture } },
        vertexShader: VERTEX,
        fragmentShader: FRAGMENT,
        transparent: true,
        premultipliedAlpha: true,
        depthWrite: false,
      }),
    );
    this.mesh.name = 'Front_Sign';
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.pattern.texture.dispose();
  }
}
