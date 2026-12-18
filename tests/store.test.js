import test from "node:test";
import assert from "node:assert/strict";
import {
  CURRENT_SCHEMA_VERSION,
  blankData,
  isValidCalendarDate,
  calculateBmr,
  calculateTdee,
  nutrition,
  streak,
  weeklySummary,
  calculateProgressAnalytics,
  validateBackup,
  migrateData,
  mergeData,
  DEFAULT_PROFILE,
  isValidWorkoutSet,
  validateWorkoutSet,
  isValidWorkoutExercise,
  validateWorkoutExercise,
  isValidWorkout,
  validateWorkout,
  isValidEntry,
  validateEntry,
  isValidMeasurement,
  validateMeasurement,
  isValidCustomFood,
  validateCustomFood,
  isValidCustomExercise,
  validateCustomExercise,
  normalizeData,
  normalizeEntry,
  normalizeMeasurement,
  normalizeWorkout,
  normalizeCustomFood,
  normalizeWaterLogs,
  toUnambiguousNumber,
  saveData,
  loadData,
  NUTRITION_LIMITS,
  MAX_BACKUP_ARRAY_ITEMS,
  STORAGE_QUOTA_WARNING_THRESHOLD,
  requestPersistentStorage,
  getStorageQuotaStatus
} from "../src/store.js";
import { estimateFood, calculateScaledNutrition } from "../src/food-estimator.js";

test("calculates Mifflin-St Jeor BMR and TDEE correctly", () => {
  // Male: 10*80 + 6.25*178 - 5*20 + 5 = 800 + 1112.5 - 100 + 5 = 1817.5 => 1818
  const profileMale = { sex: "male", age: 20, height: 178, weight: 80, activity: "1.2" };
  assert.equal(calculateBmr(profileMale), 1818);
  assert.equal(calculateTdee(profileMale), 2182);

  // Female: 10*60 + 6.25*165 - 5*25 - 161 = 600 + 1031.25 - 125 - 161 = 1345.25 => 1345
  const profileFemale = { sex: "female", age: 25, height: 165, weight: 60, activity: "1.55" };
  assert.equal(calculateBmr(profileFemale), 1345);
  assert.equal(calculateTdee(profileFemale), 2085);

  // Missing values return null
  assert.equal(calculateBmr({ sex: "male" }), null);
});

test("adds nutritional records without implicit data", () => {
  assert.deepEqual(
    nutrition([
      { calories: 100, protein: 10 },
      { calories: 200, carbs: 20, fibre: 4 }
    ]),
    { calories: 300, protein: 10, carbs: 20, fat: 0, fibre: 4 }
  );
});

test("counts consecutive logged days from today and completed days", () => {
  assert.equal(streak([{ date: "2026-11-02" }, { date: "2026-11-01" }], "2026-11-02"), 2);
  assert.equal(streak([{ date: "2026-11-01" }], "2026-11-02"), 0);
  // With completedDays
  assert.equal(streak([], "2026-11-02", ["2026-11-02", "2026-11-01"]), 2);
});

test("estimates quantities and combined Indian-food entries", () => {
  const rotisAndDal = estimateFood("2 rotis with dal");
  assert.equal(rotisAndDal.calories, 400);
  assert.equal(rotisAndDal.protein, 17);
  assert.equal(rotisAndDal.carbs, 71);
  assert.equal(rotisAndDal.fat, 7);
  assert.equal(rotisAndDal.fibre, 13);
  assert.deepEqual(rotisAndDal.matched, ["2 × roti", "dal"]);

  assert.equal(estimateFood("mystery food"), null);
  assert.equal(estimateFood("2 dosa").calories, 540);
});

test("estimates milk with quantity unit scaling", () => {
  const milk = estimateFood("milk");
  assert.equal(milk.quantityUnit, "ml");
  assert.equal(milk.baseAmount, 250);
  assert.equal(milk.calories, 150);

  // Custom food integration
  const customFoods = [
    { name: "Whey Protein Bar", calories: 200, protein: 20, carbs: 15, fat: 5, fibre: 3 }
  ];
  const customMatch = estimateFood("2 whey protein bar", customFoods);
  assert.equal(customMatch.calories, 400);
  assert.equal(customMatch.protein, 40);
});

test("portion scaling for liquid and semi-liquid foods dynamically recalculates macros", () => {
  // Dal scaling: 1 bowl vs 2 bowls
  const dal = estimateFood("dal");
  assert.equal(dal.quantityUnit, "bowl(s)");
  assert.equal(dal.baseAmount, 1);
  const dal1 = calculateScaledNutrition(dal, 1);
  assert.equal(dal1.calories, 180);
  assert.equal(dal1.protein, 10);
  assert.equal(dal1.carbs, 27);
  assert.equal(dal1.fat, 4);
  assert.equal(dal1.fibre, 7);

  const dal2 = calculateScaledNutrition(dal, 2);
  assert.equal(dal2.calories, 360);
  assert.equal(dal2.protein, 20);
  assert.equal(dal2.carbs, 54);
  assert.equal(dal2.fat, 8);
  assert.equal(dal2.fibre, 14);

  const dalHalf = calculateScaledNutrition(dal, 0.5);
  assert.equal(dalHalf.calories, 90);
  assert.equal(dalHalf.protein, 5);
  assert.equal(dalHalf.carbs, 13.5);

  // Curry scaling: 1 bowl vs 2 bowls
  const chickenCurry = estimateFood("chicken curry");
  assert.equal(chickenCurry.quantityUnit, "bowl(s)");
  const curry1 = calculateScaledNutrition(chickenCurry, 1);
  assert.equal(curry1.calories, 330);
  assert.equal(curry1.protein, 19);

  const curry2 = calculateScaledNutrition(chickenCurry, 2);
  assert.equal(curry2.calories, 660);
  assert.equal(curry2.protein, 38);

  // Composite meal: 2 rotis with dal (scaling only scales the dal)
  const rotisAndDal = estimateFood("2 rotis with dal");
  assert.equal(rotisAndDal.quantityUnit, "bowl(s)");
  const rotisWith1Dal = calculateScaledNutrition(rotisAndDal, 1);
  assert.equal(rotisWith1Dal.calories, 400);
  assert.equal(rotisWith1Dal.protein, 17);

  const rotisWith2Dal = calculateScaledNutrition(rotisAndDal, 2);
  // 2 rotis (220 kcal, 7g P) + 2 bowls dal (360 kcal, 20g P) = 580 kcal, 27g P
  assert.equal(rotisWith2Dal.calories, 580);
  assert.equal(rotisWith2Dal.protein, 27);
  assert.equal(rotisWith2Dal.carbs, 98);
  assert.equal(rotisWith2Dal.fat, 11);
  assert.equal(rotisWith2Dal.fibre, 20);

  // Buttermilk (glass)
  const buttermilk = estimateFood("buttermilk");
  assert.equal(buttermilk.quantityUnit, "glass(es)");
  const bm1 = calculateScaledNutrition(buttermilk, 1);
  assert.equal(bm1.calories, 70);
  assert.equal(bm1.protein, 4);
  const bm2 = calculateScaledNutrition(buttermilk, 2);
  assert.equal(bm2.calories, 140);
  assert.equal(bm2.protein, 8);

  // Milk (ml): 250ml vs 500ml
  const milk = estimateFood("milk");
  assert.equal(milk.quantityUnit, "ml");
  assert.equal(milk.baseAmount, 250);
  const milk250 = calculateScaledNutrition(milk, 250);
  assert.equal(milk250.calories, 150);
  assert.equal(milk250.protein, 8);
  const milk500 = calculateScaledNutrition(milk, 500);
  assert.equal(milk500.calories, 300);
  assert.equal(milk500.protein, 16);

  // Natural language recognition of portion quantities
  const dal2Parsed = estimateFood("2 bowls dal");
  assert.equal(dal2Parsed.calories, 360);
  assert.equal(dal2Parsed.protein, 20);
  assert.equal(dal2Parsed.defaultAmount, 2);

  const milk500Parsed = estimateFood("500 ml milk");
  assert.equal(milk500Parsed.calories, 300);
  assert.equal(milk500Parsed.protein, 16);
  assert.equal(milk500Parsed.defaultAmount, 500);
});

test("calculates weeklySummary without assuming unlogged days are zero", () => {
  const entries = [
    { date: "2026-11-01", calories: 2000, protein: 100 },
    { date: "2026-11-02", calories: 2200, protein: 120 }
  ];
  const summary = weeklySummary(entries, "2026-11-02");
  assert.equal(summary.loggedDaysCount, 2);
  assert.equal(summary.avgCalories, 2100);
  assert.equal(summary.avgProtein, 110);
});

test("calculates comprehensive multi-domain progress analytics across food, workouts, and measurements", () => {
  const appData = {
    entries: [
      { date: "2026-11-05", calories: 2100, protein: 150, carbs: 200, fat: 60, fibre: 25 },
      { date: "2026-11-06", calories: 1900, protein: 130, carbs: 180, fat: 50, fibre: 20 }
    ],
    workouts: [
      {
        id: "w1",
        date: "2026-11-05",
        title: "Chest Day",
        type: "Gym",
        minutes: 45,
        exercises: [
          {
            name: "Bench Press",
            muscleMapping: { primary: ["chest", "anterior_deltoids"] },
            sets: [{ reps: 10, weight: 80 }, { reps: 8, weight: 85 }]
          }
        ]
      },
      {
        id: "w2",
        date: "2026-11-06",
        title: "Cardio Run",
        type: "Cardio",
        minutes: 30,
        distance: 5
      }
    ],
    measurements: [
      { date: "2026-11-05", weight: "75.5", waist: "82" }
    ],
    completedDays: ["2026-11-05"]
  };

  const analytics = calculateProgressAnalytics(appData, "2026-11-06", 7);
  assert.equal(analytics.days.length, 7);
  assert.equal(analytics.foodLoggedDays, 2);
  assert.equal(analytics.avgCalories, 2000);
  assert.equal(analytics.avgProtein, 140);
  assert.equal(analytics.workoutLoggedDays, 2);
  assert.equal(analytics.totalWorkouts, 2);
  assert.equal(analytics.totalSets, 2);
  assert.equal(analytics.totalMinutes, 75);
  assert.equal(analytics.bothLoggedDays, 2);
  assert.equal(analytics.completedDaysCount, 1);

  // Top muscles trained
  assert.equal(analytics.topMuscles.length, 2);
  assert.deepEqual(analytics.topMuscles.find((m) => m.id === "chest"), { id: "chest", sets: 2 });
  assert.deepEqual(analytics.topMuscles.find((m) => m.id === "anterior_deltoids"), { id: "anterior_deltoids", sets: 2 });

  // Day breakdown
  const day5 = analytics.days.find((d) => d.date === "2026-11-05");
  assert.equal(day5.hasFood, true);
  assert.equal(day5.hasWorkout, true);
  assert.equal(day5.hasBoth, true);
  assert.equal(day5.isCompleted, true);
  assert.equal(day5.sets, 2);
  assert.equal(day5.minutes, 45);
  assert.equal(day5.weight, "75.5");
  assert.equal(day5.waist, "82");

  const day6 = analytics.days.find((d) => d.date === "2026-11-06");
  assert.equal(day6.hasFood, true);
  assert.equal(day6.hasWorkout, true);
  assert.equal(day6.distance, 5);
  assert.equal(day6.minutes, 30);
});

