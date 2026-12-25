import { formatNumber } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';
import { SpecDto } from '../data/api/models';

/** A figure as "1,140 kg" or "3.0 flat six, turbo". A line never breaks between number and unit. */
export const figureText = ({ number, text, unit }: SpecDto): string => {
  const value = number === null ? text : formatNumber(number, 'en-US');
  return unit ? `${value}\u00a0${unit}` : `${value}`;
};

@Pipe({ name: 'figure' })
export class FigurePipe implements PipeTransform {
  transform(figure: SpecDto): string {
    return figureText(figure);
  }
}
