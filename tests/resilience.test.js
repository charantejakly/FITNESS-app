import test from "node:test";
import assert from "node:assert/strict";
import {
  CURRENT_SCHEMA_VERSION,
  STORAGE_KEY,
  SNAPSHOT_KEY,
  CORRUPT_QUARANTINE_KEY,
  MAX_SNAPSHOTS,
  MAX_SNAPSHOT_BYTES,
  blankData,
  loadData,
  saveData,
  migrateData,
  mergeData,
  validateBackup,
  validateStoredSchema,
  getStorageStatus,
  getRawStoredData,
  getQuarantinedData,
  clearQuarantinedData,
  createRecoverySnapshot,
  getRecoverySnapshot,
  getRecoverySnapshots,
  restoreRecoverySnapshot,
  clearRecoverySnapshot,
  discardCorruptedDataAndReset,
  setStorageOverride,
  resetStorageOverride
} from "../src/store.js";
import {
  setDbName,
  getDbName,
  saveAttachment,
  getAttachment,
  deleteAttachment,
  importAttachments,
  countAttachmentReferences
} from "../src/idb.js";
import {
  commitDataUpdate,
  storageRecoveryBannerHtml,
  getAppData,
  setAppData,
  getLastSaveError,
  clearLastSaveError
} from "../src/main.js";

const SAMPLE_IMG =
  "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

// Provide minimal in-memory IndexedDB mock only when running in Node.js without native indexedDB
if (typeof window === "undefined" && typeof globalThis.indexedDB === "undefined") {
  class MockReq {
    constructor() {
      this.result = undefined;
      this.error = null;
      this.onsuccess = null;
      this.onerror = null;
    }
  }
  class MockTx {
    constructor(db) {
      this.db = db;
      this.error = null;
      this.oncomplete = null;
      this.onerror = null;
      this.onabort = null;
      this._pending = 0;
    }
    objectStore(name) {
      const map = this.db.stores.get(name);
      const tx = this;
      return {
        put: (val) => {
          const req = new MockReq();
          tx._pending++;
          queueMicrotask(() => {
            map.set(val.id, val);
            req.result = val.id;
            if (req.onsuccess) req.onsuccess({ target: req });
            tx._done();
          });
          return req;
        },
        get: (key) => {
          const req = new MockReq();
          tx._pending++;
          queueMicrotask(() => {
            req.result = map.get(key) || undefined;
            if (req.onsuccess) req.onsuccess({ target: req });
            tx._done();
          });
          return req;
        },
        delete: (key) => {
          const req = new MockReq();
          tx._pending++;
          queueMicrotask(() => {
            map.delete(key);
            if (req.onsuccess) req.onsuccess({ target: req });
            tx._done();
          });
          return req;
        },
        getAllKeys: () => {
          const req = new MockReq();
          tx._pending++;
          queueMicrotask(() => {
            req.result = Array.from(map.keys());
            if (req.onsuccess) req.onsuccess({ target: req });
            tx._done();
          });
          return req;
        },
        getAll: () => {
          const req = new MockReq();
          tx._pending++;
          queueMicrotask(() => {
            req.result = Array.from(map.values());
            if (req.onsuccess) req.onsuccess({ target: req });
            tx._done();
          });
          return req;
        }
      };
    }
    _done() {
      this._pending--;
      if (this._pending === 0 && this.oncomplete) {
        queueMicrotask(() => this.oncomplete());
      }
    }
  }
  const dbs = new Map();
  globalThis.indexedDB = {
    open: (name) => {
      const req = new MockReq();
      queueMicrotask(() => {
        let db = dbs.get(name);
        const isNew = !db;
        if (!db) {
          db = {
            name,
            stores: new Map(),
            objectStoreNames: { contains: (s) => db.stores.has(s) },
            createObjectStore: (s) => {
              if (!db.stores.has(s)) db.stores.set(s, new Map());
              return {};
            },
            transaction: () => new MockTx(db)
          };
          dbs.set(name, db);
        }
        req.result = db;
        if (isNew && req.onupgradeneeded) req.onupgradeneeded({ target: { result: db } });
        if (req.onsuccess) req.onsuccess({ target: req });
      });
      return req;
    }
  };
}

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    _map: map,
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => map.set(k, String(v)),
    removeItem: (k) => map.delete(k),
    clear: () => map.clear()
  };
}

