// Multi-App CSV Importer
// Resilient parser for FitNotes (Android/iOS), Strong, Hevy, Apple Health, and standard spreadsheets.

import { BUILT_IN_EXERCISES, getWorkoutDetailStatus, evaluateLoggingStatus } from "./muscle-data.js";
import { isValidCalendarDate } from "./store.js";

/**
 * RFC 4180 compliant CSV parser.
 * Handles quoted fields, embedded commas, newlines, escaped quotes (""), and BOM.
 */
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = "";
  let quoted = false;
  const s = String(text || "").replace(/^\uFEFF/, ""); // Remove UTF-8 BOM if present

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          quoted = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      quoted = true;
    } else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((x) => x.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((x) => x.trim() !== "")) rows.push(row);
  return rows;
}

const norm = (str) =>
  String(str || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();

// Column aliases for header mapping
const COLUMN_ALIASES = [
  ["exercise", ["exercise", "exercise name", "exercise title", "movement"]],
  ["date", ["date", "workout date", "start time", "start_time"]],
  ["time", ["time", "start time", "start_time"]],
  ["workoutName", ["workout name", "title", "routine"]],
  ["category", ["category", "body part", "muscle group"]],
  ["weightKg", ["weight kg", "weight_kg", "weight(kg)"]],
  ["weightLb", ["weight lbs", "weight lb", "weight_lbs", "weight(lbs)"]],
  ["weight", ["weight", "load"]],
  ["reps", ["reps", "repetitions", "rep count"]],
  ["effort", ["rpe", "rir", "effort", "notes", "comment", "exercise_notes"]]
];

let importIdSeq = 0;

/**
 * Generates a collision-resistant ID with the given prefix while preserving
 * the existing `custom_` / `imp_` ID format.
 */
export function generateImportId(prefix = "imp_") {
  importIdSeq = (importIdSeq + 1) % 1_000_000;
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return `${prefix}${globalThis.crypto.randomUUID()}`;
  }
  return `${prefix}${Date.now().toString(36)}_${importIdSeq}_${Math.random().toString(36).slice(2, 8)}`;
}

function buildHeaderMap(headerRow) {
  const map = {};
  headerRow.forEach((col, idx) => {
    const n = norm(col);
    for (const [canonical, aliases] of COLUMN_ALIASES) {
      if (aliases.some((a) => n === a || n.includes(a))) {
        if (map[canonical] === undefined) {
          map[canonical] = idx;
        }
      }
    }
  });
  return map;
}

/**
 * Parses a CSV date/time string into an ISO YYYY-MM-DD calendar date and optional HH:MM time.
 * Supported date formats:
 *   - YYYY-MM-DD (ISO)
 *   - YYYY/MM/DD
 *   - DD/MM/YYYY (unambiguous when first part > 12)
 *   - MM/DD/YYYY (unambiguous when second part > 12)
 * Deterministic ambiguity rule: when both parts are <= 12 (e.g. 03/04/2026),
 * interprets DD/MM/YYYY (day first) deterministically rather than guessing by locale.
 * Returns null if invalid or not a real calendar date.
 */
export function parseCSVDateTime(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;

  const parts = trimmed.split(/\s+/);
  const datePart = parts[0];
  const parsedTime = parts[1] ? parts[1].slice(0, 5) : "";

  const pad2 = (n) => String(n).padStart(2, "0");
  let candidate = "";

  if (/^\d{4}-\d{2}-\d{2}$/.test(datePart)) {
    candidate = datePart;
  } else {
    const ymdSlash = datePart.match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})$/);
    if (ymdSlash) {
      candidate = `${ymdSlash[1]}-${pad2(ymdSlash[2])}-${pad2(ymdSlash[3])}`;
    } else {
      const dmyOrMdy = datePart.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
      if (dmyOrMdy) {
        const first = Number(dmyOrMdy[1]);
        const second = Number(dmyOrMdy[2]);
        const year = dmyOrMdy[3];

        if (first > 12 && second <= 12) {
          // Unambiguous DD/MM/YYYY
          candidate = `${year}-${pad2(second)}-${pad2(first)}`;
        } else if (second > 12 && first <= 12) {
          // Unambiguous MM/DD/YYYY
          candidate = `${year}-${pad2(first)}-${pad2(second)}`;
        } else {
          // Ambiguous (both <= 12) or out-of-range (>12/>12): apply deterministic DD/MM/YYYY
          candidate = `${year}-${pad2(second)}-${pad2(first)}`;
        }
      }
    }
  }

  if (!isValidCalendarDate(candidate)) {
    return null;
  }

  return { date: candidate, time: parsedTime };
}
/**
 * Heuristic mapping for exercise names to canonical 16-muscle groupings.
 */
