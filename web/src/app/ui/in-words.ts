const WORDS = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'];

/** A small number as a word, such as "five". A larger one stays in figures. */
export const inWords = (count: number): string => WORDS[count] ?? String(count);

/** The same at the beginning of a sentence. */
export const inWordsFirst = (count: number): string =>
  inWords(count).replace(/^./, (letter) => letter.toUpperCase());
