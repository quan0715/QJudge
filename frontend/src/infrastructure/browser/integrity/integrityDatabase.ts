const DATABASE_VERSION = 3;
export const RECORDS_STORE = "records";
export const META_STORE = "meta";
export const EVIDENCE_DESCRIPTORS_STORE = "evidenceDescriptors";
export const EVIDENCE_BLOBS_STORE = "evidenceBlobs";

export const requestResult = <T>(request: IDBRequest<T>): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
  });

export const transactionDone = (transaction: IDBTransaction): Promise<void> =>
  new Promise<void>((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error("IndexedDB transaction failed"));
    transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
  });

const ensureIntegrityStores = (database: IDBDatabase): void => {
  if (!database.objectStoreNames.contains(RECORDS_STORE)) {
    const records = database.createObjectStore(RECORDS_STORE, {
      keyPath: ["runId", "deviceId", "seq"],
    });
    records.createIndex("batchId", "batchId", { unique: false });
    records.createIndex("acked", "acked", { unique: false });
  }
  if (!database.objectStoreNames.contains(META_STORE)) {
    database.createObjectStore(META_STORE, {
      keyPath: ["runId", "deviceId"],
    });
  }
  if (!database.objectStoreNames.contains(EVIDENCE_DESCRIPTORS_STORE)) {
    database.createObjectStore(EVIDENCE_DESCRIPTORS_STORE, {
      keyPath: ["runId", "deviceId", "localDescriptorId"],
    });
  }
  if (!database.objectStoreNames.contains(EVIDENCE_BLOBS_STORE)) {
    database.createObjectStore(EVIDENCE_BLOBS_STORE, {
      keyPath: ["runId", "deviceId", "localDescriptorId"],
    });
  }
};

export const openDatabase = (name: string, errorMessage: string): Promise<IDBDatabase> =>
  new Promise<IDBDatabase>((resolve, reject) => {
    if (typeof indexedDB === "undefined") {
      reject(new Error("IndexedDB is required for the integrity outbox"));
      return;
    }
    const request = indexedDB.open(name, DATABASE_VERSION);
    request.onupgradeneeded = (event) => {
      ensureIntegrityStores(request.result);
      if (event.oldVersion > 0 && event.oldVersion < DATABASE_VERSION) {
        for (const storeName of request.result.objectStoreNames) {
          request.transaction?.objectStore(storeName).clear();
        }
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error(errorMessage));
  });
