import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, BaseRouteReuseStrategy } from '@angular/router';

/**
 * Keeps a page when the address changes to another route with the same component. What a car is and what it can have are
 * two addresses in one frame (features/car/car-page.ts): the panel, its scrolling and the view stay between the two.
 */
@Injectable()
export class SamePage extends BaseRouteReuseStrategy {
  override shouldReuseRoute(next: ActivatedRouteSnapshot, now: ActivatedRouteSnapshot): boolean {
    const isSamePage = next.component !== null && next.component === now.component;
    return isSamePage || super.shouldReuseRoute(next, now);
  }
}
