import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

/**
 * What the showroom is, what inspired it, how it was built and that no car maker stands behind it (milestone 11 of
 * PLAN.md). All of its words are here, so it waits for nothing.
 */
@Component({
  selector: 'app-about',
  imports: [RouterLink],
  templateUrl: './about.html',
  styleUrls: ['../../ui/page-to-read.css', './about.css'],
})
export class About {}
