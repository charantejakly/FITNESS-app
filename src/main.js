import {
  CURRENT_SCHEMA_VERSION,
  loadData,
  saveData,
  uid,
  localDate,
  nutrition,
  calculateBmr,
  calculateTdee,
  targetCalories,
  streak,
  calculateProgressAnalytics,
  validateBackup,
  mergeData,
  blankData,
  normalizeWeightTarget,
  normalizeTraineeLevel,
  normalizeProgressionMode,
  resolveProfileGoal,
  recommendGoalFromProfile,
  assessCalorieTargetRecommendation,
  GOAL_LABELS,
  createRepeatWorkoutDraft,
  validateMeasurementInput,
  NUTRITION_LIMITS,
  isValidCalendarDate,
  normalizeMeasurement,
  getStorageStatus,
  getRawStoredData,
  getQuarantinedData,
  clearQuarantinedData,
  createRecoverySnapshot,
  getRecoverySnapshot,
  getRecoverySnapshots,
  restoreRecoverySnapshot,
  discardCorruptedDataAndReset,
  requestPersistentStorage,
  getStorageQuotaStatus
} from "./store.js";
import {
  estimateFood,
  calculateScaledNutrition,
  validateAndNormalizeCustomFoodInput,
  getRecentAndFrequentFoods,
  buildQuickLogEntry
} from "./food-estimator.js";
import {
  saveAttachment,
  getAttachment,
  deleteAttachment,
  getAllAttachments,
  importAttachments,
  countAttachmentReferences,
  getAttachmentDiagnostics,
  cleanupOrphanedAttachments
} from "./idb.js";
import {
  CANONICAL_CATALOG,
  CANONICAL_MUSCLES,
  BUILT_IN_EXERCISES,
  isValidSet,
  getWorkoutDetailStatus,
  evaluateLoggingStatus
} from "./muscle-data.js";
import {
  DEFAULT_HEATMAP_THRESHOLDS,
  calculateDailyHeatmap
} from "./heatmap.js";
import { renderAnteriorSvg, renderPosteriorSvg, updateAnatomySvg } from "./anatomy-svg.js";
import {
  validateRecoveryHours,
  findLatestPrimarySession,
  calculateAllMuscleRecovery
} from "./recovery.js";
import { createAnatomy3DViewer, isWebGLAvailable, evaluateWorkoutSaveActivation, clearSharedAnatomyCache } from "./anatomy-3d.js";
import { requestWakeLock, releaseWakeLock } from "./wakelock.js";
import { playRestCompleteChime, vibrate } from "./sound.js";
import { e1rmSeries, best1RM } from "./onerm.js";
import { importWorkoutCSV, deduplicateImportedWorkouts } from "./import-csv.js";
import { suggestNextPrescription } from "./progression.js";
import { calculatePlates } from "./plates.js";
import { generateWarmupSets } from "./warmup.js";
import { evaluateVolumeStatus, calculateWeeklyMuscleVolume } from "./landmarks.js";
import { computeWeightTrend, forecastWeightGoal, healthyWeightSpan, renderWeightWaistChartSvg } from "./weight-trend.js";
import {
  calculateWaterTarget,
  updateWaterIntake,
  evaluateWaterProgress,
  formatWaterAnnouncement,
  shouldAnnounceWaterUpdate
} from "./habits.js";
import {
  calculateRingMetrics,
  animateCalorieRing,
  cancelCalorieAnimation
} from "./calorie-ring.js";
import {
  navButton,
  updateBottomNavInPlace,
  shouldPreserveBottomNav
} from "./navigation.js";

let data = loadData();
let activeDate = localDate();
let activeView = "today";
let editId = null;
let pendingPhotoData = null; // temporary dataUrl or blob for current entry form
let lastSaveError = null;
let lastCalorieRingState = { date: null, view: null, percent: 0, value: 0 };
let activeCalorieAnim = null;

// Phase 1 Training Editor & Modal State
let editingWorkoutSession = null;
let activePickerCategory = "All";
let pickerSearchQuery = "";
let editingExerciseMusclesIndex = null;
let editingCustomExerciseId = null;
let customFoodSearchQuery = "";
let editingCustomFoodId = null;
let activePlateExerciseIndex = null;
let plateCalcTargetWeight = 60;

// Rest Timer & Workout Utilities
let restTimerSeconds = 0;
let restTimerInterval = null;

function formatTimerSec(totalSec) {
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function startRestTimer(seconds) {
  restTimerSeconds = seconds;
  if (restTimerInterval) clearInterval(restTimerInterval);
  restTimerInterval = setInterval(() => {
    if (restTimerSeconds > 0) {
      restTimerSeconds--;
      const displayEl = document.querySelector("#rest-timer-display");
      if (displayEl) {
        displayEl.textContent = formatTimerSec(restTimerSeconds);
      }
      if (restTimerSeconds === 0) {
        clearInterval(restTimerInterval);
        restTimerInterval = null;
        playRestCompleteChime();
        const displayEl = document.querySelector("#rest-timer-display");
        if (displayEl) {
          displayEl.textContent = "0:00 (Done!)";
        }
      }
    }
  }, 1000);
}

// URL parameter initialization (for deep-linking & testing)
const initialParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;

// Heatmap & 3D Anatomy State
let anatomyDisplayMode = initialParams?.get("anatomy") || "3d"; // "3d" (default) | "2d" (fallback/toggle)
let heatmapFilterMode = "all"; // "all" | "hard"
let selected1RMExercise = "";
let active3DViewer = null;
let viewerMountGeneration = 0;
let presentationMode3D = initialParams?.get("mode") || "full"; // "full" (Mode A default) | "half" (Mode B)
let splitMode3D = initialParams?.get("split") || "world"; // "world" (True Sagittal) | "camera" (View-Aligned)
let heatmapAnatomyView = "anterior"; // "anterior" | "posterior"
let inspectedMuscleId = initialParams?.get("inspect") || null;
let previousRenderedView = null;

// Transient workout activation event (in-memory only, never persisted)
let pendingActivationEvent = null;

export function getPendingActivationEvent() {
  return pendingActivationEvent;
}

export function setPendingActivationEvent(event) {
  pendingActivationEvent = event;
}

export function clearPendingActivationEvent() {
  pendingActivationEvent = null;
}

/**
 * Calculates raw, unfiltered set counts for all canonical muscles on a specific date.
 * Unfiltered ("all") is always used for activation detection so switching between
 * "Hard Sets" and "All Sets" can never generate an activation pulse.
 */
export function calculateUnfilteredMuscleSets(workouts, date) {
  const sessions = (workouts || []).filter((w) => w && w.date === date);
  const heatmap = calculateDailyHeatmap(sessions, DEFAULT_HEATMAP_THRESHOLDS, "all");
  const setMap = new Map();
  for (const item of CANONICAL_CATALOG) {
    const s = (heatmap && heatmap.muscles && heatmap.muscles[item.id]) ? heatmap.muscles[item.id].sets : 0;
    setMap.set(item.id, typeof s === "number" && !isNaN(s) ? s : 0);
  }
  return setMap;
}

/**
 * Consumes the pending activation event if activeDate matches the event date.
 * Guarantees one-time execution and prevents replay.
 */
export function consumePendingActivationEvent() {
  if (!pendingActivationEvent) return;
  if (pendingActivationEvent.consumed) {
    pendingActivationEvent = null;
    return;
  }
  if (activeDate !== pendingActivationEvent.date) {
    return;
  }
  const muscleIds = pendingActivationEvent.muscleIds;
  pendingActivationEvent.consumed = true;
  pendingActivationEvent = null;
  if (active3DViewer && typeof active3DViewer.triggerActivationPulse === "function" && Array.isArray(muscleIds) && muscleIds.length > 0) {
    active3DViewer.triggerActivationPulse(muscleIds);
  }
}

const ALLOWED_INITIAL_VIEWS = new Set(["today", "food", "profile", "progress", "workouts", "workout_editor", "data"]);
const requestedInitialView = initialParams?.get("view");
if (requestedInitialView && ALLOWED_INITIAL_VIEWS.has(requestedInitialView)) {
  activeView = requestedInitialView;
}
const requestedInitialDate = initialParams?.get("date");
if (requestedInitialDate && isValidCalendarDate(requestedInitialDate)) {
  activeDate = requestedInitialDate;
}

// Storage persistence, quota monitoring, and SW update notification state
let storagePersistenceState = { supported: false, persisted: false };
let storageQuotaState = { supported: false, usage: 0, quota: 0, ratio: 0, percent: 0, isWarning: false };
let dismissedQuotaWarning = false;
let waitingServiceWorker = null;
let dismissedSwUpdate = false;

// Food log display pagination state (prevents rendering 1,000+ DOM nodes on a single day)
const FOOD_LOG_PAGE_SIZE = 50;
let todayFoodVisibleLimit = FOOD_LOG_PAGE_SIZE;

// Progress & Analytics interactive state
let progressMetric = "calories"; // "calories" | "protein" | "sets" | "minutes"
let progressRange = 7; // 7 | 14 | 30
let selectedProgressDate = null;

const app = typeof document !== "undefined" ? document.querySelector("#app") : null;
const number = (value) => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 });
const esc = (value = "") =>
  String(value).replace(/[&<>'"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" }[c]));
const dateLabel = (date) => {
  if (!isValidCalendarDate(date)) return esc(String(date || ""));
  return new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));
};

function cloneAppData(obj) {
  if (typeof structuredClone === "function") {
    try {
      return structuredClone(obj);
    } catch {
      // fall back to JSON clone
    }
  }
  return JSON.parse(JSON.stringify(obj));
}

function formatStorageErrorMessage(err, actionLabel = "save changes") {
  const msg = err?.message || String(err);
  if (err?.name === "QuotaExceededError" || /quota/i.test(msg)) {
    return `Browser local storage quota exceeded while trying to ${actionLabel}. Existing saved data and meal photos were NOT cleared. Please export a backup and free browser storage.`;
  }
  return `Unable to ${actionLabel}: ${msg}`;
}

export function commitDataUpdate(nextOrMutator, { force = false, actionLabel = "save changes", suppressAlert = false } = {}) {
  const prevData = cloneAppData(data);
  try {
    const candidate = typeof nextOrMutator === "function"
      ? nextOrMutator(cloneAppData(data))
      : cloneAppData(nextOrMutator);
    const saved = saveData(candidate, { force });
    data = saved;
    lastSaveError = null;
    return { success: true, data: saved };
  } catch (err) {
    data = prevData;
    lastSaveError = formatStorageErrorMessage(err, actionLabel);
    if (!suppressAlert && typeof alert === "function") {
      showToast(lastSaveError, "error");
    }
    updateStorageBannerInPlace();
    return { success: false, error: err, message: lastSaveError };
  }
}

function persist(opts = {}) {
  return commitDataUpdate(data, opts);
}

export function storageRecoveryBannerHtml() {
  const st = getStorageStatus();
  const snapshot = getRecoverySnapshot();
  const banners = [];

  if (st.isCorrupted) {
    banners.push(`<section id="storage-recovery-banner" class="data-card danger" role="alert" style="margin:12px 16px 0; border:2px solid var(--red); background:#fff6f5;">
      <p class="eyebrow" style="color:var(--red);">STORAGE RECOVERY MODE</p>
      <h2 style="margin-bottom:6px; font-size:18px;">Existing local data could not be loaded safely</h2>
      <p style="margin-bottom:10px; font-size:13px;">Reason: ${esc(st.error || "Unknown storage error")}. Your original raw data has been preserved without overwriting it. Ordinary saves are locked until you select a recovery option. Meal photos in IndexedDB are untouched.</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button primary small-button" id="btn-export-corrupt-raw">Export Raw Data</button>
        ${snapshot ? `<button type="button" class="button ghost small-button" id="btn-restore-snapshot">Restore Snapshot (${esc(snapshot.reason)})</button>` : ""}
        <button type="button" class="button ghost small-button" data-nav="data">Restore Backup File</button>
        <button type="button" class="button danger-button small-button" id="btn-discard-corrupt-reset">Discard & Start Fresh</button>
      </div>
    </section>`);
  } else if (st.isUnsupportedFuture) {
    banners.push(`<section id="storage-recovery-banner" class="data-card danger" role="alert" style="margin:12px 16px 0; border:2px solid var(--red); background:#fff6f5;">
      <p class="eyebrow" style="color:var(--red);">UNSUPPORTED SCHEMA VERSION</p>
      <h2 style="margin-bottom:6px; font-size:18px;">Stored data uses newer schema v${esc(String(st.futureVersion))}</h2>
      <p style="margin-bottom:10px; font-size:13px;">This app version supports up to v${CURRENT_SCHEMA_VERSION}. Writes are locked so newer data is never overwritten or downgraded.</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button primary small-button" id="btn-export-corrupt-raw">Export Raw Data</button>
      </div>
    </section>`);
  } else if (st.isStorageUnavailable) {
    banners.push(`<section id="storage-recovery-banner" class="data-card danger" role="alert" style="margin:12px 16px 0; border:2px solid var(--red); background:#fff6f5;">
      <p class="eyebrow" style="color:var(--red);">STORAGE UNAVAILABLE</p>
      <h2 style="margin-bottom:6px; font-size:18px;">Browser local storage is restricted</h2>
      <p style="margin-bottom:0; font-size:13px;">LocalStorage cannot be accessed (${esc(st.error || "Access denied")}). Changes made in this session will not be persisted on reload.</p>
    </section>`);
  }

  if (lastSaveError && !st.isCorrupted) {
    banners.push(`<section id="storage-save-error-banner" class="data-card danger" role="alert" style="margin:12px 16px 0; border:2px solid var(--red); background:#fff6f5;">
      <p class="eyebrow" style="color:var(--red);">SAVE FAILED</p>
      <p style="margin-bottom:8px; font-size:13px;">${esc(lastSaveError)}</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button primary small-button" data-export="json">Export JSON Backup</button>
        <button type="button" class="button ghost small-button" id="btn-dismiss-save-error">Dismiss</button>
      </div>
    </section>`);
  }

  if (storageQuotaState.isWarning && !dismissedQuotaWarning) {
    const usedMb = (storageQuotaState.usage / (1024 * 1024)).toFixed(1);
    const quotaMb = (storageQuotaState.quota / (1024 * 1024)).toFixed(1);
    banners.push(`<section id="storage-quota-warning-banner" class="data-card" role="status" style="margin:12px 16px 0; border:2px solid #d97706; background:#fffbeb;">
      <p class="eyebrow" style="color:#b45309;">STORAGE QUOTA WARNING (${esc(String(storageQuotaState.percent))}% USED)</p>
      <p style="margin-bottom:8px; font-size:13px;">Device storage is at ${esc(usedMb)} MB of ${esc(quotaMb)} MB. Export a Full Backup with photos before space runs out.</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button primary small-button" data-export="full-json">Download Full Backup</button>
        <button type="button" class="button ghost small-button" id="btn-dismiss-quota-warning">Dismiss</button>
      </div>
    </section>`);
  }

  if (waitingServiceWorker && !dismissedSwUpdate) {
    banners.push(`<section id="sw-update-banner" class="data-card" role="status" style="margin:12px 16px 0; border:1px solid var(--line); background:var(--paper);">
      <p class="eyebrow">UPDATE AVAILABLE</p>
      <p style="margin-bottom:8px; font-size:13px;">A newer offline version of LEAN MODE is ready on this device.</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button primary small-button" id="btn-reload-sw-update">Update &amp; Reload</button>
        <button type="button" class="button ghost small-button" id="btn-dismiss-sw-update">Later</button>
      </div>
    </section>`);
  }

  return banners.join("");
}

function updateStorageBannerInPlace() {
  if (typeof document === "undefined") return;
  const host = document.querySelector("#storage-status-banner");
  if (host) {
    host.innerHTML = storageRecoveryBannerHtml();
  }
}

export function getAppData() {
  return data;
}

export function setAppData(nextData) {
  data = nextData;
}

export function getLastSaveError() {
  return lastSaveError;
}

export function clearLastSaveError() {
  lastSaveError = null;
}

export { navButton, updateBottomNavInPlace, shouldPreserveBottomNav };

export function isReducedMotionPreferred() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function triggerScreenEntrance(container) {
  if (!container) return;

  if (typeof container._screenAnimCleanup === "function") {
    container._screenAnimCleanup();
    container._screenAnimCleanup = null;
  }

  if (isReducedMotionPreferred()) {
    if (container.classList && typeof container.classList.remove === "function") {
      container.classList.remove("screen-entering");
    }
    return;
  }

  if (container.classList && typeof container.classList.remove === "function") {
    container.classList.remove("screen-entering");
  }

  if (typeof container.offsetWidth === "number") {
    void container.offsetWidth;
  }

  if (container.classList && typeof container.classList.add === "function") {
    container.classList.add("screen-entering");
  }

  let timerId = null;
  const onEnd = (event) => {
    if (!event || event.target === container) {
      cleanup();
    }
  };

  const cleanup = () => {
    if (timerId !== null) {
      clearTimeout(timerId);
      timerId = null;
    }
    if (typeof container.removeEventListener === "function") {
      container.removeEventListener("animationend", onEnd);
      container.removeEventListener("animationcancel", onEnd);
    }
    if (container.classList && typeof container.classList.remove === "function") {
      container.classList.remove("screen-entering");
    }
    if (container._screenAnimCleanup === cleanup) {
      container._screenAnimCleanup = null;
    }
  };

  timerId = setTimeout(cleanup, 180);

  container._screenAnimCleanup = cleanup;
  if (typeof container.addEventListener === "function") {
    container.addEventListener("animationend", onEnd);
    container.addEventListener("animationcancel", onEnd);
  }
}

export function getActiveView() {
  return activeView;
}

export function setActiveView(view) {
  activeView = view;
}

export function getPreviousRenderedView() {
  return previousRenderedView;
}

export function setPreviousRenderedView(view) {
  previousRenderedView = view;
}

export function executeLayout() {
  layout();
}

export function getActive3DViewer() {
  return active3DViewer;
}

export function setActive3DViewer(viewer) {
  active3DViewer = viewer;
}

export function getEditingWorkoutSession() {
  return editingWorkoutSession;
}

export function setEditingWorkoutSession(session) {
  editingWorkoutSession = session;
}

export function getLastCalorieRingState() {
  return lastCalorieRingState;
}

export function setLastCalorieRingState(state) {
  lastCalorieRingState = state;
}

export function getActiveCalorieAnim() {
  return activeCalorieAnim;
}

export function getAnatomyDisplayMode() {
  return anatomyDisplayMode;
}

export function setAnatomyDisplayMode(mode) {
  anatomyDisplayMode = mode;
}

function empty(title, copy, action, target, actionType = null) {
  const actionAttr = actionType ? `data-action="${actionType}"` : `data-nav="${target}"`;
  const onclickAttr = actionType === "workout" ? ' onclick="window._openWorkoutEditor && window._openWorkoutEditor()"' : "";
  const containerAttr = actionType ? `data-action="${actionType}" role="button" tabindex="0" style="cursor:pointer;"` : "";
  return `<div class="empty" ${containerAttr}${onclickAttr}>
    <div class="empty-mark">+</div>
    <h3>${title}</h3>
    <p>${copy}</p>
    ${action ? `<button type="button" class="button ghost" ${actionAttr}${onclickAttr}>${action}</button>` : ""}
  </div>`;
}

function macro(name, value, target, className) {
  const percent = target ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return `<div class="macro ${className}">
    <div>
      <span>${name}</span>
      <b>${number(value)}<small>g</small></b>
    </div>
    <div class="bar"><i style="width:${percent}%"></i></div>
    <small>${target ? `${number(target)}g target` : "Target not set"}</small>
  </div>`;
}

// ---------------- TODAY VIEW ----------------
function todayView() {
  const entries = data.entries.filter((x) => x.date === activeDate);
  const totals = nutrition(entries);
  const calTarget = targetCalories(data.profile);
  const remaining = calTarget - totals.calories;
  const isCompleted = data.completedDays.includes(activeDate);
  const ringMetrics = calculateRingMetrics({
    totalsCalories: totals.calories,
    targetCalories: calTarget
  });

  return `<main class="screen">
    <header class="topbar">
      <div>
        <p class="eyebrow">${activeDate === localDate() ? "TODAY" : dateLabel(activeDate).toUpperCase()}</p>
        <h1>LEAN <em>MODE</em></h1>
      </div>
      <button class="avatar" data-nav="profile" aria-label="Open profile">
        ${data.profile.name ? esc(data.profile.name[0]).toUpperCase() : "⊙"}
      </button>
    </header>

    <section class="date-switcher">
      <button type="button" data-date="-1" aria-label="Previous day">‹</button>
      <input id="active-date" type="date" value="${activeDate}" aria-label="Tracking date" />
      <button type="button" data-date="1" aria-label="Next day">›</button>
    </section>

    <section class="cal-card">
      <div class="ring ${ringMetrics.isOver ? "is-over" : ""}" id="calorie-ring" style="--progress:${ringMetrics.targetPercent}%">
        <div>
          <strong id="calorie-ring-number">${number(ringMetrics.displayNumber)}</strong>
          <span id="calorie-ring-label">${ringMetrics.displayLabel}</span>
        </div>
      </div>
      <div class="cal-meta">
        <span>Consumed <b>${number(totals.calories)}</b></span>
        <span>Target <b>${calTarget ? number(calTarget) : "—"}</b></span>
        <button type="button" class="text-button" data-nav="profile">${calTarget ? "Edit target" : "Set target"}</button>
      </div>
    </section>

    <section class="day-status-card">
      <div>
        <span>Daily Tracking Status</span>
        <b>${isCompleted ? "✓ Day marked complete" : entries.length ? `${entries.length} food items recorded` : "No entries logged yet"}</b>
      </div>
      <button type="button" class="button ${isCompleted ? "ghost" : "primary"}" data-toggle-complete="${activeDate}">
        ${isCompleted ? "Reopen Day" : "Complete Day"}
      </button>
    </section>

    <section class="macro-grid">
      ${macro("Protein", totals.protein, data.profile.proteinTarget, "protein")}
      ${macro("Carbs", totals.carbs, data.profile.carbsTarget, "carbs")}
      ${macro("Fat", totals.fat, data.profile.fatTarget, "fat")}
      ${macro("Fibre", totals.fibre, data.profile.fibreTarget, "fibre")}
    </section>

    <!-- DAILY HYDRATION TRACKER (OPENNUTRITRACKER) -->
    ${(() => {
      const waterTarget = calculateWaterTarget(data.profile.weight);
      const water = evaluateWaterProgress(data.waterLogs, activeDate, waterTarget);
      const isGoalReached = water.percent >= 100;
      return `
        <section class="habit-card hydration-card" id="hydration-card" aria-label="Daily Hydration Tracker">
          <div class="hydration-main">
            <div class="hydration-meta">
              <span class="hydration-icon" aria-hidden="true">💧</span>
              <div>
                <span class="hydration-label" id="hydration-pct-label">HYDRATION (${water.percent}%)</span>
                <strong class="hydration-value" id="hydration-val-label">${number(water.currentMl)} / ${number(water.targetMl)} <small>ml</small></strong>
                <small class="hydration-sub" id="hydration-sub-label">Target: 35ml/kg · ${water.remainingMl > 0 ? `${number(water.remainingMl)} ml left` : "Daily goal reached! ✓"}</small>
              </div>
            </div>
            <div class="hydration-actions">
              <button type="button" class="button ghost small-button" data-water-add="250" aria-label="Add 250ml">+250ml</button>
              <button type="button" class="button ghost small-button" data-water-add="500" aria-label="Add 500ml">+500ml</button>
              <button type="button" class="button ghost small-button" data-water-add="-250" aria-label="Subtract 250ml">-250ml</button>
            </div>
          </div>
          <div class="hydration-gauge ${isGoalReached ? "is-completed" : ""}" id="hydration-gauge" role="progressbar" aria-valuenow="${water.percent}" aria-valuemin="0" aria-valuemax="100" aria-valuetext="${number(water.currentMl)} of ${number(water.targetMl)} ml" aria-label="Hydration progress: ${water.percent}%">
            <div class="hydration-fill" id="hydration-fill" style="width: ${water.percent}%;">
              <div class="hydration-wave" aria-hidden="true"></div>
              <div class="hydration-crest" aria-hidden="true"></div>
            </div>
            <div class="hydration-ripple" id="hydration-ripple" aria-hidden="true"></div>
          </div>
          <div class="hydration-announcer" id="hydration-announcer" aria-live="polite" aria-atomic="true"></div>
        </section>
      `;
    })()}

    <section class="section-head">
      <div>
        <p class="eyebrow">FOOD LOG</p>
        <h2>${dateLabel(activeDate)}</h2>
      </div>
    </section>

    ${entries.length
      ? (() => {
        const visibleEntries = entries.slice(0, todayFoodVisibleLimit);
        const remainingCount = entries.length - visibleEntries.length;
        return `<div class="meal-list">${visibleEntries.map(foodCard).join("")}</div>
          ${remainingCount > 0 ? `<button type="button" class="button ghost" id="btn-show-more-foods" style="margin-top:10px; width:100%;">Show ${Math.min(FOOD_LOG_PAGE_SIZE, remainingCount)} more entries (${remainingCount} remaining)</button>` : ""}`;
      })()
      : empty("Nothing logged yet", "Add food when you eat. This tracker never assumes a meal or fills in data for you.", "Log food", "food")
    }
  </main>`;
}

function foodCard(entry) {
  const photoId = entry.photoId;
  const safeId = esc(entry.id || "");
  const safeUnit = entry.quantityUnit ? esc(entry.quantityUnit.replace("(s)", entry.amount === 1 ? "" : "s")) : "";
  const portionInfo = entry.amount && entry.quantityUnit
    ? ` · ${number(entry.amount)} ${safeUnit}`
    : entry.amountMl
      ? ` · ${number(entry.amountMl)} ml`
      : "";
  return `<article class="food-card" data-entry-id="${safeId}">
    <div class="food-icon" id="food-icon-${safeId}">
      ${photoId ? `<img src="" id="photo-thumb-${safeId}" alt="Food thumbnail" />` : "≈"}
    </div>
    <div class="food-main">
      <div>
        <h3>${esc(entry.name)}</h3>
        <span>${esc(entry.meal || "Food log")}${portionInfo} · ${entry.source === "estimate" ? "Estimated portion" : entry.source === "custom" ? "Custom item" : "Manual entry"}</span>
      </div>
      <b>${number(entry.calories)} <small>kcal</small></b>
      <p>P ${number(entry.protein)}g · C ${number(entry.carbs)}g · F ${number(entry.fat)}g · Fi ${number(entry.fibre)}g</p>
    </div>
    <div class="card-actions">
      <button type="button" data-edit-food="${safeId}" aria-label="Edit ${esc(entry.name)}">Edit</button>
      <button type="button" data-delete-food="${safeId}" aria-label="Delete ${esc(entry.name)}">×</button>
    </div>
  </article>`;
}

// ---------------- FOOD LOGGING & ESTIMATION ----------------
function getAmountPresets(unit) {
  if (unit === "ml") return [100, 150, 200, 250, 300, 500];
  if (unit === "bowl(s)") return [0.5, 1, 1.5, 2, 3];
  if (unit === "glass(es)") return [0.5, 1, 1.5, 2];
  if (unit === "cup(s)") return [0.5, 1, 1.5, 2];
  if (unit === "scoop(s)") return [0.5, 1, 1.5, 2];
  return [0.5, 1, 1.5, 2, 3];
}

function estimatePreviewHtml(estimate, amount = "") {
  if (!estimate) {
    return `<div class="estimate-fallback">
      <p class="form-help estimate-help" aria-live="polite">Food not recognized in Indian catalog yet. You can still log it using Manual Entry below.</p>
    </div>`;
  }
  const initialQty = (amount !== "" && amount !== null && amount !== undefined)
    ? Number(amount)
    : (estimate.defaultAmount || estimate.baseAmount || 1);
  const qty = Number.isFinite(initialQty) && initialQty > 0 ? initialQty : (estimate.baseAmount || 1);
  const values = calculateScaledNutrition(estimate, qty);

  const presets = estimate.quantityUnit ? getAmountPresets(estimate.quantityUnit) : [];
  const step = estimate.quantityUnit === "ml" ? "10" : "0.5";
  const min = estimate.quantityUnit === "ml" ? "10" : "0.5";

  return `<section class="estimate-card" aria-live="polite">
    <div class="estimate-card-header">
      <p class="eyebrow">ESTIMATED NUTRITION</p>
      ${estimate.quantityUnit ? `<span class="unit-badge">${esc(estimate.unitItemName || "portion")}: ${esc(estimate.quantityUnit)}</span>` : ""}
    </div>
    ${estimate.quantityUnit
      ? `<div class="amount-field-container">
            <label class="amount-field" for="food-amount">
              <span class="amount-field-label">Portion / Amount consumed (${esc(estimate.unitItemName || "item")}):</span>
              <div class="amount-input-row">
                <input id="food-amount" name="amount" type="number" min="${min}" max="5000" step="${step}" value="${qty}" />
                <span class="amount-unit-suffix">${esc(estimate.quantityUnit)}</span>
              </div>
            </label>
            <div class="amount-stepper-presets" role="group" aria-label="Quick portion presets">
              ${presets
        .map((p) => {
          const label = estimate.quantityUnit === "ml"
            ? `${p} ml`
            : `${p} ${estimate.quantityUnit.replace("(s)", p === 1 ? "" : "s")}`;
          const isActive = Math.abs(qty - p) < 0.001 ? " active" : "";
          return `<button type="button" class="amount-chip${isActive}" data-set-amount="${p}">${esc(label)}</button>`;
        })
        .join("")}
            </div>
          </div>`
      : ""
    }
    <div id="estimate-values">
      <strong>${number(values.calories)} <small>kcal</small></strong>
      <p>P ${number(values.protein)}g · C ${number(values.carbs)}g · F ${number(values.fat)}g · Fi ${number(values.fibre)}g</p>
    </div>
    <span class="estimate-meta">Recognised: ${esc(estimate.matched.join(" + "))}. Typical Indian home-serving; recipes vary.</span>
  </section>`;
}