function withIsolatedStorage(mockStorage, fn) {
  setStorageOverride(mockStorage);
  try {
    return fn(mockStorage);
  } finally {
    resetStorageOverride();
  }
}

async function withIsolatedStorageAsync(mockStorage, fn) {
  setStorageOverride(mockStorage);
  try {
    return await fn(mockStorage);
  } finally {
    resetStorageOverride();
  }
}

test("Sub-step 2.5: 1. First-installation initialization on absent storage key", () => {
  const mem = createMemoryStorage();
  withIsolatedStorage(mem, () => {
    const loaded = loadData();
    const status = getStorageStatus();
    assert.equal(loaded.version, CURRENT_SCHEMA_VERSION);
    assert.deepEqual(loaded.entries, []);
    assert.equal(status.initialized, true);
    assert.equal(status.isFirstInstall, true);
    assert.equal(status.isCorrupted, false);
    assert.equal(status.isStorageUnavailable, false);
    assert.equal(getRecoverySnapshot(), null);
  });
});

test("Sub-step 2.5: 2. Corrupted JSON preservation without overwrite", () => {
  const corruptRaw = '{"version":3,"entries":[{"name":"Roti"';
  const mem = createMemoryStorage({ [STORAGE_KEY]: corruptRaw });

  withIsolatedStorage(mem, () => {
    const loaded = loadData();
    const status = getStorageStatus();

    assert.equal(loaded.version, CURRENT_SCHEMA_VERSION);
    assert.deepEqual(loaded.entries, []);
    assert.equal(status.isFirstInstall, false);
    assert.equal(status.isCorrupted, true);
    assert.equal(status.raw, corruptRaw);

    // Original key MUST remain untouched
    assert.equal(mem.getItem(STORAGE_KEY), corruptRaw);
    // Quarantine copy preserved
    const quarantined = getQuarantinedData();
    assert.ok(quarantined);
    assert.equal(quarantined.raw, corruptRaw);
    assert.equal(getRawStoredData(), corruptRaw);
    // No snapshot created on corrupted read
    assert.equal(getRecoverySnapshot(), null);
  });
});

test("Sub-step 2.5: 3. No automatic overwrite of malformed or schema-invalid stored data", () => {
  const cases = [
    "",
    "[1, 2, 3]",
    '{"foo":"bar"}',
    '{"version":3,"entries":"not-an-array"}',
    '{"version":"invalid","entries":[]}'
  ];

  for (const rawCase of cases) {
    const mem = createMemoryStorage({ [STORAGE_KEY]: rawCase });
    withIsolatedStorage(mem, () => {
      loadData();
      const status = getStorageStatus();
      assert.equal(status.isCorrupted, true, `Expected isCorrupted for: ${rawCase}`);
      assert.equal(mem.getItem(STORAGE_KEY), rawCase);

      // Ordinary saveData MUST fail rather than overwriting malformed data
      assert.throws(() => saveData(blankData()), /corruption/i);
      assert.equal(mem.getItem(STORAGE_KEY), rawCase);

      // Explicit recovery (discard) IS permitted and clears corruption state
      const resetRes = discardCorruptedDataAndReset();
      assert.equal(resetRes.success, true);
      assert.equal(getStorageStatus().isCorrupted, false);
      assert.equal(getQuarantinedData(), null);
    });
  }
});

