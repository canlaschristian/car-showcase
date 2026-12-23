import { Color, Material, Object3D } from 'three';
import { EffectAction, OptionEffect } from '../contract';
import { ColorHandler } from './color-handler';
import { Holder, Motion } from './glides';
import { IntensityHandler } from './intensity-handler';
import { ModelSwapHandler } from './model-swap-handler';
import { NumberHandler } from './number-handler';
import { TextureHandler } from './texture-handler';
import { VisibilityHandler } from './visibility-handler';

/** The light wall behind a car (section 2.6 of PLAN.md), which the engine makes. */
export interface WallTarget {
  /** The colour of the paint's light wall. Its shader reads it. */
  readonly color: Color;
  /** Shows one of the wall's looks: 0 in the colour of the paint, 1 white, 2 stripes. */
  look(mode: number, motion: Motion): void;
}

/** The accent light around a car, which the engine makes. */
export interface GlowTarget {
  /** Its colour, which its shader reads. */
  readonly color: Color;
  /** Holds "intensity": how brightly it glows, where 1 is as bright as a white wall. */
  readonly glow: Holder;
}

/** The four wheels of a model, which take the rims of an option. */
export interface WheelTarget {
  /**
   * Puts a rim on all four wheels: a file below /models/, or "self" for the car's own rims.
   *
   * @returns Whether all four wheels have rims to exchange.
   */
  fit(rim: string): boolean;
}

/** Lays pictures on the materials of a model, once they have come. */
export interface PictureTarget {
  /** A file below /models/, or "self" for the picture that the material had in the car's file. */
  lay(material: Material, property: string, picture: string): void;
}

/**
 * What an effect may change: the parts of one detail level of a car, which its PartIndex finds by name, or what
 * the engine made for the car. A PartIndex is such a target.
 */
export interface Targets {
  /** The materials of a name. Empty for a target that is no model. */
  materials(name: string): readonly Material[];
  /** The objects of a name, for an option that shows or hides a part. Absent for a target that is no model. */
  objects?(name: string): readonly Object3D[];
  /** The light wall behind the car. Absent for a model. */
  readonly wall?: WallTarget | null;
  /** The accent light around the car. Absent for a model. */
  readonly accent?: GlowTarget | null;
  /** The wheels of a model. Absent for the light model, which has no wheels of its own, and for what is no model. */
  readonly wheels?: WheelTarget | null;
  /** Lays the pictures of options on the materials of a model. Absent for what is no model. */
  readonly pictures?: PictureTarget | null;
}

/** Carries out one action of an option on one car (section 2.6 of PLAN.md). */
export interface EffectHandler {
  /**
   * @param targets One detail level of the car, its light wall, or its accent light.
   * @param motion At once for a car that has just come, and gliding when the visitor chooses.
   * @returns Whether the target has what the effect changes. An effect without that is a mistake in the data.
   */
  apply(effect: OptionEffect, targets: Targets, motion: Motion): boolean;
}

/** One handler per action. Leaving one out is a compile error. */
const HANDLERS = {
  color: new ColorHandler(),
  texture: new TextureHandler(),
  visibility: new VisibilityHandler(),
  intensity: new IntensityHandler(),
  'model-swap': new ModelSwapHandler(),
  number: new NumberHandler(),
} satisfies Record<EffectAction, EffectHandler>;

export const handlerFor = (action: EffectAction): EffectHandler => HANDLERS[action];