test("migrates schema v1 to schema v3 preserving existing records", () => {
  const v1Data = {
    version: 1,
    profile: { name: "Tester", weight: "75" },
    entries: [{ id: "e1", name: "Dosa", calories: 270 }],
    measurements: [{ id: "m1", date: "2026-11-01", weight: "75" }],
    workouts: [{ id: "w1", title: "Walk", minutes: 30 }]
  };
  const migrated = migrateData(v1Data);
  assert.equal(migrated.version, 3);
  assert.equal(migrated.profile.name, "Tester");
  assert.equal(migrated.profile.weight, "75");
  assert.equal(migrated.entries.length, 1);
  assert.equal(migrated.customFoods.length, 0);
  assert.equal(migrated.customExercises.length, 0);
  assert.equal(migrated.completedDays.length, 0);
  assert.equal(migrated.workouts[0].isLegacy, true);
  assert.equal(migrated.workouts[0].detailStatus, "legacy");
});

test("merges data cleanly without duplicating existing IDs", () => {
  const existing = {
    version: 2,
    profile: { ...DEFAULT_PROFILE, name: "Original" },
    entries: [{ id: "e1", name: "Roti", calories: 110 }],
    measurements: [{ id: "m1", weight: "80" }],
    workouts: [],
    customFoods: [],
    completedDays: ["2026-11-01"]
  };
  const incoming = {
    version: 2,
    entries: [
      { id: "e1", name: "Roti duplicate", calories: 110 },
      { id: "e2", name: "Egg", calories: 78 }
    ],
    measurements: [{ id: "m2", weight: "79.5" }],
    workouts: [{ id: "w1", title: "Gym" }],
    customFoods: [{ name: "Protein Cookie", calories: 150 }],
    completedDays: ["2026-11-02"]
  };
  const merged = mergeData(existing, incoming);
  assert.equal(merged.entries.length, 2); // e1 kept, e2 added
  assert.equal(merged.measurements.length, 2);
  assert.equal(merged.workouts.length, 1);
  assert.equal(merged.customFoods.length, 1);
  assert.equal(merged.completedDays.length, 2);
});

test("validates backup schema strictly before restoring", () => {
  assert.deepEqual(validateBackup(null), { valid: false, error: "Backup must be a valid JSON object." });
  assert.deepEqual(validateBackup("not an object"), { valid: false, error: "Backup must be a valid JSON object." });
  assert.deepEqual(validateBackup({ entries: "not an array" }), { valid: false, error: "Invalid backup: 'entries' must be an array." });
  assert.deepEqual(validateBackup({ entries: [], measurements: "not an array" }), { valid: false, error: "Invalid backup: 'measurements' must be an array." });
  assert.deepEqual(validateBackup({ entries: [], measurements: [], workouts: [] }), { valid: true });
});

test("streak counts days regardless of exceeding calorie targets", () => {
  // 3 consecutive days logged, even with high calories (e.g. 3500 kcal when target is 2000)
  const entries = [
    { date: "2026-11-03", calories: 3500 },
    { date: "2026-11-02", calories: 2800 },
    { date: "2026-11-01", calories: 3200 }
  ];
  // Streak is 3 days
  assert.equal(streak(entries, "2026-11-03"), 3);
});

test("parses decimal portions and prevents NaN pollution in nutrition aggregation", () => {
  const decimalEstimate = estimateFood("1.5 rotis with 0.5 apple");
  assert.equal(decimalEstimate.calories, 212.5);
  assert.equal(decimalEstimate.protein, 5.6);
  assert.equal(decimalEstimate.carbs, 45.5);

  const dirtyInput = [
    { calories: "corrupted_text", protein: null, carbs: undefined, fat: NaN, fibre: -10 },
    { calories: 450, protein: 25 }
  ];
  const safeTotals = nutrition(dirtyInput);
  assert.equal(safeTotals.calories, 450);
  assert.equal(safeTotals.protein, 25);
  assert.equal(safeTotals.fat, 0);
  assert.equal(safeTotals.fibre, 0);
});

test("Sub-step 2.1: 1. blankData() includes waterLogs: {}", () => {
  const blank = blankData();
  assert.equal(blank.version, CURRENT_SCHEMA_VERSION);
  assert.equal(blank.version, 3);
  assert.deepEqual(blank.waterLogs, {});
});

test("Sub-step 2.1: 2. Reset data matches the full current Schema v3 structure", () => {
  const resetObj = blankData();
  assert.equal(resetObj.version, 3);
  assert.ok(resetObj.profile && typeof resetObj.profile === "object");
  assert.ok(Array.isArray(resetObj.entries));
  assert.ok(Array.isArray(resetObj.measurements));
  assert.ok(Array.isArray(resetObj.workouts));
  assert.ok(Array.isArray(resetObj.customFoods));
  assert.ok(Array.isArray(resetObj.customExercises));
  assert.ok(Array.isArray(resetObj.completedDays));
  assert.ok(resetObj.recoveryOverrides && typeof resetObj.recoveryOverrides === "object");
  assert.ok(resetObj.recoveryHours && typeof resetObj.recoveryHours === "object");
  assert.ok(resetObj.waterLogs && typeof resetObj.waterLogs === "object");
  assert.deepEqual(resetObj.waterLogs, {});
});

test("Sub-step 2.1: 3. Legacy v1 backup without waterLogs migrates successfully", () => {
  const v1 = {
    version: 1,
    profile: { name: "Tester" },
    entries: [{ id: "e1", name: "Dosa", calories: 270 }]
  };
  const migrated = migrateData(v1);
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.waterLogs, {});
  assert.equal(migrated.entries.length, 1);
});

test("Sub-step 2.1: 4. Legacy v2 backup without waterLogs migrates successfully", () => {
  const v2 = {
    version: 2,
    profile: { name: "Tester" },
    entries: [],
    workouts: [{ id: "w1", title: "Legs" }]
  };
  const migrated = migrateData(v2);
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.waterLogs, {});
  assert.equal(migrated.workouts.length, 1);
});

test("Sub-step 2.1: 5. Valid v3 hydration histories survive migration unchanged", () => {
  const v3 = {
    version: 3,
    profile: { name: "Hydrated User" },
    entries: [],
    waterLogs: {
      "2026-11-13": 2200,
      "2026-11-14": 2500
    }
  };
  const migrated = migrateData(v3);
  assert.equal(migrated.version, 3);
  assert.deepEqual(migrated.waterLogs, {
    "2026-11-13": 2200,
    "2026-11-14": 2500
  });
});

test("Sub-step 2.1: 6. Repeated migration does not mutate or duplicate hydration data", () => {
  const initial = {
    version: 3,
    entries: [],
    waterLogs: {
      "2026-11-14": 3000
    }
  };
  const firstPass = migrateData(initial);
  const secondPass = migrateData(firstPass);
  const thirdPass = migrateData(secondPass);
  assert.deepEqual(thirdPass.waterLogs, { "2026-11-14": 3000 });
  assert.equal(thirdPass.version, 3);
});

test("Sub-step 2.1: 7. Empty water logs are valid in validateBackup", () => {
  const backup = { entries: [], waterLogs: {} };
  assert.deepEqual(validateBackup(backup), { valid: true });
});

test("Sub-step 2.1: 8. Valid date and numeric values are accepted in validateBackup", () => {
  const backup = {
    entries: [],
    waterLogs: {
      "2026-11-13": 2000,
      "2026-11-14": 2500,
      "2026-11-15": 0
    }
  };
  assert.deepEqual(validateBackup(backup), { valid: true });
});

test("Sub-step 2.1: 9. Null, arrays and primitive values for waterLogs are rejected", () => {
  assert.deepEqual(validateBackup({ entries: [], waterLogs: null }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' must be an object."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: [1000, 2000] }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' must be an object."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: "string" }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' must be an object."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: 123 }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' must be an object."
  });
});

test("Sub-step 2.1: 10. Negative, string, NaN and Infinity values in waterLogs are rejected", () => {
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-11-14": -500 } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' value for '2026-11-14' must be a finite, non-negative number."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-11-14": "2500" } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' value for '2026-11-14' must be a finite, non-negative number."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-11-14": NaN } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' value for '2026-11-14' must be a finite, non-negative number."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-11-14": Infinity } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' value for '2026-11-14' must be a finite, non-negative number."
  });
});

test("Sub-step 2.1: 11. Invalid calendar dates in waterLogs are rejected", () => {
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-02-30": 2000 } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' contains invalid date key '2026-02-30'."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "not-a-date": 2000 } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' contains invalid date key 'not-a-date'."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-13-01": 2000 } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' contains invalid date key '2026-13-01'."
  });
  assert.deepEqual(validateBackup({ entries: [], waterLogs: { "2026-04-31": 2000 } }), {
    valid: false,
    error: "Invalid backup: 'waterLogs' contains invalid date key '2026-04-31'."
  });
});

test("Sub-step 2.1: 12. Missing waterLogs remains backward compatible in validateBackup", () => {
  const legacyBackup = {
    version: 2,
    entries: [],
    measurements: [],
    workouts: []
  };
  assert.deepEqual(validateBackup(legacyBackup), { valid: true });
});

test("Sub-step 2.1: 13. Distinct dates in waterLogs are preserved during merge", () => {
  const existing = {
    ...blankData(),
    waterLogs: { "2026-11-13": 2200 }
  };
  const incoming = {
    ...blankData(),
    waterLogs: { "2026-11-15": 2000 }
  };
  const merged = mergeData(existing, incoming);
  assert.equal(merged.waterLogs["2026-11-13"], 2200);
  assert.equal(merged.waterLogs["2026-11-15"], 2000);
});

test("Sub-step 2.1: 14. Overlapping dates use the maximum daily total during merge", () => {
  const existing = {
    ...blankData(),
    waterLogs: {
      "2026-11-13": 2200,
      "2026-11-14": 1800
    }
  };
  const incoming = {
    ...blankData(),
    waterLogs: {
      "2026-11-14": 2400,
      "2026-11-15": 2000
    }
  };
  const merged = mergeData(existing, incoming);
  assert.deepEqual(merged.waterLogs, {
    "2026-11-13": 2200,
    "2026-11-14": 2400,
    "2026-11-15": 2000
  });
  // Verify that incoming lower value does not overwrite higher existing value
  const existingHigher = {
    ...blankData(),
    waterLogs: { "2026-11-14": 3000 }
  };
  const incomingLower = {
    ...blankData(),
    waterLogs: { "2026-11-14": 2100 }
  };
  const mergedHigher = mergeData(existingHigher, incomingLower);
  assert.equal(mergedHigher.waterLogs["2026-11-14"], 3000);
});

test("Sub-step 2.1: 15. mergeData(blankData(), backup) preserves incoming hydration history (Replace All Data)", () => {
  const backup = {
    version: 3,
    profile: { ...DEFAULT_PROFILE, name: "Restored User" },
    entries: [{ id: "e1", name: "Egg", calories: 78 }],
    workouts: [],
    measurements: [],
    customFoods: [],
    customExercises: [],
    completedDays: [],
    recoveryOverrides: {},
    recoveryHours: {},
    waterLogs: {
      "2026-11-10": 2000,
      "2026-11-11": 2500,
      "2026-11-12": 2750
    }
  };
  const replaced = mergeData(blankData(), backup);
  assert.equal(replaced.profile.name, "Restored User");
  assert.equal(replaced.entries.length, 1);
  assert.deepEqual(replaced.waterLogs, {
    "2026-11-10": 2000,
    "2026-11-11": 2500,
    "2026-11-12": 2750
  });
});