function foodView() {
  const editing = data.entries.find((x) => x.id === editId);
  const item = editing || {
    date: activeDate,
    name: "",
    calories: "",
    protein: "",
    carbs: "",
    fat: "",
    fibre: "",
    meal: "Food log",
    source: "estimate"
  };

  const initialEstimate = estimateFood(item.name, data.customFoods);
  const initialAmount = item.amount || item.amountMl || "";
  const isEditingManual = Boolean(editing && editing.source === "manual");
  pendingPhotoData = null;

  return `<main class="screen">
    <header class="simple-head">
      <button type="button" class="back" data-nav="today">←</button>
      <div>
        <p class="eyebrow">${editing ? "EDIT ENTRY" : "NEW FOOD ENTRY"}</p>
        <h1>${editing ? "Correct the record" : "Log what you ate"}</h1>
      </div>
    </header>

    <div class="boundary-note">
      Food name in. Nutrition estimate out. This app logs your food; it does not prescribe meals or diet changes.
    </div>

    ${(() => {
      if (editing) return "";
      const { recent, frequent } = getRecentAndFrequentFoods(data.entries, { limit: 5 });
      if (!recent.length && !frequent.length) return "";
      const renderChips = (items, showCount = false) => items.map(({ sample, count }) => `
        <div style="display:inline-flex; align-items:center; gap:4px; background:var(--paper); border:1px solid var(--line); border-radius:999px; padding:4px 8px; font-size:12px;">
          <button type="button" class="text-button" style="min-height:32px; padding:2px 4px; color:var(--ink);" data-prefill-food="${esc(sample.id)}" title="Prefill &amp; adjust">${esc(sample.name)} (${number(sample.calories)} kcal${showCount && count > 1 ? ` · ${count}×` : ""})</button>
          <button type="button" class="button ghost small-button" style="padding:2px 8px; min-height:28px; font-size:11px;" data-quick-log-food="${esc(sample.id)}" aria-label="Quick log ${esc(sample.name)}">+ Log</button>
        </div>
      `).join("");
      return `
        <section class="card" style="margin-bottom:12px; padding:12px;">
          ${recent.length ? `<p class="eyebrow" style="margin:0 0 6px;">RECENT FOODS</p><div style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:${frequent.length ? "10px" : "0"};">${renderChips(recent)}</div>` : ""}
          ${frequent.length ? `<p class="eyebrow" style="margin:0 0 6px;">FREQUENT FOODS</p><div style="display:flex; flex-wrap:wrap; gap:6px;">${renderChips(frequent, true)}</div>` : ""}
        </section>
      `;
    })()}

    <form id="food-form" class="form-card">
      <div class="tab-switch">
        <label class="tab-pill"><input type="radio" name="entryMode" value="estimate" ${isEditingManual ? "" : "checked"} /> <span>Indian Estimator</span></label>
        <label class="tab-pill"><input type="radio" name="entryMode" value="manual" ${isEditingManual ? "checked" : ""} /> <span>Manual / Custom</span></label>
      </div>

      <label>What did you eat?
        <input required id="food-name" name="name" maxlength="120" autocomplete="off" placeholder="e.g. 2 rotis with dal or 1 bowl curd rice" value="${esc(item.name)}" />
      </label>
      <p class="form-help">Include portions where possible (e.g., 2 rotis, 1 cup dal, 250 ml milk).</p>

      <div id="estimate-container" class="${isEditingManual ? "hidden" : ""}">
        <div id="estimate-preview">${estimatePreviewHtml(initialEstimate, initialAmount)}</div>
      </div>

      <!-- Manual & Custom section -->
      <div id="manual-section" class="manual-fields ${isEditingManual ? "" : "hidden"}">
        <div class="two">
          <label>Calories (kcal) * <input id="manual-calories" name="calories" type="number" min="0" max="${NUTRITION_LIMITS.calories}" value="${item.calories || ""}" /></label>
          <label>Protein (g) <input id="manual-protein" name="protein" type="number" min="0" max="${NUTRITION_LIMITS.protein}" step="0.1" value="${item.protein || ""}" /></label>
        </div>
        <div class="three">
          <label>Carbs (g) <input id="manual-carbs" name="carbs" type="number" min="0" max="${NUTRITION_LIMITS.carbs}" step="0.1" value="${item.carbs || ""}" /></label>
          <label>Fat (g) <input id="manual-fat" name="fat" type="number" min="0" max="${NUTRITION_LIMITS.fat}" step="0.1" value="${item.fat || ""}" /></label>
          <label>Fibre (g) <input id="manual-fibre" name="fibre" type="number" min="0" max="${NUTRITION_LIMITS.fibre}" step="0.1" value="${item.fibre || ""}" /></label>
        </div>
        <label class="checkbox-label">
          <input type="checkbox" id="save-custom-food" name="saveCustomFood" />
          <span>Save as reusable Custom Food in local library</span>
        </label>
        <div style="margin-top:8px;">
          <button type="button" class="text-button" data-action="custom_foods_manager">Manage Custom Foods (${(data.customFoods || []).length})</button>
        </div>
      </div>

      <!-- Local Photo Attachment -->
      <section class="photo-section">
        <p class="eyebrow">LOCAL PHOTO ATTACHMENT (OPTIONAL)</p>
        <label class="photo-picker">
          <input id="food-photo-input" type="file" accept="image/*" />
          <span id="photo-picker-label">${editing && editing.photoId ? "Photo attached (click to replace)" : "Attach meal photo (stays on device)"}</span>
        </label>
        <div id="photo-preview-wrap" class="${editing && editing.photoId ? "" : "hidden"}">
          <img id="photo-preview" src="" alt="Meal preview" />
          <button type="button" class="button ghost small-button" id="remove-photo">Remove photo</button>
        </div>
      </section>

      <div class="form-actions">
        <button type="button" class="button ghost" data-nav="today">Cancel</button>
        <button type="submit" class="button primary">${editing ? "Save changes" : "Log food"}</button>
      </div>
    </form>
  </main>`;
}

// ---------------- PROFILE VIEW ----------------
function calorieRecommendationBodyHtml(rec) {
  return `
    <div style="font-size:12px; line-height:1.45;">
      ${rec.bmi !== null ? `<div><strong>Calculated BMI:</strong> ${esc(rec.bmi)} (${esc(rec.bmiCategory)})</div>` : (rec.bmiCategory ? `<div><strong>Screening status:</strong> ${esc(rec.bmiCategory)}</div>` : "")}
      ${rec.bmr !== null ? `<div><strong>Estimated BMR:</strong> ${number(rec.bmr)} kcal/day</div>` : ""}
      ${rec.tdee !== null ? `<div><strong>Estimated TDEE / Maintenance:</strong> ${number(rec.tdee)} kcal/day</div>` : ""}
      <div><strong>Recommended approach:</strong> ${esc(rec.approach)}</div>
      ${rec.suggestedTarget !== null ? `<div><strong>Suggested daily calorie target:</strong> ${number(rec.suggestedTarget)} kcal/day</div>` : ""}
      <p style="margin:6px 0;">${esc(rec.explanation)}</p>
      ${rec.suggestedTarget !== null ? `<button type="button" class="button ghost small-button" id="btn-use-suggested-calories" data-suggested-calories="${esc(rec.suggestedTarget)}" style="margin-bottom:6px;">Use suggested target (${number(rec.suggestedTarget)} kcal)</button>` : ""}
      <p style="font-size:11px; color:var(--muted); margin:4px 0 0;">${esc(rec.disclaimer)}</p>
    </div>
  `;
}

function profileView() {
  const p = data.profile;
  const bmr = calculateBmr(p);
  const tdee = calculateTdee(p);

  return `<main class="screen">
    <header class="simple-head">
      <button type="button" class="back" data-nav="today">←</button>
      <div>
        <p class="eyebrow">PROFILE & TARGETS</p>
        <h1>Your numbers</h1>
      </div>
    </header>

    <p class="intro">These calculations are estimates based on details you provide. Your chosen calorie target controls the dashboard.</p>

    <form id="profile-form" class="form-card">
      <label>Name
        <input name="name" maxlength="40" value="${esc(p.name)}" placeholder="Optional" />
      </label>

      <div class="two">
        <label>Sex
          <select required name="sex">
            <option value="">Select</option>
            <option value="male" ${p.sex === "male" ? "selected" : ""}>Male</option>
            <option value="female" ${p.sex === "female" ? "selected" : ""}>Female</option>
          </select>
        </label>
        <label>Age
          <input name="age" type="number" min="13" max="120" value="${p.age}" />
        </label>
      </div>

      <div class="two">
        <label>Height (cm)
          <input name="height" type="number" min="80" max="260" value="${p.height}" />
        </label>
        <label>Weight (kg)
          <input name="weight" type="number" min="20" max="400" step="0.1" value="${p.weight}" />
        </label>
      </div>

      <label>Target Weight (kg)
        <input name="weightTarget" type="number" min="20" max="400" step="0.1" value="${esc(p.weightTarget || "")}" placeholder="Optional" />
      </label>

      <div class="two">
        <label>Lower Waist (cm)
          <input name="lowerWaist" type="number" min="20" max="250" step="0.1" value="${p.lowerWaist || ""}" placeholder="Baseline" />
        </label>
        <label>Upper Abdomen (cm)
          <input name="upperAbdomen" type="number" min="20" max="250" step="0.1" value="${p.upperAbdomen || ""}" placeholder="Baseline" />
        </label>
      </div>

      <div class="field-group" id="tdee-activity-group">
        <div class="field-label-row">
          <label for="profile-activity" style="margin:0;">Activity used for TDEE</label>
          <button type="button" class="info-icon-btn" id="btn-tdee-info" aria-label="Explain activity levels" aria-expanded="false" aria-controls="tdee-info-popover">i</button>
        </div>
        <div id="tdee-info-popover" class="info-popover" role="region" aria-labelledby="tdee-info-title" hidden>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px;">
            <strong id="tdee-info-title" style="font-size:13px;">What is Activity Level?</strong>
            <button type="button" class="text-button" id="btn-tdee-info-close" style="min-height:28px; padding:2px 6px;" aria-label="Close activity level explanation">×</button>
          </div>
          <p style="font-size:12px; line-height:1.45; margin:6px 0 8px;">
            TDEE (Total Daily Energy Expenditure) estimates how many calories you burn per day based on your body and overall activity.
          </p>
          <ul style="font-size:12px; line-height:1.45; margin:0 0 8px; padding-left:16px;">
            <li><strong>Sedentary (1.2):</strong> Mostly sitting, little exercise or walking.</li>
            <li><strong>Light (1.375):</strong> Some daily movement or light exercise around 1–3 days per week.</li>
            <li><strong>Moderate (1.55):</strong> Regular moderate exercise around 3–5 days per week.</li>
            <li><strong>Very active (1.725):</strong> Hard exercise most days or a physically demanding daily routine.</li>
          </ul>
          <p style="font-size:11px; color:var(--muted); line-height:1.45; margin:0;">
            Choose the option that best represents your typical weekly routine, including exercise, walking, work and everyday movement. Do not choose based only on your most active day. If uncertain between two levels, start with the lower one and adjust based on your progress.
          </p>
        </div>
        <select id="profile-activity" name="activity">
          <option value="1.2" ${p.activity === "1.2" ? "selected" : ""}>Sedentary (1.2)</option>
          <option value="1.375" ${p.activity === "1.375" ? "selected" : ""}>Light (1.375)</option>
          <option value="1.55" ${p.activity === "1.55" ? "selected" : ""}>Moderate (1.55)</option>
          <option value="1.725" ${p.activity === "1.725" ? "selected" : ""}>Very active (1.725)</option>
        </select>
      </div>

      <div class="two">
        <label>Training Level (Volume Landmarks)
          <select name="traineeLevel">
            <option value="beginner" ${(p.traineeLevel || "intermediate") === "beginner" ? "selected" : ""}>Beginner (0.75×)</option>
            <option value="intermediate" ${(p.traineeLevel || "intermediate") === "intermediate" ? "selected" : ""}>Intermediate (1.0×)</option>
            <option value="advanced" ${(p.traineeLevel || "intermediate") === "advanced" ? "selected" : ""}>Advanced (1.25×)</option>
          </select>
        </label>
        <label>Progression Mode
          <select name="progressionMode">
            <option value="linear" ${(p.progressionMode || "linear") === "linear" ? "selected" : ""}>Linear Progression</option>
            <option value="greyskull" ${(p.progressionMode || "linear") === "greyskull" ? "selected" : ""}>Greyskull LP</option>
            <option value="double" ${(p.progressionMode || "linear") === "double" ? "selected" : ""}>Double Progression</option>
            <option value="off" ${(p.progressionMode || "linear") === "off" ? "selected" : ""}>Off</option>
          </select>
        </label>
      </div>

      ${bmr
      ? `<div class="calc">
              <span>BMR <b>${number(bmr)} kcal</b></span>
              <span>Estimated TDEE <b>${number(tdee)} kcal</b></span>
            </div>`
      : ""
    }

      ${p.height
      ? (() => {
        const span = healthyWeightSpan(p.height);
        return `<div class="boundary-note" style="margin:4px 0 12px; font-size:11px;">
                <strong>WHO Healthy Weight Span for ${p.height} cm:</strong> ${span.minKg} – ${span.maxKg} kg (Midpoint: ${span.midpointKg} kg · BMI 18.5–24.9)
              </div>`;
      })()
      : ""
    }

      <div class="field-group" id="calorie-target-group">
        <div class="field-label-row">
          <label for="profile-target-calories" style="margin:0;">Daily calorie target</label>
          <button type="button" class="info-icon-btn" id="btn-calorie-info" aria-label="Explain daily calorie target recommendation" aria-expanded="false" aria-controls="calorie-info-popover">i</button>
        </div>
        <div id="calorie-info-popover" class="info-popover" role="region" aria-labelledby="calorie-info-title" hidden>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
            <strong id="calorie-info-title" style="font-size:13px;">Daily Calorie Target Assessment</strong>
            <button type="button" class="text-button" id="btn-calorie-info-close" style="min-height:28px; padding:2px 6px;" aria-label="Close calorie target recommendation">×</button>
          </div>
          <div id="calorie-info-popover-body">
            ${calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(p))}
          </div>
        </div>
        <input id="profile-target-calories" name="targetCalories" type="number" min="1" max="10000" value="${p.targetCalories}" placeholder="Optional" />
      </div>
      <p class="form-help">Leave calorie target blank to use the TDEE estimate. This is a calculation, not a meal plan or food recommendation.</p>

      ${(() => {
        const resolved = resolveProfileGoal(p);
        const badgeText = resolved.isManual ? "Manually selected" : "Auto-suggested";
        const reasonText = resolved.isManual
          ? `Manual goal override active. Automatic suggestion based on current profile: ${resolved.recommendation.label}.`
          : resolved.recommendation.reason;
        return `
          <div id="goal-status-card" style="padding:12px; background:var(--paper); border:1px solid var(--line); border-radius:12px; margin:8px 0 12px;">
            <input type="hidden" name="goalMode" id="profile-goal-mode" value="${resolved.isManual ? "manual" : "auto"}" />
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
              <div id="goal-status-display">
                <span style="font-size:11px; text-transform:uppercase; letter-spacing:0.04em; color:var(--muted); font-weight:700;">GOAL</span>
                <div style="display:flex; align-items:center; gap:8px; margin-top:2px;">
                  <strong id="goal-status-label" style="font-size:16px;">${esc(resolved.label)}</strong>
                  <span id="goal-status-badge" class="tag-badge" style="font-size:11px;">${esc(badgeText)}</span>
                </div>
              </div>
              <button type="button" class="text-button" id="btn-toggle-goal-override" aria-expanded="false" aria-controls="goal-override-panel">Change goal</button>
            </div>
            <p id="goal-status-reason" class="form-help" style="margin:6px 0 0; font-size:12px; line-height:1.45;">${esc(reasonText)}</p>
            <div id="goal-override-panel" style="margin-top:10px; padding-top:10px; border-top:1px dashed var(--line);" hidden>
              <label for="profile-goal-select">Manual Goal Override
                <select id="profile-goal-select" name="goal">
                  <option value="maintain" ${resolved.goal === "maintain" ? "selected" : ""}>Maintain</option>
                  <option value="cut" ${resolved.goal === "cut" ? "selected" : ""}>Lose (Cut)</option>
                  <option value="gain" ${resolved.goal === "gain" ? "selected" : ""}>Gain</option>
                </select>
              </label>
              <div style="margin-top:6px;">
                <button type="button" class="text-button" id="btn-use-auto-goal">Use automatic recommendation</button>
              </div>
            </div>
          </div>
        `;
      })()}

      <div class="field-group" id="macro-targets-group" style="margin-top:14px;">
        <div class="field-label-row">
          <h3 style="margin:0;">Daily macro targets (optional)</h3>
          <button type="button" class="info-icon-btn" id="btn-macro-info" aria-label="How to calculate macro targets" aria-expanded="false" aria-controls="macro-info-popover">i</button>
        </div>
        <div id="macro-info-popover" class="info-popover" role="region" aria-labelledby="macro-info-title" hidden>
          <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:8px; margin-bottom:6px;">
            <strong id="macro-info-title" style="font-size:13px;">How to calculate your macro targets</strong>
            <button type="button" class="text-button" id="btn-macro-info-close" style="min-height:28px; padding:2px 6px;" aria-label="Close macro target guide">×</button>
          </div>
          <p style="font-size:12px; line-height:1.45; margin:0 0 6px;">
            LEAN MODE lets you track your daily protein, carbohydrates, fat and fibre targets. You can calculate your protein, carbohydrate and fat targets using the Calculator.net Macro Calculator.
          </p>
          <ol style="font-size:12px; line-height:1.45; margin:0 0 8px; padding-left:18px;">
            <li>Open Calculator.net Macro Calculator.</li>
            <li>Select Metric Units if you use kilograms and centimetres.</li>
            <li>Enter your age, gender, height and weight.</li>
            <li>Select your activity level.</li>
            <li>Choose your goal (weight loss, maintenance or weight gain).</li>
            <li>Click Calculate.</li>
            <li>Enter the calculated Protein, Carbs and Fat values into the corresponding LEAN MODE fields.</li>
          </ol>
          <a class="button ghost small-button" href="https://www.calculator.net/macro-calculator.html" target="_blank" rel="noopener noreferrer" style="margin-bottom:8px;">Open Calculator.net Macro Calculator</a>
          <p style="font-size:11px; color:var(--muted); line-height:1.45; margin:0;">
            Fibre is optional and is not separately calculated by this website. You can leave the fibre field empty if you do not have a separate target.
          </p>
        </div>
      </div>
      <div class="four">
        <label>Protein (g) <input name="proteinTarget" type="number" min="0" value="${p.proteinTarget}" /></label>
        <label>Carbs (g) <input name="carbsTarget" type="number" min="0" value="${p.carbsTarget}" /></label>
        <label>Fat (g) <input name="fatTarget" type="number" min="0" value="${p.fatTarget}" /></label>
        <label>Fibre (g) <input name="fibreTarget" type="number" min="0" value="${p.fibreTarget}" /></label>
      </div>

      <div class="form-actions">
        <button type="submit" class="button primary">Save profile</button>
      </div>
    </form>
  </main>`;
}

// ---------------- PROGRESS & WEEKLY REPORTS VIEW ----------------
function formatGridVal(n) {
  if (n >= 1000) {
    const k = Math.round((n / 1000) * 10) / 10;
    return `${k}k`;
  }
  return String(Math.round(n));
}

