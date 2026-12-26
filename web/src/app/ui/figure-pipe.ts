import { formatNumber } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';
import { SpecDto } from '../data/api/models';

/** A figure as "1,140 kg" or "3.0 flat six, turbo". A line never breaks between number and unit. */
export const figureText = ({ number, text, unit }: SpecDto): string => {
  const value = number === null ? text : formatNumber(number, 'en-US');
  return unit ? `${value}\u00a0${unit}` : `${value}`;
};

/** What one of a unit is in the one that many visitors know better. */
const OTHER_UNITS: Readonly<Record<string, readonly [string, number]>> = {
  PS: ['hp', 0.98632],
  'km/h': ['mph', 0.621371],
};

/** The same figure as "256 hp". Empty for one that needs no other unit. */
export const otherUnit = ({ number, unit }: SpecDto): string => {
  const [name, one] = OTHER_UNITS[unit ?? ''] ?? [];
  return number === null || !one
    ? ''
    : `${formatNumber(number * one, 'en-US', '1.0-0')}\u00a0${name}`;
};

@Pipe({ name: 'figure' })
export class FigurePipe implements PipeTransform {
  transform(figure: SpecDto): string {
    return figureText(figure);
  }
}
