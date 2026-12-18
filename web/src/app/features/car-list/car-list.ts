import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CatalogueStore } from '../../data/catalogue-store';
import { FigurePipe } from '../../ui/figure-pipe';
import { PricePipe } from '../../ui/price-pipe';

/** The start page for as long as there is no hall. It needs only the catalogue file, so everything else can sleep. */
@Component({
  selector: 'app-car-list',
  imports: [RouterLink, FigurePipe, PricePipe],
  templateUrl: './car-list.html',
  styleUrl: './car-list.css',
})
export class CarList {
  protected readonly catalogue = inject(CatalogueStore);
}
