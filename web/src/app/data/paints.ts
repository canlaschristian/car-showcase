import { CarDto, OptionDto, OptionGroupDto } from './api/models';

/** The group of options that every car has, and that some pages and every picture show by itself. */
export const PAINT = 'paint';

/** The paints of a car. Empty when there is none to choose. */
export function paintsOf(car: CarDto | undefined): OptionGroupDto | undefined {
  return car?.optionGroups.find(({ code, options }) => code === PAINT && options.length > 0);
}

/** The paint that somebody asks for by its code, or the one in which the car comes when it does not have that one. */
export function paintOf(
  paints: OptionGroupDto | undefined,
  code: string | null | undefined,
): OptionDto | null {
  const options = paints?.options ?? [];
  return (
    options.find((option) => option.code === code) ??
    options.find(({ isDefault }) => isDefault) ??
    options.at(0) ??
    null
  );
}
