import { CarDto, OptionEffectDto } from './api/models';

/**
 * What a car shows (section 2.6 of PLAN.md): the effects of the chosen option of each group, and of the default
 * option where nothing is chosen. No two groups change the same setting, so their order does not matter.
 *
 * @param chosen The code of the chosen option, by the code of its group.
 */
export function effectsOf(
  car: CarDto,
  chosen: Readonly<Record<string, string>> = {},
): OptionEffectDto[] {
  return car.optionGroups.flatMap((group) => {
    const option =
      group.options.find(({ code }) => code === chosen[group.code]) ??
      group.options.find(({ isDefault }) => isDefault);
    return option?.effects ?? [];
  });
}