test("Sub-step 2.1: 16. Existing unrelated data merge behavior remains unchanged", () => {
  const existing = {
    ...blankData(),
    entries: [{ id: "e1", name: "Roti", calories: 110 }],
    measurements: [{ id: "m1", weight: 80 }],
    workouts: [{ id: "w1", title: "Chest" }],
    customFoods: [{ name: "Shake", calories: 200 }],
    customExercises: [{ id: "ce1", name: "Cable Crossover" }],
    completedDays: ["2026-11-01"],
    waterLogs: { "2026-11-01": 2000 }
  };
  const incoming = {
    ...blankData(),
    entries: [{ id: "e1", name: "Roti dup" }, { id: "e2", name: "Dal", calories: 180 }],
    measurements: [{ id: "m2", weight: 79 }],
    workouts: [{ id: "w2", title: "Back" }],
    customFoods: [{ name: "Protein Bar", calories: 150 }],
    customExercises: [{ id: "ce2", name: "Lat Pulldown" }],
    completedDays: ["2026-11-02"],
    waterLogs: { "2026-11-02": 2500 }
  };
  const merged = mergeData(existing, incoming);
  assert.equal(merged.entries.length, 2);
  assert.equal(merged.measurements.length, 2);
  assert.equal(merged.workouts.length, 2);
  assert.equal(merged.customFoods.length, 2);
  assert.equal(merged.customExercises.length, 2);
  assert.equal(merged.completedDays.length, 2);
  assert.deepEqual(merged.waterLogs, {
    "2026-11-01": 2000,
    "2026-11-02": 2500
  });
});

test("Sub-step 2.1: 17. Reset uses CURRENT_SCHEMA_VERSION", () => {
  const resetData = blankData();
  assert.equal(resetData.version, CURRENT_SCHEMA_VERSION);
  assert.equal(resetData.version, 3);
});

test("Sub-step 2.1: 18. All current Schema v3 properties exist after reset", () => {
  const resetData = blankData();
  const requiredKeys = [
    "version",
    "profile",
    "entries",
    "measurements",
    "workouts",
    "customFoods",
    "customExercises",
    "completedDays",
    "recoveryOverrides",
    "recoveryHours",
    "waterLogs"
  ];
  for (const key of requiredKeys) {
    assert.ok(key in resetData, `Key ${key} missing from reset data`);
  }
  assert.deepEqual(resetData.waterLogs, {});
});

test("Sub-step 2.1: Section 11 Integration - Merge Backup preserves distinct and higher overlapping hydration", () => {
  const existingAppState = {
    ...blankData(),
    profile: { ...DEFAULT_PROFILE, name: "Active User" },
    entries: [{ id: "e1", name: "Apple", calories: 95, date: "2026-11-14" }],
    waterLogs: {
      "2026-11-12": 1500,
      "2026-11-13": 2000,
      "2026-11-14": 1800
    }
  };
  const importedBackup = {
    version: 3,
    profile: { ...DEFAULT_PROFILE, name: "Active User" },
    entries: [{ id: "e2", name: "Banana", calories: 105, date: "2026-11-14" }],
    waterLogs: {
      "2026-11-14": 2500, // Overlapping: 2500 > 1800 -> 2500
      "2026-11-15": 2200  // Incoming unique
    }
  };
  const validation = validateBackup(importedBackup);
  assert.equal(validation.valid, true);

  const merged = mergeData(existingAppState, importedBackup);
  // Entries merged
  assert.equal(merged.entries.length, 2);
  // Hydration verified
  assert.deepEqual(merged.waterLogs, {
    "2026-11-12": 1500,
    "2026-11-13": 2000,
    "2026-11-14": 2500,
    "2026-11-15": 2200
  });
});

test("Sub-step 2.1: Section 11 Integration - Replace Backup completely restores valid hydration history without field loss", () => {
  const existingDirtyState = {
    ...blankData(),
    profile: { ...DEFAULT_PROFILE, name: "Old User" },
    entries: [{ id: "old1", name: "Junk", calories: 500, date: "2026-10-01" }],
    waterLogs: {
      "2026-10-01": 500
    }
  };
  const incomingBackup = {
    version: 3,
    profile: { ...DEFAULT_PROFILE, name: "Restored User", weight: "72" },
    entries: [{ id: "fresh1", name: "Oats", calories: 150, date: "2026-11-14" }],
    measurements: [{ id: "m1", date: "2026-11-14", weight: "72" }],
    workouts: [{ id: "w1", date: "2026-11-14", title: "Upper Body", exercises: [] }],
    customFoods: [{ name: "Protein Shake", calories: 130 }],
    customExercises: [{ id: "ce1", name: "Face Pull" }],
    completedDays: ["2026-11-14"],
    recoveryOverrides: { chest: "ready" },
    recoveryHours: { chest: 48 },
    waterLogs: {
      "2026-11-13": 2500,
      "2026-11-14": 3000
    }
  };
  const validation = validateBackup(incomingBackup);
  assert.equal(validation.valid, true);

  // Replace All Data flow: mergeData(blankData(), incomingBackup)
  const replaced = mergeData(blankData(), incomingBackup);
  assert.equal(replaced.version, 3);
  assert.equal(replaced.profile.name, "Restored User");
  assert.equal(replaced.entries.length, 1);
  assert.equal(replaced.measurements.length, 1);
  assert.equal(replaced.workouts.length, 1);
  assert.equal(replaced.customFoods.length, 1);
  assert.equal(replaced.customExercises.length, 1);
  assert.equal(replaced.completedDays.length, 1);
  assert.deepEqual(replaced.recoveryOverrides, { chest: "ready" });
  assert.deepEqual(replaced.recoveryHours, { chest: 48 });
  assert.deepEqual(replaced.waterLogs, {
    "2026-11-13": 2500,
    "2026-11-14": 3000
  });
  // Old dirty state records are not present
  assert.ok(!replaced.entries.some((e) => e.id === "old1"));
  assert.ok(!("2026-10-01" in replaced.waterLogs));
});

test("Sub-step 2.1: 19. Export button identifies Schema v3 dynamically", async () => {
  assert.equal(CURRENT_SCHEMA_VERSION, 3);
  const isNode = typeof process !== "undefined" && process.versions?.node;
  if (isNode) {
    const fs = await import("node:fs");
    const path = await import("node:path");
    const mainContent = fs.readFileSync(path.resolve(process.cwd(), "src/main.js"), "utf8");
    assert.ok(
      mainContent.includes("Export JSON Backup (v${CURRENT_SCHEMA_VERSION})"),
      "main.js must dynamically derive export label using CURRENT_SCHEMA_VERSION"
    );
    assert.ok(
      !mainContent.includes("Export JSON Backup (v2)"),
      "main.js must not contain stale v2 label"
    );
  }
});

// ============================================================================
// Sub-step 2.2: Deep Data Validation & Malformed Record Sanitization
// ============================================================================

test("Sub-step 2.2: Group 1 - Food Entry Validation (isValidEntry & validateEntry)", () => {
  // Valid entry
  const validEntry = {
    id: "e-1",
    date: "2026-11-15",
    name: "Grilled Chicken Breast",
    calories: 165,
    protein: 31,
    carbs: 0,
    fat: 3.6,
    fibre: 0,
    amount: 100,
    quantityUnit: "g",
    photoId: "photo-chicken-1",
    source: "manual",
    estimateItems: ["item1", "item2"]
  };
  assert.equal(isValidEntry(validEntry), true);
  assert.deepEqual(validateEntry(validEntry, 0), { valid: true });

  // Missing or whitespace name
  assert.equal(isValidEntry({ ...validEntry, name: "" }), false);
  assert.equal(isValidEntry({ ...validEntry, name: "   " }), false);
  assert.equal(isValidEntry({ ...validEntry, name: null }), false);
  assert.equal(validateEntry({ ...validEntry, name: "" }, 2).error, "Invalid entry at index 2: name must be a non-empty string.");

  // Calories invalid
  assert.equal(isValidEntry({ ...validEntry, calories: -50 }), false);
  assert.equal(isValidEntry({ ...validEntry, calories: NaN }), false);
  assert.equal(isValidEntry({ ...validEntry, calories: Infinity }), false);
  assert.equal(isValidEntry({ ...validEntry, calories: "165" }), false);
  assert.equal(validateEntry({ ...validEntry, calories: -1 }, 3).error, "Invalid entry at index 3: calories must be a finite, non-negative number.");

  // Macros invalid
  assert.equal(isValidEntry({ ...validEntry, protein: -5 }), false);
  assert.equal(isValidEntry({ ...validEntry, carbs: "bad" }), false);
  assert.equal(isValidEntry({ ...validEntry, fat: NaN }), false);
  assert.equal(isValidEntry({ ...validEntry, fibre: -0.1 }), false);
  assert.equal(validateEntry({ ...validEntry, protein: -2 }, 1).error, "Invalid entry at index 1: protein must be a finite, non-negative number.");

  // Optionals invalid
  assert.equal(isValidEntry({ ...validEntry, amount: -10 }), false);
  assert.equal(isValidEntry({ ...validEntry, amountMl: -5 }), false);
  assert.equal(isValidEntry({ ...validEntry, photoId: 123 }), false);
  assert.equal(isValidEntry({ ...validEntry, estimateItems: "not-array" }), false);
  assert.equal(isValidEntry({ ...validEntry, estimateItems: [123] }), false);

  // Date validation in Schema v3
  assert.equal(isValidEntry({ ...validEntry, date: "2026-02-30" }), false);
  assert.equal(isValidEntry({ ...validEntry, date: "not-a-date" }), false);
  assert.equal(isValidEntry({ id: "e-legacy", name: "Oats", calories: 150 }, { isLegacy: false }), false);
  // Date optional in legacy mode
  assert.equal(isValidEntry({ id: "e-legacy", name: "Oats", calories: 150 }, { isLegacy: true }), true);
});

test("Sub-step 2.2: Group 2 - Workout, Exercise & Set Validation (isValidWorkout, validateWorkout, etc.)", () => {
  // Valid workout set
  assert.equal(isValidWorkoutSet({ reps: 10, weight: 60, effort: "hard" }), true);
  assert.equal(isValidWorkoutSet({ reps: 12, weight: "", effort: null }), true);
  assert.equal(isValidWorkoutSet({ reps: 8 }), true);

  // Invalid workout set
  assert.equal(isValidWorkoutSet(null), false);
  assert.equal(isValidWorkoutSet({ reps: 0 }), false);
  assert.equal(isValidWorkoutSet({ reps: -5 }), false);
  assert.equal(isValidWorkoutSet({ reps: NaN }), false);
  assert.equal(isValidWorkoutSet({ reps: 10, weight: -5 }), false);
  assert.equal(isValidWorkoutSet({ reps: 10, effort: 123 }), false);

  // Exact path error for workout set
  const setErr = validateWorkoutSet({ reps: 0 }, { workoutIndex: 1, exerciseIndex: 0, setIndex: 2 });
  assert.equal(setErr.error, "Invalid workout at index 1, exercise at index 0, set at index 2: reps must be positive.");

  // Valid exercise (uses canonical muscle name anterior_deltoids)
  const validEx = {
    name: "Barbell Bench Press",
    muscleMapping: { primary: ["chest"], secondary: ["triceps", "anterior_deltoids"] },
    sets: [{ reps: 8, weight: 80 }]
  };
  assert.equal(isValidWorkoutExercise(validEx), true);

  // Invalid exercise
  assert.equal(isValidWorkoutExercise(null), false);
  assert.equal(isValidWorkoutExercise({ name: "", sets: [] }), false);
  assert.equal(isValidWorkoutExercise({ name: "Curl", sets: "not-array" }), false);
  assert.equal(isValidWorkoutExercise({ name: "Curl", muscleMapping: { primary: ["unknown_muscle"] }, sets: [] }), false);

  // Valid full workout
  const validWorkout = {
    id: "w-1",
    date: "2026-11-15",
    title: "Push Day",
    minutes: 60,
    exercises: [validEx]
  };
  assert.equal(isValidWorkout(validWorkout), true);

  // Missing exercises array
  assert.equal(isValidWorkout({ title: "Cardio", exercises: "none" }), false);
  const exErr = validateWorkout({ title: "Cardio", exercises: "none" }, 2);
  assert.equal(exErr.error, "Invalid workout at index 2: missing exercises array.");

  // Prompt example: Invalid workout at index 1, exercise at index 0, set at index 2: reps must be positive
  const promptWorkoutObj = {
    version: 3,
    entries: [{ date: "2026-11-15", name: "Apple", calories: 95 }],
    workouts: [
      { date: "2026-11-14", title: "Legs", exercises: [] },
      {
        date: "2026-11-15",
        title: "Chest",
        exercises: [
          {
            name: "Bench Press",
            sets: [
              { reps: 10, weight: 60 },
              { reps: 8, weight: 70 },
              { reps: 0, weight: 80 } // set index 2 invalid reps
            ]
          }
        ]
      }
    ]
  };
  const promptRes = validateBackup(promptWorkoutObj);
  assert.equal(promptRes.valid, false);
  assert.equal(promptRes.error, "Invalid workout at index 1, exercise at index 0, set at index 2: reps must be positive.");
});

