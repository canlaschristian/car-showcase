import { OptionEffect } from '../contract';
import { EffectHandler, Targets } from './handlers';

/**
 * Shows a part of the car at 1 and hides it at 0 (section 2.6 of PLAN.md), such as a rear wing named Part_Rear_Wing.
 * No option of the seed data uses it yet.
 */
export class VisibilityHandler implements EffectHandler {
  apply({ targetName, number }: OptionEffect, targets: Targets): boolean {
    if (number === null || !targets.objects) {
      return false;
    }
    const parts = targets.objects(targetName);
    for (const part of parts) {
      part.visible = number !== 0;
    }
    return parts.length > 0;
  }
}
