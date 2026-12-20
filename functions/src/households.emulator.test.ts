import { createHousehold, joinHousehold, leaveHousehold, MAX_MEMBERS, requireMember } from './households.js';
import { asha, ben, chen, clearFirestore, emulatorDb } from './test/emulator.js';

const db = emulatorDb();

beforeEach(clearFirestore);

describe('createHousehold', () => {
  it('creates the household with the caller as owner and only member', async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: '  Flat 4B ' });

    const household = (await db.doc(`households/${householdId}`).get()).data();
    expect(household).toMatchObject({
      name: 'Flat 4B',
      ownerId: 'asha',
      memberIds: ['asha'],
      members: { asha: { name: 'Asha' } },
      inviteCode,
    });
    const code = await db.doc(`inviteCodes/${inviteCode}`).get();
    expect(code.get('householdId')).toBe(householdId);
  });

  it('rejects a missing or too-long name with a message that says what to do', async () => {
    await expect(createHousehold(db, asha, { name: '   ' })).rejects.toThrow(
      'Give your household a name of 1 to 40 characters, like "Flat 4B".',
    );
    await expect(createHousehold(db, asha, { name: 'x'.repeat(41) })).rejects.toThrow('1 to 40 characters');
    await expect(createHousehold(db, asha, null)).rejects.toThrow('1 to 40 characters');
  });

  it('picks a new code when the first one is taken', async () => {
    const first = await createHousehold(db, asha, { name: 'One' }, () => 0);
    expect(first.inviteCode).toBe('AAAAAA');
    const values = [0, 0, 0, 0, 0, 0, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5];
    const second = await createHousehold(db, ben, { name: 'Two' }, () => values.shift() ?? 0.5);
    expect(second.inviteCode).not.toBe('AAAAAA');
  });
});

describe('joinHousehold', () => {
  it('adds the caller with their name, using a messy code', async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
    const messy = `${inviteCode.slice(0, 3).toLowerCase()}-${inviteCode.slice(3)}`;

    const result = await joinHousehold(db, ben, { code: messy });

    expect(result).toEqual({ householdId, name: 'Flat 4B' });
    const household = (await db.doc(`households/${householdId}`).get()).data();
    expect(household?.['memberIds']).toEqual(['asha', 'ben']);
    expect(household?.['members']).toEqual({ asha: { name: 'Asha' }, ben: { name: 'Ben' } });
  });

  it('is harmless to join twice', async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
    await joinHousehold(db, asha, { code: inviteCode });
    const household = (await db.doc(`households/${householdId}`).get()).data();
    expect(household?.['memberIds']).toEqual(['asha']);
  });

  it('explains a badly formed code and an unknown code differently', async () => {
    await expect(joinHousehold(db, ben, { code: 'abc' })).rejects.toThrow(
      'Invite codes are 6 letters and numbers, like "K7QM3P".',
    );
    await expect(joinHousehold(db, ben, { code: 'ZZZZZZ' })).rejects.toThrow(
      "That invite code doesn't match a household. Check it with your roommate.",
    );
  });

  it(`stops at ${MAX_MEMBERS} people`, async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Big house' });
    const ids = Array.from({ length: MAX_MEMBERS }, (_, i) => `p${i}`);
    await db.doc(`households/${householdId}`).update({ memberIds: ids });
    await expect(joinHousehold(db, chen, { code: inviteCode })).rejects.toThrow(
      'This household is full (12 people). Ask someone to leave first.',
    );
  });
});

describe('leaveHousehold', () => {
  it('removes the caller and hands ownership to the next member', async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
    await joinHousehold(db, ben, { code: inviteCode });

    const result = await leaveHousehold(db, asha, { householdId });

    expect(result).toEqual({ deleted: false });
    const household = (await db.doc(`households/${householdId}`).get()).data();
    expect(household?.['memberIds']).toEqual(['ben']);
    expect(household?.['members']).toEqual({ ben: { name: 'Ben' } });
    expect(household?.['ownerId']).toBe('ben');
  });

  it('deletes the household, its list, meals and invite code when the last person leaves', async () => {
    const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
    await db.collection(`households/${householdId}/items`).add({ name: 'Milk' });
    await db.collection(`households/${householdId}/meals`).add({ title: 'Dal' });

    const result = await leaveHousehold(db, asha, { householdId });

    expect(result).toEqual({ deleted: true });
    expect((await db.doc(`households/${householdId}`).get()).exists).toBe(false);
    expect((await db.collection(`households/${householdId}/items`).get()).size).toBe(0);
    expect((await db.collection(`households/${householdId}/meals`).get()).size).toBe(0);
    expect((await db.doc(`inviteCodes/${inviteCode}`).get()).exists).toBe(false);
  });

  it("refuses when the caller isn't a member", async () => {
    const { householdId } = await createHousehold(db, asha, { name: 'Flat 4B' });
    await expect(leaveHousehold(db, ben, { householdId })).rejects.toThrow("You're not in that household.");
    await expect(leaveHousehold(db, ben, {})).rejects.toThrow('Say which household to leave.');
  });
});

describe('requireMember', () => {
  it('lets members through and stops everyone else', async () => {
    const { householdId } = await createHousehold(db, asha, { name: 'Flat 4B' });
    await expect(requireMember(db, 'asha', householdId)).resolves.toMatchObject({ name: 'Flat 4B' });
    await expect(requireMember(db, 'ben', householdId)).rejects.toThrow("You're not in that household.");
  });
});
