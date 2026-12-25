import { CanvasTexture, Texture } from 'three';

/** The picture of a light wall: only its shapes. A small shader gives them their colours (docs/engine.md). */
export interface WallPattern {
  /** Red holds the name, green the stripes, blue the seams between the panels. */
  texture: Texture;
  /** How much of the wall's width the name takes. */
  nameShare: number;
  /** How much of the wall's height its letters take. */
  nameHeightShare: number;
  /** The typeface that the name was drawn in: the wide Mona Sans, or "substitute" when it did not come. */
  typeface: string;
}

/** Draws the picture of a light wall of this size, in metres, with the name of its car. */
export type DrawWall = (
  name: string,
  size: { widthM: number; heightM: number },
) => Promise<WallPattern>;

/**
 * The wide cut of Mona Sans, a family of its own in styles.css. Safari has not released the canvas setting for
 * wide type, so the canvas asks for the family that is wide by itself.
 */
export const WIDE_TYPEFACE = 'Mona Sans Wide';
/** Heavy, as the names in the hall are. */
const WEIGHT = 800;

/** The largest type for a name, as a share of the wall's height. Short names such as "M3" stop here. */
const TALLEST = 0.3;
/** The share of the wall's width that a name may take at most (docs/engine.md). */
const WIDEST = 0.8;
/** Where the middle of the name lies, as a share of the height from the top: above a car's roof. */
export const NAME_MIDDLE = 0.3;

/** How many pixels a wall has across. A name of 16 letters still gets letters about 60 pixels wide. */
const PIXELS_WIDE = 1024;
/** The panels of a wall, in metres, and the seams between them. */
const PANEL_M = { width: 1.1, height: 2.35 };
const SEAM_M = 0.015;
/** The stripes of a striped wall: bands across it at an angle, in metres. */
const STRIPE_M = { width: 0.32, every: 0.95 };
const STRIPE_SLOPE = Math.tan((35 * Math.PI) / 180);
/** How much of the wall its stripes cover: about a third. */
export const STRIPE_SHARE = STRIPE_M.width / STRIPE_M.every;

/**
 * The size of type, in pixels, at which a name fits its wall: as large as TALLEST allows, and smaller where the
 * name would take more than WIDEST of the width. Type does not grow exactly in step with its size, so the name
 * is measured again at the size found.
 *
 * @param widthAt How wide the name is at a size of type, in pixels.
 * @param wall The size of the wall's picture, in pixels.
 */
export function fitName(
  widthAt: (sizePx: number) => number,
  wall: { width: number; height: number },
): number {
  const room = wall.width * WIDEST;
  const tallest = wall.height * TALLEST;
  const width = widthAt(tallest);
  let size = width > room ? (tallest * room) / width : tallest;
  for (let tries = 0; tries < 20 && widthAt(size) > room; tries++) {
    size *= 0.99;
  }
  return size;
}

/**
 * The pen for a flat picture that the engine draws itself. The processor draws it: on the graphics card a browser first
 * makes a program for each new kind of shape, and no frame comes in that time (docs/performance.md#tours).
 */
export function penFor(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const pen = canvas.getContext('2d', { willReadFrequently: true });
  if (!pen) {
    throw new Error('This browser cannot draw on a canvas.');
  }
  return pen;
}

/**
 * Draws a light wall in the browser: the seams, the stripes and the name, each in a colour channel of its own.
 * The typeface comes first, or the canvas would draw the name in another one, and nothing would draw it again.
 */
export const drawWallPattern: DrawWall = async (name, { widthM, heightM }) => {
  // Without its typeface the name is still drawn, in a plain one, and the state says so.
  const font = (sizePx: number) => `${WEIGHT} ${sizePx}px "${WIDE_TYPEFACE}", sans-serif`;
  const faces = await document.fonts.load(font(100), name).catch(() => []);

  const canvas = document.createElement('canvas');
  canvas.width = PIXELS_WIDE;
  canvas.height = Math.round((PIXELS_WIDE * heightM) / widthM);
  const pen = penFor(canvas);
  const perM = canvas.width / widthM;
  pen.fillStyle = '#000';
  pen.fillRect(0, 0, canvas.width, canvas.height);
  // Each shape adds its own channel, so that shapes that cross keep both.
  pen.globalCompositeOperation = 'lighter';

  pen.fillStyle = '#00f';
  const seam = SEAM_M * perM;
  for (let x = PANEL_M.width; x < widthM - 0.01; x += PANEL_M.width) {
    pen.fillRect(x * perM - seam / 2, 0, seam, canvas.height);
  }
  for (let y = PANEL_M.height; y < heightM - 0.01; y += PANEL_M.height) {
    pen.fillRect(0, canvas.height - y * perM - seam / 2, canvas.width, seam);
  }

  pen.fillStyle = '#0f0';
  const rise = canvas.height * STRIPE_SLOPE;
  for (let x = -rise; x < canvas.width; x += STRIPE_M.every * perM) {
    const wide = STRIPE_M.width * perM;
    pen.beginPath();
    pen.moveTo(x, canvas.height);
    pen.lineTo(x + wide, canvas.height);
    pen.lineTo(x + wide + rise, 0);
    pen.lineTo(x + rise, 0);
    pen.fill();
  }

  pen.fillStyle = '#f00';
  pen.textAlign = 'center';
  pen.textBaseline = 'alphabetic';
  const inked = (sizePx: number) => {
    pen.font = font(sizePx);
    const box = pen.measureText(name);
    return box.actualBoundingBoxLeft + box.actualBoundingBoxRight;
  };
  const size = fitName(inked, canvas);
  pen.font = font(size);
  const box = pen.measureText(name);
  // The middle of the letters, not of the line: capitals have no descenders.
  const middle = canvas.height * NAME_MIDDLE;
  pen.fillText(
    name,
    canvas.width / 2,
    middle + (box.actualBoundingBoxAscent - box.actualBoundingBoxDescent) / 2,
  );

  const texture = new CanvasTexture(canvas);
  texture.anisotropy = 4;
  return {
    texture,
    nameShare: inked(size) / canvas.width,
    nameHeightShare: (box.actualBoundingBoxAscent + box.actualBoundingBoxDescent) / canvas.height,
    typeface: faces.length > 0 ? WIDE_TYPEFACE : 'substitute',
  };
};
