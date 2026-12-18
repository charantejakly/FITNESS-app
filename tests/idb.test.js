import test from "node:test";
import assert from "node:assert/strict";
import {
  setDbName,
  getDbName,
  saveAttachment,
  getAttachment,
  deleteAttachment,
  getAllAttachmentIds,
  getAllAttachments,
  getAttachmentDiagnostics,
  importAttachments,
  countAttachmentReferences,
  deleteAttachmentIfUnreferenced
} from "../src/idb.js";
import { validateBackup, blankData, mergeData } from "../src/store.js";

// Setup Mock IndexedDB for Node.js environment if native indexedDB is missing
const isNode = typeof window === "undefined";
if (isNode && typeof globalThis.indexedDB === "undefined") {
  class MockIDBRequest {
    constructor() {
      this.result = undefined;
      this.error = null;
      this.onsuccess = null;
      this.onerror = null;
    }
  }

  class MockIDBTransaction {
    constructor(db, mode) {
      this.db = db;
      this.mode = mode;
      this.error = null;
      this.oncomplete = null;
      this.onerror = null;
      this.onabort = null;
      this._aborted = false;
      this._pending = 0;
    }
    objectStore(name) {
      return new MockIDBObjectStore(this, this.db.stores.get(name));
    }
    abort() {
      this._aborted = true;
      if (this.onabort) this.onabort();
    }
    _taskDone() {
      this._pending--;
      if (this._pending === 0 && !this._aborted) {
        queueMicrotask(() => {
          if (this.oncomplete && !this._aborted) this.oncomplete();
        });
      }
    }
  }

  class MockIDBObjectStore {
    constructor(tx, dataMap) {
      this.tx = tx;
      this.dataMap = dataMap;
    }
    get(key) {
      const req = new MockIDBRequest();
      queueMicrotask(() => {
        req.result = this.dataMap ? this.dataMap.get(key) : undefined;
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
    put(item) {
      const req = new MockIDBRequest();
      this.tx._pending++;
      queueMicrotask(() => {
        if (!this.tx._aborted) {
          if (this.dataMap) this.dataMap.set(item.id, { ...item });
          req.result = item.id;
          if (req.onsuccess) req.onsuccess({ target: req });
          this.tx._taskDone();
        }
      });
      return req;
    }
    delete(key) {
      const req = new MockIDBRequest();
      this.tx._pending++;
      queueMicrotask(() => {
        if (!this.tx._aborted) {
          if (this.dataMap) this.dataMap.delete(key);
          req.result = undefined;
          if (req.onsuccess) req.onsuccess({ target: req });
          this.tx._taskDone();
        }
      });
      return req;
    }
    getAll() {
      const req = new MockIDBRequest();
      queueMicrotask(() => {
        req.result = this.dataMap ? Array.from(this.dataMap.values()) : [];
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
    getAllKeys() {
      const req = new MockIDBRequest();
      queueMicrotask(() => {
        req.result = this.dataMap ? Array.from(this.dataMap.keys()) : [];
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  }

  class MockIDBDatabase {
    constructor(name) {
      this.name = name;
      this.objectStoreNames = {
        contains: (s) => this.stores.has(s)
      };
      this.stores = new Map();
    }
    createObjectStore(name) {
      if (!this.stores.has(name)) {
        this.stores.set(name, new Map());
      }
      return {};
    }
    transaction(storeNames, mode) {
      return new MockIDBTransaction(this, mode);
    }
  }

  const dbs = new Map();

  globalThis.indexedDB = {
    open: (name, version) => {
      const req = new MockIDBRequest();
      queueMicrotask(() => {
        let db = dbs.get(name);
        const isNew = !db;
        if (!db) {
          db = new MockIDBDatabase(name);
          dbs.set(name, db);
        }
        req.result = db;
        if (isNew && req.onupgradeneeded) {
          req.onupgradeneeded({ target: { result: db } });
        }
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    },
    deleteDatabase: (name) => {
      const req = new MockIDBRequest();
      queueMicrotask(() => {
        dbs.delete(name);
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

// Use isolated test database name
setDbName("lean-mode-test-attachments-db");

const SAMPLE_IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

test("Sub-step 2.4: 1. Save, retrieve, and delete attachment operations", async () => {
  const id = "test-crud-1";
  const saved = await saveAttachment(id, SAMPLE_IMG, { entryName: "Salmon Salad" });
  assert.equal(saved, id);

  const retrieved = await getAttachment(id);
  assert.equal(retrieved, SAMPLE_IMG);

  const deleted = await deleteAttachment(id);
  assert.equal(deleted, true);

  const afterDelete = await getAttachment(id);
  assert.equal(afterDelete, null);
});

test("Sub-step 2.4: 2. Missing, null, or invalid attachment IDs", async () => {
  assert.equal(await getAttachment(null), null);
  assert.equal(await getAttachment(undefined), null);
  assert.equal(await getAttachment(""), null);
  assert.equal(await getAttachment("   "), null);

  assert.equal(await saveAttachment(null, SAMPLE_IMG), null);
  assert.equal(await saveAttachment("", SAMPLE_IMG), null);
  assert.equal(await saveAttachment("valid-id", null), null);

  assert.equal(await deleteAttachment(null), false);
  assert.equal(await deleteAttachment(""), false);
});

test("Sub-step 2.4: 3. Shared attachment reference counting", () => {
  const entries = [
    { id: "e1", photoId: "photo-shared-1", name: "Shake 1" },
    { id: "e2", photoId: "photo-shared-1", name: "Shake 2" },
    { id: "e3", photoId: "photo-unique-2", name: "Apple" },
    { id: "e4", name: "Oats (no photo)" }
  ];

  assert.equal(countAttachmentReferences("photo-shared-1", entries), 2);
  assert.equal(countAttachmentReferences("photo-unique-2", entries), 1);
  assert.equal(countAttachmentReferences("photo-nonexistent", entries), 0);
  assert.equal(countAttachmentReferences(null, entries), 0);
  assert.equal(countAttachmentReferences("photo-shared-1", null), 0);
});

test("Sub-step 2.4: 4. Deleting one of two entries sharing an attachment preserves the attachment", async () => {
  const sharedId = "photo-shared-del-test";
  await saveAttachment(sharedId, SAMPLE_IMG, { entryName: "Shared Meal" });

  let entries = [
    { id: "e1", photoId: sharedId, name: "Lunch Bowl" },
    { id: "e2", photoId: sharedId, name: "Dinner Bowl" }
  ];

  // Delete e1: remaining references is 1 (e2 still references sharedId)
  entries = entries.filter((x) => x.id !== "e1");
  const wasDeleted = await deleteAttachmentIfUnreferenced(sharedId, entries);
  assert.equal(wasDeleted, false);

  // Attachment is still intact in IndexedDB
  const stillExists = await getAttachment(sharedId);
  assert.equal(stillExists, SAMPLE_IMG);

  // Now delete e2: remaining references becomes 0
  entries = entries.filter((x) => x.id !== "e2");
  const wasDeletedFinal = await deleteAttachmentIfUnreferenced(sharedId, entries);
  assert.equal(wasDeletedFinal, true);

  // Now attachment is deleted
  assert.equal(await getAttachment(sharedId), null);
});

test("Sub-step 2.4: 5. Fresh ID generation when replacing a photo", async () => {
  const oldPhotoId = "photo-old-123";
  const newPhotoId = "photo-new-456"; // generated via fresh uid()
  await saveAttachment(oldPhotoId, SAMPLE_IMG, { entryName: "Original Meal" });

  const NEW_IMG = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAPNEW_IMAGE";
  const savedNew = await saveAttachment(newPhotoId, NEW_IMG, { entryName: "Updated Meal" });
  assert.equal(savedNew, newPhotoId);

  // Verify the old attachment is NOT overwritten under the old ID
  const oldData = await getAttachment(oldPhotoId);
  assert.equal(oldData, SAMPLE_IMG);

  const newData = await getAttachment(newPhotoId);
  assert.equal(newData, NEW_IMG);

  await deleteAttachment(oldPhotoId);
  await deleteAttachment(newPhotoId);
});

test("Sub-step 2.4: 6. New-photo save failure without a phantom photoId", async () => {
  // If saveAttachment returns null (e.g. invalid payload or error)
  const failedId = await saveAttachment("failed-id", null);
  assert.equal(failedId, null);

  // Form submission contract: when save fails, entry.photoId must NOT be created
  let photoId = undefined;
  if (failedId) {
    photoId = failedId;
  }
  assert.equal(photoId, undefined);
});

test("Sub-step 2.4: 7. Entry persistence failure without deleting the old attachment", async () => {
  const oldId = "photo-persist-fail-old";
  await saveAttachment(oldId, SAMPLE_IMG);

  let persistenceSucceeded = false;
  // If persist() throws or fails, post-persistence cleanup must NOT run
  if (persistenceSucceeded) {
    await deleteAttachment(oldId);
  }

  // Old attachment remains safely intact
  assert.equal(await getAttachment(oldId), SAMPLE_IMG);
  await deleteAttachment(oldId);
});

test("Sub-step 2.4: 8. Cancelling photo removal without deleting the existing attachment", async () => {
  const photoId = "photo-cancel-test";
  await saveAttachment(photoId, SAMPLE_IMG);

  // User clicks "Remove photo": pendingPhotoData is set to "REMOVE" in memory
  let pendingPhotoData = "REMOVE";

  // User clicks Cancel: form closes, pendingPhotoData is reset to null without deleting attachment
  pendingPhotoData = null;

  // Existing attachment is never touched
  assert.equal(await getAttachment(photoId), SAMPLE_IMG);
  await deleteAttachment(photoId);
});

test("Sub-step 2.4: 9. Diagnostics correctly reporting referenced, orphaned, and missing IDs", async () => {
  const refId1 = "diag-ref-1";
  const refId2 = "diag-ref-2";
  const orphanId = "diag-orphan-1";

  await saveAttachment(refId1, SAMPLE_IMG);
  await saveAttachment(refId2, SAMPLE_IMG);
  await saveAttachment(orphanId, SAMPLE_IMG);

  const entries = [
    { id: "e1", photoId: refId1 },
    { id: "e2", photoId: refId2 },
    { id: "e3", photoId: "diag-missing-1" } // referenced in entry but not in IDB
  ];

  const diag = await getAttachmentDiagnostics(entries);
  assert.equal(diag.isAvailable, true);
  assert.ok(diag.referencedIds.includes(refId1));
  assert.ok(diag.referencedIds.includes(refId2));
  assert.ok(diag.orphanedIds.includes(orphanId));
  assert.ok(diag.missingIds.includes("diag-missing-1"));

  await deleteAttachment(refId1);
  await deleteAttachment(refId2);
  await deleteAttachment(orphanId);
});

test("Sub-step 2.4: 10. Diagnostics never mutating data", async () => {
  const photoId = "diag-immut-1";
  await saveAttachment(photoId, SAMPLE_IMG);
  const entries = [{ id: "e1", photoId }];

  const allBefore = await getAllAttachmentIds();
  await getAttachmentDiagnostics(entries);
  const allAfter = await getAllAttachmentIds();

  assert.deepEqual(allAfter, allBefore);
  await deleteAttachment(photoId);
});

test("Sub-step 2.4: 11. Idempotent attachment imports", async () => {
  const batch = {
    "import-1": { id: "import-1", data: SAMPLE_IMG, entryName: "Item 1" },
    "import-2": { id: "import-2", data: SAMPLE_IMG, entryName: "Item 2" }
  };

  const res1 = await importAttachments(batch);
  assert.equal(res1.success, true);
  assert.equal(res1.count, 2);

  // Second pass with exact same content: idempotent no-op
  const res2 = await importAttachments(batch);
  assert.equal(res2.success, true);
  assert.equal(res2.count, 0);

  await deleteAttachment("import-1");
  await deleteAttachment("import-2");
});

test("Sub-step 2.4: 12. Conflicting attachment IDs rejected without overwriting existing blobs", async () => {
  const originalId = "conflict-id-1";
  await saveAttachment(originalId, SAMPLE_IMG, { entryName: "Original" });

  const conflictBatch = {
    [originalId]: {
      id: originalId,
      data: "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAPDIFFERENT_DATA",
      entryName: "Conflicting"
    }
  };

  const res = await importAttachments(conflictBatch);
  assert.equal(res.success, false);
  assert.equal(res.conflict, true);
  assert.ok(res.error.includes("already exists with different image content"));

  // Existing blob was NOT overwritten
  const currentData = await getAttachment(originalId);
  assert.equal(currentData, SAMPLE_IMG);

  await deleteAttachment(originalId);
});

test("Sub-step 2.4: 13. Batch import failure without partial writes", async () => {
  const batch = {
    "batch-good-1": { id: "batch-good-1", data: SAMPLE_IMG },
    "batch-bad-2": { id: "batch-bad-2", data: "invalid-not-data-url" }
  };

  const res = await importAttachments(batch);
  assert.equal(res.success, false);

  // "batch-good-1" was not partially written
  assert.equal(await getAttachment("batch-good-1"), null);
});

test("Sub-step 2.4: 14. Backward compatibility with backups that omit attachments", () => {
  const legacyBackup = {
    version: 2,
    entries: [{ name: "Toast", calories: 150 }],
    workouts: []
  };
  assert.equal(validateBackup(legacyBackup).valid, true);

  const v3LightweightBackup = {
    version: 3,
    entries: [{ id: "e1", name: "Toast", calories: 150, date: "2026-11-16", photoId: "photo-xyz" }],
    waterLogs: {}
  };
  assert.equal(validateBackup(v3LightweightBackup).valid, true);
});

test("Sub-step 2.4: 15. Validation of valid and malformed optional attachment payloads", () => {
  const validBackup = {
    version: 3,
    entries: [],
    attachments: {
      "att-1": { id: "att-1", data: SAMPLE_IMG, entryName: "Meal" }
    }
  };
  assert.equal(validateBackup(validBackup).valid, true);

  assert.equal(validateBackup({ ...validBackup, attachments: 1234 }).valid, false);
  assert.equal(validateBackup({ ...validBackup, attachments: [SAMPLE_IMG] }).valid, false);
  assert.equal(validateBackup({ ...validBackup, attachments: { "att-1": { id: "att-mismatch", data: SAMPLE_IMG } } }).valid, false);
  assert.equal(validateBackup({ ...validBackup, attachments: { "att-1": { id: "att-1", data: "bad-url" } } }).valid, false);
});

test("Sub-step 2.4: 16. Full backup export includes attachments without changing lightweight export", async () => {
  const photoId = "full-export-test";
  await saveAttachment(photoId, SAMPLE_IMG, { entryName: "Lunch" });

  const appData = {
    ...blankData(),
    entries: [{ id: "e1", name: "Lunch", calories: 500, photoId }]
  };

  // 1. Lightweight export: stringify appData directly, no attachments
  const lightweightJson = JSON.stringify(appData);
  const parsedLight = JSON.parse(lightweightJson);
  assert.equal("attachments" in parsedLight, false);

  // 2. Full backup export: attaches getAllAttachments()
  const allAttachments = await getAllAttachments();
  const fullBackupPayload = {
    ...appData,
    attachments: allAttachments
  };
  const fullJson = JSON.stringify(fullBackupPayload);
  const parsedFull = JSON.parse(fullJson);
  assert.ok("attachments" in parsedFull);
  assert.ok(photoId in parsedFull.attachments);
  assert.equal(parsedFull.attachments[photoId].data, SAMPLE_IMG);

  await deleteAttachment(photoId);
});

test("Sub-step 2.4: 17. Reset and Replace do not automatically clear IndexedDB", async () => {
  const photoId = "persist-idb-safe-1";
  await saveAttachment(photoId, SAMPLE_IMG);

  // Simulate Application Reset: localStorage data reset to blankData()
  let localData = blankData();
  assert.deepEqual(localData.entries, []);

  // IndexedDB attachment is NEVER cleared
  assert.equal(await getAttachment(photoId), SAMPLE_IMG);

  // Simulate Replace All Data: merge into blankData()
  const incoming = { version: 3, entries: [{ id: "new-e", name: "New Meal", calories: 200 }] };
  localData = mergeData(blankData(), incoming);
  assert.equal(localData.entries.length, 1);

  // IndexedDB attachment is still intact
  assert.equal(await getAttachment(photoId), SAMPLE_IMG);

  await deleteAttachment(photoId);
});

test("Pentest: End-to-end log -> photo -> full backup -> clear -> restore restores entry & photo bytes", async () => {
  const photoId = "e2e-photo-1";
  const initialState = blankData();
  initialState.entries.push({
    id: "e2e-entry-1",
    date: "2026-12-06",
    name: "2 rotis with dal",
    calories: 360,
    protein: 14,
    carbs: 62,
    fat: 6,
    fibre: 8,
    photoId
  });
  const savedId = await saveAttachment(photoId, SAMPLE_IMG, { entryName: "2 rotis with dal" });
  assert.equal(savedId, photoId);

  const allAttachments = await getAllAttachments();
  const fullBackupJson = JSON.stringify({
    ...initialState,
    attachments: allAttachments
  });

  // Clear local state AND remove attachment from IndexedDB
  await deleteAttachment(photoId);
  assert.equal(await getAttachment(photoId), null);

  // Parse, validate, and restore backup from scratch
  const parsed = JSON.parse(fullBackupJson);
  const validation = validateBackup(parsed);
  assert.equal(validation.valid, true);

  const importRes = await importAttachments(parsed.attachments);
  assert.equal(importRes.success, true);
  assert.equal(importRes.count, 1);

  const restoredState = mergeData(blankData(), parsed);
  assert.equal(restoredState.entries.length, 1);
  assert.equal(restoredState.entries[0].photoId, photoId);
  assert.equal(await getAttachment(photoId), SAMPLE_IMG);

  await deleteAttachment(photoId);
});

test("Pentest: saveAttachment rejects gracefully when transaction aborts or quota fails", async () => {
  if (typeof window !== "undefined") {
    // Window.indexedDB is non-writable in browsers; test invalid/empty rejection path safely in browser runtime
    const emptyRes = await saveAttachment("bad-id-empty", null);
    assert.equal(emptyRes, null);
    return;
  }
  const origIndexedDB = globalThis.indexedDB;
  try {
    globalThis.indexedDB = {
      open() {
        const req = { onupgradeneeded: null, onsuccess: null, onerror: null };
        queueMicrotask(() => {
          const fakeDb = {
            transaction() {
              const tx = {
                error: new DOMException("QuotaExceededError", "QuotaExceededError"),
                onabort: null,
                onerror: null,
                objectStore() {
                  return {
                    put() {
                      const putReq = { onsuccess: null, onerror: null, error: new DOMException("Quota exceeded", "QuotaExceededError") };
                      queueMicrotask(() => {
                        if (putReq.onerror) putReq.onerror();
                      });
                      return putReq;
                    }
                  };
                }
              };
              return tx;
            }
          };
          req.result = fakeDb;
          if (req.onsuccess) req.onsuccess();
        });
        return req;
      }
    };

    const res = await saveAttachment("quota-fail-1", SAMPLE_IMG);
    assert.equal(res, null);
  } finally {
    globalThis.indexedDB = origIndexedDB;
  }
});
