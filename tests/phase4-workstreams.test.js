import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  estimateFood,
  validateAndNormalizeCustomFoodInput,
  getRecentAndFrequentFoods,
  buildQuickLogEntry
} from "../src/food-estimator.js";
import {
  DEFAULT_PROFILE,
  normalizeTraineeLevel,
  normalizeProgressionMode,
  createRepeatWorkoutDraft,
  calculateProgressAnalytics,
  migrateData
} from "../src/store.js";
import { evaluateVolumeStatus } from "../src/landmarks.js";
import { suggestNextPrescription } from "../src/progression.js";
import { renderWeightWaistChartSvg } from "../src/weight-trend.js";
import { cleanupOrphanedAttachments } from "../src/idb.js";
import { getSharedAnatomyAssetState, clearSharedAnatomyCache } from "../src/anatomy-3d.js";

// ---------------- 4.1 NUTRITION & FOOD WORKFLOW ----------------
test("4.1-A: custom food ml quantities scale accurately beyond 20 without breaking built-in foods", () => {
  const customFoods = [
    { id: "cf_1", name: "Oat Smoothie", calories: 200, protein: 10, carbs: 30, fat: 4, fibre: 3, unit: "ml", baseAmount: 250 }
  ];
  const est100 = estimateFood("100 ml Oat Smoothie", customFoods);
  assert.equal(est100.calories, 80);
  assert.equal(est100.protein, 4);

  const est500 = estimateFood("500 ml Oat Smoothie", customFoods);
  assert.equal(est500.calories, 400);
  assert.equal(est500.protein, 20);

  // Grams and scoop units on custom foods
  const customGramAndScoop = [
    { id: "cf_g", name: "Greek Yogurt", calories: 100, protein: 10, carbs: 4, fat: 5, fibre: 0, unit: "g", baseAmount: 100 },
    { id: "cf_s", name: "Casein", calories: 120, protein: 24, carbs: 3, fat: 1, fibre: 0, unit: "scoop(s)", baseAmount: 1 }
  ];
  const est150g = estimateFood("150g Greek Yogurt", customGramAndScoop);
  assert.equal(est150g.calories, 150);
  assert.equal(est150g.protein, 15);
  const est2scoops = estimateFood("2 scoops Casein", customGramAndScoop);
  assert.equal(est2scoops.calories, 240);
  assert.equal(est2scoops.protein, 48);

  // Built-in food regression
  const roti = estimateFood("2 rotis");
  assert.equal(roti.calories, 220);
  const milk = estimateFood("500 ml milk");
  assert.equal(milk.calories, 300);
});

test("4.1-B: custom food validation prevents duplicate names and preserves existing entries", () => {
  const existing = [{ id: "cf_1", name: "Whey Bowl", calories: 250, protein: 25 }];
  const dup = validateAndNormalizeCustomFoodInput({ name: "whey bowl", calories: "260" }, existing, null);
  assert.equal(dup.valid, false);

  const selfEdit = validateAndNormalizeCustomFoodInput({ name: "Whey Bowl", calories: "260", protein: "26" }, existing, "cf_1");
  assert.equal(selfEdit.valid, true);
  assert.equal(selfEdit.customFood.calories, 260);
});

test("4.1-C: recent and frequent foods filter incomplete rows and quick-log creates independent entry", () => {
  const entries = [
    { id: "e1", date: "2026-11-01", name: "Idli", calories: 120, protein: 4, source: "estimate" },
    { id: "e2", date: "2026-11-02", name: "Idli", calories: 120, protein: 4, source: "estimate" },
    { id: "e3", date: "2026-11-03", name: "Oats", calories: 180, protein: 6, source: "manual" },
    { id: "bad1", date: "2026-11-04", name: "", calories: 100 },
    { id: "bad2", date: "2026-11-04", name: "NoCal", calories: NaN }
  ];
  const { recent, frequent } = getRecentAndFrequentFoods(entries, { limit: 5 });
  assert.equal(recent.length, 2);
  assert.equal(recent[0].sample.name, "Oats");
  assert.equal(frequent[0].sample.name, "Idli");
  assert.equal(frequent[0].count, 2);

  const quick = buildQuickLogEntry(entries[0], "2026-11-10", "e_new");
  assert.equal(quick.id, "e_new");
  assert.equal(quick.date, "2026-11-10");
  assert.equal(quick.calories, 120);
  assert.equal(entries[0].date, "2026-11-01");
});

// ---------------- 4.2 TRAINING IMPROVEMENTS ----------------
test("4.2-A: traineeLevel and progressionMode defaults, validation, and recommendation impact", () => {
  assert.equal(DEFAULT_PROFILE.traineeLevel, "intermediate");
  assert.equal(DEFAULT_PROFILE.progressionMode, "linear");
  assert.equal(normalizeTraineeLevel("advanced"), "advanced");
  assert.equal(normalizeTraineeLevel("invalid_lvl"), null);
  assert.equal(normalizeProgressionMode("double"), "double");
  assert.equal(normalizeProgressionMode("invalid_mode"), null);

  const legacyMigrated = migrateData({ schemaVersion: 2, profile: { name: "Sam" }, entries: [], workouts: [], measurements: [] });
  assert.equal(legacyMigrated.profile.traineeLevel, "intermediate");
  assert.equal(legacyMigrated.profile.progressionMode, "linear");

  const beg = evaluateVolumeStatus("chest", 10, "beginner");
  const adv = evaluateVolumeStatus("chest", 10, "advanced");
  assert.notEqual(beg.mavMax, adv.mavMax);

  const hist = [{ date: "2026-11-01", exercises: [{ name: "Bench Press", sets: [{ reps: 10, weight: 60 }] }] }];
  const lin = suggestNextPrescription(hist, "Bench Press", "linear");
  const dbl = suggestNextPrescription(hist, "Bench Press", "double");
  assert.equal(lin.policy, "linear");
  assert.equal(dbl.policy, "double");
});

