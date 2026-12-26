import { Box3, Object3D, PerspectiveCamera, Raycaster, Vector2, Vector3 } from 'three';
import { Goal } from '../contract';
import { RigState, standsAtCar } from './rig';

/** What the last picture showed, as far as a pointer can meet it. */
export interface Sights {
  /** The camera as it drew that picture. */
  camera: PerspectiveCamera;
  /** Empty while the canvas is hidden. */
  canvasSize: { width: number; height: number } | null;
  rig: RigState;
  /** The car at which the camera stands. Empty everywhere else. */
  atCar: string | null;
  /** Whether the visitor holds the canvas. */
  held: boolean;
  /** Whether the hall only passes by under a mouse at rest. */
  passes: boolean;
  /** The box around the closed gate. Empty before the hall is there. */
  gate: Box3 | null;
  /** The cars that the page asked for, each with the box of what its bay shows and its light wall, once they are there. */
  cars: readonly { slug: string; box: Box3 | null; wall: Object3D | null }[];
}

/** The cursor over the canvas, in the words of CSS: an open hand, a closed one, a pointing finger, or the arrow. */
type Hand = 'grab' | 'grabbing' | 'pointer' | '';

/**
 * What lies under the pointer: a car, its light wall, or the gate. A click on one of them is reported, and the page
 * decides where to go. The cursor shows what the mouse can do where it is, and the page hears what a click would open.
 */
export class Picker {
  /** Where the mouse is over the canvas, in CSS pixels from its top left corner. Empty when it is elsewhere. */
  private mouse: { x: number; y: number } | null = null;
  /** The cursor that the canvas shows. */
  private hand: Hand = '';
  /** What a click would open there, as the page has heard it last. */
  private goal: Goal | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly sights: () => Sights,
    private readonly clicked: (goal: Goal) => void,
    private readonly pointed: (goal: Goal | null) => void,
  ) {}

  /** Whether a mouse is over the canvas. A finger never is. */
  get hasMouse(): boolean {
    return this.mouse !== null;
  }

  /** The mouse is over this point of the canvas now, or has left it. */
  over(point: { x: number; y: number } | null): void {
    this.mouse = point;
    this.showHand();
  }

  /** A click on a car or its light wall, or on the gate from the street. */
  pick(x: number, y: number): void {
    const goal = goalAt(this.sights(), x, y);
    if (goal) {
      this.clicked(goal);
    }
  }

  /**
   * Shows what the mouse can do where it is. The hand is open where a drag walks along the hall or turns the car, and
   * closed while it does. It points at what a click opens: at a car or its light wall, but not at the car where the
   * camera stands, and from the street at the gate. Everywhere else there is only the arrow. The page hears nothing of
   * what only passes by: it would name one car after another, each for a moment.
   */
  showHand(): void {
    const sights = this.sights();
    const drags = sights.rig === 'hall' || standsAtCar(sights.rig);
    const holds = drags && sights.held;
    const under = this.mouse && !holds ? goalAt(sights, this.mouse.x, this.mouse.y) : null;
    const goal = under?.thing === 'car' && under.slug === sights.atCar ? null : under;
    const hand = holds ? 'grabbing' : goal ? 'pointer' : drags ? 'grab' : '';
    if (hand !== this.hand) {
      this.hand = hand;
      this.canvas.style.cursor = hand;
    }
    const told = sights.passes ? null : goal;
    if (told?.thing !== this.goal?.thing || slugOf(told) !== slugOf(this.goal)) {
      this.goal = told;
      this.pointed(told);
    }
  }
}

const slugOf = (goal: Goal | null) => (goal?.thing === 'car' ? goal.slug : null);

/** What a click at a point of the canvas opens. */
function goalAt(sights: Sights, x: number, y: number): Goal | null {
  const slug = carAt(sights, x, y);
  return slug ? { thing: 'car', slug } : onGate(sights, x, y) ? { thing: 'doors' } : null;
}

/** Whether a point of the canvas shows the closed gate, for a visitor who stands on the street. */
function onGate(sights: Sights, x: number, y: number): boolean {
  const gate = sights.rig === 'entrance' ? sights.gate : null;
  return !!gate && !!rayAt(sights, x, y)?.ray.intersectsBox(gate);
}

/**
 * The car at a point of the canvas, in the hall and while the camera stands at a car. In the hall the light wall with
 * its name belongs to it; from a car the walls of the others are dark. Empty where there is none, and in the
 * configurator and on the way, where a click picks no car.
 */
function carAt(sights: Sights, x: number, y: number): string | null {
  const { rig, cars } = sights;
  const caster = rig === 'hall' || rig === 'at-car' ? rayAt(sights, x, y) : null;
  if (!caster) {
    return null;
  }
  const { ray } = caster;
  let nearest: { slug: string; distance: number } | null = null;
  for (const { slug, box, ...car } of cars) {
    const wall = rig === 'hall' ? car.wall : null;
    const distance = Math.min(
      (box && ray.intersectBox(box, new Vector3())?.distanceTo(ray.origin)) ?? Infinity,
      (wall && caster.intersectObject(wall)[0]?.distance) ?? Infinity,
    );
    if (distance < (nearest?.distance ?? Infinity)) {
      nearest = { slug, distance };
    }
  }
  return nearest?.slug ?? null;
}

/** From the camera through a point of the canvas, as the camera drew the last picture. */
function rayAt({ canvasSize, camera }: Sights, x: number, y: number): Raycaster | null {
  if (!canvasSize) {
    return null;
  }
  const { width, height } = canvasSize;
  const caster = new Raycaster();
  // The point on the canvas, from -1 to 1 across and up.
  caster.setFromCamera(new Vector2((x / width) * 2 - 1, 1 - (y / height) * 2), camera);
  return caster;
}
