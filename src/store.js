import { getWorkoutDetailStatus, evaluateLoggingStatus, CANONICAL_MUSCLES } from "./muscle-data.js";

export const DEFAULT_PROFILE = {
  name: "User",
  sex: "male",
  age: "20",
  height: "178",
  weight: "80",
  lowerWaist: "92",
  upperAbdomen: "85",
  activity: "1.2",
  goal: "maintain",
  targetCalories: "",
  proteinTarget: "",
  carbsTarget: "",
  fatTarget: "",
  fibreTarget: "",
  foodEnvironment: "College mess",
  dietaryPattern: "Omnivore",
  weighInCadence: "Weekly"
};

export const CURRENT_SCHEMA_VERSION = 3;

export const blankData = () => ({
  version: CURRENT_SCHEMA_VERSION,
  profile: { ...DEFAULT_PROFILE },
  entries: [],
  measurements: [],
  workouts: [],
  customFoods: [],
  customExercises: [],
  completedDays: [],
  recoveryOverrides: {},
  recoveryHours: {},
  waterLogs: {}
});

export function isValidCalendarDate(str) {
  if (typeof str !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    return false;
  }
  const [yStr, mStr, dStr] = str.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (y < 1000 || y > 9999 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  dateObj.setUTCFullYear(y);
  return (
    dateObj.getUTCFullYear() === y &&
    dateObj.getUTCMonth() === m - 1 &&
    dateObj.getUTCDate() === d
  );
}

// --- Reusable Validation Helpers ---

export function isValidWorkoutSet(set) {
  return validateWorkoutSet(set).valid;
}

export function validateWorkoutSet(set, indices = {}) {
  const workoutIndex = indices.workoutIndex !== undefined ? indices.workoutIndex : 0;
  const exerciseIndex = indices.exerciseIndex !== undefined ? indices.exerciseIndex : 0;
  const setIndex = indices.setIndex !== undefined ? indices.setIndex : 0;
  const prefix = `Invalid workout at index ${workoutIndex}, exercise at index ${exerciseIndex}, set at index ${setIndex}`;

  if (!set || typeof set !== "object" || Array.isArray(set)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof set.reps !== "number" || !Number.isFinite(set.reps) || set.reps <= 0) {
    return { valid: false, error: `${prefix}: reps must be positive.` };
  }
  if (set.weight !== undefined && set.weight !== null && set.weight !== "") {
    const w = typeof set.weight === "number" ? set.weight : Number(set.weight);
    if (!Number.isFinite(w) || w < 0) {
      return { valid: false, error: `${prefix}: weight must be a finite, non-negative number.` };
    }
  }
  if (set.effort !== undefined && set.effort !== null && typeof set.effort !== "string") {
    return { valid: false, error: `${prefix}: effort must be a string.` };
  }
  return { valid: true };
}

export function isValidWorkoutExercise(exercise) {
  return validateWorkoutExercise(exercise).valid;
}

export function validateWorkoutExercise(exercise, workoutIndex = 0, exerciseIndex = 0) {
  const prefix = `Invalid workout at index ${workoutIndex}, exercise at index ${exerciseIndex}`;
  if (!exercise || typeof exercise !== "object" || Array.isArray(exercise)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof exercise.name !== "string" || !exercise.name.trim()) {
    return { valid: false, error: `${prefix}: name must be a non-empty string.` };
  }
  if (exercise.muscleMapping !== undefined && exercise.muscleMapping !== null) {
    if (typeof exercise.muscleMapping !== "object" || Array.isArray(exercise.muscleMapping)) {
      return { valid: false, error: `${prefix}: muscleMapping must be an object.` };
    }
    const { primary, secondary } = exercise.muscleMapping;
    if (primary !== undefined && primary !== null) {
      if (!Array.isArray(primary)) return { valid: false, error: `${prefix}: muscleMapping.primary must be an array.` };
      for (const m of primary) {
        if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
          return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
        }
      }
    }
    if (secondary !== undefined && secondary !== null) {
      if (!Array.isArray(secondary)) return { valid: false, error: `${prefix}: muscleMapping.secondary must be an array.` };
      for (const m of secondary) {
        if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
          return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
        }
      }
    }
  }
  if (exercise.sets !== undefined) {
    if (!Array.isArray(exercise.sets)) {
      return { valid: false, error: `${prefix}: sets must be an array.` };
    }
    for (let sIdx = 0; sIdx < exercise.sets.length; sIdx++) {
      const sRes = validateWorkoutSet(exercise.sets[sIdx], {
        workoutIndex,
        exerciseIndex,
        setIndex: sIdx
      });
      if (!sRes.valid) return sRes;
    }
  }
  return { valid: true };
}

export function isValidWorkout(workout, { isLegacy = false } = {}) {
  return validateWorkout(workout, 0, { isLegacy }).valid;
}

export function validateWorkout(workout, index = 0, { isLegacy = false } = {}) {
  const prefix = `Invalid workout at index ${index}`;
  if (!workout || typeof workout !== "object" || Array.isArray(workout)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof workout.title !== "string" || !workout.title.trim()) {
    return { valid: false, error: `${prefix}: title must be a non-empty string.` };
  }
  if (workout.date !== undefined && workout.date !== null) {
    if (!isValidCalendarDate(workout.date)) {
      return { valid: false, error: `${prefix}: date must be a valid calendar date (YYYY-MM-DD).` };
    }
  }
  if (workout.minutes !== undefined && workout.minutes !== null && workout.minutes !== "") {
    const m = typeof workout.minutes === "number" ? workout.minutes : Number(workout.minutes);
    if (!Number.isFinite(m) || m < 0) {
      return { valid: false, error: `${prefix}: minutes must be a finite, non-negative number.` };
    }
  }
  if (workout.distance !== undefined && workout.distance !== null && workout.distance !== "") {
    const d = typeof workout.distance === "number" ? workout.distance : Number(workout.distance);
    if (!Number.isFinite(d) || d < 0) {
      return { valid: false, error: `${prefix}: distance must be a finite, non-negative number.` };
    }
  }
  if (workout.exercises !== undefined) {
    if (!Array.isArray(workout.exercises)) {
      return { valid: false, error: `${prefix}: missing exercises array.` };
    }
    for (let exIdx = 0; exIdx < workout.exercises.length; exIdx++) {
      const exRes = validateWorkoutExercise(workout.exercises[exIdx], index, exIdx);
      if (!exRes.valid) return exRes;
    }
  }
  return { valid: true };
}

export function isValidEntry(entry, { isLegacy = false } = {}) {
  return validateEntry(entry, 0, { isLegacy }).valid;
}

