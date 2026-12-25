import { PerspectiveCamera, Vector3 } from 'three';
import { CameraDirector } from './camera/camera-director';
import { freeInPicture, Screen } from './camera/lens';
import { RigState } from './camera/rig';
import { CarModel } from './cars/car-model';
import { CoveredArea, Destination, OptionEffect, Quality } from './contract';
import { Problems } from './problems';
import { CardKeeper } from './render/card-keeper';
import { Chores } from './render/chores';
import { Bays, StandingWall } from './stage/bay';
import { Garage } from './stage/garage';
import { LightWall } from './stage/light-wall';
import { NAME_MIDDLE } from './stage/wall-pattern';

/** What the engine tells the browser tests about itself (section 2.10 of PLAN.md). */
export interface ShowroomState {
  /** Where the visitor is, or is going. Empty before the first move. */
  place: Destination | null;
  arrived: boolean;
  hallPosition: number;
  /** The state of the camera rig (section 2.4 of PLAN.md). */
  rig: RigState;
  /** Where the camera stands, in metres. Empty until the hall is there. */
  eye: number[] | null;
  /** How far the glass gate is open, from 0 to 1. Empty until the hall is there. */
  gate: number | null;
  /** The lens in degrees of the free part of the picture. */
  lens: number;
  /** How far the camera opens up where it stands: 8 on the street, 2 in the hall, 1 at a car. */
  exposure: number;
  /**
   * The part of the canvas that the camera keeps free of the car, in pixels from its edges: what the bar and the panels
   * of the page cover, at most 60% of its width and three quarters of its height.
   */
  covered: CoveredArea;
  quality: Quality;
  /** Frames drawn since the start. In a hall that stands still the number stays. */
  frames: number;
  memory: { geometries: number; textures: number };
  /**
   * The model files in the picture, sorted, for example "porsche-911-turbo-1975/v2/hero.glb", with the rims of
   * other cars that a car wears, such as "rims/mesh/v1/rim.glb".
   */
  models: string[];
  /**
   * How much is still on its way: detailed models, and work that is done a piece at a time. 0 once the hall has all
   * that it needs where the visitor is.
   */
  waiting: number;
  /**
   * The colours that the options of each car give its materials, in the model that its bay shows: by the car's slug,
   * then by the name of the material, such as "Body_Paint", as a screen shows them. A colour that glides changes from
   * frame to frame (section 2.10 of PLAN.md).
   */
  colors: Record<string, Record<string, string>>;
  /**
   * The light wall behind each car: its bay, its name, the share of the width that the name takes, the typeface
   * that drew it ("substitute" when it did not come), how brightly it glows from 0 to 1, how far it has stepped back
   * behind its car, from 0 as in the hall to 1 as at the car, and its colour. Then where
   * its name stands: its size, 1 as it was drawn, and how far it moved from the middle of the wall, in metres. And
   * how much of the name the last picture showed in the part that no panel covers, from 0 to 1: empty before the
   * first picture.
   */
  walls: {
    bay: string;
    text: string;
    nameShare: number;
    typeface: string;
    open: number;
    behind: number;
    color: string;
    name: { scale: number; offsetM: number };
    nameSeen: number | null;
  }[];
  problems: string[];
}

/** The parts of the engine that know its state. */
export interface Probed {
  bays: Bays;
  camera: CameraDirector;
  /** The camera as it drew the last picture. */
  eye: PerspectiveCamera;
  card: CardKeeper;
  garage: Garage;
  chores: Chores;
  problems: Problems;
}

declare global {
  interface Window {
    __showroom?: ShowroomState;
  }
}

/**
 * Shows the state as window.__showroom. The 3D part is tested through this state and not through pictures,
 * because machines without a graphics card draw slowly and a little differently. Every build has it, because
 * the build that the browser tests use is the one that goes online. It hands out copies, so nothing can change
 * the engine through it.
 *
 * @returns A function that takes it away again.
 */
export function exposeState(read: () => ShowroomState): () => void {
  Object.defineProperty(window, '__showroom', {
    configurable: true,
    get: () => structuredClone(read()),
  });
  return () => {
    delete window.__showroom;
  };
}

/**
 * Reads the state from the parts of the engine.
 *
 * @param hallFile The file of the hall that the engine loads.
 * @param last The exposure of the last picture, and how many were drawn.
 */