function progressView() {
  const analytics = calculateProgressAnalytics(data, activeDate, progressRange);
  const targetCal = targetCalories(data.profile);
  const targetProtein = Number(data.profile.proteinTarget) || null;

  // Metric metadata
  let metricLabel = "Calories";
  let metricUnit = "kcal";
  let targetRefVal = null;
  let maxVal = 10;
  let barColor = "#10b981";

  if (progressMetric === "calories") {
    metricLabel = "Daily Calories";
    metricUnit = "kcal";
    targetRefVal = targetCal;
    maxVal = Math.max(targetCal || 2000, ...analytics.days.map((d) => d.totals.calories), 500);
    barColor = "#10b981";
  } else if (progressMetric === "protein") {
    metricLabel = "Daily Protein";
    metricUnit = "g";
    targetRefVal = targetProtein;
    maxVal = Math.max(targetProtein || 120, ...analytics.days.map((d) => d.totals.protein), 30);
    barColor = "#0d9488";
  } else if (progressMetric === "sets") {
    metricLabel = "Lifting Sets (Volume)";
    metricUnit = "sets";
    targetRefVal = null;
    maxVal = Math.max(15, ...analytics.days.map((d) => d.sets), 5);
    barColor = "#f97316";
  } else if (progressMetric === "minutes") {
    metricLabel = "Active Workout Time";
    metricUnit = "min";
    targetRefVal = null;
    maxVal = Math.max(60, ...analytics.days.map((d) => d.minutes), 20);
    barColor = "#8b5cf6";
  } else if (progressMetric === "fibre") {
    metricLabel = "Daily Fibre";
    metricUnit = "g";
    targetRefVal = Number(data.profile.fibreTarget) || null;
    maxVal = Math.max(targetRefVal || 30, ...analytics.days.map((d) => d.totals.fibre || 0), 10);
    barColor = "#65a30d";
  } else if (progressMetric === "hydration") {
    metricLabel = "Daily Hydration";
    metricUnit = "ml";
    const wNum = Number(data.profile.weight);
    targetRefVal = Number.isFinite(wNum) && wNum > 0 ? calculateWaterTarget(wNum) : null;
    maxVal = Math.max(targetRefVal || 2500, ...analytics.days.map((d) => d.waterMl || 0), 500);
    barColor = "#0284c7";
  }

  // Target reference line (Bklit style dashed guide)
  let targetLineHtml = "";
  if (targetRefVal && targetRefVal > 0 && maxVal > 0) {
    const targetPercent = Math.min(100, Math.max(5, Math.round((targetRefVal / maxVal) * 100)));
    targetLineHtml = `
      <div class="bklit-target-line" style="bottom:${targetPercent}%;">
        <span class="bklit-target-badge">Target: ${number(targetRefVal)} ${metricUnit}</span>
      </div>
    `;
  }

  // Days bars with Bklit UI composable architecture: Track + Sheen Fill + Popover Tooltip + XAxis
  const dayBars = analytics.days
    .map((d, index, arr) => {
      let val = 0;
      if (progressMetric === "calories") val = d.totals.calories;
      else if (progressMetric === "protein") val = d.totals.protein;
      else if (progressMetric === "sets") val = d.sets;
      else if (progressMetric === "minutes") val = d.minutes;
      else if (progressMetric === "fibre") val = d.totals.fibre || 0;
      else if (progressMetric === "hydration") val = d.hasHydration ? d.waterMl : 0;

      const isSelected = selectedProgressDate === d.date;
      const heightPercent = maxVal ? Math.min(100, Math.max(val ? 10 : 3, Math.round((val / maxVal) * 100))) : 3;

      let customBarColor = barColor;
      if (val === 0) {
        customBarColor = "rgba(120, 140, 110, 0.22)";
      } else if (progressMetric === "calories" && targetCal && val > targetCal) {
        customBarColor = "#f59e0b"; // Amber for over target
      }

      const valLabel = val ? `${number(val)}${metricUnit === "g" ? "g" : ""}` : "0";
      const weekdayDisplay = progressRange > 14 ? d.weekdayNarrow : d.weekdayShort;
      const dayNum = Number(d.date.split("-")[2]);

      const dateObj = new Date(`${d.date}T12:00:00`);
      const fullDateLabel = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" }).format(dateObj);

      let tooltipSub = "";
      if (progressMetric === "calories" && targetCal) {
        const diff = val - targetCal;
        tooltipSub = diff > 0
          ? `<span style="color:#fbbf24;">+${number(diff)} kcal over target</span>`
          : `<span style="color:#34d399;">${number(Math.abs(diff))} kcal remaining</span>`;
      } else if (progressMetric === "protein" && targetProtein) {
        const diff = val - targetProtein;
        tooltipSub = diff >= 0
          ? `<span style="color:#34d399;">Target met (${number(val)}/${number(targetProtein)}g)</span>`
          : `<span style="color:#93c5fd;">${number(Math.abs(diff))}g to target</span>`;
      }

      const tags = [];
      if (d.hasFood) tags.push("🥗 Food");
      if (d.hasWorkout) tags.push(`🏋 ${d.sets}s`);
      if (d.isCompleted) tags.push("✓ Done");
      const tooltipTags = tags.length ? tags.join(" · ") : "Rest / Unlogged";

      const dots = [];
      if (d.hasFood) dots.push(`<span class="day-bar-dot" title="Food logged"></span>`);
      if (d.hasWorkout) dots.push(`<span class="day-bar-dot workout" title="Workout logged (${d.sets} sets)"></span>`);
      if (d.isCompleted) dots.push(`<span class="day-bar-dot complete" title="Day completed"></span>`);

      const edgeClass = index === 0 ? " edge-first" : index === arr.length - 1 ? " edge-last" : "";

      return `
        <button type="button" class="day-bar bklit-day-bar ${isSelected ? "selected" : ""}${edgeClass}" data-progress-day="${d.date}" aria-label="${d.weekdayShort} ${dateLabel(d.date)}: ${val} ${metricUnit}">
          <!-- Bklit Floating Tooltip -->
          <div class="bklit-tooltip" role="tooltip">
            <div class="bklit-tooltip-header">${fullDateLabel}</div>
            <div class="bklit-tooltip-row">
              <span class="bklit-tooltip-dot" style="background:${customBarColor};"></span>
              <span class="bklit-tooltip-label">${metricLabel}:</span>
              <strong class="bklit-tooltip-val">${valLabel}</strong>
            </div>
            ${tooltipSub ? `<div class="bklit-tooltip-sub">${tooltipSub}</div>` : ""}
            <div class="bklit-tooltip-tags">${tooltipTags}</div>
            <div class="bklit-tooltip-arrow"></div>
          </div>

          <!-- Top value label for 7D view -->
          ${val > 0 && progressRange <= 7 ? `<span class="day-bar-val bklit-top-val">${valLabel}</span>` : ""}

          <!-- Bklit Bar Track with Depth Sheen Fill -->
          <div class="bklit-bar-track">
            <div class="bklit-bar-fill" style="height:${heightPercent}%; background:${customBarColor}; ${val === 0 ? "opacity:0.35;" : ""}">
              <div class="bklit-bar-sheen"></div>
            </div>
          </div>

          <!-- X-Axis Labels -->
          <div class="bklit-bar-axis">
            <span class="bklit-bar-weekday">${weekdayDisplay}</span>
            ${progressRange <= 14 ? `<span class="bklit-bar-daynum">${dayNum}</span>` : ""}
          </div>

          <!-- Indicators -->
          <div class="day-bar-indicators">
            ${dots.join("")}
          </div>
        </button>
      `;
    })
    .join("");

  // Day Inspector Card (if a day is selected)
  let dayInspectHtml = "";
  if (selectedProgressDate) {
    const d = analytics.days.find((x) => x.date === selectedProgressDate);
    if (d) {
      const foodSummary = d.hasFood
        ? `<div style="margin-top:6px;">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
              <strong>Nutrition (${number(d.totals.calories)} kcal)</strong>
              ${targetCal ? `<small style="color:${d.totals.calories <= targetCal ? "var(--accent)" : "#9c6b1a"}; font-weight:600;">${d.totals.calories - targetCal > 0 ? `+${number(d.totals.calories - targetCal)} over target` : `${number(targetCal - d.totals.calories)} remaining`}</small>` : ""}
            </div>
            <p style="margin:4px 0 2px; font-size:11px; color:var(--ink);">
              <strong>Protein:</strong> ${number(d.totals.protein)}g · <strong>Carbs:</strong> ${number(d.totals.carbs)}g · <strong>Fat:</strong> ${number(d.totals.fat)}g${d.totals.fibre ? ` · <strong>Fibre:</strong> ${number(d.totals.fibre)}g` : ""}
            </p>
            <p style="margin:2px 0 0; font-size:11px; color:var(--muted); line-height:1.4;">
              ${d.entries.map((e) => esc(e.name)).join(" · ")} (${d.entryCount} item${d.entryCount === 1 ? "" : "s"})
            </p>
          </div>`
        : `<p style="margin:6px 0 0; font-size:11px; color:var(--muted);">No food entries logged on this date.</p>`;

      const workoutSummary = d.hasWorkout
        ? `<div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--line);">
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
              <strong>Training (${d.workoutCount} session${d.workoutCount === 1 ? "" : "s"} · ${d.sets} total sets)</strong>
              ${d.minutes ? `<small style="color:var(--muted);">${d.minutes} min${d.distance ? ` · ${d.distance} km` : ""}</small>` : ""}
            </div>
            <p style="margin:4px 0 2px; font-size:11px; color:var(--ink);">
              ${d.workouts.map((w) => `<strong>${esc(w.title || w.type || "Workout")}</strong>${w.exercises?.length ? ` (${w.exercises.length} exercise${w.exercises.length === 1 ? "" : "s"})` : ""}`).join(" · ")}
            </p>
            ${d.primaryMuscles.length ? `<p style="margin:2px 0 0; font-size:11px; color:var(--muted);"><strong>Muscles stimulated:</strong> ${d.primaryMuscles.map((mId) => esc(CANONICAL_CATALOG.find((c) => c.id === mId)?.name || mId)).join(", ")}</p>` : ""}
          </div>`
        : `<p style="margin:6px 0 0; font-size:11px; color:var(--muted); padding-top:6px; border-top:1px dashed var(--line);">Rest day — no workouts recorded.</p>`;

      const measurementSummary = d.weight || d.waist
        ? `<p style="margin:8px 0 0; font-size:11px; color:var(--ink); padding-top:6px; border-top:1px dashed var(--line);">
            <strong>Body Check-in:</strong> ${d.weight ? `Weight: ${d.weight} kg` : ""}${d.weight && d.waist ? " · " : ""}${d.waist ? `Waist: ${d.waist} cm` : ""}
          </p>`
        : "";

      dayInspectHtml = `
        <div class="day-inspect-card" role="region" aria-label="Day performance details">
          <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              <strong style="font-size:14px;">${d.weekdayShort}, ${dateLabel(d.date)}</strong>
              ${d.isCompleted ? `<span class="tag-badge" style="background:#eaf2e8; color:#365327;">Day Complete ✓</span>` : ""}
              ${d.hasWorkout ? `<span class="tag-badge" style="background:#efeaf7; color:#51406f;">Workout 🏋</span>` : ""}
            </div>
            <button type="button" class="button ghost small-button" data-close-progress-inspect aria-label="Close day breakdown">✕</button>
          </div>
          ${foodSummary}
          ${workoutSummary}
          ${measurementSummary}
          <div style="display:flex; gap:6px; margin-top:12px; flex-wrap:wrap;">
            <button type="button" class="button ghost small-button" data-nav-day="today" data-date="${esc(d.date)}">Open in Today ↗</button>
            <button type="button" class="button ghost small-button" data-nav-day="workouts" data-date="${esc(d.date)}">Open in Training ↗</button>
          </div>
        </div>
      `;
    }
  }

  // Top muscles tags
  const topMusclesHtml = analytics.topMuscles.length
    ? analytics.topMuscles
      .slice(0, 5)
      .map((m) => {
        const cat = CANONICAL_CATALOG.find((c) => c.id === m.id);
        const name = cat ? cat.name : m.id;
        return `<span class="tag-badge">${esc(name)}: <strong>${m.sets} sets</strong></span>`;
      })
      .join("")
    : `<span style="font-size:11px; color:var(--muted);">No lifting sets recorded in this period.</span>`;

  return `<main class="screen">
    <header class="topbar">
      <div>
        <p class="eyebrow">PROGRESS & ANALYTICS</p>
        <h1>Keep the <em>record</em></h1>
      </div>
      <div class="streak">
        <b>${streak(data.entries, activeDate, data.completedDays)}</b>
        <span>day<br>streak</span>
      </div>
    </header>

    <!-- Interactive Performance Chart -->
    <section class="report">
      <div class="section-head" style="margin-bottom:8px;">
        <div>
          <p class="eyebrow">INTEGRATED PERFORMANCE RECORD</p>
          <h2>${metricLabel} (${progressRange}-Day)</h2>
        </div>
      </div>

      <!-- Controls: Metrics and Range -->
      <div class="chart-controls">
        <div class="chart-pill-group" role="tablist" aria-label="Select metric">
          <button type="button" class="${progressMetric === "calories" ? "active" : ""}" data-progress-metric="calories">Calories</button>
          <button type="button" class="${progressMetric === "protein" ? "active" : ""}" data-progress-metric="protein">Protein</button>
          <button type="button" class="${progressMetric === "sets" ? "active" : ""}" data-progress-metric="sets">Training Sets</button>
          <button type="button" class="${progressMetric === "minutes" ? "active" : ""}" data-progress-metric="minutes">Active Mins</button>
          <button type="button" class="${progressMetric === "fibre" ? "active" : ""}" data-progress-metric="fibre">Fibre</button>
          <button type="button" class="${progressMetric === "hydration" ? "active" : ""}" data-progress-metric="hydration">Hydration</button>
          <button type="button" class="${progressMetric === "1rm" ? "active" : ""}" data-progress-metric="1rm">1RM Strength</button>
        </div>

        <div class="chart-pill-group" role="tablist" aria-label="Select time range">
          <button type="button" class="${progressRange === 7 ? "active" : ""}" data-progress-range="7">7D</button>
          <button type="button" class="${progressRange === 14 ? "active" : ""}" data-progress-range="14">14D</button>
          <button type="button" class="${progressRange === 30 ? "active" : ""}" data-progress-range="30">30D</button>
        </div>
      </div>

      <div class="chart-wrapper">
        ${progressMetric === "1rm"
      ? (() => {
        const allRecordedExercises = Array.from(
          new Set(
            data.workouts.flatMap((w) => (w.exercises || []).map((e) => e.name).filter(Boolean))
          )
        ).sort();

        if (!selected1RMExercise && allRecordedExercises.length > 0) {
          selected1RMExercise = allRecordedExercises[0];
        }

        const series1RM = selected1RMExercise ? e1rmSeries(data.workouts, selected1RMExercise) : [];
        const allTimeBest = selected1RMExercise ? best1RM(data.workouts, selected1RMExercise) : null;

        return `
                  <div style="margin-bottom:12px;">
                    <label style="font-size:11px; font-weight:700; color:var(--muted); display:block; margin-bottom:4px;">SELECT EXERCISE FOR 1RM STRENGTH CURVE:</label>
                    <select id="select-1rm-ex" style="width:100%; padding:8px 10px; border-radius:8px; border:1px solid var(--line); background:var(--paper); font-size:13px; font-weight:600;">
                      ${allRecordedExercises.length ? allRecordedExercises.map((name) => `<option value="${esc(name)}" ${name === selected1RMExercise ? "selected" : ""}>${esc(name)}</option>`).join("") : `<option value="">No weighted exercises recorded yet</option>`}
                    </select>
                  </div>
                  ${allTimeBest
            ? `<div class="day-inspect-card" style="margin-bottom:12px; border-color:#3e8879;">
                          <div style="display:flex; justify-content:space-between; align-items:center;">
                            <div>
                              <span style="font-size:10px; text-transform:uppercase; color:var(--muted); font-weight:700;">ALL-TIME 1RM RECORD</span>
                              <h3 style="margin:2px 0 0; font-size:18px; color:#27574d;">${allTimeBest.est} kg</h3>
                            </div>
                            <span class="tag-badge" style="background:#eaf2e8; color:#3b6b32;">${allTimeBest.weight} kg × ${allTimeBest.reps} reps</span>
                          </div>
                          <small style="color:var(--muted); display:block; margin-top:4px;">Achieved on ${dateLabel(allTimeBest.date)} (Epley formula: w × (1 + r/30))</small>
                        </div>`
            : ""
          }
                  ${series1RM.length
            ? (() => {
              const max1rm = Math.max(...series1RM.map((s) => s.est), 10);
              const series1RMBars = series1RM.slice(-10).map((p, index, arr) => {
                const heightPct = Math.min(100, Math.max(12, Math.round((p.est / max1rm) * 100)));
                const pDateObj = new Date(`${p.date}T12:00:00`);
                const pDateStr = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short" }).format(pDateObj);
                const edgeClass = index === 0 ? " edge-first" : index === arr.length - 1 ? " edge-last" : "";

                return `
                              <div class="day-bar bklit-day-bar${edgeClass}" style="flex:1;">
                                <div class="bklit-tooltip" role="tooltip">
                                  <div class="bklit-tooltip-header">${esc(selected1RMExercise)} · ${dateLabel(p.date)}</div>
                                  <div class="bklit-tooltip-row">
                                    <span class="bklit-tooltip-dot" style="background:#0284c7;"></span>
                                    <span class="bklit-tooltip-label">Est 1RM:</span>
                                    <strong class="bklit-tooltip-val">${p.est} kg</strong>
                                  </div>
                                  <div class="bklit-tooltip-sub">Lifted: ${p.weight} kg × ${p.reps} reps</div>
                                  <div class="bklit-tooltip-tags">Epley formula: w × (1 + r/30)</div>
                                  <div class="bklit-tooltip-arrow"></div>
                                </div>
                                <span class="day-bar-val bklit-top-val">${p.est}kg</span>
                                <div class="bklit-bar-track">
                                  <div class="bklit-bar-fill" style="height:${heightPct}%; background:#0284c7;">
                                    <div class="bklit-bar-sheen"></div>
                                  </div>
                                </div>
                                <div class="bklit-bar-axis">
                                  <span class="bklit-bar-weekday">${pDateStr}</span>
                                  <span class="bklit-bar-daynum">${p.weight}×${p.reps}</span>
                                </div>
                              </div>
                            `;
              }).join("");

              return `
                            <div class="bklit-grid" aria-hidden="true">
                              <div class="bklit-grid-line" style="bottom: 100%;"><span class="bklit-grid-val">${formatGridVal(max1rm)}</span></div>
                              <div class="bklit-grid-line" style="bottom: 75%;"><span class="bklit-grid-val">${formatGridVal(max1rm * 0.75)}</span></div>
                              <div class="bklit-grid-line" style="bottom: 50%;"><span class="bklit-grid-val">${formatGridVal(max1rm * 0.5)}</span></div>
                              <div class="bklit-grid-line" style="bottom: 25%;"><span class="bklit-grid-val">${formatGridVal(max1rm * 0.25)}</span></div>
                              <div class="bklit-grid-line" style="bottom: 0%;"><span class="bklit-grid-val">0</span></div>
                            </div>
                            <div class="chart bklit-chart-bars" style="gap:6px;">
                              ${series1RMBars}
                            </div>
                          `;
            })()
            : `<div style="width:100%; text-align:center; padding:30px 10px; color:var(--muted); font-size:12px;">No weighted sets with <= 12 reps for this exercise yet.</div>`
          }
                `;
      })()
      : `
              <!-- Bklit Horizontal Grid Lines -->
              <div class="bklit-grid" aria-hidden="true">
                <div class="bklit-grid-line" style="bottom: 100%;"><span class="bklit-grid-val">${formatGridVal(maxVal)}</span></div>
                <div class="bklit-grid-line" style="bottom: 75%;"><span class="bklit-grid-val">${formatGridVal(maxVal * 0.75)}</span></div>
                <div class="bklit-grid-line" style="bottom: 50%;"><span class="bklit-grid-val">${formatGridVal(maxVal * 0.5)}</span></div>
                <div class="bklit-grid-line" style="bottom: 25%;"><span class="bklit-grid-val">${formatGridVal(maxVal * 0.25)}</span></div>
                <div class="bklit-grid-line" style="bottom: 0%;"><span class="bklit-grid-val">0</span></div>
              </div>

              ${targetLineHtml}

              <div class="chart bklit-chart-bars" style="gap: ${progressRange > 14 ? "3px" : progressRange === 14 ? "5px" : "8px"};">
                ${dayBars}
              </div>
            `
    }
      </div>

      <p class="form-help" style="margin-top:6px; font-size:11px; text-align:center;">
        Tap any day to inspect full nutrition, workouts, and exercise breakdowns.
      </p>

      ${dayInspectHtml}

      <!-- Cross-App Summary Analytics -->
      <div style="margin-top:16px;">
        <p class="eyebrow" style="margin-bottom:6px;">PERIOD PERFORMANCE TOTALS (${progressRange} DAYS)</p>
        <div class="analytics-grid">
          <div class="analytics-cell">
            <span>Food Logged</span>
            <b>${analytics.foodLoggedDays} / ${analytics.rangeDays} days</b>
          </div>
          <div class="analytics-cell">
            <span>Avg Intake</span>
            <b>${analytics.avgCalories ? `${number(analytics.avgCalories)} kcal` : "No data"}</b>
          </div>
          <div class="analytics-cell">
            <span>Avg Protein</span>
            <b>${analytics.avgProtein ? `${number(analytics.avgProtein)} g` : "No data"}</b>
          </div>
          <div class="analytics-cell">
            <span>Workouts Logged</span>
            <b>${analytics.totalWorkouts} sessions</b>
          </div>
          <div class="analytics-cell">
            <span>Lifting Volume</span>
            <b>${analytics.totalSets} total sets</b>
          </div>
          <div class="analytics-cell">
            <span>Active Time</span>
            <b>${analytics.totalMinutes ? `${analytics.totalMinutes} mins` : "0 mins"}</b>
          </div>
          <div class="analytics-cell">
            <span>Both Food &amp; Gym</span>
            <b>${analytics.bothLoggedDays} days</b>
          </div>
          <div class="analytics-cell">
            <span>Days Completed</span>
            <b>${analytics.completedDaysCount} days</b>
          </div>
        </div>

        <!-- Top Stimulated Muscles -->
        <div style="margin-top:12px; padding:10px; background:var(--paper); border:1px solid var(--line); border-radius:10px;">
          <p class="eyebrow" style="margin:0 0 4px; font-size:10px;">TOP MUSCLES TRAINED (${progressRange}D VOLUME)</p>
          <div style="display:flex; flex-wrap:wrap; gap:4px; align-items:center;">
            ${topMusclesHtml}
          </div>
        </div>

        ${(() => {
      const trend = computeWeightTrend(data.measurements);
      const hasTarget = String(data.profile.weightTarget ?? "").trim() !== "";
      if (!trend || trend.length === 0) {
        if (hasTarget) return "";
        return `
            <div style="margin-top:12px; padding:12px; background:var(--card); border:1px solid var(--line); border-radius:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  <p class="eyebrow" style="margin:0 0 2px;">EWMA WEIGHT TREND (7-DAY SMOOTHING)</p>
                  <h3 style="margin:0; font-size:16px;">No weight history yet</h3>
                </div>
                <small style="color:var(--muted); font-size:10px;">Log check-ins to track your smoothed trend</small>
              </div>
              <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--line); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  <small style="font-size:10px; color:var(--muted); text-transform:uppercase; font-weight:700;">GOAL FORECASTER (NO TARGET SET)</small>
                  <div style="font-size:12px; font-weight:600; margin-top:2px;">
                    Weight history is not available yet. Set a target weight in Profile to see goal projections.
                  </div>
                </div>
                <button type="button" class="text-button" data-nav="profile">Set target in Profile</button>
              </div>
            </div>
          `;
      }
      const latest = trend[trend.length - 1];
      const forecast = forecastWeightGoal(data.measurements, data.profile.weightTarget);

      let forecastHtml = "";
      if (!hasTarget || forecast.status === "no_goal") {
        const trendSummary = trend.length >= 2
          ? `Trend: ${latest.trendWeight} kg (from ${trend[0].trendWeight} kg)`
          : `Latest observed weight: ${latest.rawWeight} kg`;
        forecastHtml = `
              <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--line); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  <small style="font-size:10px; color:var(--muted); text-transform:uppercase; font-weight:700;">GOAL FORECASTER (NO TARGET SET)</small>
                  <div style="font-size:12px; font-weight:600; margin-top:2px;">
                    ${esc(trendSummary)} · Set a target weight in Profile to see goal projections.
                  </div>
                </div>
                <button type="button" class="text-button" data-nav="profile">Set target in Profile</button>
              </div>
            `;
      } else if (forecast.status !== "no_data") {
        let statusBadgeClass = "tag-badge";
        let statusColor = "#3b6b32";
        let statusBg = "#eaf2e8";
        let statusText = "On Track";

        if (forecast.status === "achieved") {
          statusText = "✓ Goal Weight Achieved";
        } else if (forecast.status === "stalled_or_reversed") {
          statusText = "⚠ Trajectory Stalled / Reversed";
          statusColor = "#a32d26";
          statusBg = "#faeae9";
        } else if (forecast.status === "insufficient_data") {
          statusText = "Need More Check-ins";
          statusColor = "#925f12";
          statusBg = "#fef7e8";
        } else {
          statusText = `Projected: ${dateLabel(forecast.forecastDate)} (${forecast.daysRemaining} days)`;
        }

        forecastHtml = `
              <div style="margin-top:10px; padding-top:8px; border-top:1px dashed var(--line); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  <small style="font-size:10px; color:var(--muted); text-transform:uppercase; font-weight:700;">GOAL FORECASTER (${esc(data.profile.weightTarget)} kg Target)</small>
                  <div style="font-size:12px; font-weight:600; margin-top:2px;">
                    Rate: ${forecast.weeklyRate !== null ? `${forecast.weeklyRate > 0 ? "+" : ""}${forecast.weeklyRate} kg/week` : "Estimating"} · ${forecast.kgRemaining !== undefined ? `${forecast.kgRemaining} kg to goal` : ""}
                  </div>
                </div>
                <span class="${statusBadgeClass}" style="background:${statusBg}; color:${statusColor}; font-size:11px; font-weight:700;">${esc(statusText)}</span>
              </div>
            `;
      }

      return `
            <div style="margin-top:12px; padding:12px; background:var(--card); border:1px solid var(--line); border-radius:12px;">
              <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
                <div>
                  <p class="eyebrow" style="margin:0 0 2px;">EWMA WEIGHT TREND (7-DAY SMOOTHING)</p>
                  <h3 style="margin:0; font-size:16px;">
                    ${latest.trendWeight} <small style="font-size:12px; font-weight:400; color:var(--muted);">kg (trend)</small>
                    <span style="font-size:12px; color:var(--muted); font-weight:400; margin-left:6px;">(Raw: ${latest.rawWeight} kg)</span>
                  </h3>
                </div>
                <small style="color:var(--muted); font-size:10px;">Exponentially removes water/glycogen noise</small>
              </div>
              ${forecastHtml}
            </div>
          `;
    })()}
        ${renderWeightWaistChartSvg(data.measurements, { rangeDays: progressRange, endDate: activeDate })}
      </div>
    </section>

    <section class="card">
      <div class="section-head">
        <div>
          <p class="eyebrow">MEASUREMENTS</p>
          <h2>Check-in History</h2>
        </div>
        <button type="button" class="pill-btn" data-action="measurement">+ Log Check-in</button>
      </div>
      <div class="metric-list">
        ${(() => {
          const sorted = [...(data.measurements || [])].sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));
          if (sorted.length === 0) {
            return `<p class="empty-state">No check-ins logged yet. Tap "+ Log Check-in" to record your weight or waist.</p>`;
          }
          return sorted.map((m) => {
            const parts = [];
            if (m.weight !== undefined && m.weight !== null && m.weight !== "") parts.push(`${esc(m.weight)} kg`);
            const waistVal = m.waist !== undefined && m.waist !== null && m.waist !== "" ? m.waist : m.lowerWaist;
            if (waistVal !== undefined && waistVal !== null && waistVal !== "") parts.push(`Waist ${esc(waistVal)} cm`);
            if (m.upperAbdomen !== undefined && m.upperAbdomen !== null && m.upperAbdomen !== "") parts.push(`Abdomen ${esc(m.upperAbdomen)} cm`);
            const summary = parts.length > 0 ? parts.join(" · ") : "Check-in";
            const noteHtml = m.note ? `<div style="font-size:12px; color:var(--muted); margin-top:2px;">${esc(m.note)}</div>` : "";
            return `
              <div class="metric-row" style="display:flex; justify-content:space-between; align-items:center; gap:8px; padding:10px 0; border-bottom:1px solid var(--line);">
                <div>
                  <strong style="font-size:13px;">${esc(dateLabel(m.date))}</strong>
                  <div style="font-size:13px; color:var(--ink); margin-top:2px;">${summary}</div>
                  ${noteHtml}
                </div>
                <div style="display:flex; gap:6px; flex-shrink:0;">
                  <button type="button" class="text-button" data-edit-measurement="${esc(m.id)}">Edit</button>
                  <button type="button" class="text-button danger" data-delete-measurement="${esc(m.id)}">Delete</button>
                </div>
              </div>
            `;
          }).join("");
        })()}
      </div>
    </section>
  </main>`;
}

// ---------------- WORKOUT VIEW & HELPERS (PHASE 1) ----------------
function detailedBadgeText(w) {
  const primarySet = new Set();
  let totalSets = 0;
  for (const ex of w.exercises || []) {
    const validCount = (ex.sets || []).filter(isValidSet).length;
    totalSets += validCount;
    for (const m of ex.muscleMapping?.primary || []) {
      const match = CANONICAL_CATALOG.find((c) => c.id === m);
      if (match) primarySet.add(match.name);
    }
  }
  const muscles = Array.from(primarySet);
  const muscleSummary = muscles.slice(0, 3).join(" · ") + (muscles.length > 3 ? "..." : "");
  return `${muscleSummary || "Detailed"} · ${totalSets} set${totalSets === 1 ? "" : "s"}`;
}

function renderInspectCard(mId, heatmapData) {
  if (!mId) return "";
  const isTrainedDay = heatmapData !== null && heatmapData.muscles;
  const mInfo = isTrainedDay && heatmapData.muscles[mId]
    ? heatmapData.muscles[mId]
    : null;

  const catItem = CANONICAL_CATALOG.find((c) => c.id === mId);
  const muscleName = mInfo ? mInfo.name : (catItem ? catItem.name : mId);
  const viewHint = catItem ? ` (${catItem.view === 'both' ? 'Front & Back' : catItem.view === 'anterior' ? 'Front view' : 'Back view'})` : "";
  const sets = mInfo ? mInfo.sets : 0;
  const label = mInfo ? mInfo.label : "No training";
  const color = mInfo ? mInfo.color : "#A7A9A5";

  const contributingStr = mInfo && mInfo.contributingExercises.length
    ? mInfo.contributingExercises.map((e) => typeof e === "object" ? `${esc(e.exerciseName)} (${e.sets} set${e.sets === 1 ? "" : "s"})` : esc(e)).join(", ")
    : "None (0 direct sets)";
  const secondaryStr = mInfo && mInfo.secondaryInvolvement.length
    ? mInfo.secondaryInvolvement.map((e) => esc(e)).join(", ")
    : "None";

  const weeklyVolume = calculateWeeklyMuscleVolume(data.workouts, activeDate);
  const weeklySets = weeklyVolume[mId] || 0;
  const traineeLevel = normalizeTraineeLevel(data?.profile?.traineeLevel) || "intermediate";
  const landmark = evaluateVolumeStatus(mId, weeklySets, traineeLevel);

  return `
    <div class="muscle-inspect-card" role="region" aria-label="Inspected muscle details">
      <div style="display:flex; justify-content:space-between; align-items:center;">
        <div style="display:flex; align-items:center; gap:8px;">
          <span class="legend-color" style="background:${color}; width:14px; height:14px;"></span>
          <strong style="font-size:14px;">${esc(muscleName)}</strong>
          <small style="color:var(--muted); font-size:11px;">${viewHint}</small>
        </div>
        <button type="button" class="button ghost small-button" data-action="close-inspect" aria-label="Close muscle details">✕</button>
      </div>
      <p style="margin:6px 0 2px; font-size:12px;"><strong>Primary Sets:</strong> ${sets} sets · <span style="color:${color === '#E8C84A' ? '#925f12' : color}; font-weight:600;">${esc(label)}</span></p>
      <p style="margin:2px 0; font-size:11px; color:var(--ink);"><strong>Contributing exercises (primary):</strong> ${contributingStr}</p>
      <p style="margin:2px 0; font-size:11px; color:var(--muted);"><strong>Secondary involvement (0 set credit):</strong> ${secondaryStr}</p>

      <div style="margin-top:8px; padding-top:6px; border-top:1px dashed var(--line);">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:4px;">
          <span style="font-size:10px; font-weight:700; color:var(--muted); text-transform:uppercase;">RP VOLUME LANDMARK (7D)</span>
          <span class="tag-badge" style="background:${landmark.color}22; color:${landmark.color}; font-weight:700; font-size:10px;">${esc(landmark.label)}</span>
        </div>
        <p style="margin:3px 0 0; font-size:11px; color:var(--ink);">${esc(landmark.description)}</p>
        <div style="display:flex; gap:8px; font-size:10px; color:var(--muted); margin-top:3px; font-family:var(--font-mono);">
          <span>MV: ${landmark.mv}</span>
          <span>MEV: ${landmark.mev}</span>
          <span>MAV: ${landmark.mavMin}–${landmark.mavMax}</span>
          <span>MRV: ${landmark.mrv}</span>
        </div>
      </div>
    </div>
  `;
}

/**
 * Renders status note indicating whether detailed training data exists for a workout date
 */
function renderWorkoutStatusNote(sessionsOnActiveDate, heatmapData, date) {
  const isTrainedDay = heatmapData !== null;
  if (!isTrainedDay) {
    const hasAnySession = sessionsOnActiveDate.length > 0;
    if (hasAnySession) {
      return `
        <div class="boundary-note" style="margin:0 0 10px; background:var(--paper); border-color:var(--line); text-align:left; font-size:11px;">
          <strong>Detailed muscle tracking not recorded for ${dateLabel(date)}</strong>
          <p style="margin:2px 0 0;">Sessions on this date are general cardio or legacy entries without canonical muscle mappings. Showing neutral base anatomy (0 sets).</p>
        </div>
      `;
    } else {
      return `
        <p class="form-help" style="margin:0 0 8px; font-size:11px; text-align:center; color:var(--muted);">
          No training recorded for ${dateLabel(date)}. Showing base anatomy (0 sets).
        </p>
      `;
    }
  } else {
    return `
      <p class="form-help" style="margin:0 0 8px; font-size:11px; text-align:center;">
        Tap any muscle region to inspect sets and exercise attributions.
      </p>
    `;
  }
}

/**
 * Renders workout sessions list or empty prompt for a workout date
 */
function renderWorkoutSessionsList(sessionsOnActiveDate, date) {
  const list = [...sessionsOnActiveDate].sort((a, b) => (b.time || "").localeCompare(a.time || ""));
  if (!list.length) {
    return empty(
      `No sessions logged for ${dateLabel(date)}`,
      "Add a record for this day if you want one. Nothing is assumed about your gym plan.",
      "Add session",
      "workout_editor",
      "workout"
    );
  }

  return `<div class="workout-list">
    ${list
      .map((x) => {
        const status = x.detailStatus || getWorkoutDetailStatus(x);
        let badgeHtml = "";
        if (status === "legacy") {
          badgeHtml = `<span class="detail-badge badge-legacy">Legacy workout — detailed muscle data unavailable</span>`;
        } else if (status === "general") {
          badgeHtml = `<span class="detail-badge badge-general">Detailed muscle data not recorded</span>`;
        } else if (status === "incomplete") {
          badgeHtml = `<span class="detail-badge badge-incomplete">Incomplete muscle data</span>`;
        } else if (status === "detailed") {
          badgeHtml = `<span class="detail-badge badge-detailed">${detailedBadgeText(x)}</span>`;
        }

        const lateBadge = x.loggingStatus === "late" ? `<span class="late-badge">Late entry</span>` : "";

        const exerciseSnippet = x.exercises && x.exercises.length
          ? `<p class="form-help" style="margin-top:6px; font-size:12px; color:var(--ink);">
              ${x.exercises.map((e) => `<strong>${esc(e.name)}</strong> (${(e.sets || []).filter(isValidSet).length} sets)`).join(" · ")}
            </p>`
          : "";

        return `<article>
          <div class="workout-type">${x.type === "Cardio" ? "↗" : "□"}</div>
          <div>
            <div style="display:flex; align-items:center; flex-wrap:wrap; gap:4px;">
              <h3 style="margin:0;">${esc(x.title || "Workout")}</h3>
              ${lateBadge}
            </div>
            <div>${badgeHtml}</div>
            <p style="margin-top:4px;">
              ${x.type ? esc(x.type) : "Session"}${x.minutes ? ` · ${number(x.minutes)} min` : ""}${x.distance ? ` · ${esc(x.distance)} km` : ""}${x.note ? ` · ${esc(x.note)}` : ""}
            </p>
            ${exerciseSnippet}
            <time>${x.date ? dateLabel(x.date) : "Date unrecorded"}${x.time ? ` at ${esc(x.time)}` : ""}</time>
          </div>
          <div class="card-actions">
            <button type="button" data-repeat-workout="${esc(x.id)}" aria-label="Repeat session">Repeat</button>
            <button type="button" data-edit-workout="${esc(x.id)}" aria-label="Edit session">Edit</button>
            <button type="button" data-delete-workout="${esc(x.id)}" aria-label="Delete session">×</button>
          </div>
        </article>`;
      })
      .join("")}
  </div>`;
}

/**
 * Renders recovery tracker cards for all 16 canonical muscles
 */
function renderWorkoutRecoveryCardsHtml() {
  const allRecovery = calculateAllMuscleRecovery(data.workouts, data.recoveryHours, data.recoveryOverrides, new Date());

  return allRecovery.map((item) => {
    let badgeClass = "badge-unlogged";
    let badgeText = item.statusLabel;

    if (item.state === "completed" || item.state === "override-completed") {
      badgeClass = "badge-completed";
      badgeText = item.isOverridden ? "Override: Completed" : "Window Completed";
    } else if (item.state === "in-progress" || item.state === "override-in-progress") {
      badgeClass = "badge-in-progress";
      badgeText = item.isOverridden ? "Override: In progress" : "In Progress";
    } else if (item.state === "date-only") {
      badgeClass = "badge-date-only";
      badgeText = item.isOverridden ? (item.overrideState === "completed" ? "Override: Completed" : "Override: In progress") : "Date-Only Estimate";
    } else if (item.state === "invalid-future") {
      badgeClass = "badge-future";
      badgeText = "Future timestamp";
    } else if (item.state === "unlogged") {
      badgeClass = "badge-unlogged";
      badgeText = "No primary session";
    }

    let actionsHtml = "";
    if (item.hasSession) {
      if (item.isOverridden) {
        actionsHtml = `<button type="button" class="button small-button ghost" data-recovery-revert="${item.muscleId}" aria-label="Revert ${esc(item.muscleName)} override">Revert override</button>`;
      } else {
        const isCurrentlyCompleted = item.state === "completed";
        actionsHtml = `
          <button type="button" class="button small-button ghost" data-recovery-override="${item.muscleId}" data-target-state="${isCurrentlyCompleted ? 'in-progress' : 'completed'}" aria-label="Set ${esc(item.muscleName)} override">
            ${isCurrentlyCompleted ? 'Override: Mark in progress' : 'Override: Mark complete'}
          </button>
        `;
      }
    }

    return `
      <article class="recovery-card" data-muscle-recovery="${item.muscleId}">
        <div class="recovery-card-head">
          <div>
            <h4 class="recovery-card-title">${esc(item.muscleName)}</h4>
            <span style="font-size:11px; color:var(--muted);">${item.configuredDurationHours}h window</span>
          </div>
          <span class="detail-badge ${badgeClass}">${badgeText}</span>
        </div>
        <p class="recovery-card-details">${esc(item.details)}</p>
        ${actionsHtml ? `<div class="recovery-card-actions">${actionsHtml}</div>` : ""}
      </article>
    `;
  }).join("");
}

/**
 * Checks whether Training screen can be updated in place without tearing down the DOM
 */
function canUpdateWorkoutInPlace() {
  return activeView === "workouts" && (
    (anatomyDisplayMode === "3d" && active3DViewer && document.getElementById("anatomy-3d-mount")) ||
    (anatomyDisplayMode === "2d" && document.querySelector(".anatomy-svg"))
  );
}

/**
 * Updates Training screen in place across date changes preserving mounted 3D canvas and camera,
 * or interpolating 2D SVG muscle path colors in place.
 */
function updateWorkoutDate(newDate) {
  pendingActivationEvent = null;
  activeDate = newDate;
  const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
  const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);

  // 1. Update 3D viewer state or 2D SVG paths in place (smooth color transitions)
  if (active3DViewer && anatomyDisplayMode === "3d" && typeof active3DViewer.updateState === "function") {
    active3DViewer.updateState({ heatmapData, inspectedMuscleId });
  } else {
    const svgEl = document.querySelector(".anatomy-svg");
    if (svgEl) {
      updateAnatomySvg(svgEl, heatmapData ? heatmapData.muscles : {}, { selectedMuscle: inspectedMuscleId });
    }
  }

  // 2. Update date headings and labels
  const heatmapTitle = document.getElementById("heatmap-date-title");
  if (heatmapTitle) heatmapTitle.textContent = dateLabel(activeDate);

  const sessionsEyebrow = document.getElementById("sessions-date-eyebrow");
  if (sessionsEyebrow) sessionsEyebrow.textContent = `SESSIONS FOR ${dateLabel(activeDate).toUpperCase()}`;

  const sessionsIndicator = document.getElementById("sessions-date-indicator");
  if (sessionsIndicator) sessionsIndicator.textContent = dateLabel(activeDate);

  const activeDateInput = document.getElementById("active-date");
  if (activeDateInput) activeDateInput.value = activeDate;

  // 3. Update "Today" buttons visibility
  const isToday = activeDate === localDate();
  const heatmapTodayWrap = document.getElementById("heatmap-today-wrap");
  if (heatmapTodayWrap) {
    heatmapTodayWrap.innerHTML = !isToday ? `<button type="button" class="text-button" id="btn-heatmap-today" style="font-size:11px; margin-left:4px;">Today</button>` : "";
  }

  const sessionTodayWrap = document.getElementById("session-today-wrap");
  if (sessionTodayWrap) {
    sessionTodayWrap.innerHTML = !isToday ? `<button type="button" class="text-button" id="btn-session-today" data-action="go-today" style="font-size:11px; margin-left:2px;">Today</button>` : "";
  }

  // 4. Update status note
  const statusNoteEl = document.getElementById("heatmap-status-note");
  if (statusNoteEl) {
    statusNoteEl.innerHTML = renderWorkoutStatusNote(sessionsOnActiveDate, heatmapData, activeDate);
  }

  // 5. Update inspect card
  const inspectCardWrap = document.getElementById("inspect-card-wrap");
  if (inspectCardWrap) {
    inspectCardWrap.innerHTML = renderInspectCard(inspectedMuscleId, heatmapData);
  }

  // 6. Update legend description
  const legendNote = document.getElementById("heatmap-legend-note");
  if (legendNote) {
    legendNote.textContent = `Thresholds represent ${heatmapFilterMode === "hard" ? "hard stimulus sets (RPE≥8 / RIR≤2)" : "logged set volume"} for ${dateLabel(activeDate)} only, not scientific training quality.`;
  }

  // 7. Update sessions list
  const sessionsWrap = document.getElementById("workout-sessions-wrap");
  if (sessionsWrap) {
    sessionsWrap.innerHTML = renderWorkoutSessionsList(sessionsOnActiveDate, activeDate);
  }

  // 8. Update recovery cards
  const recoveryWrap = document.getElementById("recovery-cards-wrap");
  if (recoveryWrap) {
    recoveryWrap.innerHTML = renderWorkoutRecoveryCardsHtml();
  }
}

/**
 * Updates Training screen stimulus filter mode in place without recreating 3D viewer or 2D SVG
 */
function updateWorkoutFilterMode(newMode) {
  heatmapFilterMode = newMode;
  const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
  const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);

  // 1. Update filter tab button active classes
  document.querySelectorAll("[data-heatmap-filter]").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.heatmapFilter === newMode);
  });

  // 2. Update 3D viewer or 2D SVG
  if (active3DViewer && anatomyDisplayMode === "3d" && typeof active3DViewer.updateState === "function") {
    active3DViewer.updateState({ heatmapData, inspectedMuscleId });
  } else {
    const svgEl = document.querySelector(".anatomy-svg");
    if (svgEl) {
      updateAnatomySvg(svgEl, heatmapData ? heatmapData.muscles : {}, { selectedMuscle: inspectedMuscleId });
    }
  }

  // 3. Update status note, inspect card, and legend note
  const statusNoteEl = document.getElementById("heatmap-status-note");
  if (statusNoteEl) {
    statusNoteEl.innerHTML = renderWorkoutStatusNote(sessionsOnActiveDate, heatmapData, activeDate);
  }

  const inspectCardWrap = document.getElementById("inspect-card-wrap");
  if (inspectCardWrap) {
    inspectCardWrap.innerHTML = renderInspectCard(inspectedMuscleId, heatmapData);
  }

  const legendNote = document.getElementById("heatmap-legend-note");
  if (legendNote) {
    legendNote.textContent = `Thresholds represent ${newMode === "hard" ? "hard stimulus sets (RPE≥8 / RIR≤2)" : "logged set volume"} for ${dateLabel(activeDate)} only, not scientific training quality.`;
  }
}

function workoutView() {
  // 1. Daily Heatmap calculation for activeDate
  const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
  const list = [...sessionsOnActiveDate].sort((a, b) => (b.time || "").localeCompare(a.time || ""));
  const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
  const isTrainedDay = heatmapData !== null;
  const muscleMap = isTrainedDay ? heatmapData.muscles : {};

  const svgHtml = heatmapAnatomyView === "posterior"
    ? renderPosteriorSvg(muscleMap, { selectedMuscle: inspectedMuscleId })
    : renderAnteriorSvg(muscleMap, { selectedMuscle: inspectedMuscleId });

  const inspectCardHtml = renderInspectCard(inspectedMuscleId, heatmapData);

  const statusNoteHtml = renderWorkoutStatusNote(sessionsOnActiveDate, heatmapData, activeDate);

  const is3DSupported = isWebGLAvailable();
  const is3DActive = is3DSupported && anatomyDisplayMode === "3d";

  const filterSelectorHtml = `
    <div class="anatomy-mode-tabs" role="tablist" aria-label="Stimulus filter">
      <button type="button" class="${heatmapFilterMode === 'all' ? 'active' : ''}" data-heatmap-filter="all">All Sets</button>
      <button type="button" class="${heatmapFilterMode === 'hard' ? 'active' : ''}" data-heatmap-filter="hard">Hard (RPE≥8)</button>
    </div>
  `;

  const anatomySelectorHtml = `
    <div class="anatomy-mode-tabs" role="tablist" aria-label="Anatomy viewer format">
      <button type="button" class="${is3DActive ? 'active' : ''}" data-anatomy-display="3d">3D</button>
      <button type="button" class="${!is3DActive ? 'active' : ''}" data-anatomy-display="2d">2D</button>
    </div>
  `;

  let viewerHtml = "";
  if (is3DActive) {
    viewerHtml = `
      <div id="anatomy-3d-mount"></div>
    `;
  } else {
    viewerHtml = `
      <div class="heatmap-view-toggle">
        <button type="button" class="${heatmapAnatomyView === 'anterior' ? 'active' : ''}" data-heatmap-view="anterior">Front View</button>
        <button type="button" class="${heatmapAnatomyView === 'posterior' ? 'active' : ''}" data-heatmap-view="posterior">Back View</button>
      </div>
      <div class="heatmap-svg-wrap">
        ${svgHtml}
      </div>
    `;
  }

  const heatmapHtml = `
    <section class="heatmap-container" aria-label="Daily Muscle Heatmap">
      <div style="width:100%; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
        <div style="display:flex; align-items:center; gap:8px;">
          <button type="button" class="button ghost small-button" data-date="-1" aria-label="Previous day">‹</button>
          <div>
            <p class="eyebrow" style="margin:0;">DAILY HEATMAP</p>
            <h3 id="heatmap-date-title" style="margin:0; font-size:15px;">${dateLabel(activeDate)}</h3>
          </div>
          <button type="button" class="button ghost small-button" data-date="1" aria-label="Next day">›</button>
          <span id="heatmap-today-wrap">${activeDate !== localDate() ? `<button type="button" class="text-button" id="btn-heatmap-today" style="font-size:11px; margin-left:4px;">Today</button>` : ""}</span>
        </div>
        <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
          ${filterSelectorHtml}
          ${anatomySelectorHtml}
        </div>
      </div>

      <div id="heatmap-status-note">${statusNoteHtml}</div>

      ${viewerHtml}

      <div id="inspect-card-wrap">
        ${inspectCardHtml}
      </div>

      <div class="heatmap-legend" aria-label="Heatmap intensity legend">
        <div class="legend-item"><span class="legend-color" style="background:#A7A9A5;"></span> 0 sets (No training)</div>
        <div class="legend-item"><span class="legend-color" style="background:#E8C84A;"></span> 1–5 (Minimal)</div>
        <div class="legend-item"><span class="legend-color" style="background:#E98A32;"></span> 6–11 (Moderate)</div>
        <div class="legend-item"><span class="legend-color" style="background:#D83B43;"></span> 12–19 (Good)</div>
        <div class="legend-item"><span class="legend-color" style="background:#51406F;"></span> 20+ (Elite)</div>
      </div>
      <p class="form-help" id="heatmap-legend-note" style="font-size:10px; margin-top:8px; text-align:center; color:var(--muted);">
        Thresholds represent ${heatmapFilterMode === "hard" ? "hard stimulus sets (RPE≥8 / RIR≤2)" : "logged set volume"} for ${dateLabel(activeDate)} only, not scientific training quality.
      </p>
    </section>
  `;

  // 2. Estimated Recovery Tracker calculation
  const recoveryCardsHtml = renderWorkoutRecoveryCardsHtml();

  const recoveryHtml = `
    <section class="section-head" style="margin-top:20px;">
      <div>
        <p class="eyebrow">RECOVERY</p>
        <h2>Estimated recovery tracker</h2>
      </div>
      <div>
        <button type="button" class="button ghost small-button" data-action="manage-recovery-durations" aria-label="Configure recovery durations">Configure windows</button>
      </div>
    </section>

    <div class="boundary-note" style="margin-bottom:12px;">
      Mathematical elapsed-time estimates based on your logged sessions and configured recovery windows. This is purely descriptive accounting; it does not measure biological recovery or provide workout coaching.
    </div>

    <div class="recovery-container" id="recovery-cards-wrap">
      ${recoveryCardsHtml}
    </div>
  `;

  return `<main class="screen">
    ${heatmapHtml}

    <section class="section-head" style="margin-top:20px;">
      <div>
        <p class="eyebrow" id="sessions-date-eyebrow">SESSIONS FOR ${dateLabel(activeDate).toUpperCase()}</p>
        <h2>Workout &amp; cardio log</h2>
      </div>
      <div style="display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; align-items:center;">
        <div style="display:flex; align-items:center; gap:4px; margin-right:4px;">
          <button type="button" class="button ghost small-button" data-date="-1" aria-label="Previous day">‹</button>
          <span id="sessions-date-indicator" style="font-size:12px; font-weight:600; min-width:80px; text-align:center;">${dateLabel(activeDate)}</span>
          <button type="button" class="button ghost small-button" data-date="1" aria-label="Next day">›</button>
          <span id="session-today-wrap">${activeDate !== localDate() ? `<button type="button" class="text-button" id="btn-session-today" data-action="go-today" style="font-size:11px; margin-left:2px;">Today</button>` : ""}</span>
        </div>
        <button type="button" class="button ghost small-button" id="toggle-cardio-insight" aria-label="Request cardio insight">Cardio insight</button>
        <button type="button" class="button ghost small-button" data-action="manage-custom-exercises" aria-label="Manage custom exercises">Custom exercises</button>
        <button type="button" class="add-button" data-action="workout">+ Add</button>
      </div>
    </section>

    <div id="cardio-insight-panel" class="hidden boundary-note" style="background:#f4f6ef; border-color:#657b5c;">
      <strong>Approximate Cardio Accounting (Requested by User):</strong>
      <p style="margin:4px 0 0; font-size:11px;">
        Cardio logs are purely descriptive records of your physical work. Energy expenditure figures, when referenced, are mathematical approximations based on duration and body weight, and are <em>never</em> automatically added back to your food budget or subtracted from daily intake.
      </p>
    </div>

    <div id="workout-sessions-wrap">
      ${renderWorkoutSessionsList(sessionsOnActiveDate, activeDate)}
    </div>

    ${recoveryHtml}
  </main>`;
}

function createDefaultWorkoutSession() {
  return {
    id: uid(),
    date: activeDate,
    time: "",
    title: "",
    type: "Gym",
    minutes: "",
    distance: "",
    note: "",
    isLegacy: false,
    createdAt: null,
    exercises: []
  };
}

export function openWorkoutEditor(id = null) {
  if (id) {
    const existing = data.workouts.find((w) => w.id === id);
    if (existing) {
      editingWorkoutSession = JSON.parse(JSON.stringify(existing));
    } else {
      editingWorkoutSession = createDefaultWorkoutSession();
    }
  } else {
    editingWorkoutSession = createDefaultWorkoutSession();
  }
  activeView = "workout_editor";
  layout();
}
if (typeof window !== "undefined") {
  window._openWorkoutEditor = openWorkoutEditor;
}

function workoutEditorView() {
  if (!editingWorkoutSession) {
    editingWorkoutSession = createDefaultWorkoutSession();
  }

  const session = editingWorkoutSession;
  const isEditing = Boolean(data.workouts.some((w) => w.id === session.id));

  return `<main class="screen workout-editor">
    <header class="simple-head">
      <button type="button" class="back" data-nav="workouts">←</button>
      <div>
        <p class="eyebrow">${isEditing ? "EDIT SESSION" : "NEW SESSION"}</p>
        <h1>${isEditing ? "Update training record" : "Record your training"}</h1>
      </div>
    </header>

    <div class="boundary-note">
      Record what you train. This screen stores sets, repetitions, and muscle involvement; it never prescribes exercises, workouts, or target weights.
    </div>

    ${session.isLegacy
      ? `<div class="boundary-note" style="background:#fbf8f2; border-color:#dcd3c3; color:#726859; margin-bottom:14px;">
            <strong>Legacy workout — detailed muscle data unavailable.</strong>
            <p style="margin:4px 0 0; font-size:11px;">You can update session fields above or add exercises below to upgrade this historical record.</p>
          </div>`
      : ""
    }

    <!-- REST TIMER WITH SOUND & HAPTIC ALERTS -->
    <div class="rest-timer-bar">
      <div style="display:flex; align-items:center; gap:8px;">
        <span style="font-size:20px;">⏱</span>
        <div>
          <span style="font-size:10px; font-weight:700; text-transform:uppercase; color:var(--muted); display:block;">REST TIMER (SOUND &amp; HAPTICS)</span>
          <strong id="rest-timer-display" style="font-size:16px; font-family:var(--font-mono);">${formatTimerSec(restTimerSeconds)}</strong>
        </div>
      </div>
      <div style="display:flex; gap:4px; align-items:center; flex-wrap:wrap;">
        <button type="button" class="button ghost small-button" data-timer-add="30">+30s</button>
        <button type="button" class="button ghost small-button" data-timer-add="60">+60s</button>
        <button type="button" class="button ghost small-button" data-timer-add="90">+90s</button>
        <button type="button" class="button ghost small-button" data-timer-add="120">+2m</button>
        <button type="button" class="button ghost small-button" data-timer-reset>Reset</button>
      </div>
    </div>

    <form id="workout-editor-form" class="form-card">
      <div class="two">
        <label>Workout Date *
          <input required id="we-date" name="date" type="date" max="${localDate()}" value="${session.date || activeDate}" />
        </label>
        <label>Actual Time (optional)
          <input id="we-time" name="time" type="time" value="${session.time || ""}" />
        </label>
      </div>

      <div class="two">
        <label>Session Title *
          <input required id="we-title" name="title" maxlength="80" placeholder="e.g. Chest & Triceps Push" value="${esc(session.title || "")}" />
        </label>
        <label>Type
          <select id="we-type" name="type">
            <option value="Gym" ${session.type === "Gym" ? "selected" : ""}>Gym</option>
            <option value="Cardio" ${session.type === "Cardio" ? "selected" : ""}>Cardio</option>
            <option value="Other" ${session.type === "Other" ? "selected" : ""}>Other</option>
          </select>
        </label>
      </div>

      <div class="two">
        <label>Duration (minutes, optional)
          <input id="we-minutes" name="minutes" type="number" min="0" max="1440" placeholder="e.g. 60" value="${session.minutes !== undefined ? session.minutes : ""}" />
        </label>
        <label>Distance (km, optional)
          <input id="we-distance" name="distance" type="number" min="0" max="200" step="0.1" placeholder="e.g. 5.0" value="${session.distance !== undefined ? session.distance : ""}" />
        </label>
      </div>

      <label>Notes (optional)
        <input id="we-note" name="note" maxlength="160" placeholder="Personal notes, cues or conditions" value="${esc(session.note || "")}" />
      </label>

      <!-- EXERCISES & SETS LIST -->
      <section style="margin-top:16px;">
        <div class="section-head" style="margin-bottom:12px;">
          <div>
            <p class="eyebrow">EXERCISES &amp; SETS</p>
            <h2 style="font-size:16px;">Recorded movements</h2>
          </div>
          <button type="button" class="button ghost small-button" id="btn-open-exercise-picker">+ Add Exercise</button>
        </div>

        ${session.exercises && session.exercises.length
      ? `<div id="workout-exercises-container">
                ${session.exercises
        .map((ex, exIdx) => {
          const primaryNames = (ex.muscleMapping?.primary || [])
            .map((m) => CANONICAL_CATALOG.find((c) => c.id === m)?.name || m);
          const secondaryNames = (ex.muscleMapping?.secondary || [])
            .map((m) => CANONICAL_CATALOG.find((c) => c.id === m)?.name || m);

          return `<div class="exercise-block" data-exercise-index="${exIdx}">
                      <div class="exercise-block-header">
                        <div>
                          <p class="exercise-block-cat">${esc(ex.category || "Exercise")}${ex.isCustom ? " · Custom" : ""}</p>
                          <h3 class="exercise-block-title">${esc(ex.name)}</h3>
                        </div>
                        <button type="button" class="btn-del-set" data-remove-exercise="${exIdx}" aria-label="Remove ${esc(ex.name)}">×</button>
                      </div>

                      <div class="muscle-chips">
                        <span style="font-size:10px; color:var(--muted); margin-right:2px;">Primary:</span>
                        ${primaryNames.length
              ? primaryNames.map((p) => `<span class="chip-primary">${esc(p)}</span>`).join("")
              : `<span style="font-size:10px; color:var(--red);">None (incomplete)</span>`
            }
                        ${secondaryNames.length
              ? `<span style="font-size:10px; color:var(--muted); margin-left:4px; margin-right:2px;">Secondary:</span>
                               ${secondaryNames.map((s) => `<span class="chip-secondary">${esc(s)}</span>`).join("")}`
              : ""
            }
                        <button type="button" class="chip-edit-link" data-edit-exercise-muscles="${exIdx}">Edit muscles</button>
                      </div>

                      <table class="set-table">
                        <thead>
                          <tr>
                            <th class="col-num">#</th>
                            <th>Reps *</th>
                            <th>Weight (kg)</th>
                            <th>Effort</th>
                            <th class="col-del"></th>
                          </tr>
                        </thead>
                        <tbody>
                          ${(ex.sets || [])
              .map((s, sIdx) => `
                              <tr>
                                <td class="col-num">${sIdx + 1}</td>
                                <td>
                                  <input type="number" min="1" step="1" placeholder="reps" data-set-field="reps" data-ex-idx="${exIdx}" data-set-idx="${sIdx}" value="${s.reps !== undefined ? s.reps : ""}" required />
                                </td>
                                <td>
                                  <input type="number" min="0" step="0.5" placeholder="bodyweight" data-set-field="weight" data-ex-idx="${exIdx}" data-set-idx="${sIdx}" value="${s.weight !== undefined ? s.weight : ""}" />
                                </td>
                                <td>
                                  <input type="text" placeholder="e.g. RPE 8" data-set-field="effort" data-ex-idx="${exIdx}" data-set-idx="${sIdx}" value="${esc(s.effort || "")}" />
                                </td>
                                <td class="col-del">
                                  <button type="button" class="btn-del-set" data-remove-set="${exIdx},${sIdx}" aria-label="Delete set ${sIdx + 1}">×</button>
                                </td>
                              </tr>
                            `)
              .join("")}
                        </tbody>
                      </table>
                      <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap; margin-top:8px;">
                        <button type="button" class="btn-add-set" data-add-set="${exIdx}">+ Add Set</button>
                        <button type="button" class="button ghost small-button" data-suggest-progression="${exIdx}" title="Auto-calculate next target based on past performance">⚡ Suggest Target</button>
                        <button type="button" class="button ghost small-button" data-show-plates="${exIdx}" title="Show barbell plate sleeve loading breakdown">⚖ Plates</button>
                        <button type="button" class="button ghost small-button" data-add-warmup="${exIdx}" title="Auto-insert progressive warmup sets">🔥 Warmup</button>
                      </div>
                    </div>`;
        })
        .join("")}
              </div>`
      : `<div class="empty" style="padding:22px; margin-bottom:14px; background:var(--card); border:1px dashed var(--line); border-radius:12px;">
                <p class="form-help" style="margin:0;">No exercises added yet. Tap <strong>+ Add Exercise</strong> above to record sets and muscles, or save now as a general/cardio record.</p>
              </div>`
    }
      </section>

      <div style="display:flex; gap:10px; margin-top:20px;">
        <button type="submit" class="button primary" style="flex:1;">${isEditing ? "Update Workout Record" : "Save Workout Session"}</button>
        <button type="button" class="button ghost" data-nav="workouts">Cancel</button>
      </div>
    </form>
  </main>`;
}

// ---------------- DATA & SETTINGS VIEW ----------------
function emergencyRecoveryCardHtml() {
  const st = getStorageStatus();
  const snapshots = getRecoverySnapshots();
  const latest = snapshots[0] || null;
  const healthLabel = st.isCorrupted
    ? `<span style="color:var(--red); font-weight:700;">Corrupted / Recovery Mode</span>`
    : st.isUnsupportedFuture
    ? `<span style="color:var(--red); font-weight:700;">Unsupported Schema (v${esc(String(st.futureVersion))})</span>`
    : st.isStorageUnavailable
    ? `<span style="color:var(--red); font-weight:700;">Unavailable / Access Denied</span>`
    : `<span style="color:#365e14; font-weight:700;">Healthy (Schema v${CURRENT_SCHEMA_VERSION})</span>`;

  const snapshotInfo = latest
    ? `Latest snapshot: <strong>${esc(new Date(latest.timestamp).toLocaleString())}</strong> (reason: <code>${esc(latest.reason)}</code>, schema v${esc(String(latest.version))}) — ${snapshots.length} stored`
    : "No emergency snapshot stored yet. Snapshots are created automatically before schema upgrades or replacements.";

  const hasRaw = Boolean(st.isCorrupted || st.isUnsupportedFuture || getQuarantinedData());

  return `<section class="data-card" id="card-emergency-recovery">
      <h2>Emergency Recovery & Snapshots</h2>
      <p>Storage Health: ${healthLabel}</p>
      <p class="form-help" style="margin-bottom:10px;">${snapshotInfo}</p>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        <button type="button" class="button ghost" id="btn-create-snapshot" ${st.isCorrupted || st.isUnsupportedFuture ? "disabled" : ""}>Create Emergency Snapshot</button>
        ${latest ? `<button type="button" class="button ghost" id="btn-restore-snapshot">Restore Latest Snapshot</button>` : ""}
        ${hasRaw ? `<button type="button" class="button primary" id="btn-export-corrupt-raw">Export Preserved Raw Data</button>` : ""}
      </div>
    </section>`;
}

function dataView() {
  return `<main class="screen">
    <header class="simple-head">
      <button type="button" class="back" data-nav="today">←</button>
      <div>
        <p class="eyebrow">YOUR DATA</p>
        <h1>Private & portable</h1>
      </div>
    </header>

    <section class="data-card">
      <h2>Export Backups</h2>
      <p>Download your complete data as JSON, or export specific logs as standard CSV spreadsheets. Your data remains strictly on this device unless you export it.</p>
      <small class="form-help" style="margin-bottom:8px; display:block;">Note: Standard JSON backups store complete structured logs and profile data. Meal photos remain stored in your local browser database unless you choose Full Backup.</small>
      <div class="two mt-2">
        <button type="button" class="button primary" data-export="json">Export JSON Backup (v${CURRENT_SCHEMA_VERSION})</button>
        <button type="button" class="button ghost" data-export="full-json" id="btn-export-full">Download Full Backup (Data + Photos)</button>
      </div>
      <div class="two mt-2">
        <button type="button" class="button ghost" data-export="foods">Export Food Logs (CSV)</button>
        <button type="button" class="button ghost" data-export="workouts">Export Training Logs (CSV)</button>
      </div>
      <button type="button" class="button ghost mt-2" data-export="measurements">Export Measurements (CSV)</button>
    </section>

    <section class="data-card">
      <h2>Import Backup</h2>
      <p>Restore or merge records from a LEAN MODE JSON backup file (standard or full with photos).</p>
      <label class="photo-picker">
        <input id="import-file" type="file" accept="application/json" />
        <span id="import-file-name">Select JSON backup file</span>
      </label>
      <div class="two mt-2">
        <button type="button" class="button primary" id="btn-merge-import">Merge into Data</button>
        <button type="button" class="button danger-button" id="btn-replace-import">Replace All Data</button>
      </div>
      <small class="form-help">"Merge" combines records without duplicate entries. "Replace" completely overwrites local data.</small>
    </section>

    <section class="data-card" id="card-storage-health">
      <h2>Local Storage Health</h2>
      <p style="margin-bottom:6px;">Persistence: <strong>${storagePersistenceState.supported ? (storagePersistenceState.persisted ? "Protected (Persistent Storage granted)" : "Best-effort browser storage") : "Unavailable"}</strong></p>
      ${storageQuotaState.supported ? `<p style="margin:0; font-size:13px; color:${storageQuotaState.isWarning ? "#b45309" : "var(--muted)"};">Estimated Quota Usage: ${(storageQuotaState.usage / (1024 * 1024)).toFixed(2)} MB / ${(storageQuotaState.quota / (1024 * 1024)).toFixed(0)} MB (${storageQuotaState.percent}%)</p>` : ""}
    </section>

    <section class="data-card" id="card-photo-diagnostics">
      <h2>Meal Photo Diagnostics</h2>
      <p>Inspect local IndexedDB attachment integrity (non-destructive).</p>
      <button type="button" class="button ghost" id="btn-check-attachments">Run Photo Diagnostics</button>
      <div id="photo-diagnostics-results" class="mt-2 text-sm text-dim hidden"></div>
    </section>

    ${emergencyRecoveryCardHtml()}

    <section class="data-card">
      <h2>Import from Other Apps (Hevy, Strong, FitNotes)</h2>
      <p>Import your workout logs from Hevy, Strong, FitNotes, or standard CSV exports. Workouts and exercises are seamlessly merged into your local training history.</p>
      <label class="photo-picker">
        <input id="import-csv-file" type="file" accept=".csv,text/csv,text/plain" />
        <span id="import-csv-file-name">Select workout CSV export</span>
      </label>
      <div style="margin-top:10px;">
        <button type="button" class="button primary" id="btn-import-csv">Import Workout CSV</button>
      </div>
      <small class="form-help">Supports CSV formats from Hevy, Strong App, and FitNotes (automatic lbs-to-kg conversion and canonical muscle mapping).</small>
    </section>

    <section class="data-card danger">
      <h2>Reset Local Data</h2>
      <p>Permanently removes the locally stored profile and logs. Export a JSON backup first if you may need them later.</p>
      <button type="button" class="button danger-button" data-reset>Reset This Device</button>
    </section>
  </main>`;
}

function exercisePickerModalHtml() {
  const customExercises = data.customExercises || [];
  const allExercises = [
    ...customExercises.map((c) => ({ ...c, isCustom: true })),
    ...BUILT_IN_EXERCISES.map((b) => ({ ...b, isCustom: false }))
  ];

  const categories = ["All", "Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Custom"];

  const filtered = allExercises.filter((ex) => {
    if (activePickerCategory === "Custom" && !ex.isCustom) return false;
    if (activePickerCategory !== "All" && activePickerCategory !== "Custom" && ex.category !== activePickerCategory) return false;
    if (pickerSearchQuery) {
      const q = pickerSearchQuery.toLowerCase();
      const matchName = ex.name.toLowerCase().includes(q);
      const matchCat = (ex.category || "").toLowerCase().includes(q);
      const matchMuscles = [...(ex.defaultPrimary || []), ...(ex.defaultSecondary || [])].some((m) => m.toLowerCase().includes(q));
      if (!matchName && !matchCat && !matchMuscles) return false;
    }
    return true;
  });

  return `<div class="modal-backdrop" id="modal-exercise-picker" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="picker-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">EXERCISE CATALOG</p>
      <h2 id="picker-title" style="margin-bottom:10px;">Select movement</h2>

      <input id="picker-search-input" type="search" placeholder="Search exercises, categories, or muscles..." value="${esc(pickerSearchQuery)}" style="margin-bottom:8px;" />

      <div class="filter-pills">
        ${categories
      .map((cat) => `<button type="button" class="filter-pill ${activePickerCategory === cat ? "is-active" : ""}" data-picker-cat="${cat}">${cat}</button>`)
      .join("")}
      </div>

      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <small class="form-help">${filtered.length} exercise${filtered.length === 1 ? "" : "s"} found</small>
        <button type="button" class="text-button" id="btn-create-custom-ex" style="font-size:11px; font-weight:600;">+ New Custom Exercise</button>
      </div>

      <div class="exercise-picker-list">
        ${filtered.length
      ? filtered
        .map((ex) => {
          const prims = (ex.defaultPrimary || [])
            .map((m) => CANONICAL_CATALOG.find((c) => c.id === m)?.name || m)
            .join(", ");
          return `<button type="button" class="picker-item" data-pick-exercise-id="${esc(ex.id)}" data-is-custom="${ex.isCustom ? "true" : "false"}">
                    <div>
                      <div style="font-weight:700; font-size:14px;">${esc(ex.name)}${ex.isCustom ? ` <span style="font-size:10px; color:#3b6b32; font-weight:600;">(Custom)</span>` : ""}</div>
                      <div style="font-size:11px; color:var(--muted);">${esc(ex.category || "General")}${prims ? ` · Primary: ${esc(prims)}` : ""}</div>
                    </div>
                    <span style="font-size:18px; color:var(--muted); font-weight:700;">+</span>
                  </button>`;
        })
        .join("")
      : `<div class="empty" style="padding:16px;"><p class="form-help">No matching exercises found.</p></div>`
    }
      </div>
    </section>
  </div>`;
}

function muscleMappingModalHtml(exIdx) {
  if (!editingWorkoutSession || !editingWorkoutSession.exercises || !editingWorkoutSession.exercises[exIdx]) {
    return "";
  }
  const ex = editingWorkoutSession.exercises[exIdx];
  const currentPrimary = new Set(ex.muscleMapping?.primary || []);
  const currentSecondary = new Set(ex.muscleMapping?.secondary || []);

  return `<div class="modal-backdrop" id="modal-muscle-mapping" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="muscle-map-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">MUSCLE ATTRIBUTION</p>
      <h2 id="muscle-map-title" style="margin-bottom:4px;">${esc(ex.name)}</h2>
      <p class="form-help" style="margin-bottom:12px; font-size:11px;">
        Primary muscles receive full set attribution in the heatmap. Secondary muscles reflect involvement only and receive 0 set credit.
      </p>

      <div class="muscle-grid">
        ${CANONICAL_CATALOG.map((m) => {
    let currentRole = "none";
    if (currentPrimary.has(m.id)) currentRole = "primary";
    else if (currentSecondary.has(m.id)) currentRole = "secondary";

    return `<div class="muscle-select-item">
            <span style="font-weight:600;">${esc(m.name)}</span>
            <select data-muscle-role-select="${m.id}" data-ex-idx="${exIdx}">
              <option value="none" ${currentRole === "none" ? "selected" : ""}>None</option>
              <option value="primary" ${currentRole === "primary" ? "selected" : ""}>Primary (Sets)</option>
              <option value="secondary" ${currentRole === "secondary" ? "selected" : ""}>Secondary (Involved)</option>
            </select>
          </div>`;
  }).join("")}
      </div>

      <div style="display:flex; gap:10px; margin-top:14px;">
        <button type="button" class="button primary" id="btn-save-muscle-mapping" data-ex-idx="${exIdx}" style="flex:1;">Save Attribution</button>
        <button type="button" class="button ghost" data-close-modal>Cancel</button>
      </div>
    </section>
  </div>`;
}

function customExercisesManagerModalHtml() {
  const customExercises = data.customExercises || [];
  return `<div class="modal-backdrop" id="modal-custom-exercises" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="ce-mgr-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">CUSTOM LIBRARY</p>
      <h2 id="ce-mgr-title" style="margin-bottom:4px;">Custom Exercises</h2>
      <p class="form-help" style="margin-bottom:12px; font-size:11px;">
        Create your own movements with custom primary and secondary muscle attributions.
      </p>

      <div style="margin-bottom:12px;">
        <button type="button" class="button primary small-button" id="btn-show-add-custom-form">+ Create New Exercise</button>
      </div>

      <div class="exercise-picker-list" style="max-height:260px;">
        ${customExercises.length
      ? customExercises.map((ce) => {
        const prims = (ce.defaultPrimary || [])
          .map((m) => CANONICAL_CATALOG.find((c) => c.id === m)?.name || m)
          .join(", ");
        return `<div class="picker-item" style="cursor:default;">
                  <div>
                    <div style="font-weight:700; font-size:14px;">${esc(ce.name)}</div>
                    <div style="font-size:11px; color:var(--muted);">${esc(ce.category || "Custom")}${prims ? ` · Primary: ${esc(prims)}` : ""}</div>
                  </div>
                  <div style="display:flex; gap:6px;">
                    <button type="button" class="button ghost small-button" data-edit-ce-id="${esc(ce.id)}">Edit</button>
                    <button type="button" class="btn-del-set" data-delete-ce-id="${esc(ce.id)}" aria-label="Delete ${esc(ce.name)}">×</button>
                  </div>
                </div>`;
      }).join("")
      : `<div class="empty" style="padding:16px;"><p class="form-help">No custom exercises created yet.</p></div>`
    }
      </div>
    </section>
  </div>`;
}

function customExerciseFormModalHtml(ceId = null) {
  const existing = ceId ? (data.customExercises || []).find((c) => c.id === ceId) : null;
  const isEditing = Boolean(existing);
  const currentPrimary = new Set(existing?.defaultPrimary || []);
  const currentSecondary = new Set(existing?.defaultSecondary || []);

  const categories = ["Chest", "Back", "Shoulders", "Arms", "Legs", "Core", "Other"];

  return `<div class="modal-backdrop" id="modal-custom-ex-form" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="ce-form-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">${isEditing ? "EDIT EXERCISE" : "NEW EXERCISE"}</p>
      <h2 id="ce-form-title" style="margin-bottom:12px;">${isEditing ? "Update custom movement" : "Create custom movement"}</h2>

      <form id="custom-exercise-form" data-ce-id="${esc(existing?.id || "")}">
        <label>Exercise Name *
          <input required name="name" maxlength="80" placeholder="e.g. Incline Cable Fly" value="${esc(existing?.name || "")}" />
        </label>
        <label>Category
          <select name="category">
            ${categories.map((c) => `<option value="${c}" ${existing?.category === c ? "selected" : ""}>${c}</option>`).join("")}
          </select>
        </label>

        <p class="eyebrow" style="margin-top:10px;">Muscle Attribution</p>
        <p class="form-help" style="font-size:11px; margin-bottom:8px;">Select role for each muscle involved in this movement:</p>

        <div class="muscle-grid">
          ${CANONICAL_CATALOG.map((m) => {
    let role = "none";
    if (currentPrimary.has(m.id)) role = "primary";
    else if (currentSecondary.has(m.id)) role = "secondary";

    return `<div class="muscle-select-item">
              <span style="font-weight:600;">${esc(m.name)}</span>
              <select name="muscle_${m.id}">
                <option value="none" ${role === "none" ? "selected" : ""}>None</option>
                <option value="primary" ${role === "primary" ? "selected" : ""}>Primary (Sets)</option>
                <option value="secondary" ${role === "secondary" ? "selected" : ""}>Secondary (Involved)</option>
              </select>
            </div>`;
  }).join("")}
        </div>

        <div style="display:flex; gap:10px; margin-top:14px;">
          <button type="submit" class="button primary" style="flex:1;">${isEditing ? "Update Exercise" : "Save Custom Exercise"}</button>
          <button type="button" class="button ghost" data-close-modal>Cancel</button>
        </div>
      </form>
    </section>
  </div>`;
}

function recoveryConfigModalHtml() {
  const currentHours = validateRecoveryHours(data.recoveryHours || {});
  return `<div class="modal-backdrop" id="modal-recovery-config" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="rc-title" style="max-height:85vh; overflow-y:auto;">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">RECOVERY SETTINGS</p>
      <h2 id="rc-title" style="margin-bottom:4px;">Recovery Windows</h2>
      <p class="form-help" style="margin-bottom:12px; font-size:11px;">
        Configure estimated recovery duration (1–336 hours) for each canonical muscle. Defaults reflect approved Gate B durations.
      </p>

      <form id="recovery-config-form">
        <div class="recovery-duration-grid">
          ${CANONICAL_CATALOG.map((m) => `
            <div class="recovery-duration-row">
              <label for="dur_${m.id}" style="font-size:12px; font-weight:600; margin:0;">${esc(m.name)}</label>
              <div style="display:flex; align-items:center; gap:4px;">
                <input
                  type="number"
                  id="dur_${m.id}"
                  name="dur_${m.id}"
                  value="${currentHours[m.id]}"
                  min="1"
                  max="336"
                  step="1"
                  style="width:65px; padding:4px 6px; font-size:12px; text-align:right;"
                  required
                />
                <span style="font-size:11px; color:var(--muted);">hrs</span>
              </div>
            </div>
          `).join("")}
        </div>

        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:16px; gap:8px; flex-wrap:wrap;">
          <button type="button" class="button ghost small-button" data-action="reset-recovery-defaults">Reset to Defaults</button>
          <div style="display:flex; gap:8px;">
            <button type="button" class="button ghost" data-close-modal>Cancel</button>
            <button type="submit" class="button">Save Durations</button>
          </div>
        </div>
      </form>
    </section>
  </div>`;
}

function plateCalculatorModalHtml(exIdx) {
  const currentEx = (editingWorkoutSession?.exercises || [])[exIdx];
  const exName = currentEx ? currentEx.name : "Barbell Exercise";
  const calc = calculatePlates(plateCalcTargetWeight, 20);

  const platesHtml = calc.platesPerSide.length > 0
    ? calc.platesPerSide.map((p) => {
      return `<span class="plate-disc" style="background:${p.bg}; color:${p.text}; border: 1px solid ${p.border};">${p.count}× ${p.label}</span>`;
    }).join(" ")
    : `<span style="font-size:12px; color:var(--muted); font-style:italic;">Empty Barbell (No plates needed)</span>`;

  const perSideWeight = calc.platesPerSide.reduce((s, p) => s + p.weightKg * p.count, 0);

  return `
    <div class="modal-backdrop" style="z-index:100;">
      <section class="modal" role="dialog" aria-modal="true" aria-labelledby="plate-calc-title">
        <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
        <p class="eyebrow">BARBELL RACK & SLEEVE SOLVER</p>
        <h2 id="plate-calc-title">${esc(exName)}: Plate Calculator</h2>

        <div style="background:var(--paper); border:1px solid var(--line); border-radius:12px; padding:14px; margin:12px 0; text-align:center;">
          <span style="font-size:11px; text-transform:uppercase; color:var(--muted); font-weight:700;">TARGET TOTAL WEIGHT</span>
          <div style="display:flex; justify-content:center; align-items:center; gap:12px; margin:8px 0;">
            <button type="button" class="button ghost" data-calc-plates-adjust="-5" style="font-size:16px; font-weight:700; width:40px; height:40px; border-radius:50%;">-5</button>
            <button type="button" class="button ghost" data-calc-plates-adjust="-2.5" style="font-size:13px; font-weight:700; width:36px; height:36px; border-radius:50%;">-2.5</button>
            <span style="font-size:32px; font-weight:800; font-family:var(--font-mono); min-width:110px;">${plateCalcTargetWeight} <small style="font-size:14px; font-weight:400;">kg</small></span>
            <button type="button" class="button ghost" data-calc-plates-adjust="2.5" style="font-size:13px; font-weight:700; width:36px; height:36px; border-radius:50%;">+2.5</button>
            <button type="button" class="button ghost" data-calc-plates-adjust="5" style="font-size:16px; font-weight:700; width:40px; height:40px; border-radius:50%;">+5</button>
          </div>
          <small style="color:var(--muted); font-size:11px;">Standard Olympic 20kg barbell sleeve loading</small>
        </div>

        <div style="margin:14px 0;">
          <label style="font-size:11px; font-weight:700; color:var(--muted); text-transform:uppercase; display:block; margin-bottom:6px;">EACH SLEEVE (ONE SIDE):</label>
          <div class="plate-sleeve">
            ${platesHtml}
          </div>
          <div style="display:flex; justify-content:space-between; align-items:center; margin-top:6px; font-size:11px; color:var(--muted);">
            <span>Achieved: <strong>${calc.achievedKg} kg</strong></span>
            <span>Per sleeve: <strong>${perSideWeight} kg</strong></span>
            ${!calc.exact ? `<span style="color:#b8392f;">Remainder: ${calc.remainderKg} kg</span>` : `<span style="color:#3b6b32; font-weight:600;">✓ Exact plate match</span>`}
          </div>
        </div>

        <div style="display:flex; gap:8px; margin-top:16px; flex-wrap:wrap;">
          <button type="button" class="button primary" data-apply-plate-weight="${exIdx}" style="flex:1;">Apply to First Set</button>
          <button type="button" class="button ghost" data-add-plates-warmup="${exIdx}" style="flex:1;">🔥 Insert Warmup Sets</button>
        </div>
      </section>
    </div>
  `;
}

function customFoodsListItemsHtml(query = "") {
  const q = String(query || "").trim().toLowerCase();
  const list = (data.customFoods || []).filter((cf) => !q || String(cf.name || "").toLowerCase().includes(q));
  if (!list.length) {
    return `<div class="empty" style="padding:16px;"><p class="form-help">${q ? "No custom foods match your search." : "No custom foods saved yet."}</p></div>`;
  }
  return list.map((cf) => `
    <div class="picker-item" style="cursor:default;">
      <div>
        <div style="font-weight:700; font-size:14px;">${esc(cf.name)}</div>
        <div style="font-size:11px; color:var(--muted);">
          ${number(cf.calories)} kcal · P ${number(cf.protein || 0)}g · C ${number(cf.carbs || 0)}g · F ${number(cf.fat || 0)}g${cf.unit ? ` · per ${number(cf.baseAmount || 1)} ${esc(cf.unit)}` : ""}
        </div>
      </div>
      <div style="display:flex; gap:6px;">
        <button type="button" class="button ghost small-button" data-edit-cf-id="${esc(cf.id)}">Edit</button>
        <button type="button" class="btn-del-set" data-delete-cf-id="${esc(cf.id)}" aria-label="Delete ${esc(cf.name)}">×</button>
      </div>
    </div>
  `).join("");
}

function customFoodsManagerModalHtml() {
  return `<div class="modal-backdrop" id="modal-custom-foods" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="cf-mgr-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">CUSTOM LIBRARY</p>
      <h2 id="cf-mgr-title" style="margin-bottom:4px;">Custom Foods</h2>
      <p class="form-help" style="margin-bottom:10px; font-size:11px;">
        Editing or deleting a custom food definition does not alter previously logged food entries.
      </p>
      <div style="display:flex; gap:8px; margin-bottom:10px; flex-wrap:wrap;">
        <input id="custom-food-search" type="search" placeholder="Search custom foods..." value="${esc(customFoodSearchQuery)}" style="flex:1; min-width:160px;" aria-label="Search custom foods" />
        <button type="button" class="button primary small-button" id="btn-show-add-custom-food">+ Add Food</button>
      </div>
      <div class="exercise-picker-list" id="custom-foods-list" style="max-height:260px;">
        ${customFoodsListItemsHtml(customFoodSearchQuery)}
      </div>
    </section>
  </div>`;
}

function customFoodFormModalHtml(cfId = null) {
  const existing = cfId ? (data.customFoods || []).find((c) => c.id === cfId) : null;
  return `<div class="modal-backdrop" id="modal-custom-food-form" style="z-index:110;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="cf-form-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">${existing ? "EDIT CUSTOM FOOD" : "NEW CUSTOM FOOD"}</p>
      <h2 id="cf-form-title">${existing ? "Update Custom Food" : "Create Custom Food"}</h2>
      <form id="custom-food-form" data-edit-cf-id="${esc(cfId || "")}">
        <label>Food Name *
          <input required name="name" maxlength="100" value="${esc(existing?.name || "")}" placeholder="e.g. Homemade Protein Shake" />
        </label>
        <div class="two">
          <label>Calories (kcal) * <input required name="calories" type="number" min="0" max="${NUTRITION_LIMITS.calories}" value="${esc(existing?.calories ?? "")}" /></label>
          <label>Protein (g) <input name="protein" type="number" min="0" max="${NUTRITION_LIMITS.protein}" step="0.1" value="${esc(existing?.protein ?? "")}" /></label>
        </div>
        <div class="three">
          <label>Carbs (g) <input name="carbs" type="number" min="0" max="${NUTRITION_LIMITS.carbs}" step="0.1" value="${esc(existing?.carbs ?? "")}" /></label>
          <label>Fat (g) <input name="fat" type="number" min="0" max="${NUTRITION_LIMITS.fat}" step="0.1" value="${esc(existing?.fat ?? "")}" /></label>
          <label>Fibre (g) <input name="fibre" type="number" min="0" max="${NUTRITION_LIMITS.fibre}" step="0.1" value="${esc(existing?.fibre ?? "")}" /></label>
        </div>
        <div class="two">
          <label>Unit (optional)
            <select name="unit">
              <option value="" ${!existing?.unit ? "selected" : ""}>Standard serving</option>
              <option value="ml" ${existing?.unit === "ml" ? "selected" : ""}>ml (liquid)</option>
              <option value="g" ${existing?.unit === "g" ? "selected" : ""}>g (grams)</option>
              <option value="bowl(s)" ${existing?.unit === "bowl(s)" ? "selected" : ""}>bowl(s)</option>
              <option value="scoop(s)" ${existing?.unit === "scoop(s)" ? "selected" : ""}>scoop(s)</option>
            </select>
          </label>
          <label>Base Amount
            <input name="baseAmount" type="number" min="0.1" max="10000" step="0.1" value="${esc(existing?.baseAmount ?? "")}" placeholder="e.g. 250" />
          </label>
        </div>
        <div class="form-actions">
          <button type="button" class="button ghost" data-close-modal>Cancel</button>
          <button type="submit" class="button primary">${existing ? "Save Changes" : "Save Custom Food"}</button>
        </div>
      </form>
    </section>
  </div>`;
}

// ---------------- MODAL SHEET (MEASUREMENT / TRAINING) ----------------
function modal(kind, editId = null) {
  if (kind === "exercise_picker") return exercisePickerModalHtml();
  if (kind === "muscle_mapping") return muscleMappingModalHtml(editingExerciseMusclesIndex);
  if (kind === "custom_exercises_manager") return customExercisesManagerModalHtml();
  if (kind === "custom_exercise_form") return customExerciseFormModalHtml(editingCustomExerciseId);
  if (kind === "custom_foods_manager") return customFoodsManagerModalHtml();
  if (kind === "custom_food_form") return customFoodFormModalHtml(editingCustomFoodId);
  if (kind === "recovery_config") return recoveryConfigModalHtml();
  if (kind === "plate_calculator") return plateCalculatorModalHtml(activePlateExerciseIndex);

  const isMeasurement = kind === "measurement";
  const existing = data.measurements.find((x) => x.id === editId);

  return `<div class="modal-backdrop" style="z-index:100;">
    <section class="modal" role="dialog" aria-modal="true" aria-labelledby="modal-title">
      <button type="button" class="modal-close" data-close-modal aria-label="Close">×</button>
      <p class="eyebrow">${existing ? "EDIT RECORD" : "NEW RECORD"}</p>
      <h2 id="modal-title">Body measurement</h2>
      <form id="modal-form" data-kind="measurement" data-edit-id="${esc(editId || "")}" novalidate>
        <p id="err-measure-form" class="danger" role="alert" style="font-size:12px; margin:0 0 8px;" hidden></p>
        <div class="two">
          <label>Date
            <input required name="date" type="date" value="${esc(existing?.date || activeDate)}" aria-describedby="err-measure-date" />
            <span id="err-measure-date" class="danger" style="display:block; font-size:11px; margin-top:3px;" hidden></span>
          </label>
          <label>Weight (kg)
            <input name="weight" type="number" min="20" max="400" step="0.1" value="${esc(existing?.weight ?? "")}" aria-describedby="err-measure-weight" />
            <span id="err-measure-weight" class="danger" style="display:block; font-size:11px; margin-top:3px;" hidden></span>
          </label>
        </div>
        <div class="two">
          <label>Lower Waist (cm)
            <input name="waist" type="number" min="0" max="250" step="0.1" value="${esc(existing?.waist ?? "")}" aria-describedby="err-measure-waist" />
            <span id="err-measure-waist" class="danger" style="display:block; font-size:11px; margin-top:3px;" hidden></span>
          </label>
          <label>Upper Abdomen (cm)
            <input name="upperAbdomen" type="number" min="0" max="250" step="0.1" value="${esc(existing?.upperAbdomen ?? "")}" aria-describedby="err-measure-upperAbdomen" />
            <span id="err-measure-upperAbdomen" class="danger" style="display:block; font-size:11px; margin-top:3px;" hidden></span>
          </label>
        </div>
        <button type="submit" class="button primary">${existing ? "Update record" : "Save record"}</button>
      </form>
    </section>
  </div>`;
}

// ---------------- LAYOUT & THUMBNAIL HYDRATION ----------------
function layout() {
  const views = {
    today: todayView,
    food: foodView,
    profile: profileView,
    progress: progressView,
    workouts: workoutView,
    workout_editor: workoutEditorView,
    data: dataView
  };
  const rootApp = app || (typeof document !== "undefined" ? document.querySelector("#app") : null);
  if (!rootApp) return;

  const isInitialBoot = !shouldPreserveBottomNav(rootApp);
  const isViewChange = previousRenderedView !== null && previousRenderedView !== activeView;

  // Lifecycle Coordination (Sub-step 1.4.3 / 3.2):
  // 1. Invalidate any in-flight 3D mount and immediately destroy active 3D viewer when leaving workouts or switching to 2D
  if (activeView !== "workouts" || anatomyDisplayMode !== "3d") {
    viewerMountGeneration++;
    const existingMountEl = typeof document !== "undefined" ? document.getElementById("anatomy-3d-mount") : null;
    if (existingMountEl && typeof existingMountEl.__a3d_pendingDestroy === "function") {
      try { existingMountEl.__a3d_pendingDestroy(); } catch (_) {}
    }
    if (active3DViewer) {
      active3DViewer.destroy();
      active3DViewer = null;
      clearSharedAnatomyCache();
    }
  }

  // 2. Dismiss any open modal overlay when navigating between screens
  if (isViewChange) {
    closeModal();
  }

  // 3. Clear unpersisted workout editing session when leaving workout editor
  if (previousRenderedView === "workout_editor" && activeView !== "workout_editor") {
    editingWorkoutSession = null;
  }

  if (isInitialBoot) {
    rootApp.innerHTML = `<div class="app-shell">
      <div id="storage-status-banner">${storageRecoveryBannerHtml()}</div>
      <div id="screen-container" class="screen-container">
        ${views[activeView]()}
      </div>
      <nav class="bottom-nav">
        ${navButton("today", "⌂", "Today", activeView)}
        ${navButton("progress", "◔", "Progress", activeView)}
        <button type="button" class="quick-add" data-action="food" aria-label="Log food">+</button>
        ${navButton("workouts", "□", "Training", activeView)}
        ${navButton("data", "↥", "Data", activeView)}
      </nav>
    </div>`;
  } else {
    updateStorageBannerInPlace();
    const existingScreenContainer = rootApp.querySelector("#screen-container");
    const existingNav = rootApp.querySelector(".bottom-nav");
    if (existingScreenContainer) {
      existingScreenContainer.innerHTML = views[activeView]();
      if (isViewChange) {
        triggerScreenEntrance(existingScreenContainer);
      }
    }
    updateBottomNavInPlace(existingNav, activeView);
  }

  if (previousRenderedView !== activeView) {
    if (typeof window !== "undefined" && typeof window.scrollTo === "function") {
      window.scrollTo(0, 0);
    }
    previousRenderedView = activeView;
  }

  // Screen Wake Lock: active during active training in workout editor
  if (activeView === "workout_editor") {
    requestWakeLock();
  } else {
    releaseWakeLock();
  }

  // Today view: trigger smooth calorie ring animation
  if (activeView === "today") {
    const ringEl = document.getElementById("calorie-ring");
    if (ringEl) {
      const todayEntries = data.entries.filter((x) => x.date === activeDate);
      const totals = nutrition(todayEntries);
      const calTarget = targetCalories(data.profile);
      const metrics = calculateRingMetrics({
        totalsCalories: totals.calories,
        targetCalories: calTarget
      });

      const isSameDate = lastCalorieRingState.date === activeDate;
      const isSameView = lastCalorieRingState.view === "today";
      const startPercent = (isSameDate && isSameView) ? lastCalorieRingState.percent : 0;
      const startValue = (isSameDate && isSameView) ? lastCalorieRingState.value : 0;

      if (activeCalorieAnim && typeof activeCalorieAnim.cancel === "function") {
        activeCalorieAnim.cancel();
      }

      activeCalorieAnim = animateCalorieRing(ringEl, {
        startPercent,
        targetPercent: metrics.targetPercent,
        startValue,
        targetValue: metrics.displayNumber,
        formatNumber: number,
        duration: 550,
        onComplete: (res) => {
          lastCalorieRingState = {
            date: activeDate,
            view: "today",
            percent: res.percent,
            value: res.value
          };
        }
      });
    }
  } else {
    cancelCalorieAnimation();
    if (lastCalorieRingState.view === "today") {
      lastCalorieRingState.view = activeView;
    }
  }

  // Hydrate visible photo thumbnails asynchronously if on todayView or foodView
  if (activeView === "today") {
    const todayEntries = data.entries
      .filter((x) => x.date === activeDate && x.photoId)
      .slice(0, todayFoodVisibleLimit);
    for (const entry of todayEntries) {
      getAttachment(entry.photoId).then((dataUrl) => {
        const iconWrap = document.getElementById(`food-icon-${entry.id}`);
        const img = document.getElementById(`photo-thumb-${entry.id}`);
        if (dataUrl && img) {
          img.src = dataUrl;
        } else if (iconWrap) {
          // If attachment was removed or not found in current browser, fall back cleanly
          iconWrap.textContent = "≈";
        }
      }).catch(() => {
        const iconWrap = document.getElementById(`food-icon-${entry.id}`);
        if (iconWrap) iconWrap.textContent = "≈";
      });
    }
  }

  if (activeView === "food" && editId) {
    const editing = data.entries.find((x) => x.id === editId);
    if (editing && editing.photoId) {
      getAttachment(editing.photoId).then((dataUrl) => {
        const preview = document.querySelector("#photo-preview");
        if (preview && dataUrl) {
          preview.src = dataUrl;
          document.querySelector("#photo-preview-wrap")?.classList.remove("hidden");
        }
      });
    }
  }

  // Stage 3: Mount or Dispose 3D Anatomy Viewer (Preserves alive canvas across date changes)
  if (activeView === "workouts" && anatomyDisplayMode === "3d" && isWebGLAvailable()) {
    const mountEl = document.getElementById("anatomy-3d-mount");
    if (mountEl) {
      const hasMountedCanvas = mountEl.querySelector("canvas");
      if (!active3DViewer || !hasMountedCanvas) {
        if (active3DViewer) {
          active3DViewer.destroy();
          active3DViewer = null;
        }
        const mountToken = ++viewerMountGeneration;
        const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
        const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);

        createAnatomy3DViewer(mountEl, {
          heatmapData,
          initialPresentationMode: presentationMode3D,
          initialSplitMode: splitMode3D,
          inspectedMuscleId,
          onMuscleSelect: (info) => {
            inspectedMuscleId = info ? info.muscleId : null;
            const cardWrap = document.getElementById("inspect-card-wrap");
            if (cardWrap) {
              const currentSessions = data.workouts.filter((w) => w.date === activeDate);
              const currentHeatmap = calculateDailyHeatmap(currentSessions, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
              cardWrap.innerHTML = renderInspectCard(inspectedMuscleId, currentHeatmap);
            }
          }
        }).then((viewer) => {
          if (mountToken !== viewerMountGeneration || activeView !== "workouts" || anatomyDisplayMode !== "3d") {
            if (viewer && typeof viewer.destroy === "function") {
              viewer.destroy();
            }
            return;
          }
          if (viewer && viewer.supported) {
            active3DViewer = viewer;
            consumePendingActivationEvent();

            if (initialParams?.get("capture_name")) {
              const capName = initialParams.get("capture_name");
              setTimeout(async () => {
                const canvas = document.querySelector("#a3d-canvas-box canvas");
                if (canvas) {
                  const dataUrl = canvas.toDataURL("image/png");
                  await fetch("/save-screenshot?name=" + capName, {
                    method: "POST",
                    body: dataUrl
                  });
                  console.log("Saved capture: " + capName);
                }
              }, 800);
            }
          }
        }).catch((err) => {
          console.warn("3D viewer initialization error:", err);
        });
      } else {
        // Viewer already alive & canvas mounted: update state in place without teardown
        const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
        const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
        active3DViewer.updateState({ heatmapData, inspectedMuscleId });
        consumePendingActivationEvent();
      }
    }
  } else {
    viewerMountGeneration++;
    if (active3DViewer) {
      // Cleanly destroy viewer when navigating away from workouts or switching to 2D
      active3DViewer.destroy();
      active3DViewer = null;
    }
  }
}

let lastFocusedBeforeModal = null;

function getModalFocusableElements(modalEl) {
  if (!modalEl) return [];
  const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
  return Array.from(modalEl.querySelectorAll(selector)).filter((el) => {
    if (el.hidden) return false;
    if (typeof window !== "undefined" && typeof window.getComputedStyle === "function") {
      const style = window.getComputedStyle(el);
      if (style.display === "none" || style.visibility === "hidden") return false;
    }
    return true;
  });
}

export function showToast(message, type = "info", { durationMs = 4500 } = {}) {
  const isMockAlert = typeof globalThis.alert === "function" && !String(globalThis.alert).includes("[native code]");
  if (type === "error" && (typeof document === "undefined" || isMockAlert) && typeof globalThis.alert === "function") {
    globalThis.alert(String(message || ""));
  }
  if (typeof document === "undefined" || !document.body) {
    return null;
  }
  let region = document.getElementById("toast-region");
  if (!region) {
    region = document.createElement("div");
    region.id = "toast-region";
    region.className = "toast-region";
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }
  const toast = document.createElement("div");
  const safeType = type === "error" || type === "success" ? type : "info";
  toast.className = `toast toast-${safeType}`;
  toast.setAttribute("role", safeType === "error" ? "alert" : "status");

  const msgSpan = document.createElement("span");
  msgSpan.textContent = String(message || "");
  toast.appendChild(msgSpan);

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "toast-close";
  closeBtn.setAttribute("aria-label", "Dismiss notification");
  closeBtn.textContent = "×";
  closeBtn.addEventListener("click", () => toast.remove());
  toast.appendChild(closeBtn);

  region.appendChild(toast);
  if (durationMs > 0 && typeof setTimeout === "function") {
    setTimeout(() => {
      if (toast.parentNode) toast.remove();
    }, durationMs);
  }
  return toast;
}

export function showConfirmDialog({
  title = "Confirm action",
  message = "",
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = false
} = {}) {
  if (typeof document === "undefined" || !document.body) {
    return Promise.resolve(false);
  }
  const existingConfirm = document.getElementById("confirm-dialog-backdrop");
  if (existingConfirm) existingConfirm.remove();

  const prevFocused = document.activeElement;
  const rootApp = document.querySelector("#app");
  const prevAriaHidden = rootApp ? rootApp.getAttribute("aria-hidden") : null;
  if (rootApp) rootApp.setAttribute("aria-hidden", "true");

  const backdrop = document.createElement("div");
  backdrop.id = "confirm-dialog-backdrop";
  backdrop.className = "modal-backdrop confirm-backdrop";
  backdrop.style.zIndex = "220";
  backdrop.innerHTML = `
    <section class="modal" role="alertdialog" aria-modal="true" aria-labelledby="confirm-dialog-title" aria-describedby="confirm-dialog-desc">
      <button type="button" class="modal-close" id="btn-confirm-close" aria-label="Cancel">×</button>
      <p class="eyebrow">CONFIRMATION</p>
      <h2 id="confirm-dialog-title">${esc(title)}</h2>
      <p id="confirm-dialog-desc" style="font-size:14px; line-height:1.5; margin:8px 0 16px;">${esc(message)}</p>
      <div class="form-actions">
        <button type="button" class="button ghost" id="btn-confirm-cancel">${esc(cancelLabel)}</button>
        <button type="button" class="button ${danger ? "danger-button" : "primary"}" id="btn-confirm-accept">${esc(confirmLabel)}</button>
      </div>
    </section>
  `;
  document.body.appendChild(backdrop);

  const cancelBtn = backdrop.querySelector("#btn-confirm-cancel");
  const acceptBtn = backdrop.querySelector("#btn-confirm-accept");
  const closeBtn = backdrop.querySelector("#btn-confirm-close");
  cancelBtn?.focus();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      document.removeEventListener("keydown", onKeyDown, true);
      backdrop.remove();
      if (rootApp) {
        if (document.querySelector(".modal-backdrop")) {
          rootApp.setAttribute("aria-hidden", "true");
        } else if (prevAriaHidden === null) {
          rootApp.removeAttribute("aria-hidden");
        } else {
          rootApp.setAttribute("aria-hidden", prevAriaHidden);
        }
      }
      if (prevFocused && document.contains(prevFocused) && typeof prevFocused.focus === "function") {
        prevFocused.focus();
      }
      resolve(Boolean(result));
    };

    const onKeyDown = (ev) => {
      if (ev.key === "Escape" || ev.key === "Esc") {
        ev.preventDefault();
        ev.stopPropagation();
        finish(false);
        return;
      }
      if (ev.key === "Tab") {
        const focusables = getModalFocusableElements(backdrop.querySelector(".modal"));
        if (!focusables.length) {
          ev.preventDefault();
          return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        if (ev.shiftKey && (document.activeElement === first || !backdrop.contains(document.activeElement))) {
          ev.preventDefault();
          ev.stopPropagation();
          last.focus();
        } else if (!ev.shiftKey && (document.activeElement === last || !backdrop.contains(document.activeElement))) {
          ev.preventDefault();
          ev.stopPropagation();
          first.focus();
        }
      }
    };

    document.addEventListener("keydown", onKeyDown, true);
    cancelBtn?.addEventListener("click", () => finish(false));
    closeBtn?.addEventListener("click", () => finish(false));
    acceptBtn?.addEventListener("click", () => finish(true));
    backdrop.addEventListener("click", (ev) => {
      if (ev.target === backdrop) finish(false);
    });
  });
}

export function closeModal({ restoreFocus = true } = {}) {
  if (typeof document === "undefined") return;
  const backdrops = document.querySelectorAll(".modal-backdrop");
  for (const b of backdrops) {
    b.remove();
  }
  const rootApp = document.querySelector("#app");
  if (rootApp) {
    rootApp.removeAttribute("aria-hidden");
  }
  if (restoreFocus && lastFocusedBeforeModal) {
    const target = lastFocusedBeforeModal;
    lastFocusedBeforeModal = null;
    if (document.contains(target) && typeof target.focus === "function") {
      target.focus();
    }
  } else if (restoreFocus) {
    lastFocusedBeforeModal = null;
  }
}

export function openModal(kind, id = null) {
  if (typeof document === "undefined") return;
  if (!document.querySelector(".modal-backdrop") && document.activeElement && document.activeElement !== document.body) {
    lastFocusedBeforeModal = document.activeElement;
  }
  closeModal({ restoreFocus: false });
  const html = modal(kind, id);
  if (!html) return;
  document.body.insertAdjacentHTML("beforeend", html);
  const backdrop = document.querySelector(".modal-backdrop");
  if (backdrop) {
    backdrop.style.zIndex = "100";
  }
  const rootApp = document.querySelector("#app");
  if (rootApp) {
    rootApp.setAttribute("aria-hidden", "true");
  }
  const modalEl = document.querySelector(".modal-backdrop .modal");
  const focusables = getModalFocusableElements(modalEl);
  focusables[0]?.focus();
}

function download(name, content, type) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([content], { type }));
  link.download = name;
  link.click();
  URL.revokeObjectURL(link.href);
}

function csv(rows) {
  if (!rows.length) return "";
  const keys = Object.keys(rows[0]).filter((x) => x !== "photo" && x !== "photoId");
  return [
    keys.join(","),
    ...rows.map((row) =>
      keys
        .map((key) => {
          const val = row[key];
          const str = typeof val === "object" && val !== null ? JSON.stringify(val) : String(val ?? "");
          return `"${str.replaceAll('"', '""')}"`;
        })
        .join(",")
    )
  ].join("\n");
}

