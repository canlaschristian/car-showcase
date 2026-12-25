import { readFileSync } from 'node:fs';
import type { CarDto, CreditDto, OptionDto, OptionGroupDto, ShowroomDto } from '../web/src/app/data/api/models';

// What the tests know about the cars. It comes from the file that the page opens with, so a new price, name, colour,
// view or option in the seed files needs no change of a test: a test says what it needs, such as a paint that costs
// extra. showroom.ts takes only types from here, because the weekly check of the live site has no such file.

/** The file that the page opens with. */
export interface Catalogue {
  showroom: ShowroomDto;
  cars: CarDto[];
  credits: CreditDto[];
}

/** A car of the hall. */
export interface Car extends CarDto {
  slug: string;
  /** As the page writes it: "Porsche 911 Turbo". */
  name: string;
  /** The folder of its models. */
  files: string;
  /** Its place in the hall: "Bay_01". */
  bay: string;
}

/** An option of a car. */
export interface Option extends OptionDto {
  /** The group that it belongs to, such as the paints. */
  group: OptionGroupDto;
  /** As the page writes it, with the price of one that costs extra: "Lagoon blue + $650". */
  name: string;
}

function read(): Catalogue {
  try {
    return JSON.parse(readFileSync(new URL('../web/public/catalogue/catalogue.json', import.meta.url), 'utf8'));
  } catch (cause) {
    const how = '"npm test" makes it by itself. Without that, start the API and run "npm run catalogue" in web/.';
    throw new Error(`The browser tests need the catalogue file of the page. ${how}`, { cause });
  }
}

const catalogue = read();

/**
 * The close view of the wheels, which the data can have before the engine shows it. Until then the page leaves it
 * out (data/catalogue-store.ts), and so do the tests. When the page shows it, bench.spec.ts finds one stop too many.
 */
const notShownYet = 'detail';

/** The cars from the doors to the end of the hall. */
export const cars: Car[] = catalogue.showroom.bays.map(({ anchor, car: { slug } }) => {
  const car = catalogue.cars.find(({ card }) => card.slug === slug)!;
  const { make, model, assetFolder } = car.card;
  const views = car.views.filter(({ code }) => code !== notShownYet);
  return { ...car, slug, name: `${make} ${model}`, files: assetFolder, bay: anchor, views };
});

/** Who made the models, in the order of the Credits page. */
export const { credits } = catalogue;

/** An amount as the page writes it, in whole dollars. */
export const money = (amount: number) => `$${amount.toLocaleString('en-US')}`;

/** The view of a car with this code. A code stays for ever, because links contain it, and its name does not. */
export function viewOf(car: Car, code: string) {
  const view = car.views.find((each) => each.code === code);
  if (!view) throw new Error(`The ${car.name} has no view "${code}".`);
  return view;
}

/** A group of options, such as the paints. */
export function groupOf(car: Car, code: string): OptionGroupDto {
  const group = car.optionGroups.find((each) => each.code === code);
  if (!group) throw new Error(`The ${car.name} has no group "${code}".`);
  return group;
}

/** The options of a group, in the order of the page. */
export function optionsOf(car: Car, code: string): Option[] {
  const group = groupOf(car, code);
  return group.options.map((option) => {
    const { label, price } = option;
    return { ...option, group, name: price > 0 ? `${label} + ${money(price)}` : label };
  });
}

/** The first option of a group that fits. Without one a test has nothing to look at, and says so. */
function pick(car: Car, group: string, what: string, fits: (option: Option) => boolean): Option {
  const option = optionsOf(car, group).find(fits);
  if (!option) throw new Error(`The ${car.name} has no option in the group "${group}" that ${what}.`);
  return option;
}

/** The option of a group that the car comes with. */
export const standardOf = (car: Car, group: string) =>
  pick(car, group, 'is the standard', ({ isDefault }) => isDefault);

/** An option of a group that the car does not come with. */
export const anotherOf = (car: Car, group: string) =>
  pick(car, group, 'is not the standard', ({ isDefault }) => !isDefault);

/** An option of a group that the car does not come with, and that costs extra. */
export const extraOf = (car: Car, group: string) =>
  pick(car, group, 'costs extra', ({ isDefault, price }) => !isDefault && price > 0);

/** What a car has when a visitor has chosen these options: the standard one of every other group. */
const buildOf = (car: Car, chosen: Option[]) =>
  car.optionGroups.map(({ code }) => chosen.find(({ group }) => group.code === code) ?? standardOf(car, code));

/** The options of a car as the configurator writes them into the address, when a visitor has chosen these. */
export const codesOf = (car: Car, ...chosen: Option[]) =>
  buildOf(car, chosen)
    .map(({ code }) => code)
    .join('.');

/** The price of a car as the page writes it, when a visitor has chosen these options. */
export const totalOf = (car: Car, ...chosen: Option[]) =>
  money(buildOf(car, chosen).reduce((sum, { price }) => sum + price, car.card.basePrice));

/** The colour that a paint gives the car, and the one of the light wall behind it, as the engine names them. */
export function coloursOf({ effects }: Option): { paint: string; wall: string } {
  const on = (target: string) => effects.find(({ targetName }) => targetName === target)!.color!.toLowerCase();
  return { paint: on('Body_Paint'), wall: on('Light_Wall') };
}

/**
 * The model files in the picture once everything has come: the detailed models of the car where the visitor stands and
 * of its neighbours, and the light ones of the others.
 *
 * @param position 1 is the first car. In the doorway the visitor stands before that one too.
 */
export const modelsAt = (position: number, detailed: 'hero' | 'lite' = 'lite', shown = cars) =>
  [
    'hall/v3/hall.glb',
    ...shown.map(({ files }, k) => `${files}/${Math.abs(k + 1 - position) <= 1 ? detailed : 'far'}.glb`),
  ].sort();
/** Those in the doorway and at the first car on Low. */
export const onLow = modelsAt(1);
