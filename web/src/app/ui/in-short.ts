import { CarCardDto } from '../data/api/models';
import { figureText } from './figure-pipe';

/** One of the figures of a car, such as its power. Nothing when the car does not have it. */
const figure = ({ headline }: CarCardDto, key: string, after = ''): string[] =>
  headline.filter((each) => each.key === key).map((each) => figureText(each) + after);

/** What tells the cars apart in one line: "1975 · 260 PS · 5.5 s to 100". */
export const inShort = (car: CarCardDto): string =>
  [car.year, ...figure(car, 'power'), ...figure(car, 'zero-to-100', ' to\u00a0100')].join(' · ');

/** What a visitor of the hall wants to know first: "1975 · 260 PS". */
export const yearAndPower = (car: CarCardDto): string =>
  [car.year, ...figure(car, 'power')].join(' · ');
