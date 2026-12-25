import { Component, computed, inject, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BuildStore } from '../data/build-store';
import { smallCarPicture } from '../data/car-pictures';
import { CatalogueStore } from '../data/catalogue-store';
import { inShort } from '../ui/in-short';
import { PricePipe } from '../ui/price-pipe';
import { CarWays } from './car-ways';

/**
 * The cars of the showroom one below the other, each with what one compares them by, as the visitor has made them on
 * this visit. It is the menu of the bar, and the way on from an address with nothing behind it.
 */
@Component({
  selector: 'app-car-list',
  imports: [RouterLink, PricePipe],
  template: `
    <ul>
      @for (car of cars(); track car.slug) {
        <li>
          <a
            [routerLink]="car.link"
            [queryParams]="car.address"
            [attr.aria-current]="car.slug === ways.here()?.slug ? 'page' : null"
            (click)="chosen.emit()"
          >
            <!-- Each comes when the list shows. e2e/car-pictures.mjs makes them. -->
            <img alt="" width="192" height="112" loading="lazy" [src]="car.picture" />
            <strong>{{ car.name }}</strong>&ngsp;
            <span class="figures">{{ car.figures }}</span>&ngsp;
            <span class="price">{{ car.price | price }}</span>
            @if (car.isTheirs) {
              &ngsp;<span class="theirs">as you made it</span>
            }
          </a>
        </li>
      }
    </ul>
  `,
  styleUrl: './car-list.scss',
})
export class CarList {
  protected readonly ways = inject(CarWays);
  private readonly build = inject(BuildStore);
  private readonly catalogue = inject(CatalogueStore);

  /** A car that the file of this page still has, although it has left the showroom since. */
  readonly without = input('');

  /** Also for the car that is open already, where no page changes. */
  readonly chosen = output();

  protected readonly cars = computed(() =>
    this.ways
      .cars()
      .filter(({ slug }) => slug !== this.without())
      .map((way) => {
        const choices = this.build.choicesFor(way.slug);
        const paint = choices.find(({ group }) => group.code === 'paint')?.option.code ?? '';
        return {
          ...way,
          figures: inShort(this.catalogue.find(way.slug)!.card),
          picture: smallCarPicture(way.slug, paint),
          price: this.build.priceFor(way.slug),
          isTheirs: choices.some(({ option }) => !option.isDefault),
        };
      }),
  );
}
