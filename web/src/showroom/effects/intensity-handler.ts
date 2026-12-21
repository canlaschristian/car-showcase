import { MeshStandardMaterial } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler, Targets } from './handlers';

/**
 * The colour in which the lamps of a car glow (section 2.6 of PLAN.md): white in front, red behind. Each glows
 * through its own picture, the lens that the car's file drew, so the colour tints that picture.
 */
const LAMPS: Readonly<Record<string, string>> = {
  Headlight_Glow: '#FFFFFF',
  Taillight_Glow: '#FF0000',
};

/**
 * Sets how brightly something glows: a lamp of the car, in its colour, or the accent light around it. 0 is dark.
 * Above 2 a lamp glows on the level High, through the bloom. A visitor sees it fade over 0.6 s.
 */
export class IntensityHandler implements EffectHandler {
  apply({ targetKind, targetName, number }: OptionEffect, targets: Targets, motion: Motion): void {
    if (targetKind !== 'light' || number === null) {
      return;
    }
    if (targetName === 'Accent_Glow') {
      if (targets.accent) {
        motion.number(targets.accent.glow, 'intensity', number);
      }
      return;
    }
    for (const material of targets.materials(targetName)) {
      if (material instanceof MeshStandardMaterial) {
        const colour = LAMPS[targetName];
        if (colour) {
          material.emissive.set(colour);
        }
        motion.number(material, 'emissiveIntensity', number);
      }
    }
  }
}