test("Sub-step 2.5: 4. Recovery snapshot creation and restoration", () => {
  const goodV3 = {
    ...blankData(),
    entries: [{ id: "e1", date: "2026-12-01", name: "Oats", calories: 310 }]
  };
  const mem = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(goodV3) });

  withIsolatedStorage(mem, () => {
    loadData();
    const snapRes = createRecoverySnapshot(goodV3, "manual");
    assert.equal(snapRes.success, true);
    assert.ok(snapRes.timestamp);
    assert.equal(snapRes.reason, "manual");

    // Simulate later corruption of main storage key
    mem.setItem(STORAGE_KEY, "{broken json!");
    loadData();
    assert.equal(getStorageStatus().isCorrupted, true);

    // Corrupted state cannot overwrite the valid snapshot
    const badSnap = createRecoverySnapshot(blankData(), "corrupt-attempt");
    assert.equal(badSnap.success, false);

    // Restore snapshot recovers original entry and clears corruption lock
    const restoreRes = restoreRecoverySnapshot();
    assert.equal(restoreRes.success, true);
    assert.equal(getStorageStatus().isCorrupted, false);
    assert.equal(restoreRes.data.entries.length, 1);
    assert.equal(restoreRes.data.entries[0].name, "Oats");

    const reloaded = loadData();
    assert.equal(reloaded.entries.length, 1);
    assert.equal(reloaded.entries[0].name, "Oats");
  });
});

test("Sub-step 2.5: 5. Snapshot idempotency and bounded storage limits", () => {
  const v3Data = {
    ...blankData(),
    entries: [{ id: "e1", date: "2026-12-01", name: "Dal Rice", calories: 420 }]
  };
  const mem = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(v3Data) });

  withIsolatedStorage(mem, () => {
    // Ordinary v3 read does NOT automatically create snapshots
    loadData();
    assert.equal(getRecoverySnapshots().length, 0);

    // First manual snapshot succeeds
    const s1 = createRecoverySnapshot(v3Data, "manual");
    assert.equal(s1.success, true);
    assert.notEqual(s1.skipped, true);

    // Identical state + reason is idempotent (skipped)
    const s2 = createRecoverySnapshot(v3Data, "manual");
    assert.equal(s2.success, true);
    assert.equal(s2.skipped, true);
    assert.equal(getRecoverySnapshots().length, 1);

    // Multiple distinct updates stay strictly bounded by MAX_SNAPSHOTS
    for (let i = 0; i < 5; i++) {
      const next = {
        ...v3Data,
        entries: [{ id: `e-${i}`, date: "2026-12-01", name: `Meal ${i}`, calories: 200 + i }]
      };
      createRecoverySnapshot(next, "pre-replace");
    }
    assert.equal(getRecoverySnapshots().length, MAX_SNAPSHOTS);

    // Oversized snapshot exceeding MAX_SNAPSHOT_BYTES is refused without clearing existing snapshots
    const hugeData = {
      ...blankData(),
      entries: [{ id: "huge", date: "2026-12-01", name: "X".repeat(MAX_SNAPSHOT_BYTES + 1024), calories: 100 }]
    };
    const hugeRes = createRecoverySnapshot(hugeData, "manual");
    assert.equal(hugeRes.success, false);
    assert.equal(getRecoverySnapshots().length, MAX_SNAPSHOTS);
  });
});

test("Sub-step 2.5: 6. Snapshot-write quota failure handling without data loss", () => {
  const v2Raw = JSON.stringify({
    version: 2,
    entries: [{ id: "legacy-e1", name: "Idli", calories: 180 }]
  });
  const baseMap = new Map([[STORAGE_KEY, v2Raw]]);
  const quotaSnapshotStorage = {
    getItem: (k) => (baseMap.has(k) ? baseMap.get(k) : null),
    setItem: (k, v) => {
      if (k === SNAPSHOT_KEY) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      baseMap.set(k, String(v));
    },
    removeItem: (k) => baseMap.delete(k)
  };

  withIsolatedStorage(quotaSnapshotStorage, () => {
    const loaded = loadData();
    // Migration still completes safely, original key wasn't overwritten by snapshot failure,
    // and lastSnapshotError is recorded rather than claiming snapshot succeeded.
    assert.equal(loaded.entries.length, 1);
    assert.equal(loaded.entries[0].name, "Idli");
    assert.ok(getStorageStatus().lastSnapshotError);
    assert.equal(getRecoverySnapshot(), null);
    assert.equal(baseMap.get(STORAGE_KEY), v2Raw);
  });
});