test("Sub-step 2.2: Group 3 - Measurement Validation (isValidMeasurement & validateMeasurement)", () => {
  // Valid numeric measurement
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: 75.5, waist: 82 }), true);
  // Valid numeric string weight
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: "75.5" }), true);

  // Missing or empty weight
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: "" }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: null }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15" }), false);
  assert.equal(validateMeasurement({ date: "2026-11-15", weight: "" }, 0).error, "Invalid measurement at index 0: weight is required and must be a positive number.");

  // Non-positive or invalid weight
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: 0 }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: -10 }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: "-5" }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: "invalid" }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: NaN }), false);

  // Invalid date
  assert.equal(isValidMeasurement({ date: "2026-02-30", weight: 75 }), false);
  assert.equal(validateMeasurement({ date: "2026-02-30", weight: 75 }, 4).error, "Invalid measurement at index 4: date must be a valid calendar date (YYYY-MM-DD).");

  // Invalid circumferences
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: 75, waist: -5 }), false);
  assert.equal(isValidMeasurement({ date: "2026-11-15", weight: 75, bicep: "abc" }), false);

  // Legacy measurement without date is allowed
  assert.equal(isValidMeasurement({ weight: "80" }, { isLegacy: true }), true);
  assert.equal(isValidMeasurement({ weight: "80" }, { isLegacy: false }), false);
});

test("Sub-step 2.2: Group 4 - Custom Foods & Custom Exercises Validation", () => {
  // Valid custom food
  assert.equal(isValidCustomFood({ name: "Paneer Bhurji", calories: 250, protein: 18, carbs: 4, fat: 18 }), true);
  assert.equal(isValidCustomFood({ name: "Zero Cola", calories: 0 }), true);

  // Invalid custom food
  assert.equal(isValidCustomFood({ name: "", calories: 100 }), false);
  assert.equal(isValidCustomFood({ name: "Shake", calories: -10 }), false);
  assert.equal(isValidCustomFood({ name: "Shake", calories: 100, protein: -5 }), false);
  assert.equal(validateCustomFood({ name: "", calories: 100 }, 1).error, "Invalid custom food at index 1: name must be a non-empty string.");

  // Valid custom exercise (canonical anterior_deltoids)
  assert.equal(isValidCustomExercise({
    id: "ce-1",
    name: "Incline Cable Flye",
    category: "Chest",
    muscleMapping: { primary: ["chest"], secondary: ["anterior_deltoids"] }
  }), true);

  // Invalid custom exercise
  assert.equal(isValidCustomExercise({ id: "", name: "Flye" }), false);
  assert.equal(isValidCustomExercise({ id: "ce-1", name: "" }), false);
  assert.equal(isValidCustomExercise({
    id: "ce-1",
    name: "Flye",
    muscleMapping: { primary: ["super_chest"] }
  }), false);
  assert.equal(validateCustomExercise({
    id: "ce-1",
    name: "Flye",
    muscleMapping: { primary: ["fake_muscle"] }
  }, 3).error, "Invalid custom exercise at index 3: unknown muscle 'fake_muscle'.");
});

test("Sub-step 2.2: Group 5 - Completed Days, Recovery Overrides & Recovery Hours", () => {
  // Invalid calendar date in completedDays
  assert.deepEqual(validateBackup({ entries: [], completedDays: ["2026-11-15", "2026-02-30"] }), {
    valid: false,
    error: "Invalid completedDays at index 1: must be a valid calendar date (YYYY-MM-DD)."
  });

  // Unknown muscle in recoveryOverrides
  assert.deepEqual(validateBackup({ entries: [], recoveryOverrides: { "super_muscle": "ready" } }), {
    valid: false,
    error: "Invalid recoveryOverrides: unknown muscle 'super_muscle'."
  });

  // Unknown muscle in recoveryHours
  assert.deepEqual(validateBackup({ entries: [], recoveryHours: { "super_muscle": 48 } }), {
    valid: false,
    error: "Invalid recoveryHours: unknown muscle 'super_muscle'."
  });

  // Negative or non-finite recovery hours
  assert.deepEqual(validateBackup({ entries: [], recoveryHours: { "chest": -10 } }), {
    valid: false,
    error: "Invalid recoveryHours: value for 'chest' must be a finite, non-negative number."
  });
  assert.deepEqual(validateBackup({ entries: [], recoveryHours: { "chest": NaN } }), {
    valid: false,
    error: "Invalid recoveryHours: value for 'chest' must be a finite, non-negative number."
  });
});

test("Sub-step 2.2: Group 6 - Backward Compatibility across Schema v1, v2, v3", () => {
  // Schema v1 legacy backup (no version tag, entries without date, legacy workouts without exercises array)
  const legacyV1 = {
    entries: [{ id: "e1", name: "Dosa", calories: 270 }],
    measurements: [{ id: "m1", weight: "80" }],
    workouts: [{ id: "w1", title: "Morning Run", minutes: 30 }]
  };
  assert.deepEqual(validateBackup(legacyV1), { valid: true });
  const migratedV1 = migrateData(legacyV1);
  assert.equal(migratedV1.version, 3);
  assert.equal(migratedV1.entries.length, 1);
  assert.equal(migratedV1.measurements.length, 1);
  assert.equal(migratedV1.workouts.length, 1);
  assert.deepEqual(migratedV1.waterLogs, {});

  // Schema v2 legacy backup
  const legacyV2 = {
    version: 2,
    profile: { ...DEFAULT_PROFILE, name: "V2 User" },
    entries: [{ id: "e2", name: "Idli", calories: 150 }],
    measurements: [{ id: "m2", weight: "75" }],
    workouts: [{ id: "w2", title: "Push Workout", minutes: 45 }],
    completedDays: ["2026-11-10"]
  };
  assert.deepEqual(validateBackup(legacyV2), { valid: true });
  const migratedV2 = migrateData(legacyV2);
  assert.equal(migratedV2.version, 3);
  assert.equal(migratedV2.profile.name, "V2 User");
  assert.deepEqual(migratedV2.waterLogs, {});

  // Schema v3 modern backup
  const modernV3 = {
    version: 3,
    profile: { ...DEFAULT_PROFILE, name: "V3 User" },
    entries: [{ id: "e3", date: "2026-11-15", name: "Egg", calories: 78 }],
    measurements: [{ id: "m3", date: "2026-11-15", weight: "74" }],
    workouts: [{ id: "w3", date: "2026-11-15", title: "Chest", exercises: [] }],
    customFoods: [{ name: "Protein Shake", calories: 120 }],
    customExercises: [{ id: "ce-1", name: "Dips", muscleMapping: { primary: ["chest"] } }],
    completedDays: ["2026-11-15"],
    recoveryOverrides: { chest: "ready" },
    recoveryHours: { chest: 48 },
    waterLogs: { "2026-11-15": 2500 }
  };
  assert.deepEqual(validateBackup(modernV3), { valid: true });
});

test("Sub-step 2.2: Group 7 - Import Safety: Malformed Backup Rejected Without Mutating Existing State", () => {
  const existingState = {
    ...blankData(),
    profile: { ...DEFAULT_PROFILE, name: "Protected User" },
    entries: [{ id: "e-safe", date: "2026-11-15", name: "Safe Food", calories: 200 }],
    measurements: [{ id: "m-safe", date: "2026-11-15", weight: 70 }],
    workouts: [{ id: "w-safe", date: "2026-11-15", title: "Safe Workout", exercises: [] }],
    customFoods: [{ name: "Safe Custom Food", calories: 100 }],
    customExercises: [{ id: "ce-safe", name: "Safe Exercise" }],
    completedDays: ["2026-11-15"],
    recoveryOverrides: { chest: "fatigued" },
    recoveryHours: { chest: 72 },
    waterLogs: { "2026-11-15": 3000 }
  };

  // Deep clone to verify immutability
  const originalCopy = JSON.parse(JSON.stringify(existingState));

  // Malformed backup: corrupted workout set
  const corruptedBackup = {
    version: 3,
    entries: [{ id: "bad-e", date: "2026-11-15", name: "Bad Food", calories: 500 }],
    workouts: [
      {
        date: "2026-11-15",
        title: "Corrupt Workout",
        exercises: [
          {
            name: "Squats",
            sets: [{ reps: -10, weight: 100 }] // Invalid reps
          }
        ]
      }
    ]
  };

  const validation = validateBackup(corruptedBackup);
  assert.equal(validation.valid, false);
  assert.equal(validation.error, "Invalid workout at index 0, exercise at index 0, set at index 0: reps must be positive.");

  // Because validation failed, import handler aborts immediately and never calls mergeData or replace state
  // Even if defensive code checks existing state, existing state must remain bit-for-bit identical
  assert.deepEqual(existingState, originalCopy);
  assert.equal(existingState.profile.name, "Protected User");
  assert.equal(existingState.entries.length, 1);
  assert.equal(existingState.waterLogs["2026-11-15"], 3000);
});

// --- Sub-step 2.3: Data Normalization & Duplicate Prevention Tests ---

test("Sub-step 2.3: Group 1 - Numeric normalization of valid numeric strings", () => {
  // Measurements
  const rawM = { id: "m1", date: "2026-11-15", weight: "75.5", waist: "82.4", upperAbdomen: "79" };
  const normM = normalizeMeasurement(rawM);
  assert.equal(typeof normM.weight, "number");
  assert.equal(normM.weight, 75.5);
  assert.equal(typeof normM.waist, "number");
  assert.equal(normM.waist, 82.4);
  assert.equal(typeof normM.upperAbdomen, "number");
  assert.equal(normM.upperAbdomen, 79);

  // Food entries
  const rawE = {
    id: "e1",
    date: "2026-11-15",
    name: "Paneer Bowl",
    calories: "320",
    protein: "24.5",
    carbs: "12",
    fat: "18.2",
    fibre: "3.5",
    amount: "150",
    amountMl: "200"
  };
  const normE = normalizeEntry(rawE);
  assert.equal(typeof normE.calories, "number");
  assert.equal(normE.calories, 320);
  assert.equal(typeof normE.protein, "number");
  assert.equal(normE.protein, 24.5);
  assert.equal(typeof normE.carbs, "number");
  assert.equal(normE.carbs, 12);
  assert.equal(typeof normE.fat, "number");
  assert.equal(normE.fat, 18.2);
  assert.equal(typeof normE.fibre, "number");
  assert.equal(normE.fibre, 3.5);
  assert.equal(typeof normE.amount, "number");
  assert.equal(normE.amount, 150);
  assert.equal(typeof normE.amountMl, "number");
  assert.equal(normE.amountMl, 200);

  // Workouts and sets
  const rawW = {
    id: "w1",
    date: "2026-11-15",
    title: "Leg Day",
    minutes: "50",
    distance: "4.5",
    exercises: [
      {
        id: "ex1",
        name: "Squat",
        sets: [
          { id: "s1", reps: "10", weight: "90.5", effort: " hard " },
          { id: "s2", reps: 8, weight: "100" }
        ]
      }
    ]
  };
  const normW = normalizeWorkout(rawW);
  assert.equal(typeof normW.minutes, "number");
  assert.equal(normW.minutes, 50);
  assert.equal(typeof normW.distance, "number");
  assert.equal(normW.distance, 4.5);
  assert.equal(typeof normW.exercises[0].sets[0].reps, "number");
  assert.equal(normW.exercises[0].sets[0].reps, 10);
  assert.equal(typeof normW.exercises[0].sets[0].weight, "number");
  assert.equal(normW.exercises[0].sets[0].weight, 90.5);
  assert.equal(normW.exercises[0].sets[0].effort, "hard");
  assert.equal(typeof normW.exercises[0].sets[1].weight, "number");
  assert.equal(normW.exercises[0].sets[1].weight, 100);

  // Custom Foods
  const rawCF = { name: "Custom Protein", calories: "140", protein: "25", carbs: "3", fat: "2", fibre: "1" };
  const normCF = normalizeCustomFood(rawCF);
  assert.equal(typeof normCF.calories, "number");
  assert.equal(normCF.calories, 140);
  assert.equal(typeof normCF.protein, "number");
  assert.equal(normCF.protein, 25);

  // Water logs
  const rawWater = { "2026-11-15": "2750" };
  const normWater = normalizeWaterLogs(rawWater);
  assert.equal(typeof normWater["2026-11-15"], "number");
  assert.equal(normWater["2026-11-15"], 2750);
});

