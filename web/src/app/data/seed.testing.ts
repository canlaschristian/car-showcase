import audi from '../../../../api/src/Showroom.Api/Data/Seed/cars/audi-r8-2015.json';
import bmw from '../../../../api/src/Showroom.Api/Data/Seed/cars/bmw-m3-1986.json';
import lancia from '../../../../api/src/Showroom.Api/Data/Seed/cars/lancia-delta-integrale-1993.json';
import mazda from '../../../../api/src/Showroom.Api/Data/Seed/cars/mazda-rx7-1992.json';
import porsche from '../../../../api/src/Showroom.Api/Data/Seed/cars/porsche-911-turbo-1975.json';
import groups from '../../../../api/src/Showroom.Api/Data/Seed/option-groups.json';
import {
  CarDto,
  EffectAction,
  OptionControl,
  OptionEffectDto,
  OptionPart,
  SpecDto,
  TargetKind,
} from './api/models';
import { Catalogue } from './catalogue-repository';

type SeedCar = typeof porsche;
type SeedSpec = SeedCar['specs'][number] & { number?: number; unit?: string; text?: string };

/** A figure of the seed files as the API sends it, with an empty value where the file has none. */
const specOf = ({ key, label, number, text, unit, sourceUrl }: SeedSpec): SpecDto => ({
  key,
  label,
  number: number ?? null,
  text: text ?? null,
  unit: unit ?? null,
  sourceUrl,
});

type SeedEffect = Pick<OptionEffectDto, 'targetName'> & {
  targetKind: string;
  action: string;
  property?: string;
  color?: string;
  number?: number;
  assetPath?: string;
};

/** What an option of the seed files does to a car, in the same way. */
const effectOf = (effect: SeedEffect): OptionEffectDto => ({
  targetKind: effect.targetKind as TargetKind,
  targetName: effect.targetName,
  action: effect.action as EffectAction,
  property: effect.property ?? null,
  color: effect.color ?? null,
  number: effect.number ?? null,
  assetPath: effect.assetPath ?? null,
});

/**
 * A car of the seed files as the API sends it: each group with the options that the car offers, at the car's
 * prices, in the order of the groups.
 */
function fromSeed(car: SeedCar): CarDto {
  const offered = new Map(car.options.map((option) => [option.code, option]));
  const specs = (car.specs as SeedSpec[]).map(specOf);
  return {
    card: {
      slug: car.slug,
      make: car.make,
      model: car.model,
      variant: car.variant,
      year: car.year,
      wallText: car.wallText,
      blurb: car.blurb,
      basePrice: car.basePrice,
      assetFolder: car.assetFolder,
      headline: (car.specs as SeedSpec[])
        .filter((spec) => 'isHeadline' in spec && spec.isHeadline)
        .map(specOf),
    },
    specs,
    views: car.views.map((view) => ({
      ...view,
      shortLabel: ('shortLabel' in view ? view.shortLabel : null) ?? null,
      alongM: view.alongM ?? 0,
    })),
    optionGroups: groups
      .map((group) => ({
        code: group.code,
        label: group.label,
        shortLabel: group.shortLabel ?? null,
        control: group.control as OptionControl,
        part: group.part as OptionPart,
        shownIn: group.shownIn,
        hiddenHint: group.hiddenHint ?? null,
        options: group.options.flatMap((option) => {
          const offer = offered.get(option.code);
          return offer
            ? [
                {
                  code: option.code,
                  label: option.label,
                  swatchHex: ('swatchHex' in option ? option.swatchHex : null) ?? null,
                  price: offer.price,
                  isDefault: ('isDefault' in offer && offer.isDefault) || false,
                  effects: option.effects.map(effectOf),
                },
              ]
            : [];
        }),
      }))
      .filter(({ options }) => options.length > 0),
  };
}

/** The five cars of the seed files, in the order of their bays. */
export const SEED_CARS: CarDto[] = [porsche, bmw, mazda, audi, lancia].map((car) =>
  fromSeed(car as SeedCar),
);

/** The catalogue file with the cars of the seed files, each in its bay. */
export const SEED_CATALOGUE: Catalogue = {
  showroom: {
    bays: SEED_CARS.map(({ card }, index) => ({
      anchor: `Bay_0${index + 1}`,
      sequence: index + 1,
      car: card,
    })),
  },
  cars: SEED_CARS,
  credits: [],
};
