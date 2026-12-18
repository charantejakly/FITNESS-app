# LEAN MODE — System Architecture

## 1. Overview
LEAN MODE is a zero-runtime-dependency, offline-first Single Page Application built with Vanilla JavaScript ES Modules (`"type": "module"`), HTML5, and CSS3, packaged as a PWA and Capacitor Android app (`com.leanmode.tracker`).

## 2. Entry Point & Module Architecture
- **`index.html`**: Defines the `<script type="importmap">` for `"three"` and `"three/addons/"` (pointing to `/src/vendor/three/`), loads `/src/style.css`, and boots `/src/main.js`.
- **`src/main.js`**: Central UI controller rendering the 7 views (`today`, `food`, `profile`, `progress`, `workouts`, `workout_editor`, `data`), modals, accessible `showToast()`/`showConfirmDialog()`, keyboard/A11Y handlers, CSV/JSON import-export, and 3D viewer mount lifecycle.
- **`src/store.js`**: State persistence, schema v3 (`CURRENT_SCHEMA_VERSION = 3`), `DEFAULT_PROFILE`, validation (`validateBackup`, `validateEntry`, `validateWorkout`, `validateMeasurement`, `validateMeasurementInput`), normalization, v1/v2 → v3 migration, corruption quarantine, bounded emergency snapshots (max 2), BMR/TDEE/calorie/goal calculations, `O(N + D)` `calculateProgressAnalytics()`, and `mergeData()`.
- **`src/idb.js`**: IndexedDB wrapper (`lean-mode-db`, object store `attachments`) for meal photo blobs (JPEG Data URLs), reference counting, `getAttachmentDiagnostics()`, atomic batch `importAttachments()`, and `cleanupOrphanedAttachments()`.
- **`src/food-estimator.js`**: Natural-language Indian & common food estimator (52 built-in foods), custom food scaling (`ml`, `g`, count units), `validateAndNormalizeCustomFoodInput()`, `getRecentAndFrequentFoods()`, and `buildQuickLogEntry()`.
- **`src/import-csv.js`**: RFC 4180 CSV parser supporting Hevy, Strong, FitNotes, and generic spreadsheets; deterministic calendar-date parsing; non-fabricated muscle mapping; collision-resistant `generateImportId()`; and `deduplicateImportedWorkouts()`.
- **Training & Anatomy Modules**:
  - `src/muscle-data.js`: Canonical 16-muscle catalog & built-in exercises.
  - `src/anatomy-3d.js`: Three.js v0.160.0 viewer with on-demand `RenderScheduler`, `AnatomyPulseController`, GPU resource disposal, and `clearSharedAnatomyCache()`.
  - `src/anatomy-svg.js` & `src/heatmap.js`: 2D SVG anatomy fallback and 5-band set-volume heatmap.
  - `src/recovery.js`, `src/landmarks.js`, `src/progression.js`, `src/onerm.js`, `src/effort.js`, `src/plates.js`, `src/warmup.js`: Recovery countdowns, RP volume landmarks, progression policies, 1RM tracking, RPE/RIR parsing, plate & warmup calculators.
- **Habits, Trends & Hardware Utilities**:
  - `src/weight-trend.js`: EWMA smoothing, goal forecasting, WHO healthy weight span, and accessible SVG weight/waist trend chart.
  - `src/calorie-ring.js`, `src/habits.js`, `src/navigation.js`, `src/wakelock.js`, `src/sound.js`.

## 3. Data Flow & Storage Architecture
1. **Load:** `loadData()` reads `localStorage["lean-mode-data"]`. Malformed JSON is quarantined via `quarantineCorruptData()` without overwriting user data; valid legacy v1/v2 data is backed up via `createRecoverySnapshot()` and migrated to v3.
2. **Mutate & Persist:** UI changes call `commitDataUpdate(mutatorFn)` which clones state, writes to `localStorage` via `saveData()`, and updates in-memory `data` + DOM only when persistence succeeds.
3. **Photos (`IndexedDB`):** Photos are saved to `attachments` under a fresh `uid()` before the food entry is committed to `localStorage`; old unreferenced blobs are deleted only after `localStorage` persistence succeeds.
4. **Backup & Restore:** Lightweight JSON backups export structured data without photos; Full Backups include an optional `attachments` map exported via Blob download and imported atomically via `importAttachments()`.

## 4. PWA, Service Worker & Capacitor Integration
- **`sw.js` (`lean-mode-v18`)**: Precaches 38 production assets (HTML, manifest, icon, CSS, all `src/*.js`, Three.js vendor files, 2D anatomy PNGs, 3D GLBs) on `install`, deletes obsolete caches on `activate`, and uses network-first with cached fallback on HTTP errors or offline network failures.
- **Build & Android**: `scripts/build.mjs` copies production files into `dist/`; `npx cap sync android` copies `dist/` (`capacitor.config.json` `webDir`) into `android/app/src/main/assets/public/`.
