import test from "node:test";
import assert from "node:assert/strict";
import { parseCSV, importWorkoutCSV, parseCSVDateTime, deduplicateImportedWorkouts, generateImportId } from "../src/import-csv.js";

test("CSV Parser: handles quotes, commas, CRLF, and empty lines", () => {
  const csv = `Exercise,Weight,"Reps,Notes"\r\n"Bench Press, Close Grip",80,"8, felt solid"\r\nSquat,100,5\r\n`;
  const rows = parseCSV(csv);
  assert.equal(rows.length, 3);
  assert.equal(rows[1][0], "Bench Press, Close Grip");
  assert.equal(rows[1][1], "80");
  assert.equal(rows[1][2], "8, felt solid");
  assert.equal(rows[2][0], "Squat");
});

test("CSV Importer: parses Hevy style export", () => {
  const hevyExport = `title,start_time,exercise_title,set_index,weight_kg,reps,rpe
"Push Day","2026-11-01 10:00:00","Barbell Bench Press",0,80,10,8
"Push Day","2026-11-01 10:00:00","Barbell Bench Press",1,85,8,9
"Push Day","2026-11-01 10:00:00","Overhead Press",0,50,8,8.5
`;

  const result = importWorkoutCSV(hevyExport);
  assert.equal(result.stats.totalWorkouts, 1);
  assert.equal(result.stats.totalSets, 3);

  const workout = result.workouts[0];
  assert.equal(workout.date, "2026-11-01");
  assert.equal(workout.title, "Push Day");
  assert.equal(workout.exercises.length, 2);
  assert.equal(workout.exercises[0].name, "Barbell Bench Press");
  assert.equal(workout.exercises[0].sets.length, 2);
  assert.equal(workout.exercises[0].sets[0].weight, 80);
  assert.equal(workout.exercises[0].sets[0].reps, 10);
  assert.equal(workout.exercises[0].sets[0].effort, "8");
});

test("CSV Importer: parses Strong/FitNotes style export with lbs to kg conversion", () => {
  const fitnotesExport = `Date,Exercise,Category,"Weight lbs",Reps
2026-11-05,"Barbell Squat",Legs,225,5
2026-11-05,"Barbell Squat",Legs,225,5
`;

  const result = importWorkoutCSV(fitnotesExport);
  assert.equal(result.stats.totalWorkouts, 1);
  assert.equal(result.stats.totalSets, 2);
  // 225 lbs * 0.453592 = ~102.1 kg
  assert.equal(result.workouts[0].exercises[0].sets[0].weight, 102.1);
});

test("CSV Importer: creates custom exercises for unknown movements with inferred muscles", () => {
  const customExport = `Date,Exercise,Weight,Reps
2026-11-06,"Incline Dumbbell Hammer Curl",16,12
`;
  const result = importWorkoutCSV(customExport);
  assert.equal(result.customExercises.length, 1);
  assert.equal(result.customExercises[0].name, "Incline Dumbbell Hammer Curl");
  assert.deepEqual(result.customExercises[0].muscleMapping.primary, ["biceps"]);
  assert.deepEqual(result.customExercises[0].defaultPrimary, ["biceps"]);
  assert.deepEqual(result.customExercises[0].defaultSecondary, ["forearms"]);
  assert.deepEqual(result.customExercises[0].defaultSecondary, result.customExercises[0].muscleMapping.secondary);
});

test("CSV Importer (CSV-1): populates defaultPrimary and defaultSecondary for multi-muscle exercises", () => {
  const rowExport = `Date,Exercise,Category,Weight,Reps
2026-11-07,"Heavy Barbell Seal Row",Back,90,8
`;
  const result = importWorkoutCSV(rowExport);
  assert.equal(result.customExercises.length, 1);
  const custom = result.customExercises[0];
  assert.deepEqual(custom.defaultPrimary, ["lats"]);
  assert.deepEqual(custom.defaultSecondary, ["biceps", "traps"]);
  assert.deepEqual(custom.defaultPrimary, custom.muscleMapping.primary);
  assert.deepEqual(custom.defaultSecondary, custom.muscleMapping.secondary);
});