test("4.2-B: createRepeatWorkoutDraft clones exercises cleanly and respects legacy workouts", () => {
  const orig = {
    id: "wk_orig",
    date: "2026-11-01",
    createdAt: "2026-11-01T10:00:00Z",
    title: "Push Day",
    exercises: [{ name: "Bench Press", muscleMapping: { primary: ["chest"], secondary: ["triceps"] }, sets: [{ reps: 8, weight: 80 }] }]
  };
  const draft = createRepeatWorkoutDraft(orig, "2026-11-12", () => "wk_new");
  assert.equal(draft.id, "wk_new");
  assert.equal(draft.date, "2026-11-12");
  assert.equal(draft.createdAt, undefined);
  draft.exercises[0].sets[0].weight = 85;
  assert.equal(orig.exercises[0].sets[0].weight, 80);

  const legacy = { id: "wk_leg", date: "2025-01-01", isLegacy: true, title: "Old Gym", exercises: [] };
  const legDraft = createRepeatWorkoutDraft(legacy, "2026-11-12", () => "wk_leg_new");
  assert.deepEqual(legDraft.exercises, []);
});

// ---------------- 4.3 PROGRESS, ANALYTICS & PERFORMANCE ----------------
test("4.3-A/B: calculateProgressAnalytics aggregates fibre, hydration, and preserves zero vs missing", () => {
  const data = {
    entries: [
      { id: "1", date: "2026-11-09", calories: 2000, protein: 140, carbs: 200, fat: 60, fibre: 28 },
      { id: "2", date: "2026-11-10", calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 }
    ],
    workouts: [],
    measurements: [],
    completedDays: ["2026-11-09"],
    waterLogs: { "2026-11-09": 2500, "2026-11-10": 0 }
  };
  const res = calculateProgressAnalytics(data, "2026-11-10", 3);
  assert.equal(res.days.length, 3);
  assert.equal(res.days[0].hasHydration, false);
  assert.equal(res.days[0].waterMl, null);
  assert.equal(res.days[1].totals.fibre, 28);
  assert.equal(res.days[1].waterMl, 2500);
  assert.equal(res.days[2].hasHydration, true);
  assert.equal(res.days[2].waterMl, 0);
  assert.equal(res.totalFibre, 28);
  assert.equal(res.avgFibre, 14);
  assert.equal(res.totalWaterMl, 2500);
  assert.equal(res.avgWaterMl, 1250);
});

test("4.3-C: renderWeightWaistChartSvg handles 0, 1, and 2+ points with accessible metadata and escaping", () => {
  const emptySvg = renderWeightWaistChartSvg([]);
  assert.match(emptySvg, /No body measurements logged yet/);

  const oneSvg = renderWeightWaistChartSvg([{ date: "2026-11-01", weight: 80 }]);
  assert.match(oneSvg, /role="img"/);
  assert.match(oneSvg, /1 CHECK-IN/);
  assert.equal(oneSvg.includes("<polyline"), false);

  const multiSvg = renderWeightWaistChartSvg([
    { date: "2026-11-05", weight: 79, waist: 88 },
    { date: "2026-11-01", weight: 80, waist: 89 }
  ]);
  assert.match(multiSvg, /<polyline/);
  assert.match(multiSvg, /2026-11-01/);
  assert.match(multiSvg, /2026-11-05/);

  // Missing waist on one check-in does not fabricate a second waist circle
  const partialWaistSvg = renderWeightWaistChartSvg([
    { date: "2026-11-01", weight: 80, waist: 89 },
    { date: "2026-11-05", weight: 79 }
  ]);
  const orangeCircles = partialWaistSvg.match(/fill="#f97316"/g) || [];
  assert.equal(orangeCircles.length, 1);
});

test("4.3-D: clearSharedAnatomyCache is idempotent and leaves state clean when no viewer is active", () => {
  const before = getSharedAnatomyAssetState();
  assert.equal(before.activeViewerCount, 0);
  assert.equal(clearSharedAnatomyCache(), true);
  assert.equal(clearSharedAnatomyCache(), true);
  const after = getSharedAnatomyAssetState();
  assert.equal(after.sharedGeometryCount, 0);
  assert.equal(after.sharedTextureCount, 0);
});

// ---------------- 4.4 UX & ORPHAN CLEANUP ----------------
test("4.4-A: main.js replaces window.alert/confirm with accessible showToast and showConfirmDialog", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.equal(/[^.]\balert\(/.test(mainSrc), false);
  assert.equal(/\bconfirm\(/.test(mainSrc), false);
  assert.match(mainSrc, /export function showToast\(/);
  assert.match(mainSrc, /export function showConfirmDialog\(/);
  assert.match(mainSrc, /role="alertdialog"/);
  assert.match(mainSrc, /cancelBtn\?\.focus\(\)/);
});

test("4.4-B: cleanupOrphanedAttachments rechecks references immediately before deletion and handles partial failures", async () => {
  let entries = [{ id: "e1", photoId: "p_live" }];
  const deleted = [];
  const res = await cleanupOrphanedAttachments(
    ["p_orphan_ok", "p_live", "p_orphan_fail"],
    () => entries,
    {
      deleteFn: async (id) => {
        if (id === "p_orphan_fail") return false;
        deleted.push(id);
        return true;
      }
    }
  );
  assert.deepEqual(res.deletedIds, ["p_orphan_ok"]);
  assert.deepEqual(res.skippedReferencedIds, ["p_live"]);
  assert.deepEqual(res.failedIds, ["p_orphan_fail"]);
  assert.deepEqual(deleted, ["p_orphan_ok"]);
});