export function stateOf(
  { bays, camera, eye, card, garage, chores, problems }: Probed,
  hallFile: string,
  last: { exposure: number; frames: number },
): ShowroomState {
  const { hall } = bays;
  const { canvasSize, coveredNow, screen } = camera.framing;
  const picture = camera.standsAt && canvasSize ? { camera: eye, screen } : null;
  return {
    place: camera.place,
    arrived: camera.arrived,
    hallPosition: camera.hallPosition,
    rig: camera.rig,
    eye: camera.standsAt?.toArray().map((value) => rounded(value, 3)) ?? null,
    gate: hall ? rounded(hall.gate.open, 2) : null,
    lens: rounded(camera.lensDeg, 1),
    exposure: rounded(last.exposure, 3),
    covered: coveredNow,
    quality: card.level,
    frames: last.frames,
    memory: card.painter.memory(),
    models: [
      ...(hall ? [hallFile] : []),
      ...bays.parked.flatMap(({ shown }) => shown?.files ?? []),
    ].sort(),
    waiting: garage.coming + chores.waiting,
    colors: Object.fromEntries(
      bays.cars.flatMap((car) => {
        const { shown } = bays.named(car.anchor);
        return shown ? [[car.slug, colorsOf(shown, bays.effectsOf(car))]] : [];
      }),
    ),
    // By their bay: the walls go up in the order in which their names are drawn.
    walls: bays.walls
      .map((standing) => wallOf(standing, picture))
      .sort((one, other) => one.bay.localeCompare(other.bay)),
    problems: problems.list,
  };
}

/** A number with so many digits behind the point. */
function rounded(value: number, digits: number): number {
  const unit = 10 ** digits;
  return Math.round(value * unit) / unit;
}

/** The colours that the options of a car give the materials of the model that its bay shows. */
function colorsOf(model: CarModel, effects: readonly OptionEffect[]): Record<string, string> {
  const named: Record<string, string> = {};
  for (const { targetKind, targetName, action } of effects) {
    const color =
      targetKind === 'material' && action === 'color' ? model.colorOf(targetName) : null;
    if (color) {
      named[targetName] = color;
    }
  }
  return named;
}

/**
 * What a light wall shows.
 *
 * @param picture The last picture: its camera, and the canvas with what covers it. Empty before the first.
 */
function wallOf(
  { anchor, wall, text }: StandingWall,
  picture: { camera: PerspectiveCamera; screen: Screen } | null,
): ShowroomState['walls'][number] {
  return {
    bay: anchor,
    text,
    ...wall.drawn,
    open: rounded(wall.open, 2),
    behind: rounded(wall.behind, 2),
    color: `#${wall.color.getHexString()}`,
    // "+ 0" turns the -0 that rounding can give into 0.
    name: { scale: rounded(wall.name.scale, 3), offsetM: rounded(wall.name.offsetM, 3) + 0 },
    nameSeen: picture && nameSeen(wall, picture.camera, picture.screen),
  };
}

/**
 * How much of the name on a wall a picture shows, from 0 to 1: of points spread over the box of its letters, the share
 * that lies where no panel covers the canvas.
 */
function nameSeen(wall: LightWall, camera: PerspectiveCamera, screen: Screen): number {
  const { matrixWorld, widthM, heightM, name } = wall.named();
  const { scale, offsetM } = wall.name;
  const free = freeInPicture(screen);
  camera.updateMatrixWorld();
  const ACROSS = 20;
  const UP_THE_LETTERS = 4;
  let seen = 0;
  for (let i = 0; i <= ACROSS; i++) {
    for (let j = 0; j <= UP_THE_LETTERS; j++) {
      const point = new Vector3(
        offsetM + (i / ACROSS - 0.5) * name.widthShare * widthM * scale,
        heightM * (1 - NAME_MIDDLE) +
          (j / UP_THE_LETTERS - 0.5) * name.heightShare * heightM * scale,
        0,
      ).applyMatrix4(matrixWorld);
      const ahead = point.clone().applyMatrix4(camera.matrixWorldInverse).z < 0;
      const { x, y } = point.project(camera);
      if (ahead && x >= -1 && x <= free.right && y >= free.bottom && y <= free.top) {
        seen++;
      }
    }
  }
  return rounded(seen / ((ACROSS + 1) * (UP_THE_LETTERS + 1)), 3);
}