test("CSV Importer (CSV-2): parses YYYY-MM-DD, YYYY/MM/DD, DD/MM/YYYY, MM/DD/YYYY and deterministic ambiguous dates", () => {
  assert.deepEqual(parseCSVDateTime("2026-11-01 10:15:30"), { date: "2026-11-01", time: "10:15" });
  assert.deepEqual(parseCSVDateTime("2026/11/09"), { date: "2026-11-09", time: "" });
  assert.deepEqual(parseCSVDateTime("20/11/2026"), { date: "2026-11-20", time: "" });
  assert.deepEqual(parseCSVDateTime("11/25/2026 08:30"), { date: "2026-11-25", time: "08:30" });
  // Ambiguous 03/04/2026 resolves deterministically as DD/MM/YYYY (3 April 2026)
  assert.deepEqual(parseCSVDateTime("03/04/2026"), { date: "2026-04-03", time: "" });

  // Leap year & month/day boundary validation
  assert.deepEqual(parseCSVDateTime("29/02/2024"), { date: "2024-02-29", time: "" });
  assert.equal(parseCSVDateTime("29/02/2025"), null);
  assert.equal(parseCSVDateTime("31/04/2026"), null);
  assert.equal(parseCSVDateTime("2026-02-30"), null);
  assert.equal(parseCSVDateTime("13/13/2026"), null);
  assert.equal(parseCSVDateTime("invalid-date"), null);

  const mixedDatesCsv = `Date,Exercise,Weight,Reps
20/11/2026,"Barbell Bench Press",80,5
11/25/2026,"Barbell Squat",100,5
2026/11/28,"Deadlift",120,3
29/02/2024,"Barbell Bench Press",82.5,5
03/04/2026,"Overhead Press",50,6
29/02/2025,"Barbell Bench Press",999,5
31/04/2026,"Barbell Squat",999,5
not-a-date,"Deadlift",999,5
`;
  const result = importWorkoutCSV(mixedDatesCsv);
  const dates = result.workouts.map((w) => w.date);
  assert.deepEqual(dates, ["2026-11-20", "2026-11-25", "2026-11-28", "2024-02-29", "2026-04-03"]);
  assert.equal(result.stats.totalSets, 5);
});

test("CSV Importer (CSV-3): unrecognized exercises return empty muscle mapping and invalid reps are skipped without fabrication", () => {
  const csv = `Date,Exercise,Weight,Reps
2026-11-10,"Mystery Movement XYZ",40,10
2026-11-11,"Barbell Bench Press",80,0
2026-11-11,"Barbell Bench Press",80,-5
2026-11-11,"Barbell Bench Press",80,
2026-11-11,"Barbell Bench Press",80,abc
2026-11-11,"Barbell Bench Press",80,8.5
2026-11-12,"Barbell Bench Press",85,8
`;
  const result = importWorkoutCSV(csv);

  // Unrecognized exercise has empty primary and secondary mappings (never defaults to chest)
  assert.equal(result.customExercises.length, 1);
  assert.equal(result.customExercises[0].name, "Mystery Movement XYZ");
  assert.deepEqual(result.customExercises[0].muscleMapping, { primary: [], secondary: [] });
  assert.deepEqual(result.customExercises[0].defaultPrimary, []);
  assert.deepEqual(result.customExercises[0].defaultSecondary, []);

  // Only 2026-11-10 (10 reps) and 2026-11-12 (8 reps) are valid; 2026-11-11 invalid sets are skipped completely
  assert.equal(result.workouts.length, 2);
  assert.equal(result.stats.totalSets, 2);
  assert.equal(result.workouts[0].date, "2026-11-10");
  assert.equal(result.workouts[0].exercises[0].sets[0].reps, 10);
  assert.equal(result.workouts[1].date, "2026-11-12");
  assert.equal(result.workouts[1].exercises[0].sets[0].reps, 8);
});

