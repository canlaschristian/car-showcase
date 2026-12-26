import { CarDto, OptionDto, OptionGroupDto } from './api/models';
import { catalogue } from './catalogue.testing';
import { choicesOf } from './choices';
import { stillLike } from './stills';

describe('the still picture of a car', () => {
  const option = (code: string, isDefault = false): OptionDto => ({
    code,
    label: code,
    price: 0,
    swatchHex: null,
    isDefault,
    effects: [],
  });
  const group = (code: string, shownIn: string[], options: OptionDto[]): OptionGroupDto => ({
    ...catalogue.cars[0].optionGroups[0],
    code,
    shownIn,
    options,
  });
  const views = catalogue.cars[0].views;
  const [first, second] = views.map(({ code }) => code);
  const car: CarDto = {
    ...catalogue.cars[0],
    optionGroups: [
      group('paint', [first, second], [option('paint-red', true), option('paint-blue')]),
      group('rims', [first, second], [option('rims-own', true), option('rims-mesh')]),
      group('taillights', [second], [option('taillights-on', true), option('taillights-off')]),
    ],
  };
  const still = (chosen: Record<string, string>, view = first) =>
    stillLike(car, choicesOf(car, chosen), view)?.address;

  it('shows the car as it is by default, and in each of its paints', () => {
    expect(still({})).toBe('/stills/v1/porsche-911-turbo-1975-paint-red.webp');
    expect(still({ paint: 'paint-blue' })).toBe(
      '/stills/v1/porsche-911-turbo-1975-paint-blue.webp',
    );
  });

  it('is not there for any other option that shows in this view', () => {
    expect(still({ rims: 'rims-mesh' })).toBeUndefined();
    expect(still({ paint: 'paint-blue', rims: 'rims-mesh' })).toBeUndefined();
  });

  it('is there for one that this view does not show', () => {
    expect(still({ taillights: 'taillights-off' })).toBe(
      '/stills/v1/porsche-911-turbo-1975-paint-red.webp',
    );
  });

  it('is there only for the first view', () => {
    expect(second).toBeDefined();
    expect(still({}, second)).toBeUndefined();
  });

  it('is not there for a paint that somebody has only made up, such as one with other colours', () => {
    const choices = choicesOf(car).map((choice) =>
      choice.group.code === 'paint'
        ? { ...choice, option: { ...choice.option, label: 'Red with other colours' } }
        : choice,
    );

    expect(stillLike(car, choices, first)).toBeNull();
  });

  it('is not there for a car that has none', () => {
    const other = { ...car, card: { ...car.card, slug: 'a-sixth-car-2001' } };

    expect(stillLike(other, choicesOf(other), first)).toBeNull();
  });

  it('knows how far the car reaches, so that it gets smaller where the lens gets wider', () => {
    expect(stillLike(car, choicesOf(car), first)?.reaches).toBeCloseTo(0.42, 2);
  });
});