function inferMuscleMapping(exerciseName = "", category = "") {
  const target = (exerciseName + " " + category).toLowerCase();
  
  if (target.includes("bench") || target.includes("chest") || target.includes("push up") || target.includes("fly")) {
    return { primary: ["chest"], secondary: ["triceps", "anterior_deltoids"] };
  }
  if (target.includes("squat") || target.includes("leg press") || target.includes("lunge") || target.includes("quad")) {
    return { primary: ["quadriceps"], secondary: ["glutes"] };
  }
  if (target.includes("deadlift") || target.includes("rdl") || target.includes("hamstring") || target.includes("curl") && target.includes("leg")) {
    return { primary: ["hamstrings", "lower_back"], secondary: ["glutes"] };
  }
  if (target.includes("overhead") || target.includes("shoulder") || target.includes("military") || target.includes("lateral raise")) {
    return { primary: ["anterior_deltoids", "lateral_deltoids"], secondary: ["triceps"] };
  }
  if (target.includes("row") || target.includes("pull up") || target.includes("lat") || target.includes("pull down")) {
    return { primary: ["lats"], secondary: ["biceps", "traps"] };
  }
  if (target.includes("bicep") || target.includes("curl")) {
    return { primary: ["biceps"], secondary: ["forearms"] };
  }
  if (target.includes("tricep") || target.includes("dip") || target.includes("extension")) {
    return { primary: ["triceps"], secondary: ["chest"] };
  }
  if (target.includes("calf") || target.includes("calves")) {
    return { primary: ["calves"], secondary: [] };
  }
  if (target.includes("crunch") || target.includes("plank") || target.includes("ab") || target.includes("core")) {
    return { primary: ["abs"], secondary: ["obliques"] };
  }
  return { primary: [], secondary: [] };
}

/**
 * Parse workout CSV into LEAN MODE workouts, customExercises, and measurements.
 */
