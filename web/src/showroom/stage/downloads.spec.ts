import { Downloads } from './downloads';

describe('Downloads', () => {
  let told: string[];
  let downloads: Downloads;

  beforeEach(() => {
    told = [];
    downloads = new Downloads(({ loaded, total }) => told.push(`${loaded} of ${total}`));
  });

  it('knows from the start how much there is when the page says how large the files are', () => {
    downloads.know({ 'hall.glb': 600, 'light.webp': 300, 'hero.glb': 5000 });
    downloads.waitFor(['hall.glb', 'light.webp']);
    downloads.count('hall.glb', 200, 600);
    downloads.count('light.webp', 300, 300);
    downloads.count('hall.glb', 600, 600);

    expect(told).toEqual(['0 of 900', '200 of 900', '500 of 900', '900 of 900']);
  });

  it('names no total while a file has not said how large it is', () => {
    downloads.waitFor(['hall.glb', 'light.webp']);
    downloads.count('hall.glb', 200, 600);
    downloads.count('light.webp', 0, 300);

    expect(told).toEqual(['200 of 0', '200 of 900']);
  });

  it('believes the page more than the server, which may have packed a file once more', () => {
    downloads.know({ 'hall.glb': 600 });
    downloads.waitFor(['hall.glb']);
    downloads.count('hall.glb', 650, 700);

    expect(told).toEqual(['0 of 600', '600 of 600']);
  });

  it('counts only what the visitor waits for, also what has come before they did', () => {
    downloads.know({ 'hall.glb': 600, 'far.glb': 100 });
    downloads.waitFor(['hall.glb']);
    downloads.count('hall.glb', 600, 600);
    downloads.count('far.glb', 40, 100);
    expect(told).toEqual(['0 of 600', '600 of 600']);

    downloads.waitFor(['hall.glb', 'far.glb']);
    downloads.count('far.glb', 100, 100);

    expect(told.slice(2)).toEqual(['640 of 700', '700 of 700']);
  });

  it('says nothing twice', () => {
    downloads.know({ 'hall.glb': 600 });
    downloads.waitFor(['hall.glb']);
    downloads.waitFor(['hall.glb']);
    downloads.count('hall.glb', 0, 600);

    expect(told).toEqual(['0 of 600']);
  });
});
