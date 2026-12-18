import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_PROFILE, normalizeWeightTarget, migrateData, blankData } from "../src/store.js";

test("TW-1: DEFAULT_PROFILE has empty weightTarget", () => {
  assert.equal(DEFAULT_PROFILE.weightTarget, "");
  const fresh = blankData();
  assert.equal(fresh.profile.weightTarget, "");
});

test("TW-1: normalizeWeightTarget accepts valid integers and 1-decimal values", () => {
  assert.equal(normalizeWeightTarget("72"), "72");
  assert.equal(normalizeWeightTarget("72.5"), "72.5");
  assert.equal(normalizeWeightTarget("72.56"), "72.6");
  assert.equal(normalizeWeightTarget(" 68.4 "), "68.4");
  assert.equal(normalizeWeightTarget("20"), "20");
  assert.equal(normalizeWeightTarget("400"), "400");
});

test("TW-1: normalizeWeightTarget keeps empty input empty rather than zero", () => {
  assert.equal(normalizeWeightTarget(""), "");
  assert.equal(normalizeWeightTarget("   "), "");
  assert.equal(normalizeWeightTarget(null), "");
  assert.equal(normalizeWeightTarget(undefined), "");
});

test("TW-1: normalizeWeightTarget rejects invalid, non-finite, and out-of-range values", () => {
  assert.equal(normalizeWeightTarget("abc"), null);
  assert.equal(normalizeWeightTarget("NaN"), null);
  assert.equal(normalizeWeightTarget("Infinity"), null);
  assert.equal(normalizeWeightTarget("-5"), null);
  assert.equal(normalizeWeightTarget("0"), null);
  assert.equal(normalizeWeightTarget("19.9"), null);
  assert.equal(normalizeWeightTarget("400.1"), null);
});

test("TW-1: legacy profiles without weightTarget migrate cleanly without altering unrelated fields", () => {
  const legacy = {
    schemaVersion: 2,
    profile: {
      name: "Alex",
      sex: "male",
      age: "28",
      height: "180",
      weight: "82.5"
    },
    entries: [],
    workouts: [],
    measurements: []
  };
  const migrated = migrateData(legacy);
  assert.equal(migrated.profile.weightTarget, "");
  assert.equal(migrated.profile.name, "Alex");
  assert.equal(migrated.profile.weight, "82.5");
});