test("Sub-step 2.5: 7. localStorage QuotaExceededError during save preserves prior state", () => {
  const initial = {
    ...blankData(),
    entries: [{ id: "e1", date: "2026-12-01", name: "Paneer", calories: 300 }]
  };
  const initialJson = JSON.stringify(initial);
  const map = new Map([[STORAGE_KEY, initialJson]]);
  let failWrites = false;

  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failWrites) {
        const err = new Error("QuotaExceededError: Storage limit reached");
        err.name = "QuotaExceededError";
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };

  withIsolatedStorage(storage, () => {
    loadData();
    failWrites = true;
    const mutated = {
      ...initial,
      entries: [...initial.entries, { id: "e2", date: "2026-12-01", name: "Apple", calories: 90 }]
    };

    assert.throws(() => saveData(mutated), /QuotaExceededError/i);
    // Original persisted data remains untouched; nothing was cleared
    assert.equal(map.get(STORAGE_KEY), initialJson);
  });
});

test("Sub-step 2.5: 8. Storage access denied or unavailable initializes safely and detects writes", () => {
  // Case A: Storage explicitly unavailable (e.g. null / false)
  withIsolatedStorage(false, () => {
    const loaded = loadData();
    const st = getStorageStatus();
    assert.equal(loaded.version, CURRENT_SCHEMA_VERSION);
    assert.equal(st.isStorageUnavailable, true);
    assert.throws(() => saveData(blankData()), /not available/i);
  });

  // Case B: Storage access throws SecurityError
  const deniedStorage = () => {
    const err = new Error("Access is denied for this document.");
    err.name = "SecurityError";
    throw err;
  };
  withIsolatedStorage(deniedStorage, () => {
    const loaded = loadData();
    const st = getStorageStatus();
    assert.equal(st.isStorageUnavailable, true);
    assert.ok(/Access is denied/i.test(st.error));
    assert.throws(() => saveData(blankData()), /Access is denied/i);
  });
});

test("Sub-step 2.5: 9. Migration failure preserves original stored data and quarantines raw JSON", () => {
  // Construct a JSON string that passes JSON.parse and top-level schema check,
  // then inject an item causing migrateData/normalizeData to fail (simulate via poisoned array getter on stored wrapper or invalid custom test)
  // Actually test loadData catch path by simulating storage throwing inside setItem on snapshot + corrupt nested structure or throwing in getter:
  // Since JSON.parse creates plain objects, let's test BOTH:
  // 1) schema validation rejecting partially corrupted array entry `[null]`
  const badItemRaw = JSON.stringify({
    version: 2,
    entries: [null],
    workouts: []
  });
  const mem = createMemoryStorage({ [STORAGE_KEY]: badItemRaw });
  withIsolatedStorage(mem, () => {
    const loaded = loadData();
    assert.deepEqual(loaded.entries, []);
    assert.equal(getStorageStatus().isCorrupted, true);
    assert.equal(mem.getItem(STORAGE_KEY), badItemRaw);
    assert.equal(getQuarantinedData()?.raw, badItemRaw);
    assert.throws(() => saveData(blankData()), /corruption/i);
  });

  // 2) Exception thrown mid-migration preserves original v2 payload, pre-migration snapshot, and quarantine
  const validV2Raw = JSON.stringify({
    version: 2,
    entries: [{ id: "mig-e1", name: "Upma", calories: 220 }],
    workouts: []
  });
  const mem2 = createMemoryStorage({ [STORAGE_KEY]: validV2Raw });
  withIsolatedStorage(mem2, () => {
    const loaded = loadData({
      migrator: () => {
        throw new Error("Simulated migration crash");
      }
    });
    assert.deepEqual(loaded.entries, []);
    const st = getStorageStatus();
    assert.equal(st.isCorrupted, true);
    assert.ok(/Simulated migration crash/.test(st.error));
    assert.equal(mem2.getItem(STORAGE_KEY), validV2Raw);
    assert.equal(getQuarantinedData()?.raw, validV2Raw);
    assert.equal(getRecoverySnapshot()?.data?.entries?.[0]?.name, "Upma");
  });
});

