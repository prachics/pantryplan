/**
 * Turn an item name into a key for "is this already on the list?" checks:
 * "  Red Onions " and "red onion" are the same thing.
 */
export function itemKey(name: string): string {
  const words = name.toLowerCase().trim().replace(/\s+/g, ' ').split(' ');
  const last = words.pop() ?? '';
  return [...words, singular(last)].join(' ');
}

function singular(word: string): string {
  if (word.length <= 3) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.endsWith('oes')) return word.slice(0, -2);
  if (word.endsWith('ches') || word.endsWith('shes')) return word.slice(0, -2);
  if (word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}