/**
 * Targeted DOM update for the hydration tracker card (Step 1.2).
 * Updates progress counters, fill width, and triggers ripple feedback on increments.
 */
function updateHydrationCardDOM(card, water, delta = 0, hasChanged = true) {
  if (!card) return;
  const pctEl = card.querySelector("#hydration-pct-label");
  const valEl = card.querySelector("#hydration-val-label");
  const subEl = card.querySelector("#hydration-sub-label");
  const fillEl = card.querySelector("#hydration-fill");
  const gaugeEl = card.querySelector("#hydration-gauge");

  if (pctEl) pctEl.textContent = `HYDRATION (${water.percent}%)`;
  if (valEl) valEl.innerHTML = `${number(water.currentMl)} / ${number(water.targetMl)} <small>ml</small>`;
  if (subEl) {
    subEl.textContent = `Target: 35ml/kg · ${water.remainingMl > 0 ? `${number(water.remainingMl)} ml left` : "Daily goal reached! ✓"}`;
  }

  if (fillEl) {
    fillEl.style.width = `${water.percent}%`;
  }

  if (gaugeEl) {
    gaugeEl.setAttribute("aria-valuenow", String(water.percent));
    gaugeEl.setAttribute("aria-valuetext", `${number(water.currentMl)} of ${number(water.targetMl)} ml`);
    gaugeEl.setAttribute("aria-label", `Hydration progress: ${water.percent}%`);
    if (water.percent >= 100) {
      gaugeEl.classList.add("is-completed");
    } else {
      gaugeEl.classList.remove("is-completed");
    }

    if (delta > 0) {
      gaugeEl.classList.remove("is-rippling");
      void gaugeEl.offsetWidth; // Force reflow to cleanly restart ripple animation
      gaugeEl.classList.add("is-rippling");
    } else {
      gaugeEl.classList.remove("is-rippling");
    }
  }

  // Live accessibility announcement (only after user-initiated update where value actually changed)
  const announcer = card.querySelector("#hydration-announcer");
  if (announcer && delta !== 0 && hasChanged) {
    announcer.textContent = formatWaterAnnouncement(water.currentMl, water.targetMl);
  }
}

