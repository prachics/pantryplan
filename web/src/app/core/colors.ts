// Each roommate gets a fixed colour, the same on every device, picked from their uid.
// The palette is chosen to read well as small avatars on the paper background.
export const ROOMMATE_COLORS = ['#256841', '#e0563a', '#3b6fb6', '#b4528c', '#c98a12', '#6a4fb3', '#1f8a8a', '#8a5a2b'];

export function roommateColor(uid: string, memberIds: string[] = []): string {
  // Prefer the join order so a household's first 8 people never share a colour.
  const index = memberIds.indexOf(uid);
  if (index >= 0) return ROOMMATE_COLORS[index % ROOMMATE_COLORS.length];
  let hash = 0;
  for (const ch of uid) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return ROOMMATE_COLORS[hash % ROOMMATE_COLORS.length];
}

export function initials(name: string): string {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .map((w) => w[0])
      .join('')
      .slice(0, 2)
      .toUpperCase() || '?'
  );
}
