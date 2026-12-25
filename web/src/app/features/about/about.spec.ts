import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { About } from './about';

describe('About', () => {
  const open = async () => {
    // Nothing else is provided: the page asks neither the catalogue nor the API for anything.
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const about = TestBed.createComponent(About);
    await about.whenStable();
    return about.nativeElement as HTMLElement;
  };
  const words = (element: Element | null) => element?.textContent.replace(/\s+/g, ' ').trim() ?? '';
  /** The part of the page below a heading. */
  const part = (page: Element, heading: string) =>
    [...page.querySelectorAll('section')].find(
      (section) => words(section.querySelector('h2')) === heading,
    ) ?? null;
  const links = (element: Element | null) =>
    [...(element?.querySelectorAll('a') ?? [])].map((link) => link.getAttribute('href'));

  it('says that this is a portfolio project, that nothing is for sale and that prices are invented', async () => {
    const what = words(part(await open(), 'What it is'));

    expect(what).toContain('non-commercial portfolio project');
    expect(what).toContain('Nothing here is for sale');
    expect(what).toContain('prices are invented');
  });

  it('says who made it, with a link', async () => {
    const what = part(await open(), 'What it is');

    expect(words(what)).toContain('Made by Christian Canlas');
    expect(links(what)).toEqual(['https://github.com/canlaschristian']);
  });

  it('names what inspired it, with a link, and says what is not taken from there', async () => {
    const inspired = part(await open(), 'What inspired it');

    expect(words(inspired)).toContain('Bayline');
    expect(links(inspired)).toEqual(['https://github.com/alagappan567/bayline-showcase']);
    expect(words(inspired)).toContain('None of its code, text or pictures is used');
  });

  it('tells how it was built, with links to the makers of the models, the code and the case study', async () => {
    const built = part(await open(), 'How it was built');

    for (const name of [
      'Angular',
      'Three.js',
      'ASP.NET Core',
      'SQL Server',
      'Blender',
      'Claude Code',
    ]) {
      expect(words(built)).toContain(name);
    }
    expect(words(built)).toContain('Claude Code, which wrote most of the code');
    expect(words(built)).toContain("prepared car models in Blender with Claude's scripts");
    expect(links(built)).toEqual([
      '/credits',
      'https://github.com/canlaschristian/car-showcase#readme',
      'https://github.com/canlaschristian/car-showcase/blob/main/docs/case-study.md',
    ]);
  });

  it('says what is counted and what is not, with a link to all of it', async () => {
    const counted = part(await open(), 'What is counted');

    expect(words(counted)).toContain(
      'counts how far visits get, how long the hall took to show, and what fails',
    );
    expect(words(counted)).toContain('the names of the system and the browser');
    expect(words(counted)).toContain('keeps no address and nothing else that says who was here');
    expect(words(counted)).toContain('asks not to be tracked, it notes only what fails');
    expect(links(counted)).toEqual([
      'https://github.com/canlaschristian/car-showcase/blob/main/docs/adr/0022-the-page-tells-its-own-worker-how-a-visit-goes.md',
    ]);
  });

  it('is not affiliated with any car maker, and says where to complain', async () => {
    const makers = part(await open(), 'The cars and their makers');

    expect(words(makers)).toContain('not affiliated with or endorsed by any car maker');
    expect(links(makers)).toEqual(['https://github.com/canlaschristian/car-showcase/issues']);
  });

  it('leads back to the hall', async () => {
    const page = await open();

    expect(words(page.querySelector('a[href="/hall"]'))).toBe('Back to the hall');
  });
});
