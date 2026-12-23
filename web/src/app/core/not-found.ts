import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <h1 class="page-title"><ng-content>There is nothing at this address.</ng-content></h1>
    <a class="button main" routerLink="/hall">Back to the hall</a>
  `,
  styles: `
    /* A sentence, and not one word as on the other pages. */
    h1 {
      max-width: 16ch;
      margin: 2rem 0 2.5rem;
      font-size: min(11.3vw, 6rem);
      line-height: 1.08;
      text-wrap: balance;
    }

    /* On a phone on its side two rows, so that the button below them still shows. */
    @media (max-height: 32rem) and (min-width: 30rem) {
      h1 {
        max-width: none;
        font-size: clamp(2.25rem, 13svh, 4rem);
      }
    }

    a {
      display: inline-block;
      padding: 0.75rem 1.5rem;
      font-size: 1rem;
    }
  `,
})
export class NotFound {}
