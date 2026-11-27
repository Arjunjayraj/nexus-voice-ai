import fs from 'fs';
import path from 'path';
import type { StoreDatabaseState } from '../../shared/types.ts';
import { createSeedStoreState } from './seedData.ts';

export interface IStoreRepository {
  getState(): StoreDatabaseState;
  saveState(nextState: StoreDatabaseState): void;
  resetDemoState(): StoreDatabaseState;
}

class JsonStoreRepository implements IStoreRepository {
  private readonly filePath: string;
  private state: StoreDatabaseState;

  constructor(dataDir = path.resolve(process.cwd(), 'data')) {
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    this.filePath = path.join(dataDir, 'nexus-store.json');
    this.state = this.loadOrSeed();
  }

  private loadOrSeed(): StoreDatabaseState {
    if (fs.existsSync(this.filePath)) {
      try {
        const raw = fs.readFileSync(this.filePath, 'utf-8');
        const parsed = JSON.parse(raw) as StoreDatabaseState;
        if (parsed && Array.isArray(parsed.inventory) && Array.isArray(parsed.transactions)) {
          return parsed;
        }
      } catch {
        // Fall through to re-seed if file is corrupted
      }
    }
    const seed = createSeedStoreState();
    this.persistToDisk(seed);
    return seed;
  }

  private persistToDisk(state: StoreDatabaseState): void {
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
    fs.renameSync(tmpPath, this.filePath);
  }

  getState(): StoreDatabaseState {
    return structuredClone(this.state);
  }

  saveState(nextState: StoreDatabaseState): void {
    this.state = structuredClone(nextState);
    this.persistToDisk(this.state);
  }

  resetDemoState(): StoreDatabaseState {
    const seed = createSeedStoreState();
    this.saveState(seed);
    return this.getState();
  }
}

export const storeRepository: IStoreRepository = new JsonStoreRepository();