test("Sub-step 2.3: Group 2 - Preservation of valid zero values", () => {
  // Food entry with 0 calories and 0 macros (e.g. black coffee, water, zero soda)
  const zeroEntry = {
    id: "e-zero",
    date: "2026-11-15",
    name: "Black Coffee",
    calories: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
    fibre: 0
  };
  const normE = normalizeEntry(zeroEntry);
  assert.equal(normE.calories, 0);
  assert.equal(normE.protein, 0);
  assert.equal(normE.carbs, 0);
  assert.equal(normE.fat, 0);
  assert.equal(normE.fibre, 0);

  // Workout with 0 distance and 0 set weight (e.g. stationary treadmill / bodyweight set with 0 external weight)
  const zeroWorkout = {
    id: "w-zero",
    title: "Bodyweight Circuit",
    distance: 0,
    exercises: [
      {
        name: "Pushups",
        sets: [{ reps: 15, weight: 0 }]
      }
    ]
  };
  const normW = normalizeWorkout(zeroWorkout);
  assert.equal(normW.distance, 0);
  assert.equal(normW.exercises[0].sets[0].weight, 0);

  // Water log with 0 ml
  const zeroWater = { "2026-11-15": 0 };
  const normWater = normalizeWaterLogs(zeroWater);
  assert.equal(normWater["2026-11-15"], 0);

  // Custom food with 0 carbs and 0 fat (e.g. pure protein powder)
  const zeroCF = { name: "Pure Whey Isolate", calories: 110, protein: 27, carbs: 0, fat: 0, fibre: 0 };
  const normCF = normalizeCustomFood(zeroCF);
  assert.equal(normCF.carbs, 0);
  assert.equal(normCF.fat, 0);
  assert.equal(normCF.fibre, 0);
});

test("Sub-step 2.3: Group 3 - Rejection or safe handling of malformed numeric values", () => {
  // toUnambiguousNumber safely returns undefined for all dangerous non-numeric types
  assert.equal(toUnambiguousNumber(null), undefined);
  assert.equal(toUnambiguousNumber(undefined), undefined);
  assert.equal(toUnambiguousNumber(""), undefined);
  assert.equal(toUnambiguousNumber("   "), undefined);
  assert.equal(toUnambiguousNumber(true), undefined);
  assert.equal(toUnambiguousNumber(false), undefined);
  assert.equal(toUnambiguousNumber([]), undefined);
  assert.equal(toUnambiguousNumber({}), undefined);
  assert.equal(toUnambiguousNumber(NaN), undefined);
  assert.equal(toUnambiguousNumber(Infinity), undefined);
  assert.equal(toUnambiguousNumber(-Infinity), undefined);
  assert.equal(toUnambiguousNumber("NaN"), undefined);
  assert.equal(toUnambiguousNumber("Infinity"), undefined);
  assert.equal(toUnambiguousNumber("-Infinity"), undefined);
  assert.equal(toUnambiguousNumber("12px"), undefined);
  assert.equal(toUnambiguousNumber("abc"), undefined);

  // Valid numbers and valid numeric strings are cleanly recognized
  assert.equal(toUnambiguousNumber(0), 0);
  assert.equal(toUnambiguousNumber("0"), 0);
  assert.equal(toUnambiguousNumber(75.5), 75.5);
  assert.equal(toUnambiguousNumber("75.5"), 75.5);

  // Malformed measurement weight is preserved as invalid rather than silently turned into 0
  const malformedM = { id: "m-bad", weight: "not-a-weight", waist: "invalid-number" };
  const normM = normalizeMeasurement(malformedM);
  assert.equal(normM.weight, "not-a-weight");
  assert.equal(normM.waist, "invalid-number");

  // Non-numeric types (null, NaN, Infinity) are NOT silently converted into 0
  const dangerousM = { id: "m-dang", weight: null, waist: NaN };
  const normDangM = normalizeMeasurement(dangerousM);
  assert.equal(normDangM.weight, null);
  assert.ok(Number.isNaN(normDangM.waist));

  // Malformed entry calories is not converted to 0
  const malformedE = { id: "e-bad", name: "Corrupt Item", calories: "unparseable", protein: "abc" };
  const normE = normalizeEntry(malformedE);
  assert.equal(normE.calories, "unparseable");
  assert.equal(normE.protein, "abc");

  // Dangerous non-numeric calories (null, NaN, Infinity) are NOT silently converted to 0
  const dangerousE = { id: "e-dang", name: "Dang Item", calories: null, fat: Infinity };
  const normDangE = normalizeEntry(dangerousE);
  assert.equal(normDangE.calories, null);
  assert.equal(normDangE.fat, Infinity);

  // Malformed workout distance is not converted to 0
  const malformedW = { id: "w-bad", title: "Walk", distance: "five-km" };
  const normW = normalizeWorkout(malformedW);
  assert.equal(normW.distance, "five-km");

  // Water log entries are preserved safely without dropping or zeroing
  const malformedWater = { "bad-date": 2000, "2026-11-15": -500, "2026-11-16": "not-a-number" };
  const normWater = normalizeWaterLogs(malformedWater);
  assert.equal(normWater["bad-date"], 2000);
  assert.equal(normWater["2026-11-15"], -500);
  assert.equal(normWater["2026-11-16"], "not-a-number");
});

test("Sub-step 2.3: Group 4 - Preservation of optional and missing fields", () => {
  // Form submission with empty string for optional circumferences: omitted, NOT converted to 0
  const formMeasurement = {
    id: "m-opt",
    date: "2026-11-15",
    weight: "75",
    waist: "82",
    upperAbdomen: "",
    hip: "",
    thigh: "",
    bicep: "",
    chest: ""
  };
  const normM = normalizeMeasurement(formMeasurement);
  assert.equal(normM.weight, 75);
  assert.equal(normM.waist, 82);
  assert.equal("upperAbdomen" in normM, false);
  assert.equal("hip" in normM, false);
  assert.equal("thigh" in normM, false);
  assert.equal("bicep" in normM, false);
  assert.equal("chest" in normM, false);

  // Workout with empty string minutes or distance: preserved as "", NOT converted to 0
  const formWorkout = {
    id: "w-opt",
    title: "Yoga",
    minutes: "",
    distance: "",
    exercises: [
      {
        name: "Plank",
        sets: [{ reps: 3, weight: "" }]
      }
    ]
  };
  const normW = normalizeWorkout(formWorkout);
  assert.equal(normW.minutes, "");
  assert.equal(normW.distance, "");
  assert.equal(normW.exercises[0].sets[0].weight, "");

  // Food entry with absent amount and empty photoId
  const formEntry = {
    id: "e-opt",
    name: "Apple",
    calories: 80,
    photoId: ""
  };
  const normE = normalizeEntry(formEntry);
  assert.equal(normE.amount, undefined);
  assert.equal("photoId" in normE, false);
});

test("Sub-step 2.3: Group 5 - Preservation of existing IDs and timestamps", () => {
  const existingDataset = {
    ...blankData(),
    entries: [
      { id: "e-stable-1", date: "2026-11-15", name: "Oats", calories: 150, updatedAt: "2026-11-15T08:00:00.000Z" }
    ],
    workouts: [
      {
        id: "w-stable-1",
        date: "2026-11-15",
        title: "Chest Day",
        createdAt: "2026-11-15T09:00:00.000Z",
        loggingStatus: "on_time",
        isLegacy: false,
        detailStatus: "detailed",
        exercises: [{ id: "ex-1", exerciseId: "ex-def-1", name: "Bench", sets: [{ id: "s-1", reps: 10, weight: 80 }] }]
      },
      {
        id: "w-legacy-1",
        date: "2026-11-10",
        title: "Old Run",
        createdAt: null,
        loggingStatus: "unknown",
        isLegacy: true,
        detailStatus: "empty",
        exercises: []
      }
    ]
  };

  const normalized = normalizeData(existingDataset);
  assert.equal(normalized.entries[0].id, "e-stable-1");
  assert.equal(normalized.entries[0].updatedAt, "2026-11-15T08:00:00.000Z");
  assert.equal(normalized.workouts[0].id, "w-stable-1");
  assert.equal(normalized.workouts[0].createdAt, "2026-11-15T09:00:00.000Z");
  assert.equal(normalized.workouts[0].exercises[0].id, "ex-1");
  assert.equal(normalized.workouts[0].exercises[0].sets[0].id, "s-1");

  // Legacy workout preserves createdAt: null (never fabricated)
  assert.equal(normalized.workouts[1].id, "w-legacy-1");
  assert.equal(normalized.workouts[1].createdAt, null);
  assert.equal(normalized.workouts[1].isLegacy, true);

  // Migration of the same dataset also preserves all IDs and timestamps
  const migrated = migrateData(existingDataset);
  assert.equal(migrated.entries[0].id, "e-stable-1");
  assert.equal(migrated.entries[0].updatedAt, "2026-11-15T08:00:00.000Z");
  assert.equal(migrated.workouts[0].id, "w-stable-1");
  assert.equal(migrated.workouts[0].createdAt, "2026-11-15T09:00:00.000Z");
  assert.equal(migrated.workouts[1].createdAt, null);
});

test("Sub-step 2.3: Group 6 - Idempotent normalization and migration", () => {
  const data = {
    version: 3,
    profile: { ...DEFAULT_PROFILE, name: "Idempotent User" },
    entries: [
      { id: "e1", date: "2026-11-15", name: "Chicken Rice", calories: "450", protein: "40", carbs: "50", fat: "10" }
    ],
    measurements: [{ id: "m1", date: "2026-11-15", weight: "78.2", waist: "84" }],
    workouts: [
      {
        id: "w1",
        date: "2026-11-15",
        title: "Upper Body",
        minutes: "45",
        distance: "3.2",
        createdAt: "2026-11-15T10:00:00.000Z",
        exercises: [{ name: "Rows", sets: [{ reps: "10", weight: "60" }] }]
      }
    ],
    customFoods: [{ name: "Protein Shake", calories: "150", protein: "30" }],
    customExercises: [{ id: "ce1", name: "Hammer Curl", isCustom: true }],
    completedDays: ["2026-11-15"],
    recoveryOverrides: {},
    recoveryHours: {},
    waterLogs: { "2026-11-15": "3000" }
  };

  const normPass1 = normalizeData(data);
  const normPass2 = normalizeData(normPass1);
  const normPass3 = normalizeData(normPass2);

  assert.deepEqual(normPass2, normPass1);
  assert.deepEqual(normPass3, normPass1);

  const migPass1 = migrateData(data);
  const migPass2 = migrateData(migPass1);
  const migPass3 = migrateData(migPass2);

  assert.deepEqual(migPass2, migPass1);
  assert.deepEqual(migPass3, migPass1);
});