test("Sub-step 2.5: 10. Unsupported future schema version fails safely without downgrade or overwrite", () => {
  const futureObj = {
    version: 99,
    entries: [{ id: "future-1", date: "2026-12-01", name: "Future Meal", calories: 500 }],
    futureFeatureFlag: true
  };
  const futureRaw = JSON.stringify(futureObj);
  const mem = createMemoryStorage({ [STORAGE_KEY]: futureRaw });

  withIsolatedStorage(mem, () => {
    const loaded = loadData();
    const st = getStorageStatus();

    assert.equal(st.isUnsupportedFuture, true);
    assert.equal(st.futureVersion, 99);
    assert.equal(loaded.version, 99);
    assert.equal(loaded.futureFeatureFlag, true);
    assert.ok(Array.isArray(loaded.completedDays));
    assert.ok(Array.isArray(loaded.workouts));
    assert.ok(loaded.profile && typeof loaded.profile === "object");
    assert.equal(getRawStoredData(), futureRaw);
    assert.equal(mem.getItem(STORAGE_KEY), futureRaw);

    // Ordinary saves blocked to prevent downgrade
    assert.throws(() => saveData(blankData()), /future schema version 99/i);
    assert.equal(mem.getItem(STORAGE_KEY), futureRaw);
  });
});

test("Sub-step 2.5: 11. Interrupted or invalid backup import leaves existing data intact", () => {
  const existing = {
    ...blankData(),
    entries: [{ id: "keep-1", date: "2026-12-01", name: "Kept Meal", calories: 350 }]
  };
  const mem = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(existing) });

  withIsolatedStorage(mem, () => {
    const loaded = loadData();

    // Malformed / invalid backup fails validation before touching existing state
    const badBackup = { version: 3, entries: [{ id: "bad", name: "", calories: -50 }] };
    const val = validateBackup(badBackup);
    assert.equal(val.valid, false);

    // Storage remains untouched
    const reloaded = loadData();
    assert.equal(reloaded.entries.length, 1);
    assert.equal(reloaded.entries[0].id, loaded.entries[0].id);
  });
});

test("Sub-step 2.5: 12. Failed Replace All Data persistence preserves prior data & pre-replace snapshot", () => {
  const prevApp = getAppData();
  const original = {
    ...blankData(),
    entries: [{ id: "orig-1", date: "2026-12-01", name: "Original Dosa", calories: 250 }]
  };
  const originalJson = JSON.stringify(original);
  const map = new Map([[STORAGE_KEY, originalJson]]);
  let failStorageKeyWrite = false;

  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (k === STORAGE_KEY && failStorageKeyWrite) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };

  try {
    withIsolatedStorage(storage, () => {
      setAppData(loadData());
      const incoming = {
        version: 3,
        entries: [{ id: "new-99", date: "2026-12-01", name: "Incoming Steak", calories: 700 }]
      };
      assert.equal(validateBackup(incoming).valid, true);

      // 1. Pre-replace snapshot
      const snap = createRecoverySnapshot(getAppData(), "pre-replace");
      assert.equal(snap.success, true);

      // 2. Simulate Replace write failure
      failStorageKeyWrite = true;
      const replaceCandidate = mergeData(blankData(), incoming);
      const res = commitDataUpdate(replaceCandidate, {
        force: true,
        actionLabel: "replace data with backup",
        suppressAlert: true
      });

      assert.equal(res.success, false);
      // In-memory state rolled back to original
      assert.equal(getAppData().entries.length, 1);
      assert.equal(getAppData().entries[0].name, "Original Dosa");
      // Persisted localStorage untouched
      assert.equal(map.get(STORAGE_KEY), originalJson);
      // Snapshot still valid & restorable
      failStorageKeyWrite = false;
      assert.ok(getRecoverySnapshot());
    });
  } finally {
    setAppData(prevApp);
    clearLastSaveError();
  }
});

