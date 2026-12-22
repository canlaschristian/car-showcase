import { OptionEffect } from '../contract';
import { EffectHandler, Targets } from './handlers';

/**
 * Puts the rims of an option on all four wheels (section 2.6 of PLAN.md): a file below /models/, or "self" for the
 * car's own. The wheels of the model fetch the file, and fit it to the size of the car's own rims.
 */
export class ModelSwapHandler implements EffectHandler {
  apply({ targetName, assetPath }: OptionEffect, targets: Targets): boolean {
    if (targetName !== 'Wheel_Slots' || assetPath === null || !targets.wheels) {
      return false;
    }
    targets.wheels.fit(assetPath);
    return true;
  }
}
