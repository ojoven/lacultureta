/** Lower case without accents, so that "musica" finds "Música". */
const fold = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
/** True when the text contains every word of the query, in any order. A query without words finds nothing. */
export function containsWords(text: string, query: string) {
  const folded = fold(text), words = fold(query).split(/\s+/).filter(Boolean);
  return words.length > 0 && words.every(word => folded.includes(word));
}