test("Sub-step 2.5: 13. Backward compatibility with v1, v2, v3 and non-standard hydration keys", () => {
  // Versionless v1 with legacy entry + custom water key
  const v1 = {
    entries: [{ name: "Poha", calories: 220 }],
    waterLogs: { "legacy-day-1": 800, "2026-11-16": 1200 }
  };
  const mem1 = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(v1) });
  withIsolatedStorage(mem1, () => {
    const loaded = loadData();
    assert.equal(loaded.version, 3);
    assert.equal(loaded.entries[0].name, "Poha");
    assert.equal(loaded.waterLogs["legacy-day-1"], 800);

    // Pre-migration snapshot preserved original versionless v1 (normalized as v1 in snapshot metadata)
    const snap = getRecoverySnapshot();
    assert.ok(snap);
    assert.equal(snap.reason, "pre-migration");
    assert.equal(snap.version, 1);
    assert.equal(snap.data.version, undefined);
  });

  // v2 -> v3 migration preserves version: 2 inside pre-migration snapshot
  const v2 = {
    version: 2,
    entries: [{ id: "v2e", name: "Upma", calories: 240 }],
    workouts: [{ id: "v2w", title: "Run", minutes: 20 }]
  };
  const mem2 = createMemoryStorage({ [STORAGE_KEY]: JSON.stringify(v2) });
  withIsolatedStorage(mem2, () => {
    const loaded = loadData();
    assert.equal(loaded.version, 3);
    assert.equal(loaded.workouts[0].isLegacy, true);
    const snap = getRecoverySnapshot();
    assert.ok(snap);
    assert.equal(snap.version, 2);
    assert.equal(snap.data.version, 2);
  });
});

test("Sub-step 2.5: 14. IndexedDB attachment preservation across corruption, quota fail, and recovery", async () => {
  const prevDb = getDbName();
  const prevApp = getAppData();
  setDbName("lean-mode-test-resilience-db");
  const mem = createMemoryStorage({ [STORAGE_KEY]: "{bad_json" });

  try {
    await saveAttachment("photo-resilience-1", SAMPLE_IMG, { entryName: "Saved Meal" });

    await withIsolatedStorageAsync(mem, async () => {
      setAppData(loadData());
      assert.equal(getStorageStatus().isCorrupted, true);

      // Discard & reset structured storage MUST NOT delete IndexedDB attachments
      const resetRes = discardCorruptedDataAndReset();
      assert.equal(resetRes.success, true);
      assert.equal(await getAttachment("photo-resilience-1"), SAMPLE_IMG);
    });
  } finally {
    await deleteAttachment("photo-resilience-1");
    setDbName(prevDb);
    setAppData(prevApp);
    clearLastSaveError();
  }
});