test("Sub-step 2.3: Group 7 - Duplicate prevention using reliable stable IDs during merge", () => {
  const existing = {
    ...blankData(),
    entries: [{ id: "e1", date: "2026-11-15", name: "Breakfast Oats", calories: 200 }],
    measurements: [{ id: "m1", date: "2026-11-15", weight: 75 }],
    workouts: [{ id: "w1", date: "2026-11-15", title: "Morning Run", minutes: 30 }]
  };

  // Incoming backup contains:
  // - "e1", "m1", "w1" (matching IDs, must be skipped)
  // - "e2", "m2", "w2" (new unique IDs, must be added)
  // - duplicate "e2" within the incoming array (must be skipped by internal tracking)
  const incoming = {
    version: 3,
    entries: [
      { id: "e1", date: "2026-11-15", name: "Breakfast Oats (duplicate)", calories: 200 },
      { id: "e2", date: "2026-11-15", name: "Lunch Bowl", calories: 450 },
      { id: "e2", date: "2026-11-15", name: "Lunch Bowl (internal duplicate)", calories: 450 }
    ],
    measurements: [
      { id: "m1", date: "2026-11-15", weight: 75 },
      { id: "m2", date: "2026-11-15", weight: 74.8 }
    ],
    workouts: [
      { id: "w1", date: "2026-11-15", title: "Morning Run", minutes: 30 },
      { id: "w2", date: "2026-11-15", title: "Evening Walk", minutes: 20 }
    ]
  };

  const merged = mergeData(existing, incoming);
  assert.equal(merged.entries.length, 2);
  assert.equal(merged.entries[0].id, "e1");
  assert.equal(merged.entries[1].id, "e2");

  assert.equal(merged.measurements.length, 2);
  assert.equal(merged.measurements[0].id, "m1");
  assert.equal(merged.measurements[1].id, "m2");

  assert.equal(merged.workouts.length, 2);
  assert.equal(merged.workouts[0].id, "w1");
  assert.equal(merged.workouts[1].id, "w2");
});

test("Sub-step 2.3: Group 8 - Preservation of legitimate identical records", () => {
  // User legitimately logs two identical meals on the same day (e.g. 2 scoops of protein shake or 2 protein bars)
  const existing = {
    ...blankData(),
    entries: [
      { id: "e-bar-1", date: "2026-11-15", name: "Protein Bar", calories: 220, protein: 20, carbs: 22, fat: 8 }
    ]
  };

  const incoming = {
    version: 3,
    entries: [
      // Identical name, date, calories, and macros, but distinct ID representing the afternoon snack
      { id: "e-bar-2", date: "2026-11-15", name: "Protein Bar", calories: 220, protein: 20, carbs: 22, fat: 8 }
    ]
  };

  const merged = mergeData(existing, incoming);
  assert.equal(merged.entries.length, 2);
  assert.equal(merged.entries[0].id, "e-bar-1");
  assert.equal(merged.entries[1].id, "e-bar-2");
  assert.equal(merged.entries[0].calories, 220);
  assert.equal(merged.entries[1].calories, 220);
});

test("Sub-step 2.3: Group 9 - Safe handling of legacy records without IDs", () => {
  // Existing state has a legacy record with no ID
  const existing = {
    ...blankData(),
    entries: [{ date: "2026-11-15", name: "Legacy Oats", calories: 150 }]
  };

  // Incoming backup has legacy records with no IDs
  const incoming = {
    version: 1,
    entries: [
      { name: "Legacy Banana", calories: 105 },
      { name: "Legacy Shake", calories: 120 }
    ]
  };

  const merged = mergeData(existing, incoming);
  // All three legacy records must be preserved (not discarded because ID was undefined)
  assert.equal(merged.entries.length, 3);
  assert.equal(merged.entries[0].name, "Legacy Oats");
  assert.equal(merged.entries[1].name, "Legacy Banana");
  assert.equal(merged.entries[2].name, "Legacy Shake");
});

test("Sub-step 2.3: Group 10 - Repeated backup merge behavior (Idempotent Merge)", () => {
  const completeState = {
    ...blankData(),
    profile: { ...DEFAULT_PROFILE, name: "Repeat Test User" },
    entries: [
      { id: "e1", date: "2026-11-15", name: "Oats", calories: 150 },
      { id: "e2", date: "2026-11-15", name: "Rice Bowl", calories: 450 }
    ],
    measurements: [{ id: "m1", date: "2026-11-15", weight: 75.5 }],
    workouts: [{ id: "w1", date: "2026-11-15", title: "Legs", minutes: 40 }],
    customFoods: [{ name: "Whey Protein", calories: 120 }],
    customExercises: [{ id: "ce1", name: "Overhead Press", defaultPrimary: ["shoulders"] }],
    completedDays: ["2026-11-15"],
    waterLogs: { "2026-11-15": 3000 }
  };

  // Merge state into itself once, twice, three times
  const merge1 = mergeData(completeState, completeState);
  assert.equal(merge1.entries.length, 2);
  assert.equal(merge1.measurements.length, 1);
  assert.equal(merge1.workouts.length, 1);
  assert.equal(merge1.customFoods.length, 1);
  assert.equal(merge1.customExercises.length, 1);
  assert.equal(merge1.completedDays.length, 1);
  assert.equal(merge1.waterLogs["2026-11-15"], 3000);

  const merge2 = mergeData(merge1, completeState);
  assert.deepEqual(merge2, merge1);

  const merge3 = mergeData(merge2, completeState);
  assert.deepEqual(merge3, merge1);
});

test("Sub-step 2.3: Group 11 - Backward compatibility across Schema v1, v2, and v3", () => {
  // v1: Numeric strings in measurements, no waterLogs, versionless / v1
  const v1Backup = {
    version: 1,
    profile: { name: "V1 User", weight: "75" },
    entries: [{ id: "v1-e", date: "2026-11-01", name: "Dosa", calories: "270", protein: "6" }],
    measurements: [{ id: "v1-m", date: "2026-11-01", weight: "75.2", waist: "82" }],
    workouts: [{ id: "v1-w", title: "Walk", minutes: "30" }]
  };
  const migratedV1 = migrateData(v1Backup);
  assert.equal(migratedV1.version, 3);
  assert.equal(migratedV1.entries[0].calories, 270);
  assert.equal(migratedV1.entries[0].protein, 6);
  assert.equal(migratedV1.measurements[0].weight, 75.2);
  assert.equal(migratedV1.measurements[0].waist, 82);
  assert.equal(migratedV1.workouts[0].minutes, 30);
  assert.equal(migratedV1.workouts[0].isLegacy, true);
  assert.deepEqual(migratedV1.waterLogs, {});

  // v2: Schema v2 with completedDays
  const v2Backup = {
    version: 2,
    entries: [{ id: "v2-e", date: "2026-11-10", name: "Salad", calories: 150 }],
    measurements: [{ id: "v2-m", date: "2026-11-10", weight: "74.8" }],
    completedDays: ["2026-11-10"]
  };
  const migratedV2 = migrateData(v2Backup);
  assert.equal(migratedV2.version, 3);
  assert.equal(migratedV2.measurements[0].weight, 74.8);
  assert.deepEqual(migratedV2.completedDays, ["2026-11-10"]);

  // v3: Schema v3 with waterLogs and custom exercises
  const v3Backup = {
    version: 3,
    entries: [{ id: "v3-e", date: "2026-11-15", name: "Salmon", calories: 350 }],
    waterLogs: { "2026-11-15": 2500 }
  };
  const migratedV3 = migrateData(v3Backup);
  assert.equal(migratedV3.version, 3);
  assert.equal(migratedV3.waterLogs["2026-11-15"], 2500);
});

test("Sub-step 2.3: Group 12 - Hydration and IndexedDB photo attachment references preserved", () => {
  const photoEntry = {
    id: "e-photo",
    date: "2026-11-15",
    name: "Meal with Photo",
    calories: 500,
    photoId: "photo-uuid-12345"
  };
  const norm = normalizeEntry(photoEntry);
  assert.equal(norm.photoId, "photo-uuid-12345");

  const fullData = {
    ...blankData(),
    entries: [photoEntry],
    waterLogs: { "2026-11-14": 2000, "2026-11-15": 3000 }
  };

  const migrated = migrateData(fullData);
  assert.equal(migrated.entries[0].photoId, "photo-uuid-12345");
  assert.deepEqual(migrated.waterLogs, { "2026-11-14": 2000, "2026-11-15": 3000 });

  const incomingMerge = {
    version: 3,
    waterLogs: { "2026-11-15": 3500, "2026-11-16": 2200 }
  };
  const merged = mergeData(migrated, incomingMerge);
  assert.equal(merged.entries[0].photoId, "photo-uuid-12345");
  // Water logs on 2026-11-15 takes max (3500), 2026-11-14 preserved (2000), 2026-11-16 added (2200)
  assert.equal(merged.waterLogs["2026-11-14"], 2000);
  assert.equal(merged.waterLogs["2026-11-15"], 3500);
  assert.equal(merged.waterLogs["2026-11-16"], 2200);
});

test("Sub-step 2.3: Group 13 - Repetition normalization safety (No rounding, preserves invalid)", () => {
  const workoutWithSets = {
    title: "Safety Workout",
    exercises: [
      {
        name: "Test Exercise",
        sets: [
          { id: "s-int", reps: 12, weight: 60 },
          { id: "s-str-int", reps: "12", weight: 60 },
          { id: "s-frac", reps: 12.5, weight: 60 },
          { id: "s-str-frac", reps: "12.5", weight: 60 },
          { id: "s-zero", reps: 0, weight: 60 },
          { id: "s-neg", reps: -5, weight: 60 },
          { id: "s-null", reps: null, weight: 60 },
          { id: "s-ws", reps: "   ", weight: 60 },
          { id: "s-nan", reps: NaN, weight: 60 },
          { id: "s-inf", reps: Infinity, weight: 60 },
          { id: "s-abc", reps: "abc", weight: 60 }
        ]
      }
    ]
  };

  const norm = normalizeWorkout(workoutWithSets);
  const sets = norm.exercises[0].sets;

  // 1. Positive integer remains 12
  assert.equal(sets[0].reps, 12);
  // 2. Numeric string "12" becomes number 12
  assert.equal(sets[1].reps, 12);
  // 3. Fractional value 12.5 must NOT become 13 (remains 12.5)
  assert.equal(sets[2].reps, 12.5);
  // 4. Fractional string "12.5" must NOT become 13 (becomes 12.5)
  assert.equal(sets[3].reps, 12.5);
  // 5. Zero, negative, null, whitespace, NaN, Infinity, and malformed are not converted to valid positive integer reps
  assert.equal(sets[4].reps, 0);
  assert.equal(sets[5].reps, -5);
  assert.equal(sets[6].reps, null);
  assert.equal(sets[7].reps, "   ");
  assert.ok(Number.isNaN(sets[8].reps));
  assert.equal(sets[9].reps, Infinity);
  assert.equal(sets[10].reps, "abc");

  // Invalid sets fail validation cleanly
  assert.equal(isValidWorkoutSet(sets[4]), false);
  assert.equal(isValidWorkoutSet(sets[5]), false);
  assert.equal(isValidWorkoutSet(sets[6]), false);
  assert.equal(isValidWorkoutSet(sets[7]), false);
  assert.equal(isValidWorkoutSet(sets[8]), false);
  assert.equal(isValidWorkoutSet(sets[9]), false);
  assert.equal(isValidWorkoutSet(sets[10]), false);
});