// ---------------- EVENT BUS ----------------
if (typeof document !== "undefined") {
  document.addEventListener("click", async (event) => {
    // Quick-tap portion preset chips for liquid/semi-liquid foods
    const amountChip = event.target.closest("[data-set-amount]");
    if (amountChip) {
      const val = amountChip.dataset.setAmount;
      const inp = document.querySelector("#food-amount");
      if (inp) {
        inp.value = val;
        inp.dispatchEvent(new Event("input", { bubbles: true }));
      }
      return;
    }

    // Modal close on backdrop or X button
    if (event.target.closest("[data-close-modal]") || (event.target.classList && event.target.classList.contains("modal-backdrop"))) {
      closeModal();
      return;
    }
    if (event.target.closest("[data-action='reset-recovery-defaults']")) {
      const res = commitDataUpdate((draft) => ({ ...draft, recoveryHours: {} }), {
        actionLabel: "reset recovery defaults"
      });
      if (res.success) {
        closeModal();
        layout();
      }
      return;
    }

    const nav = event.target.closest("[data-nav]");
    if (nav) {
      closeModal();
      const targetNav = nav.dataset.nav;
      if (targetNav === "workout_editor") {
        openWorkoutEditor();
        return;
      }
      activeView = targetNav;
      editId = null;
      layout();
      return;
    }

    const dateShift = event.target.closest("[data-date]");
    if (dateShift) {
      const next = new Date(`${activeDate}T12:00:00`);
      next.setDate(next.getDate() + Number(dateShift.dataset.date));
      const nextDate = localDate(next);
      if (canUpdateWorkoutInPlace()) {
        updateWorkoutDate(nextDate);
      } else {
        activeDate = nextDate;
        todayFoodVisibleLimit = FOOD_LOG_PAGE_SIZE;
        layout();
      }
      return;
    }

    const toggleComplete = event.target.closest("[data-toggle-complete]");
    if (toggleComplete) {
      const d = toggleComplete.dataset.toggleComplete;
      const res = commitDataUpdate((draft) => {
        const list = Array.isArray(draft.completedDays) ? draft.completedDays : [];
        draft.completedDays = list.includes(d)
          ? list.filter((x) => x !== d)
          : [...list, d];
        return draft;
      }, { actionLabel: "update completed day" });
      if (res.success) {
        layout();
      }
      return;
    }

    // Hydration tracking (OpenNutriTracker - Step 1.2 Fluid Tap & Targeted DOM Update)
    const waterAddBtn = event.target.closest("[data-water-add]");
    if (waterAddBtn) {
      const delta = Number(waterAddBtn.dataset.waterAdd) || 0;
      const prevMl = Number(data.waterLogs?.[activeDate]) || 0;
      const nextWaterLogs = updateWaterIntake(data.waterLogs || {}, activeDate, delta);
      const nextMl = Number(nextWaterLogs[activeDate]) || 0;
      const hasChanged = shouldAnnounceWaterUpdate(prevMl, nextMl, delta);

      const res = commitDataUpdate((draft) => {
        draft.waterLogs = nextWaterLogs;
        return draft;
      }, { actionLabel: "log water intake" });

      if (!res.success) {
        return;
      }

      // Haptic tap feedback for mobile interaction (only after persistence succeeds)
      if (delta > 0) {
        vibrate(25);
      } else if (hasChanged) {
        vibrate(15);
      }

      const card = document.getElementById("hydration-card");
      if (card) {
        const waterTarget = calculateWaterTarget(data.profile.weight);
        const water = evaluateWaterProgress(data.waterLogs, activeDate, waterTarget);
        updateHydrationCardDOM(card, water, delta, hasChanged);
      } else {
        layout();
      }
      return;
    }

    const action = event.target.closest("[data-action]");
    if (action) {
      if (action.dataset.action === "food") {
        activeView = "food";
        editId = null;
        layout();
      } else if (action.dataset.action === "workout") {
        openWorkoutEditor();
      } else if (action.dataset.action === "manage-custom-exercises") {
        openModal("custom_exercises_manager");
      } else if (action.dataset.action === "close-inspect") {
        inspectedMuscleId = null;
        if (active3DViewer) {
          active3DViewer.updateState({ inspectedMuscleId: null });
        }
        const svgEl = document.querySelector(".anatomy-svg");
        if (svgEl) {
          const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
          const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
          updateAnatomySvg(svgEl, heatmapData ? heatmapData.muscles : {}, { selectedMuscle: null });
        }
        const cardWrap = document.getElementById("inspect-card-wrap");
        if (cardWrap) {
          cardWrap.innerHTML = "";
        } else {
          layout();
        }
        return;
      } else if (action.dataset.action === "manage-recovery-durations") {
        openModal("recovery_config");
      } else {
        openModal(action.dataset.action);
      }
      return;
    }

    // 3D vs 2D Anatomy View Mode Toggle
    const anatomyDisplayToggle = event.target.closest("[data-anatomy-display]");
    if (anatomyDisplayToggle) {
      anatomyDisplayMode = anatomyDisplayToggle.dataset.anatomyDisplay;
      layout();
      return;
    }

    // Heatmap View Switcher (Front / Back)
    const heatmapViewToggle = event.target.closest("[data-heatmap-view]");
    if (heatmapViewToggle) {
      heatmapAnatomyView = heatmapViewToggle.dataset.heatmapView;
      const svgWrap = document.querySelector(".heatmap-svg-wrap");
      const toggleButtons = document.querySelectorAll("[data-heatmap-view]");
      if (svgWrap && toggleButtons.length > 0) {
        toggleButtons.forEach((btn) => {
          btn.classList.toggle("active", btn.dataset.heatmapView === heatmapAnatomyView);
        });
        const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
        const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
        const muscleMap = heatmapData ? heatmapData.muscles : {};
        svgWrap.innerHTML = heatmapAnatomyView === "posterior"
          ? renderPosteriorSvg(muscleMap, { selectedMuscle: inspectedMuscleId })
          : renderAnteriorSvg(muscleMap, { selectedMuscle: inspectedMuscleId });
        return;
      }
      layout();
      return;
    }

    // Heatmap Stimulus Filter (All Sets vs Hard Sets RPE>=8)
    const heatmapFilterBtn = event.target.closest("[data-heatmap-filter]");
    if (heatmapFilterBtn) {
      const newFilter = heatmapFilterBtn.dataset.heatmapFilter;
      if (canUpdateWorkoutInPlace()) {
        updateWorkoutFilterMode(newFilter);
      } else {
        heatmapFilterMode = newFilter;
        layout();
      }
      return;
    }

    // Jump to today in heatmap or sessions header
    if (
      event.target.id === "btn-heatmap-today" ||
      event.target.closest("#btn-heatmap-today") ||
      event.target.id === "btn-session-today" ||
      event.target.closest("#btn-session-today") ||
      event.target.closest("[data-action='go-today']")
    ) {
      const today = localDate();
      if (canUpdateWorkoutInPlace()) {
        updateWorkoutDate(today);
      } else {
        activeDate = today;
        layout();
      }
      return;
    }

    // Tap muscle region on SVG anatomy heatmap
    const muscleGroup = event.target.closest("[data-muscle]");
    if (muscleGroup) {
      const muscleId = muscleGroup.dataset.muscle;
      if (inspectedMuscleId === muscleId) {
        inspectedMuscleId = null; // deselect on second tap
      } else {
        inspectedMuscleId = muscleId;
      }
      const svgEl = document.querySelector(".anatomy-svg");
      if (svgEl) {
        const sessionsOnActiveDate = data.workouts.filter((w) => w.date === activeDate);
        const heatmapData = calculateDailyHeatmap(sessionsOnActiveDate, DEFAULT_HEATMAP_THRESHOLDS, heatmapFilterMode);
        updateAnatomySvg(svgEl, heatmapData ? heatmapData.muscles : {}, { selectedMuscle: inspectedMuscleId });
        const cardWrap = document.getElementById("inspect-card-wrap");
        if (cardWrap) {
          cardWrap.innerHTML = renderInspectCard(inspectedMuscleId, heatmapData);
        }
        return;
      }
      layout();
      return;
    }

    // Progress metric switch
    const progressMetricBtn = event.target.closest("[data-progress-metric]");
    if (progressMetricBtn) {
      progressMetric = progressMetricBtn.dataset.progressMetric;
      layout();
      return;
    }

    // Progress range switch
    const progressRangeBtn = event.target.closest("[data-progress-range]");
    if (progressRangeBtn) {
      progressRange = Number(progressRangeBtn.dataset.progressRange) || 7;
      layout();
      return;
    }

    // Progress day selection / toggle
    const progressDayBtn = event.target.closest("[data-progress-day]");
    if (progressDayBtn) {
      const tapped = progressDayBtn.dataset.progressDay;
      selectedProgressDate = selectedProgressDate === tapped ? null : tapped;
      layout();
      return;
    }

    // Close progress day inspector
    if (event.target.closest("[data-close-progress-inspect]")) {
      selectedProgressDate = null;
      layout();
      return;
    }

    // Nav day directly to Today or Training tab
    const navDay = event.target.closest("[data-nav-day]");
    if (navDay) {
      const targetDate = navDay.dataset.date;
      const targetView = navDay.dataset.navDay;
      editId = null;
      if (targetView === "workouts" && canUpdateWorkoutInPlace()) {
        updateWorkoutDate(targetDate);
      } else {
        activeDate = targetDate;
        activeView = targetView;
        layout();
      }
      return;
    }

    // Recovery manual display override button
    const overrideBtn = event.target.closest("[data-recovery-override]");
    if (overrideBtn) {
      const muscleId = overrideBtn.dataset.recoveryOverride;
      const targetState = overrideBtn.dataset.targetState; // "completed" | "in-progress"
      const latest = findLatestPrimarySession(muscleId, data.workouts);
      if (latest && latest.session) {
        const res = commitDataUpdate((draft) => {
          if (!draft.recoveryOverrides || typeof draft.recoveryOverrides !== "object") {
            draft.recoveryOverrides = {};
          }
          draft.recoveryOverrides[muscleId] = {
            state: targetState,
            latestWorkoutId: latest.session.id,
            updatedAt: new Date().toISOString()
          };
          return draft;
        }, { actionLabel: "update recovery state" });
        if (res.success) layout();
      }
      return;
    }

    // Recovery revert override button
    const revertBtn = event.target.closest("[data-recovery-revert]");
    if (revertBtn) {
      const muscleId = revertBtn.dataset.recoveryRevert;
      if (data.recoveryOverrides && data.recoveryOverrides[muscleId]) {
        const res = commitDataUpdate((draft) => {
          if (draft.recoveryOverrides) {
            delete draft.recoveryOverrides[muscleId];
          }
          return draft;
        }, { actionLabel: "revert recovery state" });
        if (res.success) layout();
      }
      return;
    }

    const editFood = event.target.closest("[data-edit-food]");
    if (editFood) {
      editId = editFood.dataset.editFood;
      activeView = "food";
      layout();
      return;
    }

    const deleteFood = event.target.closest("[data-delete-food]");
    if (deleteFood && await showConfirmDialog({ title: "Delete food entry", message: "Delete this food entry?", confirmLabel: "Delete", danger: true })) {
      const entryId = deleteFood.dataset.deleteFood;
      const entry = data.entries.find((x) => x.id === entryId);
      const targetPhotoId = entry?.photoId;

      // 1. Food-entry persistence operation first (atomic; rolls back if save fails)
      const res = commitDataUpdate((draft) => {
        draft.entries = (draft.entries || []).filter((x) => x.id !== entryId);
        return draft;
      }, { actionLabel: "delete food entry" });

      if (!res.success) {
        return;
      }

      layout();

      // 2. Only after entry deletion succeeds, check remaining references
      if (targetPhotoId) {
        const remainingRefs = countAttachmentReferences(targetPhotoId, data.entries);
        if (remainingRefs === 0) {
          try {
            await deleteAttachment(targetPhotoId);
          } catch (err) {
            console.warn("Failed to delete unreferenced attachment after entry deletion:", err);
          }
        }
      }
      return;
    }

    const editMeasurement = event.target.closest("[data-edit-measurement]");
    if (editMeasurement) {
      openModal("measurement", editMeasurement.dataset.editMeasurement);
      return;
    }

    const deleteMeasurement = event.target.closest("[data-delete-measurement]");
    if (deleteMeasurement && await showConfirmDialog({ title: "Delete measurement", message: "Delete this measurement record?", confirmLabel: "Delete", danger: true })) {
      const mId = deleteMeasurement.dataset.deleteMeasurement;
      const res = commitDataUpdate((draft) => {
        draft.measurements = (draft.measurements || []).filter((x) => x.id !== mId);
        return draft;
      }, { actionLabel: "delete measurement record" });
      if (res.success) layout();
      return;
    }

    const repeatWorkout = event.target.closest("[data-repeat-workout]");
    if (repeatWorkout) {
      const srcWorkout = (data.workouts || []).find((w) => w.id === repeatWorkout.dataset.repeatWorkout);
      if (!srcWorkout) return;
      const draft = createRepeatWorkoutDraft(srcWorkout, activeDate, () => `wk_${uid()}`);
      if (!draft) return;
      editingWorkoutSession = draft;
      activeView = "workout_editor";
      layout();
      return;
    }

    const editWorkout = event.target.closest("[data-edit-workout]");
    if (editWorkout) {
      openWorkoutEditor(editWorkout.dataset.editWorkout);
      return;
    }

    const deleteWorkout = event.target.closest("[data-delete-workout]");
    if (deleteWorkout && await showConfirmDialog({ title: "Delete training record", message: "Delete this training record?", confirmLabel: "Delete", danger: true })) {
      const wId = deleteWorkout.dataset.deleteWorkout;
      const res = commitDataUpdate((draft) => {
        draft.workouts = (draft.workouts || []).filter((x) => x.id !== wId);
        return draft;
      }, { actionLabel: "delete training record" });
      if (!res.success) return;
      if (canUpdateWorkoutInPlace()) {
        updateWorkoutDate(activeDate);
      } else {
        layout();
      }
      return;
    }

    // --- Phase 1 Training Editor Clicks ---
    if (event.target.id === "btn-open-exercise-picker") {
      activePickerCategory = "All";
      pickerSearchQuery = "";
      openModal("exercise_picker");
      return;
    }

    const pickItem = event.target.closest("[data-pick-exercise-id]");
    if (pickItem) {
      const exId = pickItem.dataset.pickExerciseId;
      const isCustom = pickItem.dataset.isCustom === "true";
      const sourceList = isCustom ? (data.customExercises || []) : BUILT_IN_EXERCISES;
      const found = sourceList.find((x) => x.id === exId);
      if (found && editingWorkoutSession) {
        if (!Array.isArray(editingWorkoutSession.exercises)) {
          editingWorkoutSession.exercises = [];
        }
        editingWorkoutSession.exercises.push({
          id: uid(),
          exerciseId: found.id,
          name: found.name,
          category: found.category || "General",
          isCustom,
          muscleMapping: {
            primary: [...(found.defaultPrimary || [])],
            secondary: [...(found.defaultSecondary || [])]
          },
          sets: [
            { id: uid(), reps: "", weight: "", effort: "" }
          ]
        });
        closeModal();
        layout();
      }
      return;
    }

    const pickerCatBtn = event.target.closest("[data-picker-cat]");
    if (pickerCatBtn) {
      activePickerCategory = pickerCatBtn.dataset.pickerCat;
      openModal("exercise_picker");
      return;
    }

    // Rest timer controls
    const timerAddBtn = event.target.closest("[data-timer-add]");
    if (timerAddBtn) {
      const secs = Number(timerAddBtn.dataset.timerAdd) || 30;
      startRestTimer(restTimerSeconds + secs);
      const displayEl = document.querySelector("#rest-timer-display");
      if (displayEl) displayEl.textContent = formatTimerSec(restTimerSeconds);
      return;
    }

    if (event.target.closest("[data-timer-reset]")) {
      if (restTimerInterval) {
        clearInterval(restTimerInterval);
        restTimerInterval = null;
      }
      restTimerSeconds = 0;
      const displayEl = document.querySelector("#rest-timer-display");
      if (displayEl) displayEl.textContent = formatTimerSec(0);
      return;
    }

    // Suggest next progression target
    const suggestProgressionBtn = event.target.closest("[data-suggest-progression]");
    if (suggestProgressionBtn) {
      const exIdx = Number(suggestProgressionBtn.dataset.suggestProgression);
      if (editingWorkoutSession?.exercises?.[exIdx]) {
        const ex = editingWorkoutSession.exercises[exIdx];
        const progMode = normalizeProgressionMode(data?.profile?.progressionMode) || "linear";
        const prescription = suggestNextPrescription(data.workouts, ex.name, progMode);
        if (prescription) {
          if (!Array.isArray(ex.sets)) ex.sets = [];
          ex.sets.push({
            id: uid(),
            reps: prescription.suggestedReps,
            weight: prescription.suggestedWeight,
            effort: "RPE 8"
          });
          showToast(`Target Suggested for ${ex.name}: ${prescription.suggestedWeight} kg × ${prescription.suggestedReps} reps (${prescription.reason})`, "info");
          layout();
        }
      }
      return;
    }

    // Barbell Plate Calculator modal trigger
    const showPlatesBtn = event.target.closest("[data-show-plates]");
    if (showPlatesBtn) {
      activePlateExerciseIndex = Number(showPlatesBtn.dataset.showPlates);
      const ex = editingWorkoutSession?.exercises?.[activePlateExerciseIndex];
      const firstSetWeight = Number(ex?.sets?.[0]?.weight) || 60;
      plateCalcTargetWeight = firstSetWeight > 0 ? firstSetWeight : 60;
      openModal("plate_calculator");
      return;
    }

    // Plate Calculator target adjustment (+/- stepper)
    const calcAdjustBtn = event.target.closest("[data-calc-plates-adjust]");
    if (calcAdjustBtn) {
      const delta = Number(calcAdjustBtn.dataset.calcPlatesAdjust) || 0;
      plateCalcTargetWeight = Math.max(20, Math.min(500, plateCalcTargetWeight + delta));
      openModal("plate_calculator");
      return;
    }

    // Plate Calculator: Apply weight to first set
    const applyPlateBtn = event.target.closest("[data-apply-plate-weight]");
    if (applyPlateBtn) {
      const exIdx = Number(applyPlateBtn.dataset.applyPlateWeight);
      if (editingWorkoutSession?.exercises?.[exIdx]) {
        const sets = editingWorkoutSession.exercises[exIdx].sets;
        if (sets && sets.length > 0) {
          sets[0].weight = plateCalcTargetWeight;
        }
        closeModal();
        layout();
      }
      return;
    }

    // Auto-generate Warmup Sets (Wendler 5/3/1 pyramid ramp)
    const addWarmupBtn = event.target.closest("[data-add-warmup]") || event.target.closest("[data-add-plates-warmup]");
    if (addWarmupBtn) {
      const exIdx = Number(addWarmupBtn.dataset.addWarmup || addWarmupBtn.dataset.addPlatesWarmup);
      if (editingWorkoutSession?.exercises?.[exIdx]) {
        const ex = editingWorkoutSession.exercises[exIdx];
        const targetWeight = Number(ex.sets?.[0]?.weight) || plateCalcTargetWeight || 60;
        const warmupSets = generateWarmupSets(targetWeight, "standard", 20, 2.5);
        if (warmupSets.length === 0) {
          showToast("Target weight is too close to or below bar weight (20kg) to generate warmup sets.", "error");
        } else {
          const newSets = warmupSets.map((ws) => ({
            id: uid(),
            weight: ws.weight,
            reps: ws.reps,
            effort: "Warmup"
          }));
          ex.sets = [...newSets, ...(ex.sets || [])];
          closeModal();
          layout();
        }
      }
      return;
    }

    const addSetBtn = event.target.closest("[data-add-set]");
    if (addSetBtn) {
      const exIdx = Number(addSetBtn.dataset.addSet);
      if (editingWorkoutSession?.exercises?.[exIdx]) {
        const prevSets = editingWorkoutSession.exercises[exIdx].sets || [];
        const lastSet = prevSets[prevSets.length - 1];
        editingWorkoutSession.exercises[exIdx].sets.push({
          id: uid(),
          reps: lastSet?.reps !== undefined ? lastSet.reps : "",
          weight: lastSet?.weight !== undefined ? lastSet.weight : "",
          effort: ""
        });
        layout();
      }
      return;
    }

    const removeSetBtn = event.target.closest("[data-remove-set]");
    if (removeSetBtn) {
      const [exIdxStr, setIdxStr] = removeSetBtn.dataset.removeSet.split(",");
      const exIdx = Number(exIdxStr);
      const setIdx = Number(setIdxStr);
      if (editingWorkoutSession?.exercises?.[exIdx]?.sets) {
        editingWorkoutSession.exercises[exIdx].sets.splice(setIdx, 1);
        layout();
      }
      return;
    }

    const removeExBtn = event.target.closest("[data-remove-exercise]");
    if (removeExBtn) {
      const exIdx = Number(removeExBtn.dataset.removeExercise);
      if (editingWorkoutSession?.exercises) {
        editingWorkoutSession.exercises.splice(exIdx, 1);
        layout();
      }
      return;
    }

    const quickLogBtn = event.target.closest("[data-quick-log-food]");
    if (quickLogBtn) {
      const srcId = quickLogBtn.dataset.quickLogFood;
      const sourceEntry = (data.entries || []).find((x) => x.id === srcId);
      if (!sourceEntry) return;
      const newEntry = buildQuickLogEntry(sourceEntry, activeDate, uid());
      if (!newEntry) return;
      const saveRes = commitDataUpdate((draft) => {
        draft.entries = [...(draft.entries || []), newEntry];
        return draft;
      }, { actionLabel: "quick-log food" });
      if (saveRes.success) {
        activeView = "today";
        layout();
      }
      return;
    }

    const prefillFoodBtn = event.target.closest("[data-prefill-food]");
    if (prefillFoodBtn) {
      const srcId = prefillFoodBtn.dataset.prefillFood;
      const sourceEntry = (data.entries || []).find((x) => x.id === srcId);
      if (!sourceEntry) return;
      const nameInput = document.querySelector("#food-name");
      if (nameInput) nameInput.value = sourceEntry.name || "";
      const manualRadio = document.querySelector('input[name="entryMode"][value="manual"]');
      if (manualRadio) {
        manualRadio.checked = true;
        manualRadio.dispatchEvent(new Event("change", { bubbles: true }));
      }
      const setField = (id, val) => {
        const el = document.querySelector(id);
        if (el) el.value = val !== undefined && val !== null ? String(val) : "";
      };
      setField("#manual-calories", sourceEntry.calories);
      setField("#manual-protein", sourceEntry.protein);
      setField("#manual-carbs", sourceEntry.carbs);
      setField("#manual-fat", sourceEntry.fat);
      setField("#manual-fibre", sourceEntry.fibre);
      nameInput?.focus();
      return;
    }

    if (event.target.id === "btn-show-add-custom-food") {
      editingCustomFoodId = null;
      openModal("custom_food_form");
      return;
    }

    const editCfBtn = event.target.closest("[data-edit-cf-id]");
    if (editCfBtn) {
      editingCustomFoodId = editCfBtn.dataset.editCfId;
      openModal("custom_food_form");
      return;
    }

    const delCfBtn = event.target.closest("[data-delete-cf-id]");
    if (delCfBtn) {
      const cfId = delCfBtn.dataset.deleteCfId;
      const targetCf = (data.customFoods || []).find((c) => c.id === cfId);
      if (targetCf && await showConfirmDialog({ title: "Delete custom food", message: `Delete custom food "${targetCf.name}"? Logged meal history will remain unchanged.`, confirmLabel: "Delete", danger: true })) {
        const saveRes = commitDataUpdate((draft) => {
          draft.customFoods = (draft.customFoods || []).filter((c) => c.id !== cfId);
          return draft;
        }, { actionLabel: "delete custom food" });
        if (saveRes.success) {
          const listEl = document.querySelector("#custom-foods-list");
          if (listEl) listEl.innerHTML = customFoodsListItemsHtml(customFoodSearchQuery);
        }
      }
      return;
    }

    const editMusclesBtn = event.target.closest("[data-edit-exercise-muscles]");
    if (editMusclesBtn) {
      editingExerciseMusclesIndex = Number(editMusclesBtn.dataset.editExerciseMuscles);
      openModal("muscle_mapping");
      return;
    }

    if (event.target.id === "btn-save-muscle-mapping") {
      const exIdx = Number(event.target.dataset.exIdx);
      if (editingWorkoutSession?.exercises?.[exIdx]) {
        const primary = [];
        const secondary = [];
        const selects = document.querySelectorAll("[data-muscle-role-select]");
        selects.forEach((sel) => {
          const mId = sel.dataset.muscleRoleSelect;
          if (sel.value === "primary") primary.push(mId);
          else if (sel.value === "secondary") secondary.push(mId);
        });
        editingWorkoutSession.exercises[exIdx].muscleMapping = { primary, secondary };
        closeModal();
        layout();
      }
      return;
    }

    if (event.target.id === "btn-create-custom-ex" || event.target.id === "btn-show-add-custom-form") {
      editingCustomExerciseId = null;
      openModal("custom_exercise_form");
      return;
    }

    const editCeBtn = event.target.closest("[data-edit-ce-id]");
    if (editCeBtn) {
      editingCustomExerciseId = editCeBtn.dataset.editCeId;
      openModal("custom_exercise_form");
      return;
    }

    const deleteCeBtn = event.target.closest("[data-delete-ce-id]");
    if (deleteCeBtn && await showConfirmDialog({ title: "Delete custom exercise", message: "Delete this custom exercise definition? (Existing workout records will not be altered)", confirmLabel: "Delete", danger: true })) {
      const ceId = deleteCeBtn.dataset.deleteCeId;
      const res = commitDataUpdate((draft) => {
        draft.customExercises = (draft.customExercises || []).filter((c) => c.id !== ceId);
        return draft;
      }, { actionLabel: "delete custom exercise" });
      if (res.success) {
        openModal("custom_exercises_manager");
      }
      return;
    }

    const exportBtn = event.target.closest("[data-export]");
    if (exportBtn) {
      const type = exportBtn.dataset.export;
      if (type === "json") {
        download(`lean-mode-backup-${localDate()}.json`, JSON.stringify(data, null, 2), "application/json");
      } else if (type === "full-json") {
        try {
          const allAttachments = await getAllAttachments();
          const attachmentCount = Object.keys(allAttachments).length;
          let approxBytes = 0;
          for (const item of Object.values(allAttachments)) {
            approxBytes += (item.data ? item.data.length : 0) + 120;
          }
          const approxMb = (approxBytes / (1024 * 1024)).toFixed(2);

          const confirmed = await showConfirmDialog({
            title: "Large Full Backup Export",
            message: `Full Backup contains ${attachmentCount} meal photo(s) (approx. ${approxMb} MB). Generating this export may require substantial browser memory. Continue?`,
            confirmLabel: "Export Backup"
          });
          if (!confirmed) return;

          const fullBackupPayload = {
            ...data,
            version: CURRENT_SCHEMA_VERSION,
            attachments: allAttachments
          };

          const jsonStr = JSON.stringify(fullBackupPayload, null, 2);
          const blob = new Blob([jsonStr], { type: "application/json" });
          const objectUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = objectUrl;
          link.download = `lean-mode-full-backup-${localDate()}.json`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        } catch (err) {
          showToast("Failed to export full backup: " + err.message, "error");
        }
      } else if (type === "foods") {
        download(`lean-mode-foods-${localDate()}.csv`, csv(data.entries), "text/csv");
      } else if (type === "workouts") {
        download(`lean-mode-workouts-${localDate()}.csv`, csv(data.workouts), "text/csv");
      } else if (type === "measurements") {
        download(`lean-mode-measurements-${localDate()}.csv`, csv(data.measurements), "text/csv");
      }
      return;
    }

    if (event.target.id === "btn-export-corrupt-raw") {
      const raw = getRawStoredData();
      if (raw === null || raw === undefined) {
        showToast("No preserved raw storage data found to export.", "info");
        return;
      }
      download(`lean-mode-raw-recovery-${localDate()}.txt`, String(raw), "text/plain");
      return;
    }

    if (event.target.id === "btn-create-snapshot") {
      const res = createRecoverySnapshot(data, "manual");
      if (res.success) {
        showToast(
          res.skipped
            ? `An up-to-date emergency snapshot already exists (${res.timestamp}).`
            : `Emergency recovery snapshot saved (${res.timestamp}).`,
          "success"
        );
        layout();
      } else {
        showToast("Snapshot creation failed: " + res.error, "error");
      }
      return;
    }

    if (event.target.id === "btn-restore-snapshot") {
      if (!await showConfirmDialog({ title: "Restore emergency snapshot", message: "Restore data from the latest saved emergency snapshot? Meal photos in IndexedDB will not be deleted.", confirmLabel: "Restore" })) {
        return;
      }
      const res = restoreRecoverySnapshot();
      if (res.success) {
        data = res.data;
        lastSaveError = null;
        showToast(`Data restored from snapshot (${res.timestamp}).`, "success");
        activeView = "today";
        layout();
      } else {
        showToast("Failed to restore snapshot: " + res.error, "error");
      }
      return;
    }

    if (event.target.id === "btn-discard-corrupt-reset") {
      if (!await showConfirmDialog({ title: "Discard corrupted data", message: "This discards the corrupted localStorage payload and starts fresh. Export Raw Data first if you want a copy. IndexedDB meal photos will NOT be deleted.", confirmLabel: "Discard & Reset", danger: true })) {
        return;
      }
      const res = discardCorruptedDataAndReset();
      if (res.success) {
        data = res.data;
        lastSaveError = null;
        activeView = "today";
        layout();
      } else {
        showToast("Failed to reset storage: " + res.error, "error");
      }
      return;
    }

    if (event.target.id === "btn-dismiss-save-error") {
      lastSaveError = null;
      updateStorageBannerInPlace();
      return;
    }

    if (event.target.id === "btn-dismiss-quota-warning") {
      dismissedQuotaWarning = true;
      updateStorageBannerInPlace();
      return;
    }

    if (event.target.id === "btn-dismiss-sw-update") {
      dismissedSwUpdate = true;
      updateStorageBannerInPlace();
      return;
    }

    if (event.target.id === "btn-show-more-foods") {
      todayFoodVisibleLimit += FOOD_LOG_PAGE_SIZE;
      layout();
      return;
    }

    if (event.target.id === "btn-reload-sw-update") {
      if (waitingServiceWorker) {
        waitingServiceWorker.postMessage({ type: "SKIP_WAITING" });
      } else if (typeof location !== "undefined") {
        location.reload();
      }
      return;
    }

    if (event.target.id === "btn-check-attachments") {
      const resEl = document.querySelector("#photo-diagnostics-results");
      if (resEl) {
        resEl.classList.remove("hidden");
        resEl.innerHTML = "Scanning local photo storage...";
        try {
          const diag = await getAttachmentDiagnostics(data.entries);
          if (!diag.isAvailable) {
            resEl.innerHTML = `<p style="color:#ef4444; margin:4px 0;">IndexedDB is unavailable or encountered an error.</p>`;
          } else {
            const orphanListHtml = diag.orphanedCount > 0
              ? `<div style="margin:8px 0; padding:8px; background:var(--paper); border:1px solid var(--line); border-radius:8px;">
                  <strong style="font-size:12px;">Orphaned Attachment IDs (${diag.orphanedCount}):</strong>
                  <div style="font-size:11px; color:var(--muted); word-break:break-all; margin:4px 0 8px;">${diag.orphanedIds.map((id) => esc(id)).join(", ")}</div>
                  <button type="button" class="button danger-button small-button" id="btn-cleanup-orphans">Review &amp; Delete ${diag.orphanedCount} Orphaned Photo(s)</button>
                </div>`
              : "";
            const missingListHtml = diag.missingCount > 0
              ? `<div style="margin:6px 0; font-size:11px; color:#b45309;">
                  <strong>Missing References (${diag.missingCount}):</strong> ${diag.missingIds.map((id) => esc(id)).join(", ")} (food logs preserved)
                </div>`
              : "";
            resEl.innerHTML = `
              <ul style="list-style:none; padding-left:0; margin:6px 0; line-height:1.6;">
                <li><strong>Total Stored Attachments:</strong> ${diag.totalAttachments}</li>
                <li><strong>Active / Referenced:</strong> ${diag.referencedCount}</li>
                <li><strong>Orphaned (Unreferenced):</strong> ${diag.orphanedCount}</li>
                <li><strong>Missing References:</strong> ${diag.missingCount}</li>
              </ul>
              ${orphanListHtml}
              ${missingListHtml}
              <small style="display:block; margin-top:4px;">(Read-only diagnostics until you explicitly confirm cleanup. Referenced photos and food logs are never altered.)</small>
            `;
          }
        } catch (err) {
          resEl.innerHTML = `<p style="color:#ef4444; margin:4px 0;">Failed to run diagnostics: ${esc(err.message)}</p>`;
        }
      }
      return;
    }

    if (event.target.id === "btn-toggle-goal-override") {
      const panel = document.querySelector("#goal-override-panel");
      const btn = document.querySelector("#btn-toggle-goal-override");
      if (panel && btn) {
        const nextHidden = !panel.hidden;
        panel.hidden = nextHidden;
        btn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      }
      return;
    }

    if (event.target.id === "btn-use-auto-goal") {
      const formEl = document.querySelector("#profile-form");
      const modeInput = document.querySelector("#profile-goal-mode");
      const selEl = document.querySelector("#profile-goal-select");
      const panel = document.querySelector("#goal-override-panel");
      const toggleBtn = document.querySelector("#btn-toggle-goal-override");
      if (modeInput) modeInput.value = "auto";
      if (formEl) {
        const fd = new FormData(formEl);
        const draftProfile = { ...data.profile, ...Object.fromEntries(fd.entries()), goalMode: "auto" };
        const resolved = resolveProfileGoal(draftProfile);
        if (selEl) selEl.value = resolved.goal;
        const lbl = document.querySelector("#goal-status-label");
        const bdg = document.querySelector("#goal-status-badge");
        const rsn = document.querySelector("#goal-status-reason");
        if (lbl) lbl.textContent = resolved.label;
        if (bdg) bdg.textContent = "Auto-suggested";
        if (rsn) rsn.textContent = resolved.recommendation.reason;
        const calBody = document.querySelector("#calorie-info-popover-body");
        if (calBody) calBody.innerHTML = calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(draftProfile));
      }
      if (panel) panel.hidden = true;
      toggleBtn?.setAttribute("aria-expanded", "false");
      return;
    }

    if (event.target.id === "btn-calorie-info") {
      const popover = document.querySelector("#calorie-info-popover");
      const btn = document.querySelector("#btn-calorie-info");
      if (popover && btn) {
        const nextHidden = !popover.hidden;
        popover.hidden = nextHidden;
        btn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      }
      return;
    }

    if (event.target.id === "btn-calorie-info-close") {
      const popover = document.querySelector("#calorie-info-popover");
      const btn = document.querySelector("#btn-calorie-info");
      if (popover) popover.hidden = true;
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        btn.focus();
      }
      return;
    }

    if (event.target.id === "btn-use-suggested-calories") {
      const suggested = event.target.dataset.suggestedCalories;
      const inputEl = document.querySelector("#profile-target-calories");
      if (inputEl && suggested) {
        inputEl.value = suggested;
        inputEl.focus();
      }
      return;
    }

    if (event.target.id === "btn-macro-info") {
      const popover = document.querySelector("#macro-info-popover");
      const btn = document.querySelector("#btn-macro-info");
      if (popover && btn) {
        const nextHidden = !popover.hidden;
        popover.hidden = nextHidden;
        btn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      }
      return;
    }

    if (event.target.id === "btn-macro-info-close") {
      const popover = document.querySelector("#macro-info-popover");
      const btn = document.querySelector("#btn-macro-info");
      if (popover) popover.hidden = true;
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        btn.focus();
      }
      return;
    }

    const openCaloriePopover = document.querySelector("#calorie-info-popover");
    if (openCaloriePopover && !openCaloriePopover.hidden && !openCaloriePopover.contains(event.target) && event.target.id !== "btn-calorie-info") {
      openCaloriePopover.hidden = true;
      document.querySelector("#btn-calorie-info")?.setAttribute("aria-expanded", "false");
    }

    const openMacroPopover = document.querySelector("#macro-info-popover");
    if (openMacroPopover && !openMacroPopover.hidden && !openMacroPopover.contains(event.target) && event.target.id !== "btn-macro-info") {
      openMacroPopover.hidden = true;
      document.querySelector("#btn-macro-info")?.setAttribute("aria-expanded", "false");
    }

    if (event.target.id === "btn-tdee-info") {
      const popover = document.querySelector("#tdee-info-popover");
      const btn = document.querySelector("#btn-tdee-info");
      if (popover && btn) {
        const nextHidden = !popover.hidden;
        popover.hidden = nextHidden;
        btn.setAttribute("aria-expanded", nextHidden ? "false" : "true");
      }
      return;
    }

    if (event.target.id === "btn-tdee-info-close") {
      const popover = document.querySelector("#tdee-info-popover");
      const btn = document.querySelector("#btn-tdee-info");
      if (popover) popover.hidden = true;
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        btn.focus();
      }
      return;
    }

    const openTdeePopover = document.querySelector("#tdee-info-popover");
    if (openTdeePopover && !openTdeePopover.hidden && !openTdeePopover.contains(event.target) && event.target.id !== "btn-tdee-info") {
      openTdeePopover.hidden = true;
      document.querySelector("#btn-tdee-info")?.setAttribute("aria-expanded", "false");
    }

    if (event.target.id === "btn-cleanup-orphans") {
      try {
        const diag = await getAttachmentDiagnostics(data.entries);
        if (!diag.isAvailable) {
          showToast("IndexedDB is unavailable for cleanup.", "error");
          return;
        }
        if (diag.orphanedCount === 0) {
          showToast("No orphaned photos remain to delete.", "info");
          document.querySelector("#btn-check-attachments")?.click();
          return;
        }
        const confirmed = await showConfirmDialog({
          title: "Delete Orphaned Photos",
          message: `Delete ${diag.orphanedCount} unreferenced photo(s) from IndexedDB? Referenced photos and food log entries will NOT be affected.`,
          confirmLabel: "Delete Orphans",
          danger: true
        });
        if (!confirmed) return;

        const cleanRes = await cleanupOrphanedAttachments(diag.orphanedIds, () => data.entries);
        const parts = [`Deleted ${cleanRes.deletedIds.length} orphaned photo(s).`];
        if (cleanRes.skippedReferencedIds.length > 0) {
          parts.push(`Skipped ${cleanRes.skippedReferencedIds.length} newly referenced photo(s).`);
        }
        if (cleanRes.failedIds.length > 0) {
          parts.push(`Failed to delete ${cleanRes.failedIds.length} photo(s).`);
        }
        showToast(parts.join(" "), cleanRes.failedIds.length > 0 ? "error" : "success");
        document.querySelector("#btn-check-attachments")?.click();
      } catch (err) {
        showToast("Orphan cleanup failed: " + err.message, "error");
      }
      return;
    }

    if (event.target.id === "toggle-cardio-insight") {
      const panel = document.querySelector("#cardio-insight-panel");
      if (panel) panel.classList.toggle("hidden");
      return;
    }

    if (event.target.id === "remove-photo") {
      pendingPhotoData = "REMOVE";
      document.querySelector("#photo-preview-wrap")?.classList.add("hidden");
      const preview = document.querySelector("#photo-preview");
      if (preview) preview.src = "";
      document.querySelector("#photo-picker-label").textContent = "Attach meal photo (stays on device)";
      return;
    }

    if (event.target.closest("[data-reset]") && await showConfirmDialog({ title: "Reset all local data", message: "This permanently removes all local LEAN MODE data. Existing meal photos in IndexedDB will NOT be deleted.", confirmLabel: "Reset Device", danger: true })) {
      const st = getStorageStatus();
      if (!st.isCorrupted && !st.isUnsupportedFuture) {
        createRecoverySnapshot(data, "pre-reset");
      }
      const res = commitDataUpdate(blankData(), { force: true, actionLabel: "reset local data" });
      if (res.success) {
        clearQuarantinedData();
        activeView = "today";
        layout();
      }
      return;
    }

    // Backup Merge vs Replace handlers
    const fileInput = document.querySelector("#import-file");
    if (fileInput && fileInput.files && fileInput.files[0]) {
      if (event.target.id === "btn-merge-import") {
        const st = getStorageStatus();
        if (st.isCorrupted || st.isUnsupportedFuture) {
          showToast("Cannot merge while storage is in recovery mode or uses a newer schema. Export Raw Data, Restore a Snapshot, or use Replace All Data instead.", "error");
          return;
        }
        const reader = new FileReader();
        reader.onerror = () => showToast("Failed to read backup file.", "error");
        reader.onload = async () => {
          try {
            const parsed = JSON.parse(reader.result);
            const validation = validateBackup(parsed);
            if (!validation.valid) {
              showToast("Backup validation failed: " + validation.error, "error");
              return;
            }

            // 1. Pre-merge snapshot of persisted valid state (non-destructive if quota fails)
            createRecoverySnapshot(data, "pre-merge");

            // 2. Transactional attachment batch import with conflict preflight
            if (parsed.attachments && typeof parsed.attachments === "object") {
              const attachRes = await importAttachments(parsed.attachments);
              if (!attachRes.success) {
                showToast("Attachment import aborted: " + attachRes.error, "error");
                return;
              }
            }

            // 3. Atomic structured data merge & persistence
            const res = commitDataUpdate((draft) => mergeData(draft, parsed), { actionLabel: "merge imported backup" });
            if (res.success) {
              showToast("Backup merged successfully without duplicates.", "success");
              activeView = "today";
              layout();
            }
          } catch (e) {
            showToast("Invalid backup file: " + e.message, "error");
          }
        };
        reader.readAsText(fileInput.files[0]);
        return;
      }

      if (event.target.id === "btn-replace-import") {
        const reader = new FileReader();
        reader.onerror = () => showToast("Failed to read backup file.", "error");
        reader.onload = async () => {
          try {
            const parsed = JSON.parse(reader.result);
            const validation = validateBackup(parsed);
            if (!validation.valid) {
              showToast("Backup validation failed: " + validation.error, "error");
              return;
            }
            if (!await showConfirmDialog({ title: "Replace all local data", message: "This will REPLACE all current records with the validated backup file. Existing data will be overwritten (IndexedDB meal photos are preserved).", confirmLabel: "Replace Data", danger: true })) return;

            // 1. Pre-replace snapshot when current storage is valid
            const st = getStorageStatus();
            if (!st.isCorrupted && !st.isUnsupportedFuture) {
              createRecoverySnapshot(data, "pre-replace");
            }

            // 2. Transactional attachment batch import with conflict preflight
            if (parsed.attachments && typeof parsed.attachments === "object") {
              const attachRes = await importAttachments(parsed.attachments);
              if (!attachRes.success) {
                showToast("Attachment import aborted: " + attachRes.error, "error");
                return;
              }
            }

            // 3. Atomic structured data replacement (explicit user recovery allowed via force:true)
            const replacedCandidate = mergeData(blankData(), parsed);
            const res = commitDataUpdate(replacedCandidate, { force: true, actionLabel: "replace data with backup" });
            if (res.success) {
              clearQuarantinedData();
              showToast("Backup restored successfully.", "success");
              activeView = "today";
              layout();
            }
          } catch (e) {
            showToast("Invalid backup file: " + e.message, "error");
          }
        };
        reader.readAsText(fileInput.files[0]);
        return;
      }
    }

    // Multi-app CSV Import (Hevy, Strong, FitNotes)
    const csvFileInput = document.querySelector("#import-csv-file");
    if (event.target.id === "btn-import-csv") {
      if (!csvFileInput || !csvFileInput.files || !csvFileInput.files[0]) {
        showToast("Please choose a CSV file first.", "error");
        return;
      }
      const reader = new FileReader();
      reader.onerror = () => showToast("Failed to read CSV file.", "error");
      reader.onload = () => {
        try {
          const result = importWorkoutCSV(reader.result, data.customExercises);
          if (result.workouts.length === 0) {
            showToast("No valid workout sessions could be found or imported from this CSV.", "error");
            return;
          }
          const { uniqueWorkouts, skippedDuplicates } = deduplicateImportedWorkouts(result.workouts, data.workouts || []);
          if (uniqueWorkouts.length === 0) {
            showToast(`All ${result.workouts.length} workout session(s) in this CSV already exist. No duplicate sessions were imported.`, "info");
            return;
          }
          const st = getStorageStatus();
          if (!st.isCorrupted && !st.isUnsupportedFuture) {
            createRecoverySnapshot(data, "pre-csv-import");
          }
          const res = commitDataUpdate((draft) => {
            draft.workouts = [...(draft.workouts || []), ...uniqueWorkouts];
            if (result.customExercises && result.customExercises.length > 0) {
              draft.customExercises = [...(draft.customExercises || []), ...result.customExercises];
            }
            return draft;
          }, { actionLabel: "import CSV workouts" });
          if (res.success) {
            const skippedNote = skippedDuplicates > 0 ? ` (${skippedDuplicates} duplicate session(s) skipped)` : "";
            showToast(`Successfully imported ${uniqueWorkouts.length} workout sessions and ${result.customExercises.length} custom exercises!${skippedNote}`, "success");
            activeView = "workouts";
            layout();
          }
        } catch (err) {
          showToast("Failed to import CSV: " + err.message, "error");
        }
      };
      reader.readAsText(csvFileInput.files[0]);
      return;
    }
  });

  // Non-destructive targeted update for food estimation input without full DOM re-render
  document.addEventListener("input", (event) => {
    if (event.target.id === "profile-goal-select") {
      const modeInput = document.querySelector("#profile-goal-mode");
      const formEl = document.querySelector("#profile-form");
      if (modeInput) modeInput.value = "manual";
      if (formEl) {
        const fd = new FormData(formEl);
        const draftProfile = { ...data.profile, ...Object.fromEntries(fd.entries()), goalMode: "manual", goal: event.target.value };
        const resolved = resolveProfileGoal(draftProfile);
        const lbl = document.querySelector("#goal-status-label");
        const bdg = document.querySelector("#goal-status-badge");
        const rsn = document.querySelector("#goal-status-reason");
        if (lbl) lbl.textContent = resolved.label;
        if (bdg) bdg.textContent = "Manually selected";
        if (rsn) rsn.textContent = `Manual goal override active. Automatic suggestion based on current profile: ${resolved.recommendation.label}.`;
        const calBody = document.querySelector("#calorie-info-popover-body");
        if (calBody) calBody.innerHTML = calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(draftProfile));
      }
      return;
    }

    if (event.target.closest("#profile-form") && ["weight", "height", "age", "sex", "activity", "weightTarget"].includes(event.target.name)) {
      const formEl = document.querySelector("#profile-form");
      if (formEl) {
        const fd = new FormData(formEl);
        const draftProfile = { ...data.profile, ...Object.fromEntries(fd.entries()) };
        const calBody = document.querySelector("#calorie-info-popover-body");
        if (calBody) {
          calBody.innerHTML = calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(draftProfile));
        }
        const modeInput = document.querySelector("#profile-goal-mode");
        if (modeInput && modeInput.value !== "manual") {
          const resolved = resolveProfileGoal({ ...draftProfile, goalMode: "auto" });
          const selEl = document.querySelector("#profile-goal-select");
          const lbl = document.querySelector("#goal-status-label");
          const bdg = document.querySelector("#goal-status-badge");
          const rsn = document.querySelector("#goal-status-reason");
          if (selEl) selEl.value = resolved.goal;
          if (lbl) lbl.textContent = resolved.label;
          if (bdg) bdg.textContent = "Auto-suggested";
          if (rsn) rsn.textContent = resolved.recommendation.reason;
        }
      }
      return;
    }

    if (event.target.id === "custom-food-search") {
      customFoodSearchQuery = event.target.value;
      const listEl = document.querySelector("#custom-foods-list");
      if (listEl) {
        listEl.innerHTML = customFoodsListItemsHtml(customFoodSearchQuery);
      }
      return;
    }

    if (event.target.id === "food-name") {
      const val = event.target.value;
      const est = estimateFood(val, data.customFoods);
      const container = document.querySelector("#estimate-preview");
      if (container) {
        container.innerHTML = estimatePreviewHtml(est);
      }
    }

    // Update numbers when food-amount (milk, dal, curries, etc.) changes without losing focus!
    if (event.target.id === "food-amount") {
      const name = document.querySelector("#food-name")?.value || "";
      const est = estimateFood(name, data.customFoods);
      if (est && est.quantityUnit) {
        const amount = Number(event.target.value || est.baseAmount);
        const values = calculateScaledNutrition(est, amount);
        const valuesWrap = document.querySelector("#estimate-values");
        if (valuesWrap) {
          valuesWrap.innerHTML = `<strong>${number(values.calories)} <small>kcal</small></strong>
          <p>P ${number(values.protein)}g · C ${number(values.carbs)}g · F ${number(values.fat)}g · Fi ${number(values.fibre)}g</p>`;
        }
        document.querySelectorAll(".amount-chip").forEach((btn) => {
          const p = Number(btn.dataset.setAmount);
          btn.classList.toggle("active", Math.abs(p - amount) < 0.001);
        });
      }
      return;
    }

    // Live update set inputs in workout editor without losing DOM focus
    const setFieldInput = event.target.closest("[data-set-field]");
    if (setFieldInput && editingWorkoutSession) {
      const field = setFieldInput.dataset.setField;
      const exIdx = Number(setFieldInput.dataset.exIdx);
      const setIdx = Number(setFieldInput.dataset.setIdx);
      const setObj = editingWorkoutSession.exercises?.[exIdx]?.sets?.[setIdx];
      if (setObj) {
        if (field === "reps") setObj.reps = setFieldInput.value !== "" ? Number(setFieldInput.value) : "";
        else if (field === "weight") setObj.weight = setFieldInput.value !== "" ? Number(setFieldInput.value) : "";
        else if (field === "effort") setObj.effort = setFieldInput.value;
      }
      return;
    }

    // Live filter in exercise picker
    if (event.target.id === "picker-search-input") {
      pickerSearchQuery = event.target.value;
      const modalElem = document.querySelector("#modal-exercise-picker");
      if (modalElem) {
        modalElem.outerHTML = exercisePickerModalHtml();
        const inp = document.querySelector("#picker-search-input");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      }
      return;
    }
  });

  document.addEventListener("change", (event) => {
    if (event.target.id === "profile-goal-select") {
      const modeInput = document.querySelector("#profile-goal-mode");
      const formEl = document.querySelector("#profile-form");
      if (modeInput) modeInput.value = "manual";
      if (formEl) {
        const fd = new FormData(formEl);
        const draftProfile = { ...data.profile, ...Object.fromEntries(fd.entries()), goalMode: "manual", goal: event.target.value };
        const resolved = resolveProfileGoal(draftProfile);
        const lbl = document.querySelector("#goal-status-label");
        const bdg = document.querySelector("#goal-status-badge");
        const rsn = document.querySelector("#goal-status-reason");
        if (lbl) lbl.textContent = resolved.label;
        if (bdg) bdg.textContent = "Manually selected";
        if (rsn) rsn.textContent = `Manual goal override active. Automatic suggestion based on current profile: ${resolved.recommendation.label}.`;
        const calBody = document.querySelector("#calorie-info-popover-body");
        if (calBody) calBody.innerHTML = calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(draftProfile));
      }
      return;
    }

    if (event.target.closest("#profile-form") && ["sex", "activity"].includes(event.target.name)) {
      const formEl = document.querySelector("#profile-form");
      const calBody = document.querySelector("#calorie-info-popover-body");
      if (formEl && calBody) {
        const fd = new FormData(formEl);
        const draftProfile = { ...data.profile, ...Object.fromEntries(fd.entries()) };
        calBody.innerHTML = calorieRecommendationBodyHtml(assessCalorieTargetRecommendation(draftProfile));
      }
      return;
    }

    if (event.target.id === "active-date") {
      const nextDate = event.target.value;
      if (canUpdateWorkoutInPlace()) {
        updateWorkoutDate(nextDate);
      } else {
        activeDate = nextDate;
        todayFoodVisibleLimit = FOOD_LOG_PAGE_SIZE;
        layout();
      }
    }

    // Mode tab switcher in food form
    if (event.target.name === "entryMode") {
      const isManual = event.target.value === "manual";
      const manualSec = document.querySelector("#manual-section");
      const estimateSec = document.querySelector("#estimate-container");
      if (manualSec) {
        if (isManual) manualSec.classList.remove("hidden");
        else manualSec.classList.add("hidden");
      }
      if (estimateSec) {
        if (isManual) estimateSec.classList.add("hidden");
        else estimateSec.classList.remove("hidden");
      }
    }

    // Handle local food photo selection and client-side compression/preview
    if (event.target.id === "food-photo-input" && event.target.files[0]) {
      const file = event.target.files[0];
      const reader = new FileReader();
      reader.onload = (e) => {
        // Resize client-side via canvas to keep size under 300KB
        const img = new Image();
        img.onload = () => {
          const canvas = document.createElement("canvas");
          const maxDim = 800;
          let w = img.width;
          let h = img.height;
          if (w > h && w > maxDim) {
            h = Math.round((h * maxDim) / w);
            w = maxDim;
          } else if (h > maxDim) {
            w = Math.round((w * maxDim) / h);
            h = maxDim;
          }
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, w, h);
          const compressed = canvas.toDataURL("image/jpeg", 0.75);
          pendingPhotoData = compressed;

          const preview = document.querySelector("#photo-preview");
          if (preview) preview.src = compressed;
          document.querySelector("#photo-preview-wrap")?.classList.remove("hidden");
          document.querySelector("#photo-picker-label").textContent = `${file.name} attached`;
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    }

    if (event.target.id === "import-file" && event.target.files[0]) {
      document.querySelector("#import-file-name").textContent = event.target.files[0].name;
    }

    if (event.target.id === "import-csv-file" && event.target.files[0]) {
      const fnEl = document.querySelector("#import-csv-file-name");
      if (fnEl) fnEl.textContent = event.target.files[0].name;
    }

    if (event.target.id === "select-1rm-ex") {
      selected1RMExercise = event.target.value;
      layout();
    }
  });

  let isSubmitting = false;

  // Form Submissions
  document.addEventListener("submit", async (event) => {
    const formId = event.target.id;
    const handledForms = [
      "food-form",
      "profile-form",
      "workout-editor-form",
      "custom-exercise-form",
      "custom-food-form",
      "modal-form",
      "recovery-config-form"
    ];
    if (!handledForms.includes(formId)) return;

    if (isSubmitting) {
      event.preventDefault();
      return;
    }
    isSubmitting = true;
    const submitBtn = event.target.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;

    try {
    if (event.target.id === "food-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const name = String(form.get("name") || "").trim();
      if (!name) {
        showToast("Please enter a food name.", "error");
        return;
      }
      const mode = form.get("entryMode");
      const existing = data.entries.find((x) => x.id === editId);

      let entryCalories = 0;
      let entryProtein = 0;
      let entryCarbs = 0;
      let entryFat = 0;
      let entryFibre = 0;
      let source = "estimate";
      let matchedItems = [];
      let amountMl = undefined;
      let portionAmount = undefined;
      let portionUnit = undefined;

      const parseStrictNutritionField = (rawVal, { label, required = false, max }) => {
        const str = rawVal === null || rawVal === undefined ? "" : String(rawVal).trim();
        if (str === "") {
          if (required) return { ok: false, error: `Please enter ${label} for manual entry.` };
          return { ok: true, value: 0 };
        }
        const normalizedNum = str.replace(/(\d),(\d)/g, "$1.$2");
        if (!/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(normalizedNum)) {
          return { ok: false, error: `${label} must be a valid finite number.` };
        }
        const num = Number(normalizedNum);
        if (!Number.isFinite(num) || num < 0) {
          return { ok: false, error: `${label} cannot be negative or non-finite.` };
        }
        if (max !== undefined && num > max) {
          return { ok: false, error: `${label} exceeds the maximum allowed per entry (${max}).` };
        }
        return { ok: true, value: num };
      };

      const manualCals = form.get("calories");
      let pendingCustomFood = null;
      if (mode === "manual") {
        const calsCheck = parseStrictNutritionField(manualCals, { label: "Calories", required: true, max: NUTRITION_LIMITS.calories });
        if (!calsCheck.ok) { showToast(calsCheck.error, "error"); return; }
        const protCheck = parseStrictNutritionField(form.get("protein"), { label: "Protein", max: NUTRITION_LIMITS.protein });
        if (!protCheck.ok) { showToast(protCheck.error, "error"); return; }
        const carbCheck = parseStrictNutritionField(form.get("carbs"), { label: "Carbs", max: NUTRITION_LIMITS.carbs });
        if (!carbCheck.ok) { showToast(carbCheck.error, "error"); return; }
        const fatCheck = parseStrictNutritionField(form.get("fat"), { label: "Fat", max: NUTRITION_LIMITS.fat });
        if (!fatCheck.ok) { showToast(fatCheck.error, "error"); return; }
        const fibCheck = parseStrictNutritionField(form.get("fibre"), { label: "Fibre", max: NUTRITION_LIMITS.fibre });
        if (!fibCheck.ok) { showToast(fibCheck.error, "error"); return; }

        entryCalories = calsCheck.value;
        entryProtein = protCheck.value;
        entryCarbs = carbCheck.value;
        entryFat = fatCheck.value;
        entryFibre = fibCheck.value;
        source = "manual";

        // Stage custom food creation for atomic persistence inside commitDataUpdate
        if (form.get("saveCustomFood")) {
          const cfExists = (data.customFoods || []).some((cf) => cf.name.toLowerCase() === name.toLowerCase());
          if (!cfExists) {
            pendingCustomFood = {
              name,
              calories: entryCalories,
              protein: entryProtein,
              carbs: entryCarbs,
              fat: entryFat,
              fibre: entryFibre
            };
          }
          source = "custom";
        }
      } else {
        const estimate = estimateFood(name, data.customFoods);
        if (!estimate) {
          showToast("Could not estimate this food name. Please switch to 'Manual / Custom' to enter nutrition values.", "error");
          return;
        }
        portionAmount = undefined;
        portionUnit = undefined;
        let scaled = estimate;

        if (estimate.quantityUnit) {
          const rawAmt = Number(document.querySelector("#food-amount")?.value || estimate.baseAmount);
          portionAmount = Number.isFinite(rawAmt) && rawAmt > 0 ? rawAmt : estimate.baseAmount;
          portionUnit = estimate.quantityUnit;
          scaled = calculateScaledNutrition(estimate, portionAmount);
          if (estimate.quantityUnit === "ml") {
            amountMl = portionAmount;
          }
        }

        entryCalories = Math.round(scaled.calories);
        entryProtein = Math.round(scaled.protein * 10) / 10;
        entryCarbs = Math.round(scaled.carbs * 10) / 10;
        entryFat = Math.round(scaled.fat * 10) / 10;
        entryFibre = Math.round(scaled.fibre * 10) / 10;
        matchedItems = estimate.matched;
      }

      // Check storage recovery lock BEFORE committing any IndexedDB attachment
      const preSaveStatus = getStorageStatus();
      if (preSaveStatus.isCorrupted || preSaveStatus.isUnsupportedFuture) {
        showToast("Storage is currently locked in recovery mode. Please resolve the recovery banner before saving entries.", "error");
        return;
      }

      // Photo ID management & Immutable Replacement
      let photoId = existing?.photoId || undefined;
      let oldPhotoIdToCleanup = null;

      if (pendingPhotoData === "REMOVE") {
        if (photoId) {
          oldPhotoIdToCleanup = photoId;
        }
        photoId = undefined;
      } else if (pendingPhotoData && pendingPhotoData.startsWith("data:")) {
        // Immutable photo replacement / creation:
        // Always generate a fresh uid for the new attachment. Never overwrite existing attachment under its old ID!
        const newPhotoId = uid();
        const saved = await saveAttachment(newPhotoId, pendingPhotoData, { entryName: name });
        if (!saved) {
          // If attachment saving fails:
          // Do not create a phantom photoId.
          // Keep the food form open with its entered values intact.
          // Clearly inform the user that the photo could not be saved.
          showToast("Failed to save meal photo to local storage. Your food entry was not saved. Please retry or remove the photo.", "error");
          return;
        }
        if (existing?.photoId && existing.photoId !== newPhotoId) {
          oldPhotoIdToCleanup = existing.photoId;
        }
        photoId = newPhotoId;
      }

      let formattedName = name;
      if (portionUnit && portionAmount) {
        const unitLabel = portionUnit === "ml" ? "ml" : portionUnit.replace("(s)", portionAmount === 1 ? "" : "s");
        if (!name.toLowerCase().includes(unitLabel.toLowerCase())) {
          formattedName = `${name} (${portionAmount} ${unitLabel})`;
        }
      }

      const entry = {
        id: editId || uid(),
        date: existing?.date || activeDate,
        name: formattedName,
        meal: "Food log",
        calories: entryCalories,
        protein: entryProtein,
        carbs: entryCarbs,
        fat: entryFat,
        fibre: entryFibre,
        source,
        estimateItems: matchedItems,
        amountMl,
        amount: portionAmount,
        quantityUnit: portionUnit,
        photoId,
        updatedAt: new Date().toISOString()
      };

      const targetEditId = editId;
      const saveRes = commitDataUpdate((draft) => {
        draft.entries = targetEditId
          ? (draft.entries || []).map((x) => (x.id === targetEditId ? entry : x))
          : [...(draft.entries || []), entry];
        if (pendingCustomFood) {
          const existsInDraft = (draft.customFoods || []).some(
            (cf) => cf.name.toLowerCase() === pendingCustomFood.name.toLowerCase()
          );
          if (!existsInDraft) {
            draft.customFoods = [...(draft.customFoods || []), pendingCustomFood];
          }
        }
        return draft;
      }, { actionLabel: "save food entry" });

      if (!saveRes.success) {
        // Keep form open and do not delete oldPhotoIdToCleanup
        return;
      }

      activeDate = entry.date;
      activeView = "today";
      editId = null;
      pendingPhotoData = null;
      layout();

      // Safe post-persistence attachment cleanup:
      // Only delete the old attachment if no remaining entry in data.entries references it!
      if (oldPhotoIdToCleanup) {
        const remainingRefs = countAttachmentReferences(oldPhotoIdToCleanup, data.entries);
        if (remainingRefs === 0) {
          try {
            await deleteAttachment(oldPhotoIdToCleanup);
          } catch (err) {
            console.warn("Failed to clean up replaced attachment:", err);
          }
        }
      }
    }

    if (event.target.id === "profile-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const profileUpdates = Object.fromEntries(form.entries());
      const normalizedTarget = normalizeWeightTarget(profileUpdates.weightTarget);
      if (normalizedTarget === null) {
        showToast("Target Weight must be between 20 and 400 kg (or leave blank).", "error");
        return;
      }
      profileUpdates.weightTarget = normalizedTarget;
      const normalizedLevel = normalizeTraineeLevel(profileUpdates.traineeLevel);
      if (normalizedLevel === null) {
        showToast("Invalid training level selected.", "error");
        return;
      }
      const normalizedProg = normalizeProgressionMode(profileUpdates.progressionMode);
      if (normalizedProg === null) {
        showToast("Invalid progression mode selected.", "error");
        return;
      }
      profileUpdates.traineeLevel = normalizedLevel;
      profileUpdates.progressionMode = normalizedProg;
      profileUpdates.goalMode = profileUpdates.goalMode === "manual" ? "manual" : "auto";
      if (profileUpdates.goalMode === "auto") {
        profileUpdates.goal = recommendGoalFromProfile({ ...data.profile, ...profileUpdates }).goal;
      } else if (!["maintain", "cut", "gain"].includes(profileUpdates.goal)) {
        profileUpdates.goal = "maintain";
      }
      const res = commitDataUpdate((draft) => {
        draft.profile = { ...draft.profile, ...profileUpdates };
        return draft;
      }, { actionLabel: "save profile" });
      if (res.success) {
        activeView = "today";
        layout();
      }
    }

    if (event.target.id === "workout-editor-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const workoutDate = form.get("date");

      if (!workoutDate) {
        showToast("Workout date is required.", "error");
        return;
      }
      if (workoutDate > localDate()) {
        showToast("Workout date cannot be in the future.", "error");
        return;
      }

      const title = (form.get("title") || "").trim();
      if (!title) {
        showToast("Session title is required.", "error");
        return;
      }

      const existingIdx = data.workouts.findIndex((w) => w.id === editingWorkoutSession.id);
      const existing = existingIdx >= 0 ? data.workouts[existingIdx] : null;

      // Calculate baseline sets on workoutDate before mutation
      const beforeSets = calculateUnfilteredMuscleSets(data.workouts, workoutDate);

      // Preserve original createdAt on edits, or assign new ISO timestamp on creation
      const createdAt = existing?.createdAt || editingWorkoutSession.createdAt || new Date().toISOString();
      const isLegacy = existing ? (existing.isLegacy === true) : false;

      // Recalculate loggingStatus using immutable createdAt and session date
      const loggingStatus = evaluateLoggingStatus(workoutDate, createdAt, localDate());

      // Clean up valid sets from exercises
      const cleanExercises = (editingWorkoutSession.exercises || []).map((ex) => ({
        id: ex.id || uid(),
        exerciseId: ex.exerciseId || uid(),
        name: ex.name,
        category: ex.category || "General",
        isCustom: Boolean(ex.isCustom),
        muscleMapping: {
          primary: Array.isArray(ex.muscleMapping?.primary) ? ex.muscleMapping.primary : [],
          secondary: Array.isArray(ex.muscleMapping?.secondary) ? ex.muscleMapping.secondary : []
        },
        sets: (ex.sets || [])
          .filter((s) => s.reps !== "" && s.reps !== null && s.reps !== undefined && Number.isFinite(Number(s.reps)) && Number(s.reps) > 0)
          .map((s) => ({
            id: s.id || uid(),
            reps: Number(s.reps),
            weight: s.weight !== "" && s.weight !== null && s.weight !== undefined && Number.isFinite(Number(s.weight)) ? Number(s.weight) : "",
            effort: s.effort ? String(s.effort).trim() : ""
          }))
      }));

      const workoutRecord = {
        ...editingWorkoutSession,
        id: editingWorkoutSession.id || uid(),
        date: workoutDate,
        time: form.get("time") || null,
        title,
        type: form.get("type") || "Gym",
        minutes: form.get("minutes") !== "" && form.get("minutes") !== null ? Number(form.get("minutes")) : "",
        distance: form.get("distance") !== "" && form.get("distance") !== null ? Number(form.get("distance")) : "",
        note: (form.get("note") || "").trim(),
        createdAt,
        loggingStatus,
        isLegacy,
        exercises: cleanExercises
      };

      workoutRecord.detailStatus = getWorkoutDetailStatus(workoutRecord);
      workoutRecord.hasDetailedMuscles = workoutRecord.detailStatus === "detailed";

      const saveRes = commitDataUpdate((draft) => {
        const list = Array.isArray(draft.workouts) ? [...draft.workouts] : [];
        const idx = list.findIndex((w) => w.id === workoutRecord.id);
        if (idx >= 0) {
          list[idx] = workoutRecord;
        } else {
          list.unshift(workoutRecord);
        }
        draft.workouts = list;
        return draft;
      }, { actionLabel: "save workout session" });

      if (!saveRes.success) {
        pendingActivationEvent = null;
        return;
      }

      // Calculate updated sets on workoutDate after persistence succeeded
      const afterSets = calculateUnfilteredMuscleSets(data.workouts, workoutDate);
      const newlyActivated = evaluateWorkoutSaveActivation(beforeSets, afterSets, CANONICAL_MUSCLES);

      if (newlyActivated.length > 0) {
        pendingActivationEvent = {
          id: uid(),
          date: workoutDate,
          muscleIds: newlyActivated,
          consumed: false
        };
      } else {
        pendingActivationEvent = null;
      }

      editingWorkoutSession = null;
      activeView = "workouts";
      activeDate = workoutDate;
      layout();
      return;
    }

    if (event.target.id === "custom-food-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const values = Object.fromEntries(form.entries());
      const cfId = event.target.dataset.editCfId || null;
      const validation = validateAndNormalizeCustomFoodInput(values, data.customFoods || [], cfId);
      if (!validation.valid) {
        showToast(validation.error, "error");
        return;
      }
      const saveRes = commitDataUpdate((draft) => {
        if (!Array.isArray(draft.customFoods)) draft.customFoods = [];
        if (cfId) {
          draft.customFoods = draft.customFoods.map((cf) =>
            cf.id === cfId ? { ...cf, ...validation.customFood, id: cf.id } : cf
          );
        } else {
          draft.customFoods.push({
            id: `cf_${uid()}`,
            ...validation.customFood
          });
        }
        return draft;
      }, { actionLabel: "save custom food" });
      if (!saveRes.success) return;
      closeModal();
      openModal("custom_foods_manager");
      return;
    }

    if (event.target.id === "custom-exercise-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const ceId = event.target.dataset.ceId;
      const name = (form.get("name") || "").trim();
      if (!name) {
        showToast("Exercise name is required.", "error");
        return;
      }
      const category = form.get("category") || "Other";

      const defaultPrimary = [];
      const defaultSecondary = [];
      for (const m of CANONICAL_CATALOG) {
        const role = form.get(`muscle_${m.id}`);
        if (role === "primary") defaultPrimary.push(m.id);
        else if (role === "secondary") defaultSecondary.push(m.id);
      }

      if (defaultPrimary.length === 0) {
        showToast("Please select at least one primary muscle for this exercise.", "error");
        return;
      }

      if (!ceId) {
        const nameLower = name.toLowerCase();
        const existingCe = (data.customExercises || []).find((c) => (c.name || "").trim().toLowerCase() === nameLower);
        if (existingCe) {
          showToast(`A custom exercise named "${name}" already exists.`, "error");
          return;
        }
      }

      const saveRes = commitDataUpdate((draft) => {
        if (!Array.isArray(draft.customExercises)) {
          draft.customExercises = [];
        }
        if (ceId) {
          const idx = draft.customExercises.findIndex((c) => c.id === ceId);
          if (idx >= 0) {
            draft.customExercises[idx] = {
              ...draft.customExercises[idx],
              name,
              category,
              defaultPrimary,
              defaultSecondary
            };
          }
        } else {
          draft.customExercises.push({
            id: `ce_${uid()}`,
            name,
            category,
            defaultPrimary,
            defaultSecondary,
            isCustom: true
          });
        }
        return draft;
      }, { actionLabel: "save custom exercise" });

      if (!saveRes.success) return;

      closeModal();
      if (activeView === "workout_editor") {
        openModal("exercise_picker");
      } else {
        openModal("custom_exercises_manager");
      }
      return;
    }

    if (event.target.id === "modal-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const values = Object.fromEntries(form.entries());
      const kind = event.target.dataset.kind;
      const editingId = event.target.dataset.editId;

      if (kind === "measurement") {
        const formEl = event.target;
        const formErrEl = formEl.querySelector("#err-measure-form");
        if (formErrEl) {
          formErrEl.textContent = "";
          formErrEl.hidden = true;
        }
        for (const field of ["date", "weight", "waist", "upperAbdomen"]) {
          const inputEl = formEl.querySelector(`[name="${field}"]`);
          const errEl = formEl.querySelector(`#err-measure-${field}`);
          if (inputEl) inputEl.removeAttribute("aria-invalid");
          if (errEl) {
            errEl.textContent = "";
            errEl.hidden = true;
          }
        }

        const validation = validateMeasurementInput(values);
        if (!validation.valid) {
          if (validation.errors.form && formErrEl) {
            formErrEl.textContent = validation.errors.form;
            formErrEl.hidden = false;
          }
          let firstInvalidInput = null;
          for (const field of ["date", "weight", "waist", "upperAbdomen"]) {
            if (!validation.errors[field]) continue;
            const inputEl = formEl.querySelector(`[name="${field}"]`);
            const errEl = formEl.querySelector(`#err-measure-${field}`);
            if (inputEl) {
              inputEl.setAttribute("aria-invalid", "true");
              if (!firstInvalidInput) firstInvalidInput = inputEl;
            }
            if (errEl) {
              errEl.textContent = validation.errors[field];
              errEl.hidden = false;
            }
          }
          if (firstInvalidInput) firstInvalidInput.focus();
          return;
        }

        const record = normalizeMeasurement({
          id: editingId || uid(),
          ...validation.sanitized
        });
        const saveRes = commitDataUpdate((draft) => {
          draft.measurements = editingId
            ? (draft.measurements || []).map((x) => (x.id === editingId ? record : x))
            : [...(draft.measurements || []), record];
          return draft;
        }, { actionLabel: "save measurement" });
        if (!saveRes.success) return;
      } else {
        const saveRes = commitDataUpdate(data, { actionLabel: "save record" });
        if (!saveRes.success) return;
      }

      closeModal();
      layout();
      return;
    }

    if (event.target.id === "recovery-config-form") {
      event.preventDefault();
      const form = new FormData(event.target);
      const newHours = {};
      for (const m of CANONICAL_CATALOG) {
        const val = Number(form.get(`dur_${m.id}`));
        if (Number.isFinite(val) && val >= 1 && val <= 336) {
          newHours[m.id] = Math.round(val);
        }
      }
      const validatedHours = validateRecoveryHours(newHours);
      const saveRes = commitDataUpdate((draft) => {
        draft.recoveryHours = validatedHours;
        return draft;
      }, { actionLabel: "save recovery settings" });
      if (!saveRes.success) return;
      closeModal();
      layout();
      return;
    }
    } finally {
      isSubmitting = false;
      if (submitBtn) submitBtn.disabled = false;
    }
  });

  // Keyboard accessibility: Escape dismissal, modal Tab focus trap, and Enter/Space on .empty[role="button"]
  document.addEventListener("keydown", (event) => {
    const caloriePopover = document.querySelector("#calorie-info-popover");
    if (caloriePopover && !caloriePopover.hidden && (event.key === "Escape" || event.key === "Esc")) {
      event.preventDefault();
      const wasInside = caloriePopover.contains(document.activeElement);
      caloriePopover.hidden = true;
      const btn = document.querySelector("#btn-calorie-info");
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        if (wasInside) btn.focus();
      }
      return;
    }

    const macroPopover = document.querySelector("#macro-info-popover");
    if (macroPopover && !macroPopover.hidden && (event.key === "Escape" || event.key === "Esc")) {
      event.preventDefault();
      const wasInside = macroPopover.contains(document.activeElement);
      macroPopover.hidden = true;
      const btn = document.querySelector("#btn-macro-info");
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        if (wasInside) btn.focus();
      }
      return;
    }

    const tdeePopover = document.querySelector("#tdee-info-popover");
    if (tdeePopover && !tdeePopover.hidden && (event.key === "Escape" || event.key === "Esc")) {
      event.preventDefault();
      const wasInside = tdeePopover.contains(document.activeElement);
      tdeePopover.hidden = true;
      const btn = document.querySelector("#btn-tdee-info");
      if (btn) {
        btn.setAttribute("aria-expanded", "false");
        if (wasInside) btn.focus();
      }
      return;
    }

    const backdrop = document.querySelector(".modal-backdrop");
    if (backdrop && (event.key === "Escape" || event.key === "Esc")) {
      event.preventDefault();
      closeModal();
      return;
    }

    if (backdrop && event.key === "Tab") {
      const modalEl = backdrop.querySelector(".modal");
      const focusables = getModalFocusableElements(modalEl);
      if (focusables.length === 0) {
        event.preventDefault();
        return;
      }
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const active = document.activeElement;
      if (event.shiftKey) {
        if (active === first || !modalEl.contains(active)) {
          event.preventDefault();
          last.focus();
        }
      } else if (active === last || !modalEl.contains(active)) {
        event.preventDefault();
        first.focus();
      }
      return;
    }

    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      const emptyBtn = event.target?.closest?.('.empty[role="button"][data-action]');
      if (emptyBtn && event.target === emptyBtn) {
        event.preventDefault();
        emptyBtn.click();
      }
    }
  });
}