test("Sub-step 2.5: 15. UI error reporting and recovery banner HTML after failed persistence or corruption", () => {
  const prevApp = getAppData();
  const prevAlerts = globalThis.alert;
  const alertsCaptured = [];
  globalThis.alert = (msg) => alertsCaptured.push(msg);

  const initial = {
    ...blankData(),
    entries: [{ id: "ui-e1", date: "2026-12-01", name: "Idli", calories: 150 }]
  };
  const map = new Map([[STORAGE_KEY, JSON.stringify(initial)]]);
  let failWrite = true;
  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (failWrite) {
        const err = new Error("QuotaExceededError");
        err.name = "QuotaExceededError";
        throw err;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };

  try {
    withIsolatedStorage(storage, () => {
      setAppData(loadData());

      // 1. Trigger failed commitDataUpdate
      const res = commitDataUpdate((draft) => {
        draft.entries.push({ id: "ui-e2", date: "2026-12-01", name: "Should Not Persist", calories: 400 });
        return draft;
      }, { actionLabel: "save food entry" });

      assert.equal(res.success, false);
      assert.equal(alertsCaptured.length, 1);
      assert.ok(/quota exceeded/i.test(alertsCaptured[0]));
      assert.ok(getLastSaveError());
      // In-memory data did NOT advance after failed write
      assert.equal(getAppData().entries.length, 1);
      assert.equal(getAppData().entries[0].id, "ui-e1");

      // Banner renders save failure alert cleanly
      const saveBannerHtml = storageRecoveryBannerHtml();
      assert.ok(/storage-save-error-banner/.test(saveBannerHtml));
      assert.ok(/SAVE FAILED/.test(saveBannerHtml));

      // 2. Corrupted storage renders full recovery path banner
      map.set(STORAGE_KEY, "{corrupt");
      loadData();
      const recoverHtml = storageRecoveryBannerHtml();
      assert.ok(/storage-recovery-banner/.test(recoverHtml));
      assert.ok(/btn-export-corrupt-raw/.test(recoverHtml));
      assert.ok(/btn-discard-corrupt-reset/.test(recoverHtml));
    });
  } finally {
    if (prevAlerts === undefined) delete globalThis.alert;
    else globalThis.alert = prevAlerts;
    setAppData(prevApp);
    clearLastSaveError();
  }
});

test("Sub-step 2.5: 16. Invalid snapshots cannot replace current data and snapshot restore failures preserve quarantine", () => {
  const validData = {
    ...blankData(),
    entries: [{ id: "keep-e1", date: "2026-12-01", name: "Kept Meal", calories: 330 }]
  };
  const validJson = JSON.stringify(validData);

  // Case A: Schema-invalid snapshot cannot replace current data
  const memA = createMemoryStorage({
    [STORAGE_KEY]: validJson,
    [SNAPSHOT_KEY]: JSON.stringify({
      version: 1,
      snapshots: [{ timestamp: "2026-12-01T00:00:00Z", reason: "corrupt", data: { foo: "bar" } }]
    })
  });
  withIsolatedStorage(memA, () => {
    loadData();
    const res = restoreRecoverySnapshot();
    assert.equal(res.success, false);
    assert.ok(/invalid recovery snapshot/i.test(res.error));
    assert.equal(memA.getItem(STORAGE_KEY), validJson);
  });

  // Case B: Future-version snapshot cannot replace current data
  const memB = createMemoryStorage({
    [STORAGE_KEY]: validJson,
    [SNAPSHOT_KEY]: JSON.stringify({
      version: 1,
      snapshots: [{ timestamp: "2026-12-01T00:00:00Z", reason: "future", data: { version: 99, entries: [] } }]
    })
  });
  withIsolatedStorage(memB, () => {
    loadData();
    const res = restoreRecoverySnapshot();
    assert.equal(res.success, false);
    assert.ok(/future schema version/i.test(res.error));
    assert.equal(memB.getItem(STORAGE_KEY), validJson);
  });

  // Case C: Quota failure during snapshot restore preserves quarantine and corrupted key
  const corruptRaw = "{corrupt_payload";
  const mapC = new Map([
    [STORAGE_KEY, corruptRaw],
    [SNAPSHOT_KEY, JSON.stringify({ version: 1, snapshots: [{ timestamp: "2026-12-01T00:00:00Z", reason: "manual", data: validData }] })]
  ]);
  const quotaRestoreStorage = {
    getItem: (k) => (mapC.has(k) ? mapC.get(k) : null),
    setItem: (k, v) => {
      if (k === STORAGE_KEY) {
        const e = new Error("QuotaExceededError");
        e.name = "QuotaExceededError";
        throw e;
      }
      mapC.set(k, String(v));
    },
    removeItem: (k) => mapC.delete(k)
  };
  withIsolatedStorage(quotaRestoreStorage, () => {
    loadData();
    assert.equal(getStorageStatus().isCorrupted, true);
    const res = restoreRecoverySnapshot();
    assert.equal(res.success, false);
    assert.equal(mapC.get(STORAGE_KEY), corruptRaw);
    assert.ok(getQuarantinedData());
  });
});

