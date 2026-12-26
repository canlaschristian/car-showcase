import { Mesh, Object3D, Scene, Texture, Vector3 } from 'three';
import { Light } from '../render/painter';
import { Hall } from './hall';
import { LightWall } from './light-wall';
import { LightBank } from './lights';

/**
 * A picture of light, and what the light walls showed when it was made: it is made again when they change. Empty: the
 * graphics card has dropped the picture.
 */
interface Picture {
  light: Light;
  walls: string | null;
}

/** The picture of light of a bay, or of the street, and where it was made: that of a bay above its car. */
interface PlacedPicture extends Picture {
  from: Vector3;
}

/** A light wall that glows in the pictures, with the name of the car that it shows. */
export interface ShownWall {
  wall: LightWall;
  text: string;
}

/**
 * Where the picture of a bay is made: this high above the floor of the bay, about 1 m above the middle of a car,
 * in metres.
 */
const ABOVE_THE_BAY_M = 1.6;
/** Stand for the pictures of the hall and of the street among the names of the bays. */
const HALL = '';
const STREET = 'the street';

/**
 * The pictures of the lit hall that light what mirrors them (docs/engine.md): one for the steel, the shades and
 * the glass, one of the street, and one for each bay, so that each car mirrors its own spotlights and its own light
 * wall. Each picture shows every light wall, so a wall that changes makes them all out of date. Each takes a few
 * milliseconds, so they are made one at a time.
 */
export class LightPictures {
  /** The picture from Probe_Hall, which also lights a car until its bay has a picture of its own. */
  private inside: Picture;
  /**
   * The picture of the street from Probe_Outside, which the steel, shades and glass mirror where they face the
   * street. The light walls, deep in the hall, hardly reach it, so it is made again only when it is lost. Null when the
   * file has no point for it.
   */
  private street: PlacedPicture | null;
  private readonly bays = new Map<string, PlacedPicture>();

  /**
   * @param walls The light walls that stand in the hall now.
   * @param make Draws a scene in all directions, as seen from a point.
   */
  constructor(
    private readonly hall: Hall,
    private readonly walls: () => readonly ShownWall[],
    private readonly make: (scene: Scene, from: Vector3) => Light,
  ) {
    this.inside = this.drawFrom(this.middle());
    const { street } = hall.probePoints;
    this.street = street ? { from: street, ...this.drawFrom(street) } : null;
    this.reflect();
  }

  /** The picture that lights everything without one of its own. */
  get ofTheHall(): Texture {
    return this.inside.light.texture;
  }

  /** The picture that the models in a bay mirror. Empty until it is made. */
  ofBay(anchor: string): Texture | null {
    return this.bays.get(anchor)?.light.texture ?? null;
  }

  /**
   * Makes the picture of a bay, once, for every model of every car that it will hold. Seen from above its car, the
   * bay's spotlights shine at it, and the car gets their light: from the middle of the floor they face away, and give
   * the car none.
   */
  addBay(anchor: string, bay: Object3D): void {
    if (this.bays.has(anchor)) {
      return;
    }
    const from = bay.getWorldPosition(new Vector3()).add(new Vector3(0, ABOVE_THE_BAY_M, 0));
    this.bays.set(anchor, { from, ...this.drawBay(anchor, from) });
  }

  /**
   * The graphics card has dropped every picture, or the hall looks different now: each is to be made again, whatever the
   * light walls show.
   */
  lose(): void {
    for (const picture of this.all()) {
      picture.walls = null;
    }
  }

  /** Whether a picture is lost, and not made again yet. */
  get lost(): boolean {
    return this.all().some(({ walls }) => walls === null);
  }

  /**
   * The pictures that show the light walls as they no longer are, or that are lost, by the names of their bays, and with
   * a name of its own for that of the hall and that of the street: first that of the bay that the visitor looks at, then
   * that of the hall, so that the columns show a wall's colour, and then those of the other bays.
   *
   * @param first The bay that the visitor looks at.
   * @param others Whether to name the other bays too. One whose picture is lost is always named.
   */
  outOfDate(first: string | null, others: boolean): string[] {
    const now = this.wallsNow();
    const bays = [...this.bays].filter(([, { walls }]) => walls !== now);
    return [
      ...bays.filter(([anchor]) => anchor === first).map(([anchor]) => anchor),
      ...(this.inside.walls === now ? [] : [HALL]),
      ...(this.street?.walls === null ? [STREET] : []),
      ...bays
        .filter(([anchor, { walls }]) => anchor !== first && (others || walls === null))
        .map(([anchor]) => anchor),
    ];
  }

