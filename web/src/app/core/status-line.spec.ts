import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { PAGE_COMMIT } from '../data/page-commit';
import { PartState, StatusStore } from '../data/status-store';
import { StatusLine } from './status-line';

describe('StatusLine', () => {
  const api = signal<PartState>('ok');
  const database = signal<PartState>('ok');
  const apiCommit = signal<string | null>(null);
  let line: ComponentFixture<StatusLine>;

  beforeEach(async () => {
    api.set('ok');
    database.set('ok');
    apiCommit.set('3ff66f4');
    TestBed.configureTestingModule({
      providers: [
        { provide: StatusStore, useValue: { api, database, apiCommit } },
        { provide: PAGE_COMMIT, useValue: '3ff66f4' },
      ],
    });
    line = TestBed.createComponent(StatusLine);
    await line.whenStable();
  });

  /** Reads the line the way a visitor does: a name and what stands next to it. */
  const read = () => {
    const page = line.nativeElement as HTMLElement;
    return [...page.querySelectorAll('dt')].map(
      (name) => `${name.textContent.trim()}: ${name.nextElementSibling?.textContent?.trim()}`,
    );
  };

  it('names the API, the database and the commit', () => {
    expect(read()).toEqual(['API: ok', 'Database: ok', 'Commit: 3ff66f4']);
  });

  it.each<[PartState, string]>([
    ['checking', 'checking'],
    ['ok', 'ok'],
    ['waking', 'waking up'],
    ['unreachable', 'not reachable'],
    ['unknown', 'unknown'],
  ])('says in words what "%s" means', async (state, words) => {
    api.set(state);
    database.set(state);
    await line.whenStable();

    expect(read().slice(0, 2)).toEqual([`API: ${words}`, `Database: ${words}`]);
  });

  it('shows only the commit of the page while the API has not named its own', async () => {
    apiCommit.set(null);
    await line.whenStable();

    expect(read()).toContain('Commit: 3ff66f4');
  });

  it('shows both commits when page and API were built from different ones', async () => {
    apiCommit.set('d5b1c86');
    await line.whenStable();

    // The spaces before the brackets never break, so that on a phone no commit loses its name.
    expect(read()).toContain('Commit: 3ff66f4\u00a0(page), d5b1c86\u00a0(API)');
  });

  it('is read out by a screen reader when it changes', () => {
    expect((line.nativeElement as HTMLElement).querySelector('[role=status] dl')).not.toBeNull();
  });
});
