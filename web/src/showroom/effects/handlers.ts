import { PartIndex } from '../cars/part-index';
import { EffectAction, OptionEffect } from '../contract';
import { ColorHandler } from './color-handler';
import { Motion } from './glides';

/** Carries out one action of an option on one car (section 2.6 of PLAN.md). */
export interface EffectHandler {
  /**
   * @param parts The car, or one of its detail levels.
   * @param motion At once for a car that has just come, and gliding when the visitor chooses.
   */
  apply(effect: OptionEffect, parts: PartIndex, motion: Motion): void;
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