export function importWorkoutCSV(csvText, existingCustomExercises = []) {
  const rows = parseCSV(csvText);
  if (rows.length < 2) {
    throw new Error("CSV file must contain a header row and at least one data row.");
  }

  const headerMap = buildHeaderMap(rows[0]);
  if (headerMap.exercise === undefined || headerMap.date === undefined) {
    throw new Error("Could not detect required columns ('Exercise' and 'Date') in CSV.");
  }

  const workoutsByDate = new Map();
  const newCustomExercises = [];
  const knownExercises = new Map();

  BUILT_IN_EXERCISES.forEach((ex) => {
    knownExercises.set(norm(ex.name), ex);
  });
  existingCustomExercises.forEach((ex) => {
    knownExercises.set(norm(ex.name), ex);
  });

  let totalSetsCount = 0;

  for (let i = 1; i < rows.length; i++) {
    const row = rows[i];
    const rawDate = row[headerMap.date]?.trim();
    const rawExName = row[headerMap.exercise]?.trim();
    if (!rawDate || !rawExName) continue;

    const parsedDateTime = parseCSVDateTime(rawDate);
    if (!parsedDateTime) continue;
    const parsedDate = parsedDateTime.date;
    const parsedTime = parsedDateTime.time;

    // Parse weight and convert lbs to kg if needed
    let weight = 0;
    if (headerMap.weightKg !== undefined && row[headerMap.weightKg]) {
      weight = parseFloat(row[headerMap.weightKg]) || 0;
    } else if (headerMap.weightLb !== undefined && row[headerMap.weightLb]) {
      const lbs = parseFloat(row[headerMap.weightLb]) || 0;
      weight = Math.round(lbs * 0.453592 * 10) / 10;
    } else if (headerMap.weight !== undefined && row[headerMap.weight]) {
      weight = parseFloat(row[headerMap.weight]) || 0;
    }

    // Parse reps strictly: only positive integers allowed; never fabricate 1 rep for 0/negative/blank/non-numeric
    const rawReps = headerMap.reps !== undefined ? String(row[headerMap.reps] ?? "").trim() : "";
    if (!/^\d+$/.test(rawReps)) continue;
    const reps = Number(rawReps);
    if (!Number.isInteger(reps) || reps <= 0) continue;
    const effort = headerMap.effort !== undefined ? String(row[headerMap.effort] || "").trim() : "";
    const workoutTitle = (headerMap.workoutName !== undefined && row[headerMap.workoutName]?.trim()) || "Workout Session";
    const category = (headerMap.category !== undefined && row[headerMap.category]?.trim()) || "General";

    // Match or create exercise definition
    const exKey = norm(rawExName);
    let matchedEx = knownExercises.get(exKey);

    if (!matchedEx) {
      const mapping = inferMuscleMapping(rawExName, category);
      matchedEx = {
        id: generateImportId("custom_"),
        name: rawExName,
        category: category || "Strength",
        isCustom: true,
        defaultPrimary: mapping.primary,
        defaultSecondary: mapping.secondary,
        muscleMapping: mapping
      };
      knownExercises.set(exKey, matchedEx);
      newCustomExercises.push(matchedEx);
    }

    // Group into workouts by Date + Title
    const sessionKey = `${parsedDate}__${workoutTitle}`;
    if (!workoutsByDate.has(sessionKey)) {
      workoutsByDate.set(sessionKey, {
        id: generateImportId("imp_"),
        date: parsedDate,
        time: parsedTime || "10:00",
        title: workoutTitle,
        type: "Gym",
        exercises: []
      });
    }

    const session = workoutsByDate.get(sessionKey);
    let sessionEx = session.exercises.find((e) => norm(e.name) === exKey);

    if (!sessionEx) {
      sessionEx = {
        name: matchedEx.name,
        category: matchedEx.category || category,
        isCustom: Boolean(matchedEx.isCustom),
        muscleMapping: matchedEx.muscleMapping || {
          primary: matchedEx.defaultPrimary || ["chest"],
          secondary: matchedEx.defaultSecondary || []
        },
        sets: []
      };
      session.exercises.push(sessionEx);
    }

    sessionEx.sets.push({
      reps,
      weight,
      effort: effort || undefined
    });
    totalSetsCount++;
  }

  const createdAt = new Date().toISOString();
  const workouts = Array.from(workoutsByDate.values()).map((session) => {
    const detailStatus = getWorkoutDetailStatus({
      exercises: session.exercises,
      isLegacy: false
    });
    return {
      ...session,
      createdAt,
      isLegacy: false,
      detailStatus,
      hasDetailedMuscles: detailStatus === "detailed",
      loggingStatus: evaluateLoggingStatus(session.date, createdAt)
    };
  });

  return {
    workouts,
    customExercises: newCustomExercises,
    stats: {
      totalWorkouts: workouts.length,
      totalSets: totalSetsCount,
      totalExercises: knownExercises.size
    }
  };
}

/**
 * Builds a deterministic signature for a workout session based on date, title,
 * exercises, and set details (reps, weight, effort).
 */
export function buildWorkoutSignature(workout) {
  if (!workout || typeof workout !== "object") return "";
  const date = String(workout.date || "").trim();
  const title = String(workout.title || "").trim().toLowerCase();
  const exercises = (Array.isArray(workout.exercises) ? workout.exercises : []).map((ex) => ({
    name: String(ex?.name || "").trim().toLowerCase(),
    sets: (Array.isArray(ex?.sets) ? ex.sets : []).map((s) => ({
      reps: Number(s?.reps) || 0,
      weight: Number(s?.weight) || 0,
      effort: s?.effort ? String(s.effort).trim() : ""
    }))
  }));
  return JSON.stringify({ date, title, exercises });
}

/**
 * Filters out imported workouts that match existing workouts by exact signature.
 * Preserves existing records and distinct sessions on the same date.
 */
export function deduplicateImportedWorkouts(importedWorkouts, existingWorkouts = []) {
  const existingSignatures = new Set(
    (Array.isArray(existingWorkouts) ? existingWorkouts : []).map(buildWorkoutSignature)
  );
  const uniqueWorkouts = [];
  let skippedDuplicates = 0;

  for (const workout of Array.isArray(importedWorkouts) ? importedWorkouts : []) {
    const sig = buildWorkoutSignature(workout);
    if (sig && existingSignatures.has(sig)) {
      skippedDuplicates++;
      continue;
    }
    if (sig) existingSignatures.add(sig);
    uniqueWorkouts.push(workout);
  }

  return { uniqueWorkouts, skippedDuplicates };
}

