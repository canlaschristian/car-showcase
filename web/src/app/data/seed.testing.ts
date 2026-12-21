import audi from '../../../../api/src/Showroom.Api/Data/Seed/cars/audi-r8-2015.json';
import bmw from '../../../../api/src/Showroom.Api/Data/Seed/cars/bmw-m3-1986.json';
import lancia from '../../../../api/src/Showroom.Api/Data/Seed/cars/lancia-delta-integrale-1993.json';
import mazda from '../../../../api/src/Showroom.Api/Data/Seed/cars/mazda-rx7-1992.json';
import porsche from '../../../../api/src/Showroom.Api/Data/Seed/cars/porsche-911-turbo-1975.json';
import groups from '../../../../api/src/Showroom.Api/Data/Seed/option-groups.json';
import { CarDto, OptionControl } from './api/models';

type SeedCar = typeof porsche;

/**
 * A car of the seed files as the API sends it: each group with the options that the car offers, at the car's
 * prices, in the order of the groups. Its effects are left out: what counts here are the codes and the prices.
 */
function fromSeed(car: SeedCar): CarDto {
  const offered = new Map(car.options.map((option) => [option.code, option]));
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
      headline: [],
    },
    specs: [],
    views: [],
    optionGroups: groups
      .map((group) => ({
        code: group.code,
        label: group.label,
        control: group.control as OptionControl,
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
                  effects: [],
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
