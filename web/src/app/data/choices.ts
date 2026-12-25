import { CarDto, OptionDto, OptionEffectDto, OptionGroupDto } from './api/models';

/** What a car shows in one group: the option that the visitor chose, or the default. */
export interface Choice {
  group: OptionGroupDto;
  option: OptionDto;
}

/**
 * One option for each group of a car (section 2.6 of PLAN.md): the chosen one, or the default where nothing is
 * chosen, or where the car does not have the chosen option. A group without a default shows nothing until a choice.
 *
 * @param chosen The code of the chosen option, by the code of its group.
 */
export function choicesOf(car: CarDto, chosen: Readonly<Record<string, string>> = {}): Choice[] {
  return car.optionGroups.flatMap((group) => {
    const option =
      group.options.find(({ code }) => code === chosen[group.code]) ??
      group.options.find(({ isDefault }) => isDefault);
    return option ? [{ group, option }] : [];
  });
}

/**
 * What a car shows: the effects of the chosen option of each group, and of the default option where nothing is
 * chosen. No two groups change the same setting, so their order does not matter.
 */
export function effectsOf(
  car: CarDto,
  chosen: Readonly<Record<string, string>> = {},
): OptionEffectDto[] {
  return choicesOf(car, chosen).flatMap(({ option }) => option.effects);
}

/**
 * The price of a car with these choices: its base price and the price of one option in each group, a default that
 * costs extra included. The API's PriceCalculator gets the same totals: both are tested with shared/price-cases.json.
 */
export function priceOf(car: CarDto, chosen: Readonly<Record<string, string>> = {}): number {
  return choicesOf(car, chosen).reduce(
    (total, { option }) => total + option.price,
    car.card.basePrice,
  );
}

/** A choice as somebody would say it: "Red calipers", "Striped wall", and of a switch "Tail lights off". */
export function wordsOf({ group, option }: Choice): string {
  const { control, label, shortLabel } = group;
  return control === 'toggle'
    ? `${label} ${option.label.toLowerCase()}`
    : `${option.label} ${(shortLabel ?? label).toLowerCase()}`;
}