test("Sub-step 2.5: 17. IndexedDB + localStorage consistency across attachment conflicts, multi-entry refs, and quota failure", async () => {
  const prevDb = getDbName();
  const prevApp = getAppData();
  setDbName("lean-mode-test-resilience-consistency-db");

  const OTHER_IMG =
    "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxB=";

  const existing = {
    ...blankData(),
    entries: [
      { id: "shared-e1", date: "2026-12-01", name: "Bowl A", calories: 400, photoId: "shared-pic" },
      { id: "shared-e2", date: "2026-12-01", name: "Bowl B", calories: 400, photoId: "shared-pic" }
    ]
  };
  const existingJson = JSON.stringify(existing);
  const map = new Map([[STORAGE_KEY, existingJson]]);
  let failLocalStorageWrite = false;

  const storage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => {
      if (k === STORAGE_KEY && failLocalStorageWrite) {
        const e = new Error("QuotaExceededError");
        e.name = "QuotaExceededError";
        throw e;
      }
      map.set(k, String(v));
    },
    removeItem: (k) => map.delete(k)
  };

  try {
    await saveAttachment("shared-pic", SAMPLE_IMG, { entryName: "Shared Meal" });

    await withIsolatedStorageAsync(storage, async () => {
      setAppData(loadData());

      // 1. Conflicting attachment import rejects without overwriting existing attachment or structured data
      const conflictRes = await importAttachments({
        "shared-pic": { id: "shared-pic", data: OTHER_IMG, entryName: "Conflicting Pic" }
      });
      assert.equal(conflictRes.success, false);
      assert.equal(conflictRes.conflict, true);
      assert.equal(await getAttachment("shared-pic"), SAMPLE_IMG);
      assert.equal(map.get(STORAGE_KEY), existingJson);

      // 2. Non-conflicting IDB attachment import succeeds, then localStorage quota failure aborts commit cleanly
      const attachOk = await importAttachments({
        "orphan-new-pic": { id: "orphan-new-pic", data: OTHER_IMG, entryName: "Orphaned New" }
      });
      assert.equal(attachOk.success, true);

      failLocalStorageWrite = true;
      const incomingReplace = mergeData(blankData(), {
        version: 3,
        entries: [{ id: "imp-e1", date: "2026-12-01", name: "Imported Item", calories: 500, photoId: "orphan-new-pic" }]
      });
      const replaceCommit = commitDataUpdate(incomingReplace, {
        force: true,
        actionLabel: "replace data with backup",
        suppressAlert: true
      });
      assert.equal(replaceCommit.success, false);
      // localStorage has NO phantom photoId reference; original entries remain intact
      assert.equal(map.get(STORAGE_KEY), existingJson);
      assert.equal(getAppData().entries.length, 2);
      // IndexedDB preserves existing attachment and safely retains orphaned attachment without destructive cleanup
      assert.equal(await getAttachment("shared-pic"), SAMPLE_IMG);
      assert.equal(await getAttachment("orphan-new-pic"), OTHER_IMG);

      // 3. Failed delete commit on entry referencing shared-pic preserves entry AND attachment
      const delCommit = commitDataUpdate((draft) => {
        draft.entries = draft.entries.filter((x) => x.id !== "shared-e1");
        return draft;
      }, { actionLabel: "delete food entry", suppressAlert: true });
      assert.equal(delCommit.success, false);
      assert.equal(countAttachmentReferences("shared-pic", getAppData().entries), 2);
      assert.equal(await getAttachment("shared-pic"), SAMPLE_IMG);
    });
  } finally {
    await deleteAttachment("shared-pic");
    await deleteAttachment("orphan-new-pic");
    setDbName(prevDb);
    setAppData(prevApp);
    clearLastSaveError();
  }
});
