import { createSeedStoreState } from '../../shared/seedData.ts';
import type { StoreDatabaseState } from '../../shared/types.ts';

export interface IStoreRepository {
  getState(uid: string): StoreDatabaseState;
  hydrateState(uid: string, nextState: StoreDatabaseState): StoreDatabaseState;
  saveState(uid: string, nextState: StoreDatabaseState): void;
  resetDemoState(uid: string): StoreDatabaseState;
}

class MemoryTenantStoreRepository implements IStoreRepository {
  private readonly states = new Map<string, StoreDatabaseState>();

  getState(uid: string): StoreDatabaseState {
    const existing = this.states.get(uid);
    if (existing) {
      return structuredClone(existing);
    }
    const seeded = createSeedStoreState();
    this.states.set(uid, seeded);
    return structuredClone(seeded);
  }

  hydrateState(uid: string, nextState: StoreDatabaseState): StoreDatabaseState {
    const cloned = structuredClone(nextState);
    this.states.set(uid, cloned);
    return structuredClone(cloned);
  }

  saveState(uid: string, nextState: StoreDatabaseState): void {
    this.states.set(uid, structuredClone(nextState));
  }

  resetDemoState(uid: string): StoreDatabaseState {
    const current = this.getState(uid);
    const seed = createSeedStoreState(current.shopProfile);
    this.saveState(uid, seed);
    return this.getState(uid);
  }
}

export const storeRepository: IStoreRepository = new MemoryTenantStoreRepository();