export function validateEntry(entry, index = 0, { isLegacy = false } = {}) {
  const prefix = `Invalid entry at index ${index}`;
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof entry.name !== "string" || !entry.name.trim()) {
    return { valid: false, error: `${prefix}: name must be a non-empty string.` };
  }
  if (entry.date !== undefined && entry.date !== null) {
    if (!isValidCalendarDate(entry.date)) {
      return { valid: false, error: `${prefix}: date must be a valid calendar date (YYYY-MM-DD).` };
    }
  } else if (!isLegacy) {
    return { valid: false, error: `${prefix}: date is required and must be a valid calendar date (YYYY-MM-DD).` };
  }

  if (typeof entry.calories !== "number" || !Number.isFinite(entry.calories) || entry.calories < 0) {
    return { valid: false, error: `${prefix}: calories must be a finite, non-negative number.` };
  }

  const macroFields = ["protein", "carbs", "fat", "fibre"];
  for (const field of macroFields) {
    if (entry[field] !== undefined && entry[field] !== null) {
      if (typeof entry[field] !== "number" || !Number.isFinite(entry[field]) || entry[field] < 0) {
        return { valid: false, error: `${prefix}: ${field} must be a finite, non-negative number.` };
      }
    }
  }

  if (entry.amount !== undefined && entry.amount !== null && entry.amount !== "") {
    const a = typeof entry.amount === "number" ? entry.amount : Number(entry.amount);
    if (!Number.isFinite(a) || a < 0) {
      return { valid: false, error: `${prefix}: amount must be a finite, non-negative number.` };
    }
  }
  if (entry.amountMl !== undefined && entry.amountMl !== null && entry.amountMl !== "") {
    const am = typeof entry.amountMl === "number" ? entry.amountMl : Number(entry.amountMl);
    if (!Number.isFinite(am) || am < 0) {
      return { valid: false, error: `${prefix}: amountMl must be a finite, non-negative number.` };
    }
  }
  if (entry.quantityUnit !== undefined && entry.quantityUnit !== null) {
    if (typeof entry.quantityUnit !== "string") {
      return { valid: false, error: `${prefix}: quantityUnit must be a string.` };
    }
  }
  if (entry.photoId !== undefined && entry.photoId !== null) {
    if (typeof entry.photoId !== "string" || !entry.photoId.trim()) {
      return { valid: false, error: `${prefix}: photoId must be a non-empty string.` };
    }
  }
  if (entry.source !== undefined && entry.source !== null) {
    if (typeof entry.source !== "string") {
      return { valid: false, error: `${prefix}: source must be a string.` };
    }
  }
  if (entry.estimateItems !== undefined && entry.estimateItems !== null) {
    if (!Array.isArray(entry.estimateItems) || entry.estimateItems.some((x) => typeof x !== "string")) {
      return { valid: false, error: `${prefix}: estimateItems must be an array of strings.` };
    }
  }
  return { valid: true };
}

export function isValidMeasurement(measurement, { isLegacy = false } = {}) {
  return validateMeasurement(measurement, 0, { isLegacy }).valid;
}

export function validateMeasurement(measurement, index = 0, { isLegacy = false } = {}) {
  const prefix = `Invalid measurement at index ${index}`;
  if (!measurement || typeof measurement !== "object" || Array.isArray(measurement)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (measurement.date !== undefined && measurement.date !== null) {
    if (!isValidCalendarDate(measurement.date)) {
      return { valid: false, error: `${prefix}: date must be a valid calendar date (YYYY-MM-DD).` };
    }
  } else if (!isLegacy) {
    return { valid: false, error: `${prefix}: date is required and must be a valid calendar date (YYYY-MM-DD).` };
  }

  if (measurement.weight === undefined || measurement.weight === null || measurement.weight === "") {
    return { valid: false, error: `${prefix}: weight is required and must be a positive number.` };
  }
  const w = typeof measurement.weight === "number" ? measurement.weight : (typeof measurement.weight === "string" ? Number(measurement.weight) : NaN);
  if (!Number.isFinite(w) || w <= 0) {
    return { valid: false, error: `${prefix}: weight must be a positive number.` };
  }

  const circumferences = ["waist", "upperAbdomen", "hip", "thigh", "bicep", "chest"];
  for (const field of circumferences) {
    if (measurement[field] !== undefined && measurement[field] !== null && measurement[field] !== "") {
      const c = typeof measurement[field] === "number" ? measurement[field] : (typeof measurement[field] === "string" ? Number(measurement[field]) : NaN);
      if (!Number.isFinite(c) || c < 0) {
        return { valid: false, error: `${prefix}: ${field} must be a finite, non-negative number.` };
      }
    }
  }
  return { valid: true };
}

export function isValidCustomFood(item) {
  return validateCustomFood(item, 0).valid;
}

export function validateCustomFood(item, index = 0) {
  const prefix = `Invalid custom food at index ${index}`;
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof item.name !== "string" || !item.name.trim()) {
    return { valid: false, error: `${prefix}: name must be a non-empty string.` };
  }
  if (typeof item.calories !== "number" || !Number.isFinite(item.calories) || item.calories < 0) {
    return { valid: false, error: `${prefix}: calories must be a finite, non-negative number.` };
  }
  const macroFields = ["protein", "carbs", "fat", "fibre"];
  for (const field of macroFields) {
    if (item[field] !== undefined && item[field] !== null) {
      if (typeof item[field] !== "number" || !Number.isFinite(item[field]) || item[field] < 0) {
        return { valid: false, error: `${prefix}: ${field} must be a finite, non-negative number.` };
      }
    }
  }
  return { valid: true };
}

export function isValidCustomExercise(item) {
  return validateCustomExercise(item, 0).valid;
}

export function validateCustomExercise(item, index = 0) {
  const prefix = `Invalid custom exercise at index ${index}`;
  if (!item || typeof item !== "object" || Array.isArray(item)) {
    return { valid: false, error: `${prefix}: must be an object.` };
  }
  if (typeof item.id !== "string" || !item.id.trim()) {
    return { valid: false, error: `${prefix}: id must be a non-empty string.` };
  }
  if (typeof item.name !== "string" || !item.name.trim()) {
    return { valid: false, error: `${prefix}: name must be a non-empty string.` };
  }
  if (item.category !== undefined && item.category !== null) {
    if (typeof item.category !== "string" || !item.category.trim()) {
      return { valid: false, error: `${prefix}: category must be a string.` };
    }
  }

  if (item.muscleMapping !== undefined && item.muscleMapping !== null) {
    if (typeof item.muscleMapping !== "object" || Array.isArray(item.muscleMapping)) {
      return { valid: false, error: `${prefix}: muscleMapping must be an object.` };
    }
    const { primary, secondary } = item.muscleMapping;
    if (primary !== undefined && primary !== null) {
      if (!Array.isArray(primary)) return { valid: false, error: `${prefix}: muscleMapping.primary must be an array.` };
      for (const m of primary) {
        if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
          return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
        }
      }
    }
    if (secondary !== undefined && secondary !== null) {
      if (!Array.isArray(secondary)) return { valid: false, error: `${prefix}: muscleMapping.secondary must be an array.` };
      for (const m of secondary) {
        if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
          return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
        }
      }
    }
  }

  if (item.defaultPrimary !== undefined && item.defaultPrimary !== null) {
    if (!Array.isArray(item.defaultPrimary)) return { valid: false, error: `${prefix}: defaultPrimary must be an array.` };
    for (const m of item.defaultPrimary) {
      if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
        return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
      }
    }
  }

  if (item.defaultSecondary !== undefined && item.defaultSecondary !== null) {
    if (!Array.isArray(item.defaultSecondary)) return { valid: false, error: `${prefix}: defaultSecondary must be an array.` };
    for (const m of item.defaultSecondary) {
      if (typeof m !== "string" || !CANONICAL_MUSCLES.has(m)) {
        return { valid: false, error: `${prefix}: unknown muscle '${m}'.` };
      }
    }
  }

  return { valid: true };
}