// Storage persistence & quota monitoring
async function refreshStoragePersistenceAndQuota() {
  if (typeof navigator === "undefined" || !navigator.storage) return;
  storagePersistenceState = await requestPersistentStorage(navigator.storage);
  storageQuotaState = await getStorageQuotaStatus(navigator.storage);
  updateStorageBannerInPlace();
}
refreshStoragePersistenceAndQuota();

// PWA Service Worker Registration & Update Detection
if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
  const skipSw = initialParams?.get("nosw") === "1";
  if (skipSw) {
    navigator.serviceWorker.getRegistrations().then((regs) => {
      for (const reg of regs) reg.unregister();
    }).catch(() => {});
  } else {
    let refreshingSw = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => {
      if (refreshingSw) return;
      refreshingSw = true;
      if (typeof location !== "undefined") location.reload();
    });

    navigator.serviceWorker.register("/sw.js").then((reg) => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        waitingServiceWorker = reg.waiting;
        updateStorageBannerInPlace();
      }
      reg.addEventListener("updatefound", () => {
        const nextWorker = reg.installing;
        if (!nextWorker) return;
        nextWorker.addEventListener("statechange", () => {
          if (nextWorker.state === "installed" && navigator.serviceWorker.controller) {
            waitingServiceWorker = nextWorker;
            dismissedSwUpdate = false;
            updateStorageBannerInPlace();
          }
        });
      });
    }).catch((err) => console.warn("SW registration skipped or failed:", err));
  }
}

// Initial Layout
layout();