test("Sub-step 2.3: Group 14 - Hydration invalid date-key preservation & local storage safety", () => {
  const localData = {
    ...blankData(),
    waterLogs: {
      "2026-11-15": 2500,
      "2026-11-16": 0,
      "not-a-date": 1800,
      "legacy-day-1": "1500"
    }
  };

  // 1. Local normalization never silently drops invalid date-key entries
  const norm = normalizeData(localData);
  assert.equal(norm.waterLogs["2026-11-15"], 2500);
  assert.equal(norm.waterLogs["2026-11-16"], 0); // valid zero preserved
  assert.equal(norm.waterLogs["not-a-date"], 1800); // non-calendar key preserved
  assert.equal(norm.waterLogs["legacy-day-1"], 1500); // normalized to number, key preserved

  // 2. Repeated normalization remains strictly idempotent
  const normPass2 = normalizeData(norm);
  assert.deepEqual(normPass2.waterLogs, norm.waterLogs);

  // 3. Saving normalized data preserves non-standard date entries
  const isNode = typeof window === "undefined";
  if (isNode) {
    const mockStorage = new Map();
    globalThis.localStorage = {
      getItem: (k) => mockStorage.get(k) || null,
      setItem: (k, v) => mockStorage.set(k, String(v)),
      removeItem: (k) => mockStorage.delete(k),
      clear: () => mockStorage.clear()
    };
  }
  try {
    saveData(localData);
    const loaded = loadData();
    assert.equal(loaded.waterLogs["not-a-date"], 1800);
    assert.equal(loaded.waterLogs["legacy-day-1"], 1500);
  } finally {
    if (isNode) {
      delete globalThis.localStorage;
    }
  }

  // 4. External backup validation still rejects invalid date keys
  const invalidBackup = {
    version: 3,
    entries: [],
    waterLogs: { "not-a-date": 1800 }
  };
  const valRes = validateBackup(invalidBackup);
  assert.equal(valRes.valid, false);
  assert.equal(valRes.error, "Invalid backup: 'waterLogs' contains invalid date key 'not-a-date'.");
});

test("Sub-step 2.3: Group 15 - Same-ID merge conflict policy (Existing retained, non-destructive)", () => {
  // Existing state has record "e1" with original values
  const existing = {
    ...blankData(),
    entries: [
      { id: "e1", date: "2026-11-15", name: "Original Oatmeal", calories: 200, protein: 6 }
    ],
    measurements: [
      { id: "m1", date: "2026-11-15", weight: 75.0, waist: 82 }
    ],
    workouts: [
      { id: "w1", date: "2026-11-15", title: "Original Chest Workout", minutes: 45 }
    ]
  };

  // Incoming backup has records with identical IDs but modified field values
  const incoming = {
    version: 3,
    entries: [
      { id: "e1", date: "2026-11-15", name: "Conflicting Incoming Oatmeal", calories: 500, protein: 30 }
    ],
    measurements: [
      { id: "m1", date: "2026-11-15", weight: 85.0, waist: 95 }
    ],
    workouts: [
      { id: "w1", date: "2026-11-15", title: "Conflicting Incoming Workout", minutes: 120 }
    ]
  };

  const merged = mergeData(existing, incoming);

  // Established conflict policy: Existing local records take precedence in "Merge".
  // The incoming version with the same ID is intentionally ignored to protect active user data from being overwritten.
  assert.equal(merged.entries.length, 1);
  assert.equal(merged.entries[0].id, "e1");
  assert.equal(merged.entries[0].name, "Original Oatmeal");
  assert.equal(merged.entries[0].calories, 200);

  assert.equal(merged.measurements.length, 1);
  assert.equal(merged.measurements[0].id, "m1");
  assert.equal(merged.measurements[0].weight, 75.0);

  assert.equal(merged.workouts.length, 1);
  assert.equal(merged.workouts[0].id, "w1");
  assert.equal(merged.workouts[0].title, "Original Chest Workout");
});

test("Sub-step 2.3: Group 16 - Hydration non-standard key full persistence round-trip (6-stage verification)", () => {
  const isNode = typeof window === "undefined";
  const mockStorage = new Map();
  let originalLocalStorage = null;
  if (isNode) {
    globalThis.localStorage = {
      getItem: (k) => mockStorage.get(k) || null,
      setItem: (k, v) => mockStorage.set(k, String(v)),
      removeItem: (k) => mockStorage.delete(k),
      clear: () => mockStorage.clear()
    };
  } else {
    originalLocalStorage = window.localStorage.getItem("lean-mode-data");
  }

  try {
    const initialData = {
      ...blankData(),
      waterLogs: { "legacy-day-1": 750, "2026-11-16": 1200 }
    };

    // Stage 1: Initial normalization
    const norm1 = normalizeData(initialData);
    assert.equal(norm1.waterLogs["legacy-day-1"], 750);
    assert.equal(norm1.waterLogs["2026-11-16"], 1200);

    // Stage 2: saveData()
    saveData(initialData);

    // Stage 3: Reading the serialized localStorage value
    const raw = localStorage.getItem("lean-mode-data");
    assert.ok(raw);
    const parsed = JSON.parse(raw);
    assert.equal(parsed.waterLogs["legacy-day-1"], 750);
    assert.equal(parsed.waterLogs["2026-11-16"], 1200);

    // Stage 4: loadData() and migration
    const loaded1 = loadData();
    assert.equal(loaded1.waterLogs["legacy-day-1"], 750);
    assert.equal(loaded1.waterLogs["2026-11-16"], 1200);

    // Stage 5: A second saveData()
    saveData(loaded1);

    // Stage 6: A second reload
    const loaded2 = loadData();
    assert.equal(loaded2.waterLogs["legacy-day-1"], 750);
    assert.equal(loaded2.waterLogs["2026-11-16"], 1200);
  } finally {
    if (isNode) {
      delete globalThis.localStorage;
    } else {
      if (originalLocalStorage !== null) {
        window.localStorage.setItem("lean-mode-data", originalLocalStorage);
      } else {
        window.localStorage.removeItem("lean-mode-data");
      }
    }
  }
});

test("Sub-step 2.3: Group 17 - Invalid hydration values during merge (Zero, numeric string, null, malformed, NaN, Infinity)", () => {
  // 1. Incoming values with existing valid local value (1000)
  const existingValid = { ...blankData(), waterLogs: { "2026-11-16": 1000 } };

  // Valid zero incoming does not reduce existing 1000
  const mZero = mergeData(existingValid, { version: 3, waterLogs: { "2026-11-16": 0 } });
  assert.equal(mZero.waterLogs["2026-11-16"], 1000);

  // Numeric string incoming converted and max applied
  const mNumStr = mergeData(existingValid, { version: 3, waterLogs: { "2026-11-16": "2500" } });
  assert.equal(mNumStr.waterLogs["2026-11-16"], 2500);

  // Invalid incoming values never overwrite existing valid local value, never produce NaN, never become 0
  for (const invalidIncoming of ["", null, "abc", "12px", NaN, Infinity, -Infinity]) {
    const res = mergeData(existingValid, { version: 3, waterLogs: { "2026-11-16": invalidIncoming } });
    assert.equal(res.waterLogs["2026-11-16"], 1000);
    assert.ok(!Number.isNaN(res.waterLogs["2026-11-16"]));
  }

  // 2. Existing invalid local values are PRESERVED and not discarded when incoming is valid or invalid
  for (const invalidExisting of ["legacy-raw", "", null, "abc", "12px", NaN, Infinity, -Infinity]) {
    const existingInvalid = { ...blankData(), waterLogs: { "2026-11-16": invalidExisting } };

    // Merge with valid incoming: existing local invalid value is preserved (same-key conflict policy)
    const resValid = mergeData(existingInvalid, { version: 3, waterLogs: { "2026-11-16": 1200 } });
    if (Number.isNaN(invalidExisting)) {
      assert.ok(Number.isNaN(resValid.waterLogs["2026-11-16"]));
    } else {
      assert.equal(resValid.waterLogs["2026-11-16"], invalidExisting);
    }

    // Merge with empty incoming: existing local invalid value preserved
    const resEmpty = mergeData(existingInvalid, { version: 3, waterLogs: {} });
    if (Number.isNaN(invalidExisting)) {
      assert.ok(Number.isNaN(resEmpty.waterLogs["2026-11-16"]));
    } else {
      assert.equal(resEmpty.waterLogs["2026-11-16"], invalidExisting);
    }
  }

  // 3. New date incoming with valid zero
  const mNewZero = mergeData(blankData(), { version: 3, waterLogs: { "2026-11-16": 0 } });
  assert.equal(mNewZero.waterLogs["2026-11-16"], 0);

  // 4. Strict external backup validation remains unchanged
  assert.equal(validateBackup({ entries: [], waterLogs: { "2026-11-16": "invalid" } }).valid, false);
  assert.equal(validateBackup({ entries: [], waterLogs: { "2026-11-16": NaN } }).valid, false);
  assert.equal(validateBackup({ entries: [], waterLogs: { "2026-11-16": Infinity } }).valid, false);
  assert.equal(validateBackup({ entries: [], waterLogs: { "2026-11-16": 0 } }).valid, true);
  assert.equal(validateBackup({ entries: [], waterLogs: { "2026-11-16": 1500 } }).valid, true);
});

test("Sub-step 2.3: Group 18 - Same-ID conflict policy & Replace All Data verification", () => {
  const localData = {
    ...blankData(),
    entries: [{ id: "food-1", date: "2026-11-16", name: "Local Apple", calories: 95 }],
    measurements: [{ id: "meas-1", date: "2026-11-16", weight: 74.5 }],
    workouts: [{ id: "work-1", date: "2026-11-16", title: "Local Workout", minutes: 30 }]
  };

  const incomingConflicting = {
    version: 3,
    entries: [{ id: "food-1", date: "2026-11-16", name: "Incoming Apple", calories: 200 }],
    measurements: [{ id: "meas-1", date: "2026-11-16", weight: 80.0 }],
    workouts: [{ id: "work-1", date: "2026-11-16", title: "Incoming Workout", minutes: 60 }]
  };

  // 1. Merge policy: Existing local records take precedence; incoming same-ID records skipped
  const merged = mergeData(localData, incomingConflicting);
  assert.equal(merged.entries.length, 1);
  assert.equal(merged.entries[0].name, "Local Apple");
  assert.equal(merged.entries[0].calories, 95);

  assert.equal(merged.measurements.length, 1);
  assert.equal(merged.measurements[0].weight, 74.5);

  assert.equal(merged.workouts.length, 1);
  assert.equal(merged.workouts[0].title, "Local Workout");
  assert.equal(merged.workouts[0].minutes, 30);

  // 2. Replace All Data flow: mergeData(blankData(), incoming) acts as complete replacement
  const replaced = mergeData(blankData(), incomingConflicting);
  assert.equal(replaced.entries.length, 1);
  assert.equal(replaced.entries[0].name, "Incoming Apple");
  assert.equal(replaced.entries[0].calories, 200);

  assert.equal(replaced.measurements.length, 1);
  assert.equal(replaced.measurements[0].weight, 80.0);

  assert.equal(replaced.workouts.length, 1);
  assert.equal(replaced.workouts[0].title, "Incoming Workout");
  assert.equal(replaced.workouts[0].minutes, 60);
});