export function validateBackup(obj) {
  if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
    return { valid: false, error: "Backup must be a valid JSON object." };
  }
  if (obj.version !== undefined && (typeof obj.version !== "number" || !Number.isFinite(obj.version) || obj.version < 1 || obj.version > CURRENT_SCHEMA_VERSION)) {
    return { valid: false, error: "Unsupported backup schema version." };
  }
  const sourceVersion = typeof obj.version === "number" && Number.isFinite(obj.version) ? obj.version : 1;
  const isLegacy = sourceVersion < 3;

  if (!Array.isArray(obj.entries)) {
    return { valid: false, error: "Invalid backup: 'entries' must be an array." };
  }
  for (let i = 0; i < obj.entries.length; i++) {
    const res = validateEntry(obj.entries[i], i, { isLegacy });
    if (!res.valid) return res;
  }

  if (obj.measurements !== undefined) {
    if (!Array.isArray(obj.measurements)) {
      return { valid: false, error: "Invalid backup: 'measurements' must be an array." };
    }
    for (let i = 0; i < obj.measurements.length; i++) {
      const res = validateMeasurement(obj.measurements[i], i, { isLegacy });
      if (!res.valid) return res;
    }
  }

  if (obj.workouts !== undefined) {
    if (!Array.isArray(obj.workouts)) {
      return { valid: false, error: "Invalid backup: 'workouts' must be an array." };
    }
    for (let i = 0; i < obj.workouts.length; i++) {
      const res = validateWorkout(obj.workouts[i], i, { isLegacy });
      if (!res.valid) return res;
    }
  }

  if (obj.customFoods !== undefined) {
    if (!Array.isArray(obj.customFoods)) {
      return { valid: false, error: "Invalid backup: 'customFoods' must be an array." };
    }
    for (let i = 0; i < obj.customFoods.length; i++) {
      const res = validateCustomFood(obj.customFoods[i], i);
      if (!res.valid) return res;
    }
  }

  if (obj.customExercises !== undefined) {
    if (!Array.isArray(obj.customExercises)) {
      return { valid: false, error: "Invalid backup: 'customExercises' must be an array." };
    }
    for (let i = 0; i < obj.customExercises.length; i++) {
      const res = validateCustomExercise(obj.customExercises[i], i);
      if (!res.valid) return res;
    }
  }

  if (obj.completedDays !== undefined) {
    if (!Array.isArray(obj.completedDays)) {
      return { valid: false, error: "Invalid backup: 'completedDays' must be an array." };
    }
    for (let i = 0; i < obj.completedDays.length; i++) {
      const d = obj.completedDays[i];
      if (!isValidCalendarDate(d)) {
        return { valid: false, error: `Invalid completedDays at index ${i}: must be a valid calendar date (YYYY-MM-DD).` };
      }
    }
  }

  if (obj.recoveryOverrides !== undefined) {
    if (!obj.recoveryOverrides || typeof obj.recoveryOverrides !== "object" || Array.isArray(obj.recoveryOverrides)) {
      return { valid: false, error: "Invalid backup: 'recoveryOverrides' must be an object." };
    }
    for (const key of Object.keys(obj.recoveryOverrides)) {
      if (!CANONICAL_MUSCLES.has(key)) {
        return { valid: false, error: `Invalid recoveryOverrides: unknown muscle '${key}'.` };
      }
    }
  }

  if (obj.recoveryHours !== undefined) {
    if (!obj.recoveryHours || typeof obj.recoveryHours !== "object" || Array.isArray(obj.recoveryHours)) {
      return { valid: false, error: "Invalid backup: 'recoveryHours' must be an object." };
    }
    for (const [key, val] of Object.entries(obj.recoveryHours)) {
      if (!CANONICAL_MUSCLES.has(key)) {
        return { valid: false, error: `Invalid recoveryHours: unknown muscle '${key}'.` };
      }
      if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
        return { valid: false, error: `Invalid recoveryHours: value for '${key}' must be a finite, non-negative number.` };
      }
    }
  }

  if (obj.waterLogs !== undefined) {
    if (!obj.waterLogs || typeof obj.waterLogs !== "object" || Array.isArray(obj.waterLogs)) {
      return { valid: false, error: "Invalid backup: 'waterLogs' must be an object." };
    }
    for (const [dateKey, val] of Object.entries(obj.waterLogs)) {
      if (!isValidCalendarDate(dateKey)) {
        return { valid: false, error: `Invalid backup: 'waterLogs' contains invalid date key '${dateKey}'.` };
      }
      if (typeof val !== "number" || !Number.isFinite(val) || val < 0) {
        return { valid: false, error: `Invalid backup: 'waterLogs' value for '${dateKey}' must be a finite, non-negative number.` };
      }
    }
  }

  if (obj.profile !== undefined) {
    if (!obj.profile || typeof obj.profile !== "object" || Array.isArray(obj.profile)) {
      return { valid: false, error: "Invalid backup: 'profile' must be an object." };
    }
  }

  if (obj.attachments !== undefined) {
    if (!obj.attachments || typeof obj.attachments !== "object" || Array.isArray(obj.attachments)) {
      return { valid: false, error: "Invalid backup: 'attachments' must be an object." };
    }
    for (const [key, item] of Object.entries(obj.attachments)) {
      if (typeof key !== "string" || !key.trim()) {
        return { valid: false, error: "Invalid backup: attachment map key must be a non-empty string." };
      }
      if (!item || typeof item !== "object" || Array.isArray(item)) {
        return { valid: false, error: `Invalid backup: attachment record for '${key}' must be an object.` };
      }
      if (item.id !== undefined && item.id !== null) {
        if (typeof item.id !== "string" || !item.id.trim()) {
          return { valid: false, error: `Invalid backup: attachment '${key}' id must be a non-empty string.` };
        }
        if (item.id !== key) {
          return { valid: false, error: `Invalid backup: attachment map key '${key}' does not match record id '${item.id}'.` };
        }
      }
      if (typeof item.data !== "string" || !item.data.trim()) {
        return { valid: false, error: `Invalid backup: attachment '${key}' data must be a non-empty string.` };
      }
      if (!/^data:image\/(?:jpeg|jpg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(item.data.trim())) {
        return { valid: false, error: `Invalid backup: attachment '${key}' data must be a valid image Data URL.` };
      }
      if (item.entryName !== undefined && item.entryName !== null && typeof item.entryName !== "string") {
        return { valid: false, error: `Invalid backup: attachment '${key}' entryName must be a string.` };
      }
      if (item.updatedAt !== undefined && item.updatedAt !== null && typeof item.updatedAt !== "string") {
        return { valid: false, error: `Invalid backup: attachment '${key}' updatedAt must be a string.` };
      }
    }
  }

  return { valid: true };
}

/**
 * Safely parses an unambiguous finite numeric value.
 * Converts finite numbers and valid non-empty numeric strings.
 * Returns undefined for null, undefined, "", whitespace strings, booleans, arrays,
 * objects, NaN, Infinity, -Infinity, and malformed strings.
 */
export function toUnambiguousNumber(val) {
  if (typeof val === "number" && Number.isFinite(val)) {
    return val;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (trimmed !== "" && /^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
      const n = Number(trimmed);
      if (Number.isFinite(n)) {
        return n;
      }
    }
  }
  return undefined;
}

export function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
  const res = { ...entry };

  if (res.calories !== undefined && res.calories !== null) {
    const c = toUnambiguousNumber(res.calories);
    if (c !== undefined && c >= 0) {
      res.calories = c;
    }
  }

  const macroFields = ["protein", "carbs", "fat", "fibre"];
  for (const field of macroFields) {
    if (res[field] !== undefined && res[field] !== null) {
      if (typeof res[field] === "string" && !res[field].trim()) {
        delete res[field];
      } else {
        const n = toUnambiguousNumber(res[field]);
        if (n !== undefined && n >= 0) {
          res[field] = n;
        }
      }
    }
  }

  for (const field of ["amount", "amountMl"]) {
    if (res[field] !== undefined && res[field] !== null) {
      if (typeof res[field] === "string" && !res[field].trim()) {
        delete res[field];
      } else {
        const a = toUnambiguousNumber(res[field]);
        if (a !== undefined && a >= 0) {
          res[field] = a;
        }
      }
    }
  }

  if (typeof res.photoId === "string" && !res.photoId.trim()) {
    delete res.photoId;
  }

  return res;
}

