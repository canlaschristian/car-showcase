import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  provideRouter,
  Router,
  RouteReuseStrategy,
  withComponentInputBinding,
} from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { Observable, of, Subject } from 'rxjs';
import { routes } from '../../app.routes';
import { PREFERS_REDUCED_MOTION } from '../../core/reduced-motion';
import { SamePage } from '../../core/same-page';
import { SaveBuildRequest } from '../../data/api/models';
import { BuildRepository, Saving } from '../../data/build-repository';
import { BuildStore } from '../../data/build-store';
import { Catalogue, CatalogueRepository, LatestCar } from '../../data/catalogue-repository';
import { Place } from '../../data/place';
import { SceneStore } from '../../data/scene-store';

/** What the page sent to the database, and the answers that a test gives. */
interface Sent {
  id: string;
  build: SaveBuildRequest;
  answer: Subject<Saving>;
}

/** What a screen reader and an eye both read: one space for any white space. */
export const words = (node: Element | null | undefined): string | undefined =>
  node?.textContent?.replace(/\s+/g, ' ').trim();

/**
 * The pages of a car with the routes of the site, for their tests. The API answers when the test says so, and there is no
 * engine: the test says itself what the picture does.
 */
export async function openTheSite(file: Catalogue | Observable<Catalogue>) {
  const questions: Record<string, Subject<LatestCar>> = {};
  const sent: Sent[] = [];
  const cars: Pick<CatalogueRepository, 'load' | 'latest'> = {
    load: () => (file instanceof Observable ? file : of(file)),
    latest: (slug) => (questions[slug] = new Subject()),
  };
  const builds: Pick<BuildRepository, 'save'> = {
    save: (id, build) => {
      const answer = new Subject<Saving>();
      sent.push({ id, build, answer });
      return answer;
    },
  };
  TestBed.configureTestingModule({
    providers: [
      provideRouter(routes, withComponentInputBinding()),
      { provide: RouteReuseStrategy, useClass: SamePage },
      { provide: CatalogueRepository, useValue: cars },
      { provide: BuildRepository, useValue: builds },
      { provide: PREFERS_REDUCED_MOTION, useValue: signal(false) },
    ],
  });
  const harness = await RouterTestingHarness.create();
  // Back and Forward lead somewhere, as in the app.
  TestBed.inject(Router).setUpLocationChangeListener();
  const settled = async () => {
    // The router follows a step in the history of the browser one task later.
    await new Promise((next) => setTimeout(next));
    await harness.fixture.whenStable();
  };
  const page = () => harness.routeNativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) => [
    ...page().querySelectorAll<T>(selector),
  ];

  return {
    router: TestBed.inject(Router),
    scene: TestBed.inject(SceneStore),
    place: TestBed.inject(Place),
    build: TestBed.inject(BuildStore),
    /** The open questions to the API, by car. */
    questions,
    sent,
    settled,
    page,
    all,
    text: (selector: string) => words(page().querySelector(selector)),
    go: async (address: string) => {
      await harness.navigateByUrl(address);
      await settled();
    },
    click: async (element: HTMLElement | null | undefined) => {
      if (!element) {
        throw new Error('There is nothing to click.');
      }
      element.click();
      await settled();
    },
    /** Whether the page has taken the key, so that the browser does nothing with it. */
    press: async (key: string, on: EventTarget = document.body): Promise<boolean> => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      on.dispatchEvent(event);
      await settled();
      return event.defaultPrevented;
    },
    answer: async (slug: string, latest: LatestCar) => {
      questions[slug].next(latest);
      await settled();
    },
    /** A tab of the panel, by its words. */
    tab: (name: string) =>
      all<HTMLAnchorElement>('.tabs a').find((tab) => words(tab)?.startsWith(name)),
    /** The button of a view, by the name that a screen reader reads. */
    view: (name: string) =>
      all<HTMLButtonElement>('[aria-label=Views] button').find(
        (button) => words(button.querySelector(':not([aria-hidden])') ?? button) === name,
      ),
    /** A button or a link, by how its words begin. */
    button: (name: string) =>
      all<HTMLElement>('button, a.button').find((button) => words(button)?.startsWith(name)),
    /** The radio button of an option, by what a screen reader reads for it. */
    radio: (name: string) =>
      all<HTMLInputElement>('input[type=radio]').find(
        (input) => words(input.closest('label')) === name,
      ),
  };
}

export type Site = Awaited<ReturnType<typeof openTheSite>>;
