import { formatCurrency } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';

/** Every price is in whole dollars: "$148,000". */
export const priceText = (price: number): string =>
  formatCurrency(price, 'en-US', '$', 'USD', '1.0-0');

/** A price as text. No price, no words. */
@Pipe({ name: 'price' })
export class PricePipe implements PipeTransform {
  transform(price: number | null | undefined): string {
    return price === null || price === undefined ? '' : priceText(price);
  }
}