export function normalizeMeasurement(m) {
  if (!m || typeof m !== "object" || Array.isArray(m)) return m;
  const res = { ...m };

  if (res.weight !== undefined && res.weight !== null) {
    const w = toUnambiguousNumber(res.weight);
    if (w !== undefined && w > 0) {
      res.weight = w;
    }
  }

  const circumferences = ["waist", "upperAbdomen", "hip", "thigh", "bicep", "chest"];
  for (const field of circumferences) {
    if (res[field] !== undefined && res[field] !== null) {
      if (typeof res[field] === "string" && !res[field].trim()) {
        delete res[field];
      } else {
        const c = toUnambiguousNumber(res[field]);
        if (c !== undefined && c >= 0) {
          res[field] = c;
        }
      }
    }
  }

  return res;
}

export function normalizeWorkout(w) {
  if (!w || typeof w !== "object" || Array.isArray(w)) return w;
  const res = { ...w };

  if (res.minutes !== undefined && res.minutes !== null) {
    if (typeof res.minutes === "string" && !res.minutes.trim()) {
      res.minutes = "";
    } else {
      const min = toUnambiguousNumber(res.minutes);
      if (min !== undefined && min >= 0) {
        res.minutes = min;
      }
    }
  }

  if (res.distance !== undefined && res.distance !== null) {
    if (typeof res.distance === "string" && !res.distance.trim()) {
      res.distance = "";
    } else {
      const d = toUnambiguousNumber(res.distance);
      if (d !== undefined && d >= 0) {
        res.distance = d;
      }
    }
  }

  if (Array.isArray(res.exercises)) {
    res.exercises = res.exercises.map((ex) => {
      if (!ex || typeof ex !== "object" || Array.isArray(ex)) return ex;
      const cleanEx = { ...ex };
      if (Array.isArray(cleanEx.sets)) {
        cleanEx.sets = cleanEx.sets.map((s) => {
          if (!s || typeof s !== "object" || Array.isArray(s)) return s;
          const cleanSet = { ...s };

          if (cleanSet.reps !== undefined && cleanSet.reps !== null) {
            if (typeof cleanSet.reps === "string") {
              const trimmed = cleanSet.reps.trim();
              if (/^\d+$/.test(trimmed)) {
                const r = Number(trimmed);
                if (r > 0) {
                  cleanSet.reps = r;
                }
              } else if (/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(trimmed)) {
                const r = Number(trimmed);
                if (Number.isFinite(r)) {
                  cleanSet.reps = r;
                }
              }
            }
          }

          if (cleanSet.weight !== undefined && cleanSet.weight !== null) {
            if (typeof cleanSet.weight === "string" && !cleanSet.weight.trim()) {
              cleanSet.weight = "";
            } else {
              const wt = toUnambiguousNumber(cleanSet.weight);
              if (wt !== undefined && wt >= 0) {
                cleanSet.weight = wt;
              }
            }
          }

          if (cleanSet.effort !== undefined && cleanSet.effort !== null) {
            cleanSet.effort = String(cleanSet.effort).trim();
          }
          return cleanSet;
        });
      }
      return cleanEx;
    });
  }

  return res;
}

export function normalizeCustomFood(cf) {
  if (!cf || typeof cf !== "object" || Array.isArray(cf)) return cf;
  const res = { ...cf };

  if (res.calories !== undefined && res.calories !== null) {
    const c = toUnambiguousNumber(res.calories);
    if (c !== undefined && c >= 0) {
      res.calories = c;
    }
  }

  for (const m of ["protein", "carbs", "fat", "fibre"]) {
    if (res[m] !== undefined && res[m] !== null) {
      if (typeof res[m] === "string" && !res[m].trim()) {
        delete res[m];
      } else {
        const n = toUnambiguousNumber(res[m]);
        if (n !== undefined && n >= 0) {
          res[m] = n;
        }
      }
    }
  }

  return res;
}

export function normalizeWaterLogs(waterLogs) {
  if (!waterLogs || typeof waterLogs !== "object" || Array.isArray(waterLogs)) return {};
  const res = {};
  for (const [key, val] of Object.entries(waterLogs)) {
    const n = toUnambiguousNumber(val);
    if (n !== undefined && n >= 0) {
      res[key] = n;
    } else {
      res[key] = val;
    }
  }
  return res;
}

export function normalizeData(stored) {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    return blankData();
  }

  const entries = Array.isArray(stored.entries) ? stored.entries.map(normalizeEntry) : [];
  const measurements = Array.isArray(stored.measurements) ? stored.measurements.map(normalizeMeasurement) : [];
  const workouts = Array.isArray(stored.workouts) ? stored.workouts.map(normalizeWorkout) : [];
  const customFoods = Array.isArray(stored.customFoods) ? stored.customFoods.map(normalizeCustomFood) : [];
  const customExercises = Array.isArray(stored.customExercises) ? stored.customExercises.map((x) => ({ ...x })) : [];
  const waterLogs = normalizeWaterLogs(stored.waterLogs);
  const completedDays = Array.isArray(stored.completedDays)
    ? Array.from(new Set(stored.completedDays.filter(isValidCalendarDate)))
    : [];

  return {
    ...stored,
    entries,
    measurements,
    workouts,
    customFoods,
    customExercises,
    waterLogs,
    completedDays
  };
}

export function migrateData(stored) {
  if (!stored || typeof stored !== "object") return blankData();

  const rawVersion = stored.version;
  const sourceVersion = typeof rawVersion === "number" && Number.isFinite(rawVersion) ? rawVersion : 1;

  // Safe handling of future unsupported schemas: preserve stored data without corruption
  if (sourceVersion > CURRENT_SCHEMA_VERSION) {
    console.warn(`Unsupported future schema version ${sourceVersion} encountered; preserving data safely.`);
    return stored;
  }

  const isMigratingFromPreV3 = sourceVersion < 3;

  const migratedWorkouts = (stored.workouts || []).map((w) => {
    if (!w || typeof w !== "object") return w;

    // Strict legacy classification based on source schema version
    const isLegacy = isMigratingFromPreV3 ? true : (w.isLegacy === true);

    const detailStatus = getWorkoutDetailStatus({
      ...w,
      isLegacy
    });

    return {
      // 1. Retain all original user properties verbatim (no truthy overwrites):
      ...w,

      // 2. Add Schema v3 properties only when undefined:
      id: w.id !== undefined ? w.id : uid(),
      date: w.date !== undefined ? w.date : null,
      time: w.time !== undefined ? w.time : null,
      title: w.title !== undefined ? w.title : "",
      type: w.type !== undefined ? w.type : null,
      minutes: w.minutes !== undefined ? w.minutes : "",
      distance: w.distance !== undefined ? w.distance : "",
      note: w.note !== undefined ? w.note : "",

      // 3. Metadata integrity (never fabricate timestamps or assume on-time):
      isLegacy,
      createdAt: w.createdAt !== undefined ? w.createdAt : null,
      loggingStatus: w.loggingStatus !== undefined
        ? w.loggingStatus
        : (w.createdAt && w.date ? evaluateLoggingStatus(w.date, w.createdAt) : "unknown"),

      detailStatus,
      hasDetailedMuscles: detailStatus === "detailed",
      exercises: Array.isArray(w.exercises) ? w.exercises : []
    };
  });

  const rawMigrated = {
    ...blankData(),
    ...stored,
    profile: { ...DEFAULT_PROFILE, ...(stored.profile || {}) },
    entries: Array.isArray(stored.entries) ? stored.entries : [],
    measurements: Array.isArray(stored.measurements) ? stored.measurements : [],
    workouts: migratedWorkouts,
    customFoods: Array.isArray(stored.customFoods) ? stored.customFoods : [],
    customExercises: Array.isArray(stored.customExercises) ? stored.customExercises : [],
    completedDays: Array.isArray(stored.completedDays) ? stored.completedDays : [],
    recoveryOverrides: (stored.recoveryOverrides && typeof stored.recoveryOverrides === "object" && !Array.isArray(stored.recoveryOverrides))
      ? stored.recoveryOverrides
      : {},
    recoveryHours: (stored.recoveryHours && typeof stored.recoveryHours === "object" && !Array.isArray(stored.recoveryHours))
      ? stored.recoveryHours
      : {},
    waterLogs: (stored.waterLogs && typeof stored.waterLogs === "object" && !Array.isArray(stored.waterLogs))
      ? { ...stored.waterLogs }
      : {},
    version: CURRENT_SCHEMA_VERSION
  };

  return normalizeData(rawMigrated);
}

