import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  imports: [RouterLink],
  template: `
    <h1><ng-content>There is nothing at this address.</ng-content></h1>
    <p><a routerLink="/hall">Back to the hall</a></p>
  `,
  styles: `
    h1 {
      max-width: 16ch;
      margin: 1rem 0 2rem;
      font-size: clamp(2rem, 6vw, 4rem);
      line-height: 1.1;
      letter-spacing: -0.02em;
    }
  `,
})
export class NotFound {}