test("CSV Importer (CSV-4): deduplicates identical imports, preserves distinct sessions/sets, and sets v3 metadata", () => {
  const csv1 = `Date,Workout Name,Exercise,Weight,Reps
2026-11-10,Push Day,Bench Press,80,8
2026-11-10,Push Day,Bench Press,80,8`;

  const first = importWorkoutCSV(csv1, []);
  assert.equal(first.workouts.length, 1);

  const w = first.workouts[0];
  assert.equal(w.isLegacy, false);
  assert.equal(typeof w.createdAt, "string");
  assert.ok(w.createdAt.length > 0);
  assert.equal(w.detailStatus, "detailed");
  assert.equal(w.hasDetailedMuscles, true);
  assert.ok(["on_time", "late", "future", "unknown"].includes(w.loggingStatus));

  // Importing the exact same CSV again should skip the duplicate
  const second = importWorkoutCSV(csv1, []);
  const dedupSame = deduplicateImportedWorkouts(second.workouts, first.workouts);
  assert.equal(dedupSame.uniqueWorkouts.length, 0);
  assert.equal(dedupSame.skippedDuplicates, 1);

  // Different workout on the same date is preserved
  const csvDifferentTitle = `Date,Workout Name,Exercise,Weight,Reps
2026-11-10,Pull Day,Barbell Row,70,10`;
  const diffTitle = importWorkoutCSV(csvDifferentTitle, []);
  const dedupDiffTitle = deduplicateImportedWorkouts(diffTitle.workouts, first.workouts);
  assert.equal(dedupDiffTitle.uniqueWorkouts.length, 1);
  assert.equal(dedupDiffTitle.skippedDuplicates, 0);

  // Same date and title but different set details is preserved
  const csvDifferentSets = `Date,Workout Name,Exercise,Weight,Reps
2026-11-10,Push Day,Bench Press,85,6`;
  const diffSets = importWorkoutCSV(csvDifferentSets, []);
  const dedupDiffSets = deduplicateImportedWorkouts(diffSets.workouts, first.workouts);
  assert.equal(dedupDiffSets.uniqueWorkouts.length, 1);
  assert.equal(dedupDiffSets.skippedDuplicates, 0);

  // Legacy workout record without v3 metadata remains compatible
  const legacyWorkout = {
    id: "leg_1",
    date: "2025-01-01",
    title: "Legacy Push",
    exercises: [{ name: "Bench Press", sets: [{ reps: 5, weight: 60 }] }]
  };
  const dedupWithLegacy = deduplicateImportedWorkouts(first.workouts, [legacyWorkout]);
  assert.equal(dedupWithLegacy.uniqueWorkouts.length, 1);
  assert.equal(legacyWorkout.isLegacy, undefined);
});

test("DC-2: generateImportId produces unique prefixed IDs via randomUUID and fallback", () => {
  const customIds = new Set();
  const workoutIds = new Set();
  for (let i = 0; i < 200; i++) {
    const cid = generateImportId("custom_");
    const wid = generateImportId("imp_");
    assert.ok(cid.startsWith("custom_"));
    assert.ok(wid.startsWith("imp_"));
    customIds.add(cid);
    workoutIds.add(wid);
  }
  assert.equal(customIds.size, 200);
  assert.equal(workoutIds.size, 200);

  // Verify fallback path when crypto.randomUUID is unavailable
  const origDescriptor = Object.getOwnPropertyDescriptor(globalThis.crypto, "randomUUID");
  Object.defineProperty(globalThis.crypto, "randomUUID", { value: undefined, configurable: true });
  try {
    const fallbackIds = new Set();
    for (let i = 0; i < 100; i++) {
      const id = generateImportId("imp_");
      assert.ok(id.startsWith("imp_"));
      // Format: imp_<base36time>_<seq>_<random>
      assert.equal(id.split("_").length, 4);
      fallbackIds.add(id);
    }
    assert.equal(fallbackIds.size, 100);
  } finally {
    if (origDescriptor) {
      Object.defineProperty(globalThis.crypto, "randomUUID", origDescriptor);
    }
  }
});