export const STORAGE_KEY = "lean-mode-data";
export const SNAPSHOT_KEY = "lean-mode-snapshot";
export const CORRUPT_QUARANTINE_KEY = "lean-mode-corrupted-raw";
export const MAX_SNAPSHOTS = 2;
export const MAX_SNAPSHOT_BYTES = 1024 * 1024; // 1 MB bounded limit

const RECOGNIZED_APP_KEYS = [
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

let storageOverride = undefined;

export function setStorageOverride(customStorage) {
  storageOverride = customStorage;
}

export function resetStorageOverride() {
  storageOverride = undefined;
  activeStorageStatus = {
    initialized: false,
    isFirstInstall: false,
    isCorrupted: false,
    isStorageUnavailable: false,
    isUnsupportedFuture: false,
    futureVersion: null,
    lastSnapshotError: null,
    error: null,
    raw: null
  };
}

function getStorage() {
  if (storageOverride !== undefined) {
    return typeof storageOverride === "function" ? storageOverride() : storageOverride;
  }
  if (typeof localStorage !== "undefined") return localStorage;
  if (typeof globalThis !== "undefined" && globalThis.localStorage) return globalThis.localStorage;
  return null;
}

let activeStorageStatus = {
  initialized: false,
  isFirstInstall: false,
  isCorrupted: false,
  isStorageUnavailable: false,
  isUnsupportedFuture: false,
  futureVersion: null,
  lastSnapshotError: null,
  error: null,
  raw: null
};

export function getStorageStatus() {
  return { ...activeStorageStatus };
}

export function setStorageStatus(status) {
  activeStorageStatus = { ...activeStorageStatus, ...status };
}

export function getRawStoredData() {
  if (activeStorageStatus.raw !== null && activeStorageStatus.raw !== undefined) {
    return activeStorageStatus.raw;
  }
  const quarantined = getQuarantinedData();
  if (quarantined && typeof quarantined.raw === "string") {
    return quarantined.raw;
  }
  try {
    const storage = getStorage();
    if (storage && typeof storage.getItem === "function") {
      return storage.getItem(STORAGE_KEY);
    }
  } catch {
    return null;
  }
  return null;
}

export function validateStoredSchema(stored) {
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    return { valid: false, error: "Stored data root must be a plain JSON object." };
  }

  if (stored.version !== undefined) {
    if (typeof stored.version !== "number" || !Number.isInteger(stored.version) || stored.version < 1) {
      return { valid: false, error: `Invalid schema version '${String(stored.version)}'.` };
    }
  }

  const hasRecognizedKey = RECOGNIZED_APP_KEYS.some((k) => k in stored);
  if (!hasRecognizedKey) {
    return { valid: false, error: "JSON object does not match LEAN MODE storage schema." };
  }

  const sourceVersion = typeof stored.version === "number" ? stored.version : 1;
  if (sourceVersion >= 3 && !Array.isArray(stored.entries)) {
    return { valid: false, error: "Schema v3 requires 'entries' to be an array." };
  }

  const arrayKeys = ["entries", "measurements", "workouts", "customFoods", "customExercises"];
  for (const key of arrayKeys) {
    if (stored[key] !== undefined) {
      if (!Array.isArray(stored[key])) {
        return { valid: false, error: `Field '${key}' must be an array.` };
      }
      for (let i = 0; i < stored[key].length; i++) {
        const item = stored[key][i];
        if (!item || typeof item !== "object" || Array.isArray(item)) {
          return { valid: false, error: `Field '${key}[${i}]' must be an object.` };
        }
      }
    }
  }

  if (stored.completedDays !== undefined) {
    if (!Array.isArray(stored.completedDays)) {
      return { valid: false, error: "Field 'completedDays' must be an array." };
    }
    for (let i = 0; i < stored.completedDays.length; i++) {
      if (typeof stored.completedDays[i] !== "string") {
        return { valid: false, error: `Field 'completedDays[${i}]' must be a string.` };
      }
    }
  }

  const objectKeys = ["profile", "recoveryOverrides", "recoveryHours", "waterLogs"];
  for (const key of objectKeys) {
    if (stored[key] !== undefined) {
      if (!stored[key] || typeof stored[key] !== "object" || Array.isArray(stored[key])) {
        return { valid: false, error: `Field '${key}' must be a plain object.` };
      }
    }
  }

  return { valid: true };
}

export function quarantineCorruptData(raw, error) {
  try {
    const record = {
      timestamp: new Date().toISOString(),
      error: typeof error === "string" ? error : (error?.message || "Storage corruption detected"),
      raw: typeof raw === "string" ? raw : String(raw)
    };
    const storage = getStorage();
    if (storage && typeof storage.setItem === "function") {
      storage.setItem(CORRUPT_QUARANTINE_KEY, JSON.stringify(record));
    }
    return true;
  } catch (err) {
    console.warn("Failed to write corrupted raw data quarantine:", err);
    return false;
  }
}

