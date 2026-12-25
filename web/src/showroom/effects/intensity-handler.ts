import { MeshStandardMaterial } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler, Targets } from './handlers';

/**
 * The colour in which the lamps of a car glow (section 2.6 of PLAN.md): white in front, red behind. A lamp glows in
 * this colour alone: the picture of its lens, which the car's file also gives it to glow through, can be dark, as
 * the Porsche's is. Off, the lens shows as the file drew it.
 */
const LAMPS: Readonly<Record<string, string>> = {
  Headlight_Glow: '#FFFFFF',
  Taillight_Glow: '#FF0000',
};

/**
 * Lets a lamp glow with a share of what its option gives it. The share lies in its colour, so that the light of the
 * option can glide on meanwhile. A lamp that no option has dressed yet stays as its file drew it.
 */
export function dimLamp(material: MeshStandardMaterial, share: number): void {
  const colour = LAMPS[material.name];
  if (colour && !material.emissiveMap) {
    material.emissive.set(colour).multiplyScalar(share);
  }
}

/**
 * Sets how brightly something glows: a lamp of the car, in its colour, or the accent light around it. 0 is dark.
 * Above 2 a lamp glows on the level High, through the bloom. A visitor sees it fade over 0.6 s.
 */
export class IntensityHandler implements EffectHandler {
  apply(
    { targetKind, targetName, number }: OptionEffect,
    targets: Targets,
    motion: Motion,
  ): boolean {
    if (targetKind !== 'light' || number === null) {
      return false;
    }
    if (targetName === 'Accent_Glow') {
      if (targets.accent) {
        motion.number(targets.accent.glow, 'intensity', number);
      }
      return !!targets.accent;
    }
    const lamps = targets
      .materials(targetName)
      .filter((material) => material instanceof MeshStandardMaterial);
    for (const lamp of lamps) {
      const colour = LAMPS[targetName];
      if (colour) {
        lamp.emissive.set(colour);
        if (lamp.emissiveMap) {
          lamp.emissiveMap = null;
          // A lamp that was drawn before gets the shader without the picture. The engine dresses a model before it
          // gets the model ready, so this costs nothing there.
          lamp.needsUpdate = true;
        }
      }
      motion.number(lamp, 'emissiveIntensity', number);
    }
    return lamps.length > 0;
  }
}