  /** Makes a picture again, by the name that `outOfDate` gave it, and frees the old one. */
  renew(which: string): void {
    const old = (which === STREET ? this.street : this.bays.get(which)) ?? this.inside;
    if (which === HALL) {
      this.inside = this.drawFrom(this.middle());
      this.reflect();
    } else if (which === STREET) {
      const { from } = this.street!;
      this.street = { from, ...this.drawFrom(from) };
      this.reflect();
    } else {
      const { from } = this.bays.get(which)!;
      this.bays.set(which, { from, ...this.drawBay(which, from) });
    }
    old.light.dispose();
  }

  dispose(): void {
    for (const { light } of this.all()) {
      light.dispose();
    }
    this.bays.clear();
  }

  private all(): Picture[] {
    return [this.inside, ...(this.street ? [this.street] : []), ...this.bays.values()];
  }

  private drawFrom(from: Vector3): Picture {
    return { light: this.draw(from), walls: this.wallsNow() };
  }

  private drawBay(anchor: string, from: Vector3): Picture {
    return { light: this.draw(from, this.hall.keyDiscs(anchor)), walls: this.wallsNow() };
  }

  private reflect(): void {
    this.hall.reflect(this.ofTheHall, this.street?.light.texture ?? null);
  }

  /**
   * Where the picture that the steel mirrors is made: at the point of the file, or in the middle of the hall's floor at
   * the height of the eye when the file has none.
   */
  private middle(): Vector3 {
    const { probePoints, ground, camera } = this.hall;
    return probePoints.hall ?? ground.getCenter(new Vector3()).setY(camera.doors.y);
  }

  /**
   * What the light walls show, as far as a picture of light sees it: their names, colours, looks and brightness, as
   * exact numbers. Rounded, a picture made in the last moment of a fade would count as one of the finished wall, and
   * stay.
   */
  private wallsNow(): string {
    return JSON.stringify(
      this.walls().map(({ wall, text }) => [
        text,
        wall.color.toArray(),
        wall.shares,
        wall.open,
        // A dark wall looks the same in both places.
        wall.open && wall.behind,
      ]),
    );
  }

  /**
   * A picture of the hall that lights what mirrors it, seen from one point. It shows the hall in its baked light,
   * lamps included, under its sky and among its trees: so the cars and the steel mirror its walls, its floor and
   * its ceiling as they are lit, and are lit by them. The light walls are in it as brightly as they glow at that
   * moment, each in its colour. Steel, shades and glass have no light of their own in that picture, so they are
   * left out of it. Each lens shows only where its light goes, as seen from that point.
   *
   * @param from For the hall and the street, the points of the file. For a bay, above its car.
   * @param spotlights For a bay, its spotlights as discs, and the lamps they stand in for, which are off meanwhile.
   */
  private draw(
    from: Vector3,
    spotlights: { discs: LightBank; keys: number[] } | null = null,
  ): Light {
    const { hall } = this;
    const shown = new Scene();
    const walls = this.walls().map(({ wall }) => wall);
    for (const part of [...hall.bakedParts, ...hall.skyParts, hall.lamps.mesh]) {
      shown.add(copyOf(part));
    }
    for (const wall of walls) {
      shown.add(copyOf(wall.mesh));
    }
    // The picture shows each wall as it stands in the hall, with its name in the middle as it was drawn, whatever part
    // of the wall the camera sees now.
    const putBack = walls.map((wall) => wall.nameAsDrawn());
    const levels = spotlights?.keys.map((key) => hall.lamps.level(key)) ?? [];
    spotlights?.keys.forEach((key) => hall.lamps.set(key, 0));
    if (spotlights) {
      shown.add(spotlights.discs.mesh);
    }
    try {
      return this.make(shown, from);
    } finally {
      spotlights?.keys.forEach((key, index) => hall.lamps.set(key, levels[index]));
      spotlights?.discs.dispose();
      putBack.forEach((back) => back());
    }
  }
}

/**
 * A second object for the same mesh, where the mesh stands in the hall, because an object can only be in one
 * scene. Both share shape and material, so the copy costs no memory.
 */
function copyOf(mesh: Mesh): Mesh {
  const copy = new Mesh(mesh.geometry, mesh.material);
  copy.name = mesh.name;
  mesh.updateWorldMatrix(true, false);
  mesh.matrixWorld.decompose(copy.position, copy.quaternion, copy.scale);
  return copy;
}