export function getQuarantinedData() {
  try {
    const storage = getStorage();
    if (!storage || typeof storage.getItem !== "function") return null;
    const raw = storage.getItem(CORRUPT_QUARANTINE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearQuarantinedData() {
  try {
    const storage = getStorage();
    if (storage && typeof storage.removeItem === "function") {
      storage.removeItem(CORRUPT_QUARANTINE_KEY);
    }
    activeStorageStatus.isCorrupted = false;
    activeStorageStatus.isUnsupportedFuture = false;
    activeStorageStatus.futureVersion = null;
    activeStorageStatus.error = null;
    activeStorageStatus.raw = null;
    return true;
  } catch (err) {
    console.warn("Failed to clear quarantined data:", err);
    return false;
  }
}

export function getRecoverySnapshots() {
  try {
    const storage = getStorage();
    if (!storage || typeof storage.getItem !== "function") return [];
    const raw = storage.getItem(SNAPSHOT_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return [];
    if (Array.isArray(parsed.snapshots)) {
      return parsed.snapshots.filter(
        (s) => s && typeof s === "object" && s.data && typeof s.data === "object" && !Array.isArray(s.data)
      );
    }
    if (parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data)) {
      return [parsed];
    }
    return [];
  } catch {
    return [];
  }
}

export function getRecoverySnapshot() {
  const list = getRecoverySnapshots();
  return list.length > 0 ? list[0] : null;
}

export function createRecoverySnapshot(data, reason = "manual") {
  try {
    const storage = getStorage();
    if (!storage || typeof storage.setItem !== "function") {
      return { success: false, error: "Storage unavailable" };
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { success: false, error: "Cannot create snapshot of invalid data" };
    }

    // Never overwrite valid snapshot with data from an active corrupted or future-versioned state
    const status = getStorageStatus();
    if (status.isCorrupted) {
      return { success: false, error: "Cannot overwrite snapshot with corrupted data state." };
    }
    if (status.isUnsupportedFuture) {
      return { success: false, error: "Cannot snapshot unsupported future schema state." };
    }

    const schemaCheck = validateStoredSchema(data);
    if (!schemaCheck.valid) {
      return { success: false, error: `Cannot create snapshot: invalid schema (${schemaCheck.error})` };
    }

    // Preserve the existing schema version cleanly (do not forcibly bump v1/v2 to v3 in snapshot)
    const clonedData = JSON.parse(JSON.stringify(data));
    const serializedCandidate = JSON.stringify(clonedData);
    const existingSnapshots = getRecoverySnapshots();
    const latest = existingSnapshots[0];

    // Idempotency: avoid redundant writes when latest snapshot already matches exact state and reason
    if (latest && latest.reason === String(reason || "manual")) {
      try {
        if (JSON.stringify(latest.data) === serializedCandidate) {
          return { success: true, skipped: true, timestamp: latest.timestamp, reason: latest.reason };
        }
      } catch {
        // Proceed cleanly
      }
    }

    const snapshotEntry = {
      version: typeof clonedData.version === "number" ? clonedData.version : 1,
      timestamp: new Date().toISOString(),
      reason: String(reason || "manual"),
      data: clonedData
    };

    const boundedList = [snapshotEntry, ...existingSnapshots].slice(0, MAX_SNAPSHOTS);
    let payloadStr = JSON.stringify({ version: 1, snapshots: boundedList });

    // Enforce bounded storage budget: fall back to 1 snapshot if 2 exceed budget
    if (payloadStr.length > MAX_SNAPSHOT_BYTES) {
      const singlePayloadStr = JSON.stringify({ version: 1, snapshots: [snapshotEntry] });
      if (singlePayloadStr.length > MAX_SNAPSHOT_BYTES) {
        const msg = "Snapshot size exceeds bounded localStorage limit.";
        activeStorageStatus.lastSnapshotError = msg;
        return { success: false, error: msg };
      }
      payloadStr = singlePayloadStr;
    }

    try {
      storage.setItem(SNAPSHOT_KEY, payloadStr);
    } catch (writeErr) {
      // If multi-snapshot write hit quota, retry with just the single latest snapshot
      if (boundedList.length > 1) {
        try {
          const singlePayloadStr = JSON.stringify({ version: 1, snapshots: [snapshotEntry] });
          storage.setItem(SNAPSHOT_KEY, singlePayloadStr);
        } catch (retryErr) {
          console.warn("Failed to create recovery snapshot (quota/storage):", retryErr);
          activeStorageStatus.lastSnapshotError = retryErr.message;
          return { success: false, error: retryErr.message };
        }
      } else {
        console.warn("Failed to create recovery snapshot (quota/storage):", writeErr);
        activeStorageStatus.lastSnapshotError = writeErr.message;
        return { success: false, error: writeErr.message };
      }
    }

    activeStorageStatus.lastSnapshotError = null;
    return { success: true, timestamp: snapshotEntry.timestamp, reason: snapshotEntry.reason };
  } catch (err) {
    console.warn("Failed to create recovery snapshot:", err);
    activeStorageStatus.lastSnapshotError = err.message;
    return { success: false, error: err.message };
  }
}

export function restoreRecoverySnapshot() {
  const snapshot = getRecoverySnapshot();
  if (!snapshot || !snapshot.data) {
    return { success: false, error: "No recovery snapshot available to restore." };
  }
  if (typeof snapshot.data.version === "number" && snapshot.data.version > CURRENT_SCHEMA_VERSION) {
    return {
      success: false,
      error: `Snapshot uses unsupported future schema version v${snapshot.data.version}.`
    };
  }
  const schemaCheck = validateStoredSchema(snapshot.data);
  if (!schemaCheck.valid) {
    return {
      success: false,
      error: `Invalid recovery snapshot: ${schemaCheck.error}`
    };
  }
  try {
    const migrated = migrateData(snapshot.data);
    const saved = saveData(migrated, { force: true });
    clearQuarantinedData();
    return { success: true, data: saved, timestamp: snapshot.timestamp, reason: snapshot.reason };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export function clearRecoverySnapshot() {
  try {
    const storage = getStorage();
    if (storage && typeof storage.removeItem === "function") {
      storage.removeItem(SNAPSHOT_KEY);
    }
    return true;
  } catch {
    return false;
  }
}

export function discardCorruptedDataAndReset() {
  try {
    const saved = saveData(blankData(), { force: true });
    clearQuarantinedData();
    return { success: true, data: saved };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export function loadData({ migrator = migrateData } = {}) {
  let storage;
  try {
    storage = getStorage();
  } catch (e) {
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: false,
      isStorageUnavailable: true,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: e.message,
      raw: null
    });
    return blankData();
  }

  if (!storage || typeof storage.getItem !== "function") {
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: false,
      isStorageUnavailable: true,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: "Storage is not accessible",
      raw: null
    });
    return blankData();
  }

  let raw = null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (err) {
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: false,
      isStorageUnavailable: true,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: err.message,
      raw: null
    });
    return blankData();
  }

  // 1. Genuinely absent key on first-time installation
  if (raw === null || raw === undefined) {
    setStorageStatus({
      initialized: true,
      isFirstInstall: true,
      isCorrupted: false,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: null,
      raw: null
    });
    return blankData();
  }

  // 2. Corrupted raw data (empty string or malformed JSON)
  let stored = null;
  try {
    stored = JSON.parse(raw);
  } catch (err) {
    console.error("Storage corruption: malformed JSON in localStorage:", err);
    quarantineCorruptData(raw, `JSON parse error: ${err.message}`);
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: true,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: `JSON parse error: ${err.message}`,
      raw
    });
    return blankData();
  }

  // 3. Parsed JSON is not a plain object
  if (!stored || typeof stored !== "object" || Array.isArray(stored)) {
    console.error("Storage corruption: parsed JSON is not a plain object");
    quarantineCorruptData(raw, "Parsed JSON root is not a plain object");
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: true,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: "Parsed JSON root is not a plain object",
      raw
    });
    return blankData();
  }

  // 4. Schema version validation & unsupported future version check
  if (stored.version !== undefined) {
    if (typeof stored.version !== "number" || !Number.isInteger(stored.version) || stored.version < 1) {
      const msg = `Invalid schema version '${String(stored.version)}'.`;
      quarantineCorruptData(raw, msg);
      setStorageStatus({
        initialized: true,
        isFirstInstall: false,
        isCorrupted: true,
        isStorageUnavailable: false,
        isUnsupportedFuture: false,
        futureVersion: null,
        error: msg,
        raw
      });
      return blankData();
    }
    if (stored.version > CURRENT_SCHEMA_VERSION) {
      console.warn(`Unsupported future schema version ${stored.version} encountered; preserving data safely without overwrite.`);
      setStorageStatus({
        initialized: true,
        isFirstInstall: false,
        isCorrupted: false,
        isStorageUnavailable: false,
        isUnsupportedFuture: true,
        futureVersion: stored.version,
        error: `Unsupported schema version v${stored.version}`,
        raw
      });
      return {
        ...blankData(),
        ...stored,
        profile: {
          ...DEFAULT_PROFILE,
          ...(stored.profile && typeof stored.profile === "object" && !Array.isArray(stored.profile)
            ? stored.profile
            : {})
        },
        entries: Array.isArray(stored.entries) ? stored.entries : [],
        measurements: Array.isArray(stored.measurements) ? stored.measurements : [],
        workouts: Array.isArray(stored.workouts) ? stored.workouts : [],
        customFoods: Array.isArray(stored.customFoods) ? stored.customFoods : [],
        customExercises: Array.isArray(stored.customExercises) ? stored.customExercises : [],
        completedDays: Array.isArray(stored.completedDays) ? stored.completedDays : [],
        recoveryOverrides:
          stored.recoveryOverrides && typeof stored.recoveryOverrides === "object" && !Array.isArray(stored.recoveryOverrides)
            ? stored.recoveryOverrides
            : {},
        recoveryHours:
          stored.recoveryHours && typeof stored.recoveryHours === "object" && !Array.isArray(stored.recoveryHours)
            ? stored.recoveryHours
            : {},
        waterLogs:
          stored.waterLogs && typeof stored.waterLogs === "object" && !Array.isArray(stored.waterLogs)
            ? stored.waterLogs
            : {},
        version: stored.version
      };
    }
  }

  // 5. Structural schema validation on parsed data
  const schemaCheck = validateStoredSchema(stored);
  if (!schemaCheck.valid) {
    console.error("Storage corruption: stored JSON failed schema validation:", schemaCheck.error);
    quarantineCorruptData(raw, `Schema validation error: ${schemaCheck.error}`);
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: true,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: `Schema validation error: ${schemaCheck.error}`,
      raw
    });
    return blankData();
  }

  // 6. Schema migration (with pre-migration snapshot when upgrading from v1/v2)
  const sourceVersion = typeof stored.version === "number" ? stored.version : 1;
  try {
    if (sourceVersion < CURRENT_SCHEMA_VERSION) {
      createRecoverySnapshot(stored, "pre-migration");
    }

    const migrated = migrator(stored);
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: false,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: null,
      raw: null
    });
    return migrated;
  } catch (err) {
    console.error("Migration exception on stored data:", err);
    quarantineCorruptData(raw, `Migration error: ${err.message}`);
    setStorageStatus({
      initialized: true,
      isFirstInstall: false,
      isCorrupted: true,
      isStorageUnavailable: false,
      isUnsupportedFuture: false,
      futureVersion: null,
      error: `Migration failure: ${err.message}`,
      raw
    });
    return blankData();
  }
}

