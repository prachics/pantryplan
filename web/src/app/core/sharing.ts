/**
 * Who an item is for. Stored on each item as `sharers`, a list of member uids:
 * - empty (or missing): the whole house splits it
 * - just the person who added it: it's theirs alone ("Mine")
 * - anyone else: only those people split it
 * Checkout (step 9) uses the same list to decide who pays.
 */
export type ShareKind = 'house' | 'mine' | 'some';

export interface Shareable {
  addedBy: string;
  sharers: string[];
}

export function shareKind(item: Shareable): ShareKind {
  const s = item.sharers;
  if (s.length === 0) return 'house';
  if (s.length === 1 && s[0] === item.addedBy) return 'mine';
  return 'some';
}

/** Who pays for it: the sharers, or every member for a house item. */
export function payers(item: Shareable, memberIds: string[]): string[] {
  return item.sharers.length ? item.sharers.filter((uid) => memberIds.includes(uid)) : memberIds;
}

/**
 * A short label for the chip on a row, from the viewer's point of view.
 * `nameOf` turns a uid into a first name (or "You" for the viewer).
 */
export function shareLabel(item: Shareable, myUid: string, nameOf: (uid: string) => string): string {
  const kind = shareKind(item);
  if (kind === 'house') return 'House';
  if (kind === 'mine') return item.addedBy === myUid ? 'Mine' : `${nameOf(item.addedBy)}'s`;
  const names = [...item.sharers]
    .sort((a, b) => (a === myUid ? -1 : b === myUid ? 1 : 0))
    .map((uid) => (uid === myUid ? 'You' : nameOf(uid)));
  if (names.length <= 2) return names.join(' + ');
  return `${names[0]} + ${names.length - 1} more`;
}

/** Toggle one person in or out. Removing the last person means the whole house again. */
export function toggleSharer(sharers: string[], uid: string): string[] {
  return sharers.includes(uid) ? sharers.filter((s) => s !== uid) : [...sharers, uid];
}