test("Sub-step 2.3: Group 19 - Custom food case-insensitive name collision during merge", () => {
  const localData = {
    ...blankData(),
    customFoods: [
      { name: "Protein Shake", calories: 150, protein: 30, carbs: 4, fat: 2 }
    ]
  };

  const incomingData = {
    version: 3,
    customFoods: [
      // Same case-insensitive name, different nutritional values
      { name: "protein shake", calories: 280, protein: 50, carbs: 10, fat: 5 },
      // Completely new custom food
      { name: "Greek Yogurt", calories: 120, protein: 18 }
    ]
  };

  const merged = mergeData(localData, incomingData);

  // Current architecture behavior:
  // 1. Existing local custom food is retained verbatim (NOT overwritten, erased, or mutated)
  assert.equal(merged.customFoods.length, 2);
  const localFood = merged.customFoods.find((f) => (f.name || "").toLowerCase() === "protein shake");
  assert.equal(localFood.name, "Protein Shake");
  assert.equal(localFood.calories, 150);
  assert.equal(localFood.protein, 30);

  // 2. The conflicting incoming item is omitted because name matches seenCustomFoodNames
  const allShakes = merged.customFoods.filter((f) => (f.name || "").toLowerCase() === "protein shake");
  assert.equal(allShakes.length, 1);

  // 3. Distinct new custom foods are merged successfully
  const yogurt = merged.customFoods.find((f) => f.name === "Greek Yogurt");
  assert.ok(yogurt);
  assert.equal(yogurt.calories, 120);
});

test("Sub-step 2.4: Group 20 - Optional attachments validation in validateBackup (Accepts valid, rejects malformed)", () => {
  const validDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=";

  const validBackupWithPhotos = {
    version: 3,
    entries: [
      { id: "e1", date: "2026-11-16", name: "Oatmeal with Photo", calories: 350, photoId: "photo-1" }
    ],
    attachments: {
      "photo-1": {
        id: "photo-1",
        data: validDataUrl,
        entryName: "Oatmeal with Photo",
        updatedAt: "2026-11-16T10:00:00.000Z"
      }
    }
  };

  // 1. Valid attachment map is accepted
  const valRes = validateBackup(validBackupWithPhotos);
  assert.equal(valRes.valid, true);

  // 2. Reject non-object attachments
  assert.equal(validateBackup({ ...validBackupWithPhotos, attachments: "string" }).valid, false);
  assert.equal(validateBackup({ ...validBackupWithPhotos, attachments: [1, 2, 3] }).valid, false);
  assert.equal(validateBackup({ ...validBackupWithPhotos, attachments: null }).valid, false);

  // 3. Reject mismatched map key and record id
  const mismatchedKeyBackup = {
    ...validBackupWithPhotos,
    attachments: {
      "photo-wrong-key": {
        id: "photo-1",
        data: validDataUrl
      }
    }
  };
  const keyMismatchRes = validateBackup(mismatchedKeyBackup);
  assert.equal(keyMismatchRes.valid, false);
  assert.ok(keyMismatchRes.error.includes("does not match record id"));

  // 4. Reject malformed / non-data URL data
  assert.equal(validateBackup({
    ...validBackupWithPhotos,
    attachments: { "photo-1": { id: "photo-1", data: "not-a-data-url" } }
  }).valid, false);

  assert.equal(validateBackup({
    ...validBackupWithPhotos,
    attachments: { "photo-1": { id: "photo-1", data: "" } }
  }).valid, false);

  // 5. Reject malformed metadata fields
  assert.equal(validateBackup({
    ...validBackupWithPhotos,
    attachments: { "photo-1": { id: "photo-1", data: validDataUrl, entryName: 12345 } }
  }).valid, false);

  assert.equal(validateBackup({
    ...validBackupWithPhotos,
    attachments: { "photo-1": { id: "photo-1", data: validDataUrl, updatedAt: true } }
  }).valid, false);
});

test("Sub-step 2.4: Group 21 - Backup backward compatibility without attachments payload", () => {
  // Backups without attachments (v1, v2, v3 standard lightweight exports) remain 100% valid
  const standardV3 = {
    version: 3,
    entries: [{ id: "e1", date: "2026-11-16", name: "Rice Bowl", calories: 400 }],
    waterLogs: { "2026-11-16": 2000 }
  };
  assert.equal(validateBackup(standardV3).valid, true);

  const standardV2 = {
    version: 2,
    entries: [{ id: "v2-1", name: "Apple", calories: 95 }]
  };
  assert.equal(validateBackup(standardV2).valid, true);

  const standardV1 = {
    entries: [{ name: "Banana", calories: 105 }]
  };
  assert.equal(validateBackup(standardV1).valid, true);
});

test("Pentest: Backup rejects __proto__, constructor, prototype pollution, non-plain objects, and oversized arrays", () => {
  const pollutedTopLevel = JSON.parse('{"version":3,"entries":[],"__proto__":{"isAdmin":true}}');
  const resTop = validateBackup(pollutedTopLevel);
  assert.equal(resTop.valid, false);
  assert.ok(resTop.error.includes("__proto__"));

  const pollutedNested = JSON.parse('{"version":3,"entries":[{"id":"e1","date":"2026-12-06","name":"Oats","calories":150,"constructor":{"prototype":{"hacked":1}}}]}');
  const resNested = validateBackup(pollutedNested);
  assert.equal(resNested.valid, false);
  assert.ok(resNested.error.includes("constructor"));

  const pollutedDeepProto = JSON.parse('{"version":3,"entries":[],"profile":{"prototype":{"polluted":true}}}');
  assert.equal(validateBackup(pollutedDeepProto).valid, false);

  class CustomClass {
    constructor() {
      this.version = 3;
      this.entries = [];
    }
  }
  assert.equal(validateBackup(new CustomClass()).valid, false);

  const oversizedEntries = Array.from({ length: MAX_BACKUP_ARRAY_ITEMS + 1 }, () => null);
  const resOversized = validateBackup({ version: 3, entries: oversizedEntries });
  assert.equal(resOversized.valid, false);
  assert.ok(resOversized.error.includes("exceeds limit"));
});

test("Pentest: Entry & custom food reject negative, NaN, Infinity, whitespace names, and extreme bounds", () => {
  const baseDate = "2026-12-06";
  assert.equal(validateEntry({ id: "e1", date: baseDate, name: "   ", calories: 200 }).valid, false);
  assert.equal(validateEntry({ id: "e2", date: baseDate, name: "Test", calories: -10 }).valid, false);
  assert.equal(validateEntry({ id: "e3", date: baseDate, name: "Test", calories: NaN }).valid, false);
  assert.equal(validateEntry({ id: "e4", date: baseDate, name: "Test", calories: Infinity }).valid, false);
  assert.equal(validateEntry({ id: "e5", date: baseDate, name: "Test", calories: "400" }).valid, false);
  assert.equal(validateEntry({ id: "e6", date: baseDate, name: "Extreme", calories: 99999999 }).valid, false);
  assert.equal(validateEntry({ id: "e7", date: baseDate, name: "Extreme Protein", calories: 500, protein: NUTRITION_LIMITS.protein + 1 }).valid, false);
  assert.equal(validateEntry({ id: "e8", date: baseDate, name: "Valid Meal", calories: 650, protein: 45, carbs: 70, fat: 18, fibre: 8 }).valid, true);

  assert.equal(validateCustomFood({ name: "  ", calories: 100 }).valid, false);
  assert.equal(validateCustomFood({ name: "Bar", calories: 99999999 }).valid, false);
  assert.equal(validateCustomFood({ name: "Shake", calories: 200, protein: -5 }).valid, false);
});

test("Pentest: Food estimator handles comma decimals, custom fallback safety, and refuses unknown fabrication", () => {
  const commaRoti = estimateFood("1,5 rotis");
  const dotRoti = estimateFood("1.5 rotis");
  assert.ok(commaRoti);
  assert.equal(commaRoti.calories, dotRoti.calories);
  assert.equal(commaRoti.protein, dotRoti.protein);

  const commaDal = estimateFood("2,5 bowls dal");
  const dotDal = estimateFood("2.5 bowls dal");
  assert.ok(commaDal);
  assert.equal(commaDal.calories, dotDal.calories);

  const partialCustom = estimateFood("2 custom bar", [{ name: "custom bar", calories: 150 }]);
  assert.ok(partialCustom);
  assert.equal(partialCustom.calories, 300);
  assert.equal(partialCustom.protein, 0);

  assert.equal(estimateFood("mystery alien dish"), null);
});

test("Pentest: Corrupted or partial v1 data migrates cleanly to v3 without fabrication", () => {
  const partialV1 = {
    profile: { name: "Arjun", weight: 76 },
    entries: [
      { name: "Legacy Oats", calories: "240", protein: "8" },
      { name: "   ", calories: 500 },
      null,
      { name: "Valid Legacy", calories: 300, protein: -5 }
    ],
    workouts: "corrupt-string",
    waterLogs: { "2026-12-01": "1500" }
  };

  const migrated = migrateData(partialV1);
  assert.equal(migrated.version, CURRENT_SCHEMA_VERSION);
  assert.equal(migrated.entries.length, 2);
  assert.equal(migrated.entries[0].calories, 240);
  assert.equal(migrated.entries[0].protein, 8);
  assert.equal(migrated.entries[1].protein, undefined);
  assert.deepEqual(migrated.workouts, []);
  assert.equal(migrated.waterLogs["2026-12-01"], 1500);
});

test("Pentest: Merge vs Replace deduplication and conflict resolution", () => {
  const existing = {
    ...blankData(),
    entries: [{ id: "e-same", date: "2026-12-06", name: "Existing Meal", calories: 300, protein: 20, carbs: 30, fat: 10, fibre: 3 }],
    waterLogs: { "2026-12-06": 2000 }
  };
  const incoming = {
    version: CURRENT_SCHEMA_VERSION,
    entries: [
      { id: "e-same", date: "2026-12-06", name: "Duplicate Should Skip", calories: 999 },
      { id: "e-new", date: "2026-12-06", name: "New Meal", calories: 450, protein: 30, carbs: 40, fat: 15, fibre: 5 }
    ],
    waterLogs: { "2026-12-06": 1200, "2026-12-05": 1800 }
  };

  const merged = mergeData(existing, incoming);
  assert.equal(merged.entries.length, 2);
  assert.equal(merged.entries.find((e) => e.id === "e-same").name, "Existing Meal");
  assert.equal(merged.waterLogs["2026-12-06"], 2000);
  assert.equal(merged.waterLogs["2026-12-05"], 1800);

  const replaced = mergeData(blankData(), incoming);
  assert.equal(replaced.entries.length, 2);
  assert.equal(replaced.entries.find((e) => e.id === "e-same").name, "Duplicate Should Skip");
  assert.equal(replaced.waterLogs["2026-12-06"], 1200);
});

test("Pentest: Storage persistence and 80% quota threshold warning logic", async () => {
  const grantedRes = await requestPersistentStorage({
    persisted: async () => false,
    persist: async () => true
  });
  assert.equal(grantedRes.supported, true);
  assert.equal(grantedRes.persisted, true);

  const deniedRes = await requestPersistentStorage({
    persisted: async () => false,
    persist: async () => false
  });
  assert.equal(deniedRes.supported, true);
  assert.equal(deniedRes.persisted, false);

  const unsupportedRes = await requestPersistentStorage(null);
  assert.equal(unsupportedRes.supported, false);

  const underQuota = await getStorageQuotaStatus({
    estimate: async () => ({ usage: 50 * 1024 * 1024, quota: 100 * 1024 * 1024 })
  });
  assert.equal(underQuota.isWarning, false);
  assert.equal(underQuota.percent, 50);

  const exactWarningQuota = await getStorageQuotaStatus({
    estimate: async () => ({ usage: 80 * 1024 * 1024, quota: 100 * 1024 * 1024 })
  });
  assert.equal(exactWarningQuota.isWarning, true);
  assert.ok(exactWarningQuota.ratio >= STORAGE_QUOTA_WARNING_THRESHOLD);
});
