import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { NEVER, of } from 'rxjs';
import { EngineEvents, MARKS } from '../../showroom/contract';
import { ScriptedShowroom } from '../../showroom/scripted-showroom.testing';
import { App } from '../app';
import { routes } from '../app.routes';
import { catalogue } from '../data/catalogue.testing';
import { CatalogueRepository } from '../data/catalogue-repository';
import { PAGE_COMMIT } from '../data/page-commit';
import { SceneStore } from '../data/scene-store';
import { DEVICE } from './bench';
import { START_ENGINE } from './showroom-engine';

const porsche = 'porsche-911-turbo-1975';
const second: EngineEvents['measured'] = {
  frameMs: 16.7,
  slowestFrameMs: 33.3,
  graphicsMs: null,
  drawCalls: 143,
  triangles: 375_546,
  pixels: { width: 780, height: 1328 },
};

describe('Bench', () => {
  let engine: ScriptedShowroom;
  let app: ComponentFixture<App>;
  let screenLock: { asked: string[]; released: number };
  /** The frames of the first picture, which the loading screen covers. */
  let covered: number;

  beforeEach(() => {
    // The tests of all files share one browser, and its clock keeps what another file has marked.
    performance.clearMarks();
    covered = 2;
    engine = new ScriptedShowroom();
    screenLock = { asked: [], released: 0 };
    vi.stubGlobal('navigator', {
      ...navigator,
      wakeLock: {
        request: async (what: string) => {
          screenLock.asked.push(what);
          return { release: async () => void screenLock.released++ };
        },
      },
    });
    const [car] = catalogue.cars;
    const onlyThePorsche = {
      ...catalogue,
      cars: [car],
      showroom: { bays: catalogue.showroom.bays.slice(0, 1) },
    };
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        {
          provide: CatalogueRepository,
          useValue: { load: () => of(onlyThePorsche), latest: () => NEVER },
        },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
        { provide: START_ENGINE, useValue: () => Promise.resolve(engine) },
        { provide: DEVICE, useValue: () => ['A graphics card', 'A browser'] },
      ],
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  const open = async (address: string) => {
    app = TestBed.createComponent(App);
    await TestBed.inject(Router).navigateByUrl(address);
    await app.whenStable();
  };
  const page = () => app.nativeElement as HTMLElement;
  const bench = () => page().querySelector('app-bench');
  const report = () => bench()?.querySelector('pre')?.textContent ?? null;
  const words = () => bench()?.textContent.replace(/\s+/g, ' ').trim();
  const url = () => TestBed.inject(Router).url;
  const sent = () => engine.told.filter((command) => command.startsWith('go to'));

  /** The engine arrives where it was sent, and shows frames for a second. */
  const arrive = async () => {
    engine.say('arrived', TestBed.inject(SceneStore).destination()!);
    engine.say('measured', second);
    for (let frame = 0; frame < 10 + covered; frame++) {
      engine.say('frame', { ms: 100, loading: false });
    }
    covered = 0;
    await app.whenStable();
  };
  const play = async () => {
    for (let stops = 0; stops < 20 && report() === null; stops++) {
      await arrive();
    }
  };

  it('leads the engine to the street, through the opening, to every view of the car, and back', async () => {
    await open('/?bench');

    await play();

    expect(sent()).toEqual([
      'go to entrance',
      'go to hall 0',
      `go to car ${porsche} three-quarter`,
      `go to configure ${porsche} three-quarter`,
      `go to configure ${porsche} front`,
      `go to configure ${porsche} side`,
      `go to configure ${porsche} rear`,
      `go to configure ${porsche} top`,
      `go to configure ${porsche} detail`,
      // The hall opens where the visitor has left it, and that is at the car now.
      'go to hall 1',
    ]);
  });

  it('begins on the street too when it was asked for in the hall, where a second visit starts', async () => {
    await open('/hall?bench');

    expect(url()).toBe('/');
  });

  it('says where it is, and goes on only when the camera stands there', async () => {
    await open('/?bench');
    expect(words()).toBe('Bench, 1 of 10: Street');

    await arrive();

    expect(words()).toBe('Bench, 2 of 10: Opening');
    engine.say('frame', { ms: 5000, loading: false });
    await app.whenStable();
    expect(words()).toBe('Bench, 2 of 10: Opening');
  });

  it('leaves no trace in the history, so that Back leads to where the visitor came from', async () => {
    await open('/?bench');
    const before = history.length;

    await play();

    expect(history.length).toBe(before);
  });

  it('shows at the end what it measured, on which version, level and device', async () => {
    await open('/?bench');
    engine.say('quality', { level: 'high', reason: 'start' });

    await play();

    const lines = report()!.split('\n');
    expect(lines[0]).toMatch(/^Longhall bench, \d{4}-\d\d-\d\d \d\d:\d\d, commit 3ff66f4$/);
    expect(lines[1]).toBe(
      `High, 780 × 1328 pixels on a page of ${innerWidth} × ${innerHeight} at ${devicePixelRatio}`,
    );
    expect(lines.slice(2, 5)).toEqual(['A graphics card', 'A browser', '']);
    expect(lines).toContain('Street              100.0 100.0  100.0     0');
    expect(lines).toContain('Most triangles: 375,546 (Street).');
  });

  it('says when the first words and the hall showed, and how much had come over the line by then', async () => {
    const file = (responseEnd: number, transferSize: number) => ({ responseEnd, transferSize });
    const entries: Record<string, object[]> = {
      'first-contentful-paint': [{ startTime: 1234 }],
      [MARKS.files]: [{ startTime: 1810 }],
      [MARKS.shown]: [{ startTime: 2060 }],
      navigation: [file(300, 2_000)],
      resource: [file(700, 120_000), file(1100, 8_000), file(2400, 900_000)],
    };
    vi.stubGlobal('performance', {
      now: () => 0,
      getEntriesByName: (name: string) => entries[name] ?? [],
      getEntriesByType: (type: string) => entries[type],
    });
    await open('/?bench');

    await play();

    expect(report()!.split('\n').slice(2, 7)).toEqual([
      'A graphics card',
      'A browser',
      'First words after 1.2 s, with 0.13 MB loaded until then',
      'Hall shown after 2.06 s, 0.25 s after the last file it needs',
      '',
    ]);
  });

  it('names every level that the run went through', async () => {
    await open('/?bench');
    engine.say('quality', { level: 'medium', reason: 'start' });
    await arrive();
    engine.say('quality', { level: 'low', reason: 'slow' });

    await play();

    expect(report()!.split('\n')[1]).toMatch(/^Medium, then Low, 780 × 1328 pixels/);
  });

  it('copies the report on a click, and says so', async () => {
    const copied: string[] = [];
    vi.stubGlobal('navigator', {
      ...navigator,
      clipboard: { writeText: async (text: string) => void copied.push(text) },
    });
    await open('/?bench');
    await play();

    const copy = [...bench()!.querySelectorAll('button')].find(
      ({ textContent }) => textContent.trim() === 'Copy',
    );
    copy?.click();
    await app.whenStable();

    expect(copied).toEqual([report()]);
    expect(copy?.textContent.trim()).toBe('Copied');
  });

  it('offers another run on each level, in a page that opens anew', async () => {
    await open('/?bench');
    await play();

    const links = [...bench()!.querySelectorAll('a')];

    expect(links.map((link) => [link.textContent.trim(), link.getAttribute('href')])).toEqual([
      ['Again on High', '/?bench&quality=high'],
      ['Again on Medium', '/?bench&quality=medium'],
      ['Again on Low', '/?bench&quality=low'],
    ]);
  });

  it('keeps the screen of a phone on until it is done', async () => {
    await open('/?bench');
    expect(screenLock).toEqual({ asked: ['screen'], released: 0 });

    await play();

    expect(screenLock).toEqual({ asked: ['screen'], released: 1 });
  });
});
