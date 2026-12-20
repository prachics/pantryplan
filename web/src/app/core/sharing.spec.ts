import { describe, expect, it } from 'vitest';
import { payers, shareKind, shareLabel, toggleSharer } from './sharing';

const names: Record<string, string> = { asha: 'Asha', ben: 'Ben', chen: 'Chen' };
const nameOf = (uid: string) => names[uid] ?? '?';

describe('sharing', () => {
  it('reads the kind from the sharers list', () => {
    expect(shareKind({ addedBy: 'asha', sharers: [] })).toBe('house');
    expect(shareKind({ addedBy: 'asha', sharers: ['asha'] })).toBe('mine');
    expect(shareKind({ addedBy: 'asha', sharers: ['ben'] })).toBe('some');
    expect(shareKind({ addedBy: 'asha', sharers: ['asha', 'ben'] })).toBe('some');
  });

  it('labels items from the viewer’s point of view', () => {
    expect(shareLabel({ addedBy: 'asha', sharers: [] }, 'asha', nameOf)).toBe('House');
    expect(shareLabel({ addedBy: 'asha', sharers: ['asha'] }, 'asha', nameOf)).toBe('Mine');
    expect(shareLabel({ addedBy: 'asha', sharers: ['asha'] }, 'ben', nameOf)).toBe("Asha's");
    expect(shareLabel({ addedBy: 'asha', sharers: ['ben', 'asha'] }, 'asha', nameOf)).toBe('You + Ben');
    expect(shareLabel({ addedBy: 'asha', sharers: ['asha', 'ben', 'chen'] }, 'chen', nameOf)).toBe('You + 2 more');
  });

  it('a house item is paid by everyone, a shared one only by its sharers', () => {
    expect(payers({ addedBy: 'asha', sharers: [] }, ['asha', 'ben', 'chen'])).toEqual(['asha', 'ben', 'chen']);
    expect(payers({ addedBy: 'asha', sharers: ['asha', 'ben'] }, ['asha', 'ben', 'chen'])).toEqual(['asha', 'ben']);
    // Someone who left the house no longer pays.
    expect(payers({ addedBy: 'asha', sharers: ['asha', 'dev'] }, ['asha', 'ben'])).toEqual(['asha']);
  });

  it('toggles people in and out', () => {
    expect(toggleSharer([], 'ben')).toEqual(['ben']);
    expect(toggleSharer(['asha', 'ben'], 'ben')).toEqual(['asha']);
  });
});