export function saveData(data, { force = false } = {}) {
  const status = getStorageStatus();
  if (status.isCorrupted && !force) {
    const err = new Error("Storage corruption active: ordinary save prevented to preserve raw data. Explicit recovery required.");
    console.error(err);
    throw err;
  }
  if (status.isUnsupportedFuture && !force) {
    const err = new Error(`Unsupported future schema version ${status.futureVersion}: saving prevented to avoid data downgrade.`);
    console.error(err);
    throw err;
  }

  let storage;
  try {
    storage = getStorage();
  } catch (e) {
    console.error("Storage access error during save:", e);
    throw e;
  }

  if (!storage || typeof storage.setItem !== "function") {
    const err = new Error("Storage is not available for writing.");
    console.error(err);
    throw err;
  }

  try {
    const normalized = normalizeData(data);
    storage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    return normalized;
  } catch (err) {
    console.error("Failed to save local data:", err);
    throw err;
  }
}

export const uid = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;

export const localDate = (value = new Date()) => {
  const d = new Date(value);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

export function nutrition(entries) {
  const safeNum = (val) => {
    const n = Number(val);
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  return entries.reduce(
    (sum, entry) => ({
      calories: sum.calories + safeNum(entry.calories),
      protein: sum.protein + safeNum(entry.protein),
      carbs: sum.carbs + safeNum(entry.carbs),
      fat: sum.fat + safeNum(entry.fat),
      fibre: sum.fibre + safeNum(entry.fibre)
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0 }
  );
}

// Mifflin-St Jeor equation:
// Men: 10 x weight(kg) + 6.25 x height(cm) - 5 x age + 5
// Women: 10 x weight(kg) + 6.25 x height(cm) - 5 x age - 161
export function calculateBmr(profile) {
  const { sex, age, height, weight } = profile || {};
  if (!sex || !age || !height || !weight) return null;
  const numWeight = Number(weight);
  const numHeight = Number(height);
  const numAge = Number(age);
  if (!numWeight || !numHeight || !numAge) return null;
  const s = sex === "male" ? 5 : -161;
  return Math.round(10 * numWeight + 6.25 * numHeight - 5 * numAge + s);
}

export function calculateTdee(profile) {
  const bmr = calculateBmr(profile);
  if (!bmr) return null;
  const activity = Number(profile?.activity) || 1.2;
  return Math.round(bmr * activity);
}

export function targetCalories(profile) {
  return Number(profile?.targetCalories) || calculateTdee(profile) || 0;
}

// Streak counts consecutive days with logged food or explicit day completion up to today/reference date
// Note: Exceeding calories does NOT break a streak; streaks measure tracking consistency!
export function streak(entries, today = localDate(), completedDays = []) {
  const loggedDates = new Set(entries.map((entry) => entry.date));
  const markedDates = new Set(completedDays);
  let count = 0;
  const cursor = new Date(`${today}T12:00:00`);

  while (loggedDates.has(localDate(cursor)) || markedDates.has(localDate(cursor))) {
    count += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}

// Computes 7-day or custom range summary without assuming unlogged days are 0 calories
export function weeklySummary(entries, today = localDate()) {
  const days = [];
  const cursor = new Date(`${today}T12:00:00`);
  for (let i = 6; i >= 0; i--) {
    const d = new Date(cursor);
    d.setDate(d.getDate() - i);
    days.push(localDate(d));
  }

  let totalCalories = 0;
  let totalProtein = 0;
  let loggedDaysCount = 0;

  const dayStats = days.map((date) => {
    const dayEntries = entries.filter((x) => x.date === date);
    const totals = nutrition(dayEntries);
    const hasLog = dayEntries.length > 0;
    if (hasLog) {
      totalCalories += totals.calories;
      totalProtein += totals.protein;
      loggedDaysCount += 1;
    }
    return {
      date,
      hasLog,
      totals
    };
  });

  const avgCalories = loggedDaysCount ? Math.round(totalCalories / loggedDaysCount) : null;
  const avgProtein = loggedDaysCount ? Math.round(totalProtein / loggedDaysCount) : null;

  return {
    days: dayStats,
    loggedDaysCount,
    totalLoggedDaysInWeek: loggedDaysCount,
    avgCalories,
    avgProtein
  };
}

// Computes comprehensive multi-domain progress analytics across food, workouts, and measurements
export function calculateProgressAnalytics(appData, endDate = localDate(), rangeDays = 7) {
  const days = [];
  const cursor = new Date(`${endDate}T12:00:00`);
  for (let i = rangeDays - 1; i >= 0; i--) {
    const d = new Date(cursor);
    d.setDate(d.getDate() - i);
    days.push(localDate(d));
  }

  let totalCalories = 0;
  let totalProtein = 0;
  let totalCarbs = 0;
  let totalFat = 0;
  let foodLoggedDays = 0;

  let totalWorkouts = 0;
  let totalSets = 0;
  let totalMinutes = 0;
  let workoutLoggedDays = 0;
  let bothLoggedDays = 0;
  let completedDaysCount = 0;

  const muscleSetsMap = {};

  const entries = appData?.entries || [];
  const workouts = appData?.workouts || [];
  const measurements = appData?.measurements || [];
  const completedDays = appData?.completedDays || [];

  const dayStats = days.map((date) => {
    const dayEntries = entries.filter((x) => x.date === date);
    const dayWorkouts = workouts.filter((x) => x.date === date);
    const dayMeasurements = measurements.filter((x) => x.date === date);
    const isCompleted = completedDays.includes(date);

    const totals = nutrition(dayEntries);
    const hasFood = dayEntries.length > 0;
    const hasWorkout = dayWorkouts.length > 0;

    if (hasFood) {
      totalCalories += totals.calories;
      totalProtein += totals.protein;
      totalCarbs += totals.carbs;
      totalFat += totals.fat;
      foodLoggedDays += 1;
    }

    let daySets = 0;
    let dayMinutes = 0;
    let dayDistance = 0;
    const dayMuscles = new Set();
    const workoutTitles = [];

    if (hasWorkout) {
      workoutLoggedDays += 1;
      totalWorkouts += dayWorkouts.length;
      for (const w of dayWorkouts) {
        if (w.title) workoutTitles.push(w.title);
        dayMinutes += Number(w.minutes || 0);
        dayDistance += Number(w.distance || 0);
        for (const ex of w.exercises || []) {
          const validSets = (ex.sets || []).filter((s) => s && Number(s.reps) > 0).length;
          daySets += validSets;
          for (const mId of ex.muscleMapping?.primary || []) {
            dayMuscles.add(mId);
            muscleSetsMap[mId] = (muscleSetsMap[mId] || 0) + validSets;
          }
        }
      }
      totalSets += daySets;
      totalMinutes += dayMinutes;
    }

    if (hasFood && hasWorkout) {
      bothLoggedDays += 1;
    }
    if (isCompleted) {
      completedDaysCount += 1;
    }

    const latestWeight = dayMeasurements.length ? dayMeasurements[dayMeasurements.length - 1].weight : null;
    const latestWaist = dayMeasurements.length ? dayMeasurements[dayMeasurements.length - 1].waist : null;

    const weekdayNarrow = new Intl.DateTimeFormat("en-IN", { weekday: "narrow" }).format(new Date(`${date}T12:00:00`));
    const weekdayShort = new Intl.DateTimeFormat("en-IN", { weekday: "short" }).format(new Date(`${date}T12:00:00`));

    return {
      date,
      weekdayNarrow,
      weekdayShort,
      hasFood,
      hasWorkout,
      hasBoth: hasFood && hasWorkout,
      isCompleted,
      totals,
      entryCount: dayEntries.length,
      entries: dayEntries,
      workouts: dayWorkouts,
      workoutCount: dayWorkouts.length,
      workoutTitles,
      sets: daySets,
      minutes: dayMinutes,
      distance: dayDistance,
      primaryMuscles: Array.from(dayMuscles),
      weight: latestWeight,
      waist: latestWaist
    };
  });

  const avgCalories = foodLoggedDays ? Math.round(totalCalories / foodLoggedDays) : null;
  const avgProtein = foodLoggedDays ? Math.round(totalProtein / foodLoggedDays) : null;
  const avgCarbs = foodLoggedDays ? Math.round(totalCarbs / foodLoggedDays) : null;
  const avgFat = foodLoggedDays ? Math.round(totalFat / foodLoggedDays) : null;

  const topMuscles = Object.entries(muscleSetsMap)
    .map(([id, sets]) => ({ id, sets }))
    .sort((a, b) => b.sets - a.sets);

  return {
    days: dayStats,
    rangeDays,
    foodLoggedDays,
    workoutLoggedDays,
    bothLoggedDays,
    completedDaysCount,
    avgCalories,
    avgProtein,
    avgCarbs,
    avgFat,
    totalWorkouts,
    totalSets,
    totalMinutes,
    topMuscles
  };
}

// Merge new imported data into existing data avoiding duplicate IDs
export function mergeData(existing, incoming) {
  const safeExisting = migrateData(existing);
  const migratedIncoming = migrateData(incoming);

  const seenEntryIds = new Set(safeExisting.entries.map((x) => x && x.id).filter(Boolean));
  const newEntries = migratedIncoming.entries.filter((x) => {
    if (x && x.id) {
      if (seenEntryIds.has(x.id)) return false;
      seenEntryIds.add(x.id);
    }
    return true;
  });

  const seenMeasurementIds = new Set(safeExisting.measurements.map((x) => x && x.id).filter(Boolean));
  const newMeasurements = migratedIncoming.measurements.filter((x) => {
    if (x && x.id) {
      if (seenMeasurementIds.has(x.id)) return false;
      seenMeasurementIds.add(x.id);
    }
    return true;
  });

  const seenWorkoutIds = new Set(safeExisting.workouts.map((x) => x && x.id).filter(Boolean));
  const newWorkouts = migratedIncoming.workouts.filter((x) => {
    if (x && x.id) {
      if (seenWorkoutIds.has(x.id)) return false;
      seenWorkoutIds.add(x.id);
    }
    return true;
  });

  const seenCustomFoodNames = new Set(
    safeExisting.customFoods.map((x) => (x.name || "").trim().toLowerCase()).filter(Boolean)
  );
  const newCustomFoods = migratedIncoming.customFoods.filter((x) => {
    const nameKey = (x.name || "").trim().toLowerCase();
    if (nameKey) {
      if (seenCustomFoodNames.has(nameKey)) return false;
      seenCustomFoodNames.add(nameKey);
    }
    return true;
  });

  const seenCustomExerciseIds = new Set((safeExisting.customExercises || []).map((x) => x.id).filter(Boolean));
  const seenCustomExerciseNames = new Set(
    (safeExisting.customExercises || []).map((x) => (x.name || "").trim().toLowerCase()).filter(Boolean)
  );
  const newCustomExercises = (migratedIncoming.customExercises || []).filter((x) => {
    const nameKey = (x.name || "").trim().toLowerCase();
    if (x.id && seenCustomExerciseIds.has(x.id)) return false;
    if (nameKey && seenCustomExerciseNames.has(nameKey)) return false;
    if (x.id) seenCustomExerciseIds.add(x.id);
    if (nameKey) seenCustomExerciseNames.add(nameKey);
    return true;
  });

  const mergedCompletedDays = Array.from(
    new Set([...safeExisting.completedDays, ...migratedIncoming.completedDays].filter(isValidCalendarDate))
  );

  const existingWater = (safeExisting.waterLogs && typeof safeExisting.waterLogs === "object" && !Array.isArray(safeExisting.waterLogs))
    ? safeExisting.waterLogs
    : {};
  const incomingWater = (migratedIncoming.waterLogs && typeof migratedIncoming.waterLogs === "object" && !Array.isArray(migratedIncoming.waterLogs))
    ? migratedIncoming.waterLogs
    : {};

  const mergedWaterLogs = { ...existingWater };
  for (const [key, amount] of Object.entries(incomingWater)) {
    const numAmount = toUnambiguousNumber(amount);
    if (numAmount !== undefined && numAmount >= 0) {
      if (key in mergedWaterLogs) {
        const existingNum = toUnambiguousNumber(mergedWaterLogs[key]);
        if (existingNum !== undefined && existingNum >= 0) {
          mergedWaterLogs[key] = Math.max(existingNum, numAmount);
        }
        // When existing local value is not an unambiguous valid number,
        // preserve the existing local value rather than silently discarding it.
      } else {
        mergedWaterLogs[key] = numAmount;
      }
    } else {
      if (!(key in mergedWaterLogs)) {
        mergedWaterLogs[key] = amount;
      }
    }
  }

  const merged = {
    ...safeExisting,
    profile: {
      ...safeExisting.profile,
      ...(migratedIncoming.profile?.name ? { name: migratedIncoming.profile.name } : {})
    },
    entries: [...safeExisting.entries, ...newEntries],
    measurements: [...safeExisting.measurements, ...newMeasurements],
    workouts: [...safeExisting.workouts, ...newWorkouts],
    customFoods: [...safeExisting.customFoods, ...newCustomFoods],
    customExercises: [...(safeExisting.customExercises || []), ...newCustomExercises],
    completedDays: mergedCompletedDays,
    recoveryOverrides: { ...(safeExisting.recoveryOverrides || {}), ...(migratedIncoming.recoveryOverrides || {}) },
    recoveryHours: { ...(safeExisting.recoveryHours || {}), ...(migratedIncoming.recoveryHours || {}) },
    waterLogs: mergedWaterLogs,
    version: CURRENT_SCHEMA_VERSION
  };

  return normalizeData(merged);
}
