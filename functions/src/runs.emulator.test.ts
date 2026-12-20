import { createHousehold, joinHousehold, leaveHousehold } from './households.js';
import { cancelRun, STALE_RUN_MS, startRun } from './runs.js';
import { asha, ben, chen, clearFirestore, emulatorDb } from './test/emulator.js';

const db = emulatorDb();

beforeEach(clearFirestore);

async function flat(): Promise<string> {
  const { householdId, inviteCode } = await createHousehold(db, asha, { name: 'Flat 4B' });
  await joinHousehold(db, ben, { code: inviteCode });
  return householdId;
}

describe('startRun', () => {
  it('opens a run and shows it on the household', async () => {
    const hid = await flat();
    const { runId, resumed } = await startRun(db, ben, { householdId: hid });
    expect(resumed).toBe(false);

    const household = (await db.doc(`households/${hid}`).get()).data();
    expect(household?.['activeRun']).toMatchObject({ id: runId, shopperId: 'ben', shopperName: 'Ben' });
    const run = (await db.doc(`households/${hid}/runs/${runId}`).get()).data();
    expect(run).toMatchObject({ shopperId: 'ben', status: 'shopping', endedAt: null });
  });

  it('pressing it again on your own run picks the same run back up', async () => {
    const hid = await flat();
    const first = await startRun(db, ben, { householdId: hid });
    const again = await startRun(db, ben, { householdId: hid });
    expect(again).toEqual({ runId: first.runId, resumed: true });
  });

  it('only one roommate can be at the shop at a time, with a message that says who', async () => {
    const hid = await flat();
    await startRun(db, ben, { householdId: hid });
    await expect(startRun(db, asha, { householdId: hid })).rejects.toThrow(
      "Ben is already at the shop. Add what you need to the list and they'll see it.",
    );
  });

  it('two roommates starting at the same moment: exactly one wins', async () => {
    const hid = await flat();
    const results = await Promise.allSettled([
      startRun(db, asha, { householdId: hid }),
      startRun(db, ben, { householdId: hid }),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    const runs = await db.collection(`households/${hid}/runs`).get();
    expect(runs.size).toBe(1);
  });

  it('a run left open for hours can be taken over', async () => {
    const hid = await flat();
    const old = await startRun(db, ben, { householdId: hid });
    const later = () => Date.now() + STALE_RUN_MS + 1000;
    const fresh = await startRun(db, asha, { householdId: hid }, later);
    expect(fresh.runId).not.toBe(old.runId);
    expect((await db.doc(`households/${hid}/runs/${old.runId}`).get()).get('status')).toBe('cancelled');
  });

  it('outsiders cannot start a run', async () => {
    const hid = await flat();
    await expect(startRun(db, chen, { householdId: hid })).rejects.toThrow("You're not in that household.");
  });
});

describe('cancelRun', () => {
  it('the shopper can stop their run, which frees the lock', async () => {
    const hid = await flat();
    const { runId } = await startRun(db, ben, { householdId: hid });
    expect(await cancelRun(db, ben, { householdId: hid, runId })).toEqual({ cancelled: true });
    expect((await db.doc(`households/${hid}`).get()).get('activeRun')).toBeNull();
    expect((await db.doc(`households/${hid}/runs/${runId}`).get()).get('status')).toBe('cancelled');
    await expect(startRun(db, asha, { householdId: hid })).resolves.toMatchObject({ resumed: false });
  });

  it("someone else can't stop your run", async () => {
    const hid = await flat();
    const { runId } = await startRun(db, ben, { householdId: hid });
    await expect(cancelRun(db, asha, { householdId: hid, runId })).rejects.toThrow('Only Ben can stop their shop run.');
  });

  it('stopping a run that already ended does nothing', async () => {
    const hid = await flat();
    const { runId } = await startRun(db, ben, { householdId: hid });
    await cancelRun(db, ben, { householdId: hid, runId });
    expect(await cancelRun(db, ben, { householdId: hid, runId })).toEqual({ cancelled: false });
  });
});

it('leaving the house mid-shop frees the lock', async () => {
  const hid = await flat();
  await startRun(db, ben, { householdId: hid });
  await leaveHousehold(db, ben, { householdId: hid });
  expect((await db.doc(`households/${hid}`).get()).get('activeRun')).toBeNull();
});
