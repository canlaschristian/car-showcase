import { formatCurrency } from '@angular/common';
import { Pipe, PipeTransform } from '@angular/core';

/** Every price is in whole dollars: "$148,000". */
@Pipe({ name: 'price' })
export class PricePipe implements PipeTransform {
  transform(price: number): string {
    return formatCurrency(price, 'en-US', '$', 'USD', '1.0-0');
  }
}
