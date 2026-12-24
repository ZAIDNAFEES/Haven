import type {
  EmergencyProfile,
  GeneratedAssetRecord,
  SafetyEvent,
  SafeWalkSession,
} from '../types/pulse';

const DB_NAME = 'pulseid_db';
const DB_VERSION = 1;

export const STORE_PROFILES = 'profiles';
export const STORE_SESSIONS = 'safetySessions';
export const STORE_EVENTS = 'safetyEvents';
export const STORE_ASSETS = 'assets';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this environment'));
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_PROFILES)) {
        db.createObjectStore(STORE_PROFILES, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_SESSIONS)) {
        db.createObjectStore(STORE_SESSIONS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_EVENTS)) {
        db.createObjectStore(STORE_EVENTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_ASSETS)) {
        db.createObjectStore(STORE_ASSETS, { keyPath: 'id' });
      }
    };

    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
  });
}

async function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>
): Promise<T> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(storeName, mode);
    const store = tx.objectStore(storeName);
    const req = action(store);

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error(`IndexedDB operation failed on ${storeName}`));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function dbGetAllProfiles(): Promise<EmergencyProfile[]> {
  try {
    const items = await withStore<EmergencyProfile[]>(STORE_PROFILES, 'readonly', (s) => s.getAll());
    return Array.isArray(items) ? items.sort((a, b) => a.createdAt - b.createdAt) : [];
  } catch {
    return [];
  }
}

export async function dbPutProfile(profile: EmergencyProfile): Promise<void> {
  await withStore(STORE_PROFILES, 'readwrite', (s) => s.put(profile));
}

export async function dbDeleteProfile(id: string): Promise<void> {
  await withStore(STORE_PROFILES, 'readwrite', (s) => s.delete(id));
}

export async function dbReplaceAllProfiles(profiles: EmergencyProfile[]): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_PROFILES, 'readwrite');
    const store = tx.objectStore(STORE_PROFILES);
    store.clear();
    profiles.forEach((p) => store.put(p));
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to save profiles'));
    };
  });
}

export async function dbGetActiveSafeWalk(): Promise<SafeWalkSession | null> {
  try {
    const session = await withStore<SafeWalkSession | undefined>(
      STORE_SESSIONS,
      'readonly',
      (s) => s.get('active')
    );
    return session && session.isActive ? session : null;
  } catch {
    return null;
  }
}

export async function dbSaveActiveSafeWalk(session: SafeWalkSession | null): Promise<void> {
  if (!session) {
    await withStore(STORE_SESSIONS, 'readwrite', (s) => s.delete('active'));
  } else {
    await withStore(STORE_SESSIONS, 'readwrite', (s) => s.put({ ...session, id: 'active' }));
  }
}

export async function dbGetSafetyEvents(): Promise<SafetyEvent[]> {
  try {
    const items = await withStore<SafetyEvent[]>(STORE_EVENTS, 'readonly', (s) => s.getAll());
    return Array.isArray(items) ? items.sort((a, b) => b.timestamp - a.timestamp) : [];
  } catch {
    return [];
  }
}

export async function dbAddSafetyEvent(event: SafetyEvent): Promise<void> {
  await withStore(STORE_EVENTS, 'readwrite', (s) => s.put(event));
}

export async function dbClearSafetyEvents(): Promise<void> {
  await withStore(STORE_EVENTS, 'readwrite', (s) => s.clear());
}

export async function dbSaveAsset(asset: GeneratedAssetRecord): Promise<void> {
  await withStore(STORE_ASSETS, 'readwrite', (s) => s.put(asset));
}

export async function dbGetAsset(id: string): Promise<GeneratedAssetRecord | null> {
  try {
    const item = await withStore<GeneratedAssetRecord | undefined>(
      STORE_ASSETS,
      'readonly',
      (s) => s.get(id)
    );
    return item ?? null;
  } catch {
    return null;
  }
}

export async function dbGetAllAssets(): Promise<GeneratedAssetRecord[]> {
  try {
    const items = await withStore<GeneratedAssetRecord[]>(STORE_ASSETS, 'readonly', (s) =>
      s.getAll()
    );
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

export async function dbClearAllData(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(
      [STORE_PROFILES, STORE_SESSIONS, STORE_EVENTS, STORE_ASSETS],
      'readwrite'
    );
    tx.objectStore(STORE_PROFILES).clear();
    tx.objectStore(STORE_SESSIONS).clear();
    tx.objectStore(STORE_EVENTS).clear();
    tx.objectStore(STORE_ASSETS).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error ?? new Error('Failed to clear IndexedDB'));
    };
  });
}

export async function dbEstimateUsageKB(): Promise<number> {
  try {
    const [profiles, events, assets, session] = await Promise.all([
      dbGetAllProfiles(),
      dbGetSafetyEvents(),
      dbGetAllAssets(),
      dbGetActiveSafeWalk(),
    ]);
    const serialized = JSON.stringify({ profiles, events, assets, session });
    return Math.max(1, Math.round((serialized.length * 2) / 1024));
  } catch {
    return 0;
  }
}
