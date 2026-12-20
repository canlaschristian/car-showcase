import { Color, Material } from 'three';
import { EffectAction, OptionEffect } from '../contract';
import { ColorHandler } from './color-handler';
import { Motion } from './glides';

/**
 * What an effect may change: the parts of one detail level of a car, which its PartIndex finds by name, or what
 * the engine made for the car. A PartIndex is such a target.
 */
export interface Targets {
  /** The materials of a name. Empty for a target that is no model. */
  materials(name: string): readonly Material[];
  /** The colour of the light wall behind the car, which its shader shows. Empty for a model. */
  readonly wallColor?: Color | null;
  /** The colour of the accent light around the car, which its shader shows. Empty for a model. */
  readonly accentColor?: Color | null;
}

/** Carries out one action of an option on one car (section 2.6 of PLAN.md). */
export interface EffectHandler {
  /**
   * @param targets One detail level of the car, or its light wall.
   * @param motion At once for a car that has just come, and gliding when the visitor chooses.
   */
  apply(effect: OptionEffect, targets: Targets, motion: Motion): void;
}

/**
 * One handler per action. The other five follow in milestone 7: then this covers every action, as a
 * Record<EffectAction, EffectHandler>, and leaving one out is a compile error.
 */
const HANDLERS: Partial<Record<EffectAction, EffectHandler>> = {
  color: new ColorHandler(),
};

/** The handler of an action. Empty for an action whose handler follows in milestone 7. */
export const handlerFor = (action: EffectAction): EffectHandler | undefined => HANDLERS[action];
