import { firebaseConfig, loadFirebaseConfig } from './firebase-config';

describe('loadFirebaseConfig', () => {
  it('uses the emulator config locally, without asking the network', async () => {
    const fetchFn = vi.fn();
    const config = await loadFirebaseConfig(fetchFn as unknown as typeof fetch);
    expect(config.projectId).toBe('demo-pantryplan');
    expect(fetchFn).not.toHaveBeenCalled();
    expect(firebaseConfig().projectId).toBe('demo-pantryplan');
  });
});
