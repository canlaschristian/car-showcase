import { Material } from 'three';
import { OptionEffect } from '../contract';
import { Motion } from './glides';
import { EffectHandler, Targets } from './handlers';

/**
 * How low a number may go on a material that has it above 0. At 0 Three.js compiles another shader for the
 * material, and the picture stops while it does: a matte finish turns the clear coat of the paint off. Just above 0
 * the coat is as good as gone, and the shader stays.
 */
const LEAST_ABOVE_ZERO: Readonly<Record<string, number>> = { clearcoat: 0.0001 };

/**
 * Sets a number (section 2.6 of PLAN.md): a setting of a material, such as the roughness, metalness and clear coat
 * of the paint that a finish changes, or the look of the light wall. A visitor sees it glide there over 0.6 s.
 */
export class NumberHandler implements EffectHandler {
  apply(
    { targetKind, targetName, property, number }: OptionEffect,
    targets: Targets,
    motion: Motion,
  ): boolean {
    if (property === null || number === null) {
      return false;
    }
    if (targetKind === 'wall') {
      if (property !== 'mode' || !targets.wall) {
        return false;
      }
      targets.wall.look(number, motion);
      return true;
    }
    if (targetKind !== 'material') {
      return false;
    }
    let found = false;
    for (const material of targets.materials(targetName)) {
      const now = (material as Material & Record<string, unknown>)[property];
      if (typeof now === 'number') {
        const least = now > 0 ? (LEAST_ABOVE_ZERO[property] ?? 0) : 0;
        motion.number(material, property, Math.max(number, least));
        found = true;
      }
    }
    return found;
  }
}
