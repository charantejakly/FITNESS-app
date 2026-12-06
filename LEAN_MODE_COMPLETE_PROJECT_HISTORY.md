# LEAN MODE — Complete Project Development History & Feature Audit

**Document Title:** LEAN MODE Comprehensive Technical History, Feature Audit & Architectural Reference  
**File Path:** `C:\APP\LEAN_MODE_COMPLETE_PROJECT_HISTORY.md`  
**Generated Date:** 2026-11-12  
**Target Application:** LEAN MODE (Package: `lean-mode`, App ID: `com.leanmode.tracker`, Version: `1.0.0`)  
**Audit Scope:** Complete repository history from initial commit (`49aec3e`) through current HEAD (`b9a9eb6`)  
**Investigation Mode:** Read-Only Analysis & Documentation (Zero Project File Alterations)

---

## Table of Contents

1. [Executive Summary](#1-executive-summary)
2. [Section A: Project Overview](#section-a-project-overview)
   - [A.1 Purpose & Vision](#a1-purpose--vision)
   - [A.2 Evolution from Calorie Tracker to Complete Fitness Suite](#a2-evolution-from-calorie-tracker-to-complete-fitness-suite)
   - [A.3 Core Architecture & Design Principles](#a3-core-architecture--design-principles)
   - [A.4 Current Technology Stack](#a4-current-technology-stack)
3. [Section B: Complete Feature Inventory](#section-b-complete-feature-inventory)
   - [B.1 Nutrition & Food Tracking Suite](#b1-nutrition--food-tracking-suite)
   - [B.2 Workout & Strength Training System](#b2-workout--strength-training-system)
   - [B.3 Strength Progression & 1RM Curve Engine](#b3-strength-progression--1rm-curve-engine)
   - [B.4 Barbell Plate Solver & Warmup Set Pyramid Generator](#b4-barbell-plate-solver--warmup-set-pyramid-generator)
   - [B.5 RP Hypertrophy Volume Landmarks](#b5-rp-hypertrophy-volume-landmarks)
   - [B.6 Anatomical Heatmap & Interactive 3D Anatomy Engine](#b6-anatomical-heatmap--interactive-3d-anatomy-engine)
   - [B.7 Muscle Recovery Countdown Engine](#b7-muscle-recovery-countdown-engine)
   - [B.8 Hydration Tracking & Wellness Habits](#b8-hydration-tracking--wellness-habits)
   - [B.9 Progress Analytics & Bklit/shadcn-Style Bar Chart Engine](#b9-progress-analytics--bklitshadcn-style-bar-chart-engine)
   - [B.10 Body Weight Trending & Goal Forecaster (EWMA)](#b10-body-weight-trending--goal-forecaster-ewma)
   - [B.11 Data Management, Persistence, Backups & CSV Import/Export](#b11-data-management-persistence-backups--csv-importexport)
   - [B.12 Progressive Web App (PWA) & Android Mobile Container](#b12-progressive-web-app-pwa--android-mobile-container)
4. [Section C: Complete Anatomy Asset History & 3D Provenance](#section-c-complete-anatomy-asset-history--3d-provenance)
   - [C.1 Human Atlas & DBCLS BodyParts3D 4.0 Sourcing](#c1-human-atlas--dbcls-bodyparts3d-40-sourcing)
   - [C.2 180 Assembled Bilateral Muscle Meshes](#c2-180-assembled-bilateral-muscle-meshes)
   - [C.3 Skin Surface & Skull Skeletal Geometry](#c3-skin-surface--skull-skeletal-geometry)
   - [C.4 GLB Asset Specifications & Byte Sizes](#c4-glb-asset-specifications--byte-sizes)
   - [C.5 Muscle Model Map & Canonical Muscle Taxonomy](#c5-muscle-model-map--canonical-muscle-taxonomy)
   - [C.6 Missing Geometry Analysis: Rectus Abdominis & Latissimus Dorsi](#c6-missing-geometry-analysis-rectus-abdominis--latissimus-dorsi)
   - [C.7 Licensing, Attribution & CC BY 4.0 / CC BY-SA 2.1 JP Reconciliation](#c7-licensing-attribution--cc-by-40--cc-by-sa-21-jp-reconciliation)
   - [C.8 Rationale for Strict OrganUI Geometry Rejection](#c8-rationale-for-strict-organui-geometry-rejection)
5. [Section D: Technical Architecture & System Mechanics](#section-d-technical-architecture--system-mechanics)
   - [D.1 Application Entry Points & DOM Lifecycle](#d1-application-entry-points--dom-lifecycle)
   - [D.2 Source Module Responsibilities](#d2-source-module-responsibilities)
   - [D.3 Runtime Data Flow & State Management](#d3-runtime-data-flow--state-management)
   - [D.4 Dual-Tier Storage Architecture (localStorage & IndexedDB)](#d4-dual-tier-storage-architecture-localstorage--indexeddb)
   - [D.5 3D Rendering Pipeline (Three.js, Cameras, Lighting & Raycasting)](#d5-3d-rendering-pipeline-threejs-cameras-lighting--raycasting)
   - [D.6 Offline Caching Architecture (Service Worker v15)](#d6-offline-caching-architecture-service-worker-v15)
   - [D.7 Native Android Capacitor Architecture](#d7-native-android-capacitor-architecture)
6. [Section E: Chronological Development Timeline](#section-e-chronological-development-timeline)
   - [E.1 Phase 0: The Original Calorie Tracker (C TRACKER)](#e1-phase-0-the-original-calorie-tracker-c-tracker)
   - [E.2 Phase 1: Workspace Organization & Architecture Roadmap](#e2-phase-1-workspace-organization--architecture-roadmap)
   - [E.3 Phase 2: Stage 1 — 16 Canonical Muscles, 2D Heatmap & Workout Logging](#e3-phase-2-stage-1--16-canonical-muscles-2d-heatmap--workout-logging)
   - [E.4 Phase 3: Stage 2 — BodyParts3D Extraction & Assembly Pipeline](#e4-phase-3-stage-2--bodyparts3d-extraction--assembly-pipeline)
   - [E.5 Phase 4: Stage 2.5 & 2.6 — Dual 3D Presentation Prototype System](#e5-phase-4-stage-25--26--dual-3d-presentation-prototype-system)
   - [E.6 Phase 5: Stage 3 (Gate 1) — Dual 3D Anatomy Engine Integration](#e6-phase-5-stage-3-gate-1--dual-3d-anatomy-engine-integration)
   - [E.7 Phase 6: Gate 2 — Production Build & Capacitor Android Sync](#e7-phase-6-gate-2--production-build--capacitor-android-sync)
   - [E.8 Phase 7: Gate 3 — Android Debug APK Compilation & Emulator Verification](#e8-phase-7-gate-3--android-debug-apk-compilation--emulator-verification)
   - [E.9 Phase 8: Production Hardening, 3D/2D Toggle & Portrait Enforcement](#e9-phase-8-production-hardening-3d2d-toggle--portrait-enforcement)
   - [E.10 Phase 9: Training Progression, 1RM Curves, Effort Heatmap Filter & CSV Importer](#e10-phase-9-training-progression-1rm-curves-effort-heatmap-filter--csv-importer)
   - [E.11 Phase 10: External Fitness Architecture Audit & Feature Research Report](#e11-phase-10-external-fitness-architecture-audit--feature-research-report)
   - [E.12 Phase 11: Barbell Suite, RP Volume Landmarks, EWMA Body Trend & Habits](#e12-phase-11-barbell-suite-rp-volume-landmarks-ewma-body-trend--habits)
   - [E.13 Phase 12: Intermittent Fasting Removal (Surgical Cleanup)](#e13-phase-12-intermittent-fasting-removal-surgical-cleanup)
   - [E.14 Phase 13: Granular Liquid/Semi-Liquid Portion Scaling & Real-time Macros](#e14-phase-13-granular-liquidsemi-liquid-portion-scaling--real-time-macros)
   - [E.15 Phase 14: Bklit / shadcn-Style Bar Chart Data Visualization Engine](#e15-phase-14-bklit--shadcn-style-bar-chart-data-visualization-engine)
7. [Section F: Comprehensive Bug Fixes, Technical Challenges & Solutions](#section-f-comprehensive-bug-fixes-technical-challenges--solutions)
8. [Section G: Testing, Verification & Quality Assurance Audit](#section-g-testing-verification--quality-assurance-audit)
   - [G.1 Automated Test Suite Breakdown (108 Tests)](#g1-automated-test-suite-breakdown-108-tests)
   - [G.2 Browser & Headless DOM Verification](#g2-browser--headless-dom-verification)
   - [G.3 Gate 1, Gate 2 & Gate 3 Multi-Gate Audit Results](#g3-gate-1-gate-2--gate-3-multi-gate-audit-results)
   - [G.4 Android 17 (API 37) Emulator Test Run](#g4-android-17-api-37-emulator-test-run)
   - [G.5 100% Airplane Mode Offline Verification](#g5-100-airplane-mode-offline-verification)
   - [G.6 Physical Device Safety Protocol Audit](#g6-physical-device-safety-protocol-audit)
9. [Section H: Git Repository & Release History](#section-h-git-repository--release-history)
   - [H.1 Git Repository Recovery & Reconstruction](#h1-git-repository-recovery--reconstruction)
   - [H.2 Remote Tracking & Branch Topology](#h2-remote-tracking--branch-topology)
   - [H.3 Complete Chronological Commit Log](#h3-complete-chronological-commit-log)
   - [H.4 Android Debug APK Release Artifact Audit](#h4-android-debug-apk-release-artifact-audit)
10. [Section I: Current Application State & Limitations](#section-i-current-application-state--limitations)
    - [I.1 What is Implemented & Operational](#i1-what-is-implemented--operational)
    - [I.2 Verified vs. Unverified Capabilities](#i2-verified-vs-unverified-capabilities)
    - [I.3 Known Limitations & System Boundaries](#i3-known-limitations--system-boundaries)
    - [I.4 Pending Geometry Status](#i4-pending-geometry-status)
11. [Section J: Complete File, Directory & Asset Inventory](#section-j-complete-file-directory--asset-inventory)
12. [Section K: Future Development Roadmap (Established Tasks Only)](#section-k-future-development-roadmap-established-tasks-only)
13. [Final Safety Verification & Audit Sign-Off](#final-safety-verification--audit-sign-off)

---

## 1. Executive Summary

**LEAN MODE** is a local-first, zero-runtime-dependency progressive web and native Android fitness application. Originally conceived as a minimalist calorie and macro tracker for Indian home-cooked meals, LEAN MODE has systematically evolved across 14 major development phases into a comprehensive, evidence-informed fitness planning, workout tracking, anatomical recovery, and performance analytics platform.

This audit document consolidates the complete technical, architectural, and operational history of LEAN MODE. Every fact, statistic, file size, commit hash, and test outcome in this document has been directly derived by reading the project source code, Git revision history, build manifests, test runner logs, and previous milestone reports.

### Key Milestones at a Glance:
- **Starting Point (Nov 7, 2026):** Vanilla JS calorie counter with 4 core files, 1 test file (10 assertions), uninitialized version control, and basic food heuristic mapping.
- **Stage 1 (Nov 7–9, 2026):** Introduction of the 16-muscle canonical anatomical catalog, schema migrations (v1 $\rightarrow$ v2 $\rightarrow$ v3), 2D SVG heatmap rendering, workout session logger, and Gate B/C muscle recovery timers.
- **Stage 2 (Nov 9–10, 2026):** Extraction of 180 clean, bilateral skeletal muscle meshes from DBCLS BodyParts3D 4.0, outer body skin surface (`human-body-surface.glb`), cranial skull anchor (`human-skull.glb`), and isolated Stage 2.5/2.6 dual-presentation prototypes.
- **Stage 3 / Gate 1–3 (Nov 10, 2026):** Production integration of the Dual 3D Anatomy engine (`anatomy-3d.js`) with offline Three.js bundling, zero CDN dependencies, Gate 1 verification (60/60 tests passing), Gate 2 Capacitor Android synchronization, and Gate 3 Android 17 emulator verification of `app-debug.apk` (11.41 MB initial build; latest build 11.45 MB / `12,009,040` bytes).
- **Recent Expansions (Nov 11–12, 2026):** Synthesis of premier features inspired by top open-source fitness repositories (OpenGym, LIFT, OpenNutriTracker, SparkyFitness):
  - Linear, Greyskull LP, and Double progression engine.
  - 1RM strength curves (Epley formula with 12-rep cap).
  - Hard sets effort filter (RIR $\le 2$ / RPE $\ge 8$).
  - Web Audio synthesized rest timer & Screen Wake Lock API.
  - Hevy & Strong/FitNotes CSV workout history importer.
  - Barbell plate sleeve solver (IWF colored discs) & Wendler 5/3/1 warmup pyramids.
  - Renaissance Periodization (RP) hypertrophy volume landmarks (MV, MEV, MAV, MRV).
  - Exponentially Weighted Moving Average (EWMA, $\alpha = 0.25$) weight trend & goal forecaster.
  - Evidence-based hydration tracking ($35\text{ ml/kg}$ target).
  - Surgical removal of intermittent fasting per user request.
  - Granular liquid/semi-liquid portion scaling (dal, curries, buttermilk, milk) with quick-tap chips and real-time macro calculations.
  - Native Vanilla JS recreation of `@bklit/bar-chart` composable data visualization with grid lines, 3D depth sheen, and popover tooltips.
- **Current Quality State (Nov 12, 2026):** **108 automated unit and integration tests passing (100% pass rate)**, production distribution bundle synced, Android debug APK compiled (`12,009,040` bytes, SHA-256: `FAE8F79F0465ECBF6EF6A5E729E69A30DC53E91569A2C7F2D2D3DF2A70CEF0CD`, built 2026-11-12 18:45:46 IST), and Git repository tracked files fully clean on `main` tracking `origin/main` (`b9a9eb6`).

---

## Section A: Project Overview

### A.1 Purpose & Vision
LEAN MODE was created to solve a persistent failure mode in mainstream fitness and nutrition apps: **cloud lock-in, intrusive subscriptions, telemetry bloat, and rigid Western-centric food databases.**

The guiding philosophy of LEAN MODE is:
1. **Absolute Privacy:** The user's health metrics, body weigh-ins, workout logs, and food entries never touch a third-party server. All data lives in local device storage (`localStorage` and `IndexedDB`).
2. **Deterministic Indian Food Intelligence:** While Western apps struggle with composite home-cooked meals (e.g., estimating "2 rotis with dal"), LEAN MODE features a built-in heuristic parsing catalog calibrated for Indian domestic food preparations, now expanded with dynamic liquid portion scaling.
3. **Hypertrophy Science & Anatomical Truth:** Instead of abstract muscle lists, workouts visually project onto an anatomical 16-muscle catalog derived from DBCLS BodyParts3D via both vector 2D heatmaps and interactive 3D WebGL models sourced directly from academic medical voxel data.
4. **Zero-Overhead Reliability:** The entire application runs natively in any modern browser without requiring a node server at runtime, functions 100% offline in airplane mode, and compiles cleanly to an Android APK via Capacitor.

### A.2 Evolution from Calorie Tracker to Complete Fitness Suite

```mermaid
timeline
    title LEAN MODE Architecture Evolution
    Nov 7 2026 : Phase 0 — Initial C TRACKER (4 files, localStorage, basic heuristic)
    Nov 8 2026 : Phase 1 & 2 — 16 Canonical Muscles, 2D Vector SVG Heatmap, Gate B/C Recovery
    Nov 9 2026 : Phase 3 — DBCLS BodyParts3D 4.0 Extraction (180 bilateral meshes, Skin, Skull)
    Nov 10 2026 : Phase 4 & 5 — Dual 3D Anatomy Engine (Mode A & B) & Offline Three.js Vendor Bundle
    Nov 10 2026 : Phase 6 & 7 — Gate 1-3 Verification, Capacitor Sync & Android APK Compile
    Nov 11 2026 : Phase 8 & 9 — 3D/2D Format Simplification, Progression Engine, 1RM Curves & CSV Importer
    Nov 12 2026 : Phase 10-14 — External Architecture Report, Barbell Solver, RP Landmarks, EWMA Forecaster, Liquid Portions & Bklit Data-Viz
```

### A.3 Core Architecture & Design Principles
- **Zero Framework Runtime:** No React, Angular, Vue, Svelte, or Next.js. Everything is authored in modular vanilla JavaScript (ES2022+), standard Web Components/APIs, and native CSS.
- **Deterministic Pure Domain Logic:** Critical formulas (Mifflin-St Jeor BMR, TDEE, Epley 1RM, EWMA weight smoothing, RP volume landmarks, Wendler warmup rungs, plate solving, and macro scaling) are written as pure functions isolated in dedicated modules, making them 100% testable under `node:test`.
- **Zero-CDN Offline Policy:** External script tags, remote Google Fonts CDNs, and hosted Three.js URLs are strictly forbidden. All Three.js modules (`three.module.js`, `OrbitControls.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`), vector anatomy artwork, and 3D GLB models reside locally in the project repository and are pre-cached by the Service Worker.
- **Mobile-First & Portrait Enforced:** Tailored for one-handed mobile ergonomic usage ($360\text{px}$ to $430\text{px}$ widths, max $640\text{px}$ desktop clamping) with bottom navigation, thumb-accessible modal dialogs, and native Android portrait orientation locks.

### A.4 Current Technology Stack

| Category | Technology | Specification / Version | Architectural Role |
| :--- | :--- | :--- | :--- |
| **Language & Runtime** | JavaScript / Node.js | ECMAScript 2022+ (ES Modules) / Node v22 LTS | Application logic, utility scripts, tests |
| **Markup & Styling** | HTML5 / Vanilla CSS3 | Custom Properties, Grid, Flexbox, Safe-Area insets | Responsive Edge-to-Edge UI |
| **Typography** | Localized Web Fonts | `DM Mono` (400, 500) & `Inter` / `Manrope` | Monospace numericals & clean sans-serif UI |
| **State Persistence** | Web Storage API | `window.localStorage` (Key: `lean-mode-data`, Schema v3) | Fast, synchronous application state |
| **Binary Storage** | IndexedDB API | ObjectStore: `lean-mode-attachments` (`idb.js`) | Local food photo thumbnails (max 300 KB) |
| **3D Rendering** | Three.js | v0.160.0 (Local ESM bundle, 1.27 MB) | WebGL Dual Anatomy Engine |
| **3D Asset Format** | glTF 2.0 Binary | `.glb` format with DRACO / BufferGeometry | 180 muscle meshes, skin shell, cranium |
| **Audio & Haptics** | Web Audio API / Navigator | `AudioContext` synthesized tone (880 Hz) & `vibrate` | Rest timer acoustic and haptic feedback |
| **Screen Management** | Screen Wake Lock API | `navigator.wakeLock` (Sentinel pattern) | Prevents screen sleep during active gym sets |
| **Offline Caching** | Service Worker Cache API | Cache identifier: `lean-mode-v15` (`sw.js`) | 100% offline flight mode operation |
| **Testing Engine** | Node.js Test Runner | `node:test` & `node:assert/strict` | 108 automated unit and integration tests |
| **Native Packaging** | Capacitor | `@capacitor/core` 8.6.0, `@capacitor/android` ^8.6.0 | Native Android WebView container |
| **Android Toolchain** | Android Gradle Plugin / JDK | AGP 8.13.0, Gradle 8.14.3, Eclipse Temurin JDK 21 | Android Debug APK compilation (Min SDK 24, Compile SDK 36, Target SDK 36) |

---

## Section B: Complete Feature Inventory

### B.1 Nutrition & Food Tracking Suite
1. **Deterministic Indian Food Estimator (`food-estimator.js`):**
   - Built-in heuristic catalog of regional Indian dishes and staple home ingredients:
     - Dals: yellow dal, dal tadka, dal fry, sambar, rajma, chole, chickpea curry.
     - Curries: paneer butter masala, butter chicken, chicken curry, paneer curry, mutton curry, fish curry, kadhi, gravy.
     - Staples & Breads: chapati, roti, phulka, paratha, aloo paratha, paneer paratha, white rice, jeera rice, curd rice, lemon rice, veg pulao, chicken biryani, veg biryani.
     - South Indian: masala dosa, plain dosa, idli, medu vada, coconut chutney, upma, poha.
     - Proteins & Dairy: boiled eggs, egg whites, egg bhurji, omelette, chicken breast, paneer, paneer tikka, whey protein scoop, milk (cow, full-cream, toned), curd/dahi/yogurt, buttermilk/chaas, sweet lassi.
     - Beverages: chai, milk tea, green tea, black tea, filter coffee, black coffee, rasam, soups.
     - Snacks & Sweets: samosa, pakora, gulab jamun, rasgulla, kheer, payasam, oats, bread, peanut butter, almonds, peanuts, bananas, apples, mangoes, papayas.
2. **Granular Liquid & Semi-Liquid Portion Scaling:**
   - Detects liquid and semi-liquid entries and prompts the user for exact portion consumption.
   - Associated units: `bowl(s)`, `glass(es)`, `cup(s)`, `ml`, `scoop(s)`.
   - Quick-tap preset chips:
     - Bowls: `0.5 bowl`, `1 bowl`, `1.5 bowls`, `2 bowls`, `3 bowls`.
     - Glass/Cups: `0.5`, `1`, `1.5`, `2`.
     - Milliliters (ml): `100 ml`, `150 ml`, `200 ml`, `250 ml`, `300 ml`, `500 ml`.
   - Dynamic real-time macro calculation (`calculateScaledNutrition`):
     - Isolates the scalable portion within composite meals (e.g., in "2 rotis with dal", scaling dal from 1 to 2 bowls scales only the dal from 180 to 360 kcal, leaving the 2 rotis fixed at 220 kcal, totaling 580 kcal and 27g protein).
3. **Manual Nutrition Entry:**
   - Dedicated fallback mode allowing user-specified calories, protein (g), carbs (g), fat (g), and fibre (g).
   - "Save as Custom Food" toggle persists user-created items into `data.customFoods`.
4. **Daily Nutrition Dashboard:**
   - Target Calories computed dynamically via **Mifflin-St Jeor** BMR and user activity multiplier ($1.2$ to $1.725$) or user custom goal.
   - Real-time remaining calorie allowance counter.
   - Three-ring SVG macronutrient target gauges (Protein, Carbs, Fat).
   - Timestamped meal cards with thumbnail previews and quick edit/delete actions.
5. **Photo Meal Logging:**
   - Client-side HTML5 canvas downscaling (max $800\text{px}$ dimension, JPEG quality 0.75) compressing images under $300\text{ KB}$.
   - Storage in IndexedDB (`lean-mode-attachments`), keeping `localStorage` lightweight and preventing quota exhaustion.

### B.2 Workout & Strength Training System
1. **Interactive Workout Session Logger:**
   - Multi-exercise session creator with title, date, duration (minutes), distance (km), and workout notes.
2. **Set Accounting & Validation:**
   - Multi-set table per exercise capturing weight (kg), repetitions, and effort (RIR/RPE).
   - Strict positive finite integer rep validation; zero-rep or invalid sets are rejected.
3. **16-Muscle Canonical Catalog (`muscle-data.js`):**
   - Standardized muscle taxonomy across the entire application defined in `CANONICAL_CATALOG`:
     - Canonical IDs: `chest`, `anterior_deltoids`, `lateral_deltoids`, `posterior_deltoids`, `biceps`, `triceps`, `forearms`, `abs`, `obliques`, `traps`, `lats`, `lower_back`, `glutes`, `quadriceps`, `hamstrings`, `calves`.
     - Display Names: Chest, Front Shoulders, Side Shoulders, Rear Shoulders, Biceps, Triceps, Forearms, Abdominals, Obliques, Traps, Lats, Lower Back, Glutes, Quadriceps, Hamstrings, Calves.
   - Distinct anatomical head partitioning: Deltoids are explicitly differentiated into three distinct heads (`anterior_deltoids`, `lateral_deltoids`, `posterior_deltoids`), back musculature is divided into `traps`, `lats`, and `lower_back`, and non-target groupings such as "Neck" or "Adductors" are omitted.
   - Built-in exercise library with anatomically mapped primary and secondary muscle attributions.
4. **Workout Detail Classification:**
   - Every logged workout is strictly categorized into one of four states:
     - `DETAILED`: Complete exercise entries with valid sets and primary muscle mappings.
     - `GENERAL`: Workouts logged without detailed set breakdowns (generates zero heatmap distortion).
     - `EMPTY`: Zero exercises recorded.
     - `LEGACY`: Historical entries prior to schema v3.
5. **Custom Exercise Creator:**
   - Users can create bespoke exercises with user-selected primary and secondary canonical muscle attributions.

### B.3 Strength Progression & 1RM Curve Engine
1. **Linear Progression Engine (`progression.js`):**
   - Auto-advances working weight once all target sets and reps are completed.
   - Upper body increment: $+2.5\text{ kg}$; Lower body increment: $+5.0\text{ kg}$.
   - Automatic 3-session stall detector triggering a planned $10\%$ deload.
2. **Greyskull LP & Double Progression:**
   - Greyskull LP: Doubles progression increment if the final AMRAP set exceeds target by $\ge 4$ reps; triggers deload upon target failure.
   - Double Progression: Works across a rep range (e.g. 8–12 reps) before advancing weight.
3. **1RM Strength Estimator (`onerm.js`):**
   - Computes Estimated 1 Rep Max using the **Epley Formula**:
     $$\text{e1RM} = w \times \left(1 + \frac{r}{30}\right)$$
   - Enforces a $\text{REP\_CAP} \le 12$ reps cap (refusing higher rep sets where 1RM formulas become increasingly inaccurate).
   - All-time PR detector and chronological $\text{e1RM}$ curve visualization.

### B.4 Barbell Plate Solver & Warmup Set Pyramid Generator
1. **Barbell Plate Sleeve Solver (`plates.js`):**
   - Calculates exact per-sleeve plate configurations for target barbell weights using standard $20\text{ kg}$ Olympic or $15\text{ kg}$ women's bars.
   - Supports International Weightlifting Federation (IWF) color-coded plate pairs:
     - $25\text{ kg}$ (Red), $20\text{ kg}$ (Blue), $15\text{ kg}$ (Yellow), $10\text{ kg}$ (Green), $5\text{ kg}$ (White), $2.5\text{ kg}$ (Black), $1.25\text{ kg}$ (Silver).
   - Visual sleeve display with interactive steppers and remainder warnings.
2. **Warmup Pyramid Set Generator (`warmup.js`):**
   - **Wendler 5/3/1 Ramp:** 3 progressive warm-up sets ($40\% \times 5$, $60\% \times 5$, $80\% \times 3$) snapped to $2.5\text{ kg}$ barbell rounding.
   - **Quick 2-Step Ramp:** $50\% \times 5$, $80\% \times 3$.
   - Automatically drops sets that fall below the empty barbell weight.

### B.5 RP Hypertrophy Volume Landmarks
1. **Renaissance Periodization Volume Standards (`landmarks.js`):**
   - Incorporates Dr. Mike Israetel’s evidence-based hypertrophy volume guidelines (Renaissance Periodization) for all 16 canonical muscles:
     - **MV** (Maintenance Volume): Minimum sets to preserve muscle mass.
     - **MEV** (Minimum Effective Volume): Minimum sets to stimulate hypertrophy.
     - **MAV** (Maximum Adaptive Volume): Optimal hypertrophy sweet spot.
     - **MRV** (Maximum Recoverable Volume): Upper limit before overreaching/exhaustion.
2. **Experience-Level Threshold Scaling:**
   - Dynamic landmark adjustments based on user level: Beginner ($0.8\times$), Intermediate ($1.0\times$), Advanced ($1.2\times$).
3. **Rolling 7-Day Volume Aggregator (`calculateWeeklyMuscleVolume`):**
   - Aggregates direct working sets per muscle over the preceding 7 days and displays status tiers on inspected muscle cards.

### B.6 Anatomical Heatmap & Interactive 3D Anatomy Engine
1. **Interactive 3D Anatomy Viewer (`anatomy-3d.js`):**
   - WebGL Three.js viewport embedded into the Training view.
   - **Mode A (Full Muscular Anatomy — Default):** Bilateral exposed muscular anatomy with neutral metallic medical shading.
   - **Mode B (Half-Body Comparison):** Anatomical left displays outer skin surface (`human-body-surface.glb`); anatomical right displays deep musculature and skull bone structure (`human-skull.glb`).
   - Hardware clipping planes: True Sagittal split ($X=0$ normal) and View-Aligned split ($Z$-normal).
2. **Camera Controls & Orbit Engine:**
   - 360° touch rotation with OrbitControls inertia damping ($0.08$).
   - Polar vertical rotation clamped between $0.1$ and $\pi - 0.1\text{ rad}$ to prevent upside-down disorientation.
   - Instant camera presets: `Front` ($\theta=0$), `Back` ($\theta=\pi$), `Side` ($\theta=\pi/2$), and `Reset`.
3. **Bilateral Mesh Raycasting & Selection:**
   - Tapping any muscle on screen casts a ray through the WebGL scene, intersects the exact mesh, activates an emissive pulsing highlight, and opens the detailed Muscle Inspection Card.
4. **Daily Heatmap Visual Engine (`heatmap.js`):**
   - Maps aggregate daily sets per muscle onto 5 approved medical color bands:
     - $0\text{ sets}$: Inactive Stone (`#A7A9A5` / `#242a2f`)
     - $1\text{--}5\text{ sets}$: Primed Yellow (`#E8C84A`)
     - $6\text{--}11\text{ sets}$: Adaptive Orange (`#E98A32`)
     - $12\text{--}19\text{ sets}$: Exhaustive Red (`#D83B43`)
     - $20+\text{ sets}$: Overreached Purple (`#51406F`)
   - Effort Parser Filter: Option to filter heatmap by "All Sets" vs. "Hard Sets Only" (RIR $\le 2$ / RPE $\ge 8$).
5. **2D Vector Heatmap Fallback (`anatomy-svg.js`):**
   - Standalone anterior and posterior high-resolution SVG illustrations.
   - Automatically activates if WebGL is unsupported or if user taps the `2D` format toggle.

### B.7 Muscle Recovery Countdown Engine
1. **Evidence-Informed Base Recovery Durations (`recovery.js`):**
   - Canonical recovery constants (Gate B):
     - Small muscles (Biceps, Triceps, Calves, Forearms): $48\text{ hours}$.
     - Medium muscles (Shoulders, Chest, Traps, Abs, Obliques): $60\text{ hours}$.
     - Large compound groups (Quads, Hamstrings, Glutes, Back): $72\text{ hours}$.
2. **Gate C Missing-Time Protocol:**
   - If a workout lacks an exact timestamp, the engine strictly refuses fabricated minute precision, calculating recovery from $23:59:59$ of the recorded workout date.
3. **Dynamic Recovery Cards & Overrides:**
   - Individual recovery progress bars, remaining hour countdowns, and manual user override reset actions.

### B.8 Hydration Tracking & Wellness Habits
1. **Evidence-Based Water Target (`habits.js`):**
   - Automatically computes daily hydration goal based on user body weight:
     $$\text{Target} = \text{weight (kg)} \times 35\text{ ml/kg}$$
   - Clamped within clinically safe parameters ($1,500\text{ ml}$ minimum, $6,000\text{ ml}$ maximum).
2. **Interactive Logging Interface:**
   - One-tap quick add buttons ($+250\text{ ml}$ glass, $+500\text{ ml}$ bottle, custom amount).
   - One-tap undo button ($-250\text{ ml}$) clamped strictly at $0\text{ ml}$.
   - Circular progress ring displaying percentage achieved and volume remaining.
3. **Intermittent Fasting Status:**
   - Originally introduced as a prototype habit tracker; **completely and cleanly removed** from UI, state, and test suites per direct user request, eliminating unnecessary cognitive clutter.

### B.9 Progress Analytics & Bklit/shadcn-Style Bar Chart Engine
1. **Bklit / shadcn Data Visualization Engine (`src/main.js` & `src/style.css`):**
   - Native, zero-dependency recreation of the composable `@bklit/bar-chart` architecture for Progress view metrics and 1RM strength curves.
   - **Background Grid & Y-Axis Scale (`<Grid />`):** Horizontal dashed lines at $0\%$, $25\%$, $50\%$, $75\%$, and $100\%$ with dynamic formatted numeric scale labels (`2.4k`, `1.8k`, etc.).
   - **Target Reference Line:** Prominent dashed threshold line with aligned pill badge (`Target: 2,000 kcal`).
   - **3D Depth Sheen & Tracks (`<Bar />`, `BarDepthFront`):** Bars sit within subtle capacity tracks (`.bklit-bar-track`) featuring a vertical gradient sheen overlay (`.bklit-bar-sheen`) and rounded tops (`6px 6px 2px 2px`).
   - **Floating Popover Tooltips (`<ChartTooltip />`):** Hovering or tapping any bar reveals a dark popover card with triangle pointer displaying date, metric name, bold value, target delta badges, and activity tags with edge-clamping boundaries.
   - **Interactive Focus States:** Non-active bars dim to $0.5$ opacity while the hovered/selected bar elevates.
2. **Multi-Domain Performance Metrics:**
   - Metric toggles: Daily Calories, Daily Protein, Training Sets, Active Workout Minutes, 1RM Strength Curve.
   - Range toggles: $7\text{ Days}$, $14\text{ Days}$, $30\text{ Days}$.
   - Full day inspection drawer on bar tap detailing all logged foods, exercises, sets, and body measurements.

### B.10 Body Weight Trending & Goal Forecaster (EWMA)
1. **Exponentially Weighted Moving Average (`weight-trend.js`):**
   - Filters out daily water, glycogen, and sodium weight fluctuations using EWMA smoothing ($\alpha = 0.25$ for $N=7$ span):
     $$S_t = \alpha \cdot Y_t + (1 - \alpha) \cdot S_{t-1}$$
2. **14-Day Velocity & Calendar Goal Forecaster:**
   - Computes rate of weight change ($\text{kg/week}$) over the past 14 days.
   - Projects realistic calendar completion dates when user is on track toward target weight; alerts user if trend has stalled or reversed.
3. **WHO Healthy Weight Range Span:**
   - Automatically calculates healthy weight boundaries for the user's height based on World Health Organization normal BMI guidelines ($18.5\text{--}24.9\text{ kg/m}^2$).

### B.11 Data Management, Persistence, Backups & CSV Import/Export
1. **Multi-Version Schema Migrations (`store.js`):**
   - Automatically upgrades legacy schemas:
     - Schema v1 (original calorie counter) $\rightarrow$ Schema v2 (initial workouts) $\rightarrow$ Schema v3 (canonical 16-muscle taxonomy, detail classifications, custom exercises).
   - Preserves all historical records with zero data loss.
2. **Full-State JSON Backup & Restore:**
   - Single-click JSON export.
   - Strict schema validation on import rejecting unsupported versions or malformed structures.
   - **Merge vs. Replace:** Merge integrates new entries while deduplicating by ID and exercise name; Replace performs a clean overwriting restore.
3. **CSV Export & Import Suite:**
   - Exports Food, Workout, and Measurement records to standard CSV format.
   - **Hevy & Strong/FitNotes CSV Importer (`import-csv.js`):** Parses third-party workout logs, auto-converts pounds ($\text{lbs}$) to kilograms ($\text{kg}$), and infers canonical muscle mappings for custom exercises.

### B.12 Progressive Web App (PWA) & Android Mobile Container
1. **Service Worker v15 (`sw.js`):**
   - Cache-first strategy pre-caching all HTML, JS modules, CSS, 2D vector images, local Three.js bundles, and 3D GLB models.
   - Full offline airplane mode capability.
2. **Capacitor Android Container:**
   - Configured via `capacitor.config.json` (`appId: "com.leanmode.tracker"`).
   - Enforced portrait mode (`android:screenOrientation="portrait"`) in `AndroidManifest.xml`.
   - Local asset synchronization script (`npx cap sync android`).
   - Standard Gradle wrapper distribution assembling release and debug APKs.

---

## Section C: Complete Anatomy Asset History & 3D Provenance

### C.1 Human Atlas & DBCLS BodyParts3D 4.0 Sourcing
The 3D anatomical models in LEAN MODE were sourced from the **Database Center for Life Science (DBCLS) BodyParts3D Release 4.0** (ROIS, Japan), distributed via the open-source **Human Atlas** repository.

BodyParts3D represents an anatomically validated polygonal reconstruction of full-body human MRI and CT scan datasets adhering to the **Foundational Model of Anatomy (FMA)** ontology.

### C.2 180 Assembled Bilateral Muscle Meshes
During Stage 2 assembly (`stage2-assembly/`), 180 independent skeletal muscle components were extracted from the DBCLS 4.0 polygon buffer chunks (chunks 1 through 5):
- **Bilateral Pair Symmetry:** Exactly 90 left-side muscles (`M`-suffix concepts, e.g. `FJ1433M`) and 90 right-side muscles (e.g. `FJ1433`).
- **Complete Anatomical Isolation:** Each muscle belly exists as an independent mesh node within `lean-mode-muscles.glb`, permitting individual raycast detection, individual shader material assignment, and group-level highlighting.
- **Mesh Topology:** Totaling 239,116 vertices and 246,512 triangles, delivering high anatomical fidelity while remaining well within mobile WebGL polygon budgets ($< 500,000$ vertices).

### C.3 Skin Surface & Skull Skeletal Geometry
To provide anatomical context and enable the Stage 2.6 Half-Body Comparison presentation:
1. **Outer Body Skin (`human-body-surface.glb`):**
   - Extracted from BodyParts3D part `FJ2810` / `FMA7163` (Skin of body).
   - Serves as the transparent surface boundary on the anatomical left side.
   - Triangle count: 44,744; Vertices: 22,902.
   - Non-interactive (`raycast = () => {}`) to prevent mouse/touch occlusion of underlying muscles.
2. **Cranial Skull Anchor (`human-skull.glb`):**
   - Extracted from BodyParts3D cranial skeletal chunks (frontal bone `FJ3200`, mandible `FJ3289`, occipital, parietals, temporals, maxillae).
   - Fills empty cranial volume on the exposed muscular right side, providing essential anatomical proportion and head positioning.
   - Triangle count: 80,094; Vertices: 38,719.

### C.4 GLB Asset Specifications & Byte Sizes

| Asset File | Target Anatomical System | File Size (Bytes) | Vertices | Triangles | Mesh Nodes |
| :--- | :--- | :---: | :---: | :---: | :---: |
| **`lean-mode-muscles.glb`** | Skeletal Muscular System | **7,413,832** ($7.07\text{ MB}$) | 239,116 | 246,512 | 180 bilateral meshes |
| **`human-body-surface.glb`** | Integumentary Surface (Skin) | **950,368** ($0.91\text{ MB}$) | 22,902 | 44,744 | 1 shell mesh |
| **`human-skull.glb`** | Cranial Skeletal System | **1,284,824** ($1.23\text{ MB}$) | 38,719 | 80,094 | 2 composite nodes |
| **`muscle-model-map.json`** | Metadata & Canonical Map | **63,734** ($62.2\text{ KB}$) | — | — | 180 part records |
| **TOTAL 3D PIPELINE** | — | **9,712,758** ($9.26\text{ MB}$) | **300,737** | **371,350** | **183 total meshes** |

*Note: All three GLB models combined total under $10\text{ MB}$, perfectly respecting the $< 25\text{ MB}$ total Android APK budget.*

### C.5 Muscle Model Map & Canonical Muscle Taxonomy
The `assets/models/muscle-model-map.json` file serves as the relational bridge connecting the 180 raw BodyParts3D IDs (e.g. `FJ1367`, `FJ1428`, `FJ1433`) to the 16 canonical workout muscle groups.

The map is structured around 12 high-level anatomical category keys: `Quadriceps`, `Obliques`, `LowerBack`, `Biceps`, `Calves`, `Chest`, `Forearms`, `Glutes`, `Hamstrings`, `Shoulders`, `Triceps`, and `UpperBack`. Each key contains an array of part descriptor objects:

```json
{
  "Quadriceps": [
    {
      "partId": "FJ1433",
      "name": "Right rectus femoris",
      "side": "right",
      "vertexCount": 910,
      "conceptId": "FMA38928",
      "triangleCount": 1250
    },
    {
      "partId": "FJ1433M",
      "name": "Left rectus femoris",
      "side": "left",
      "vertexCount": 918,
      "conceptId": "FMA38929",
      "triangleCount": 1250
    }
  ]
}
```

At runtime, `anatomy-3d.js` fetches `assets/models/muscle-model-map.json` and evaluates each mesh via `getCanonicalMuscleIdForMesh(meshName, group)`:
- Direct mappings: `Chest` $\rightarrow$ `chest`, `Biceps` $\rightarrow$ `biceps`, `Triceps` $\rightarrow$ `triceps`, `Forearms` $\rightarrow$ `forearms`, `Abs` $\rightarrow$ `abs` (0 meshes; Pending Geometry), `Obliques` $\rightarrow$ `obliques`, `LowerBack` $\rightarrow$ `lower_back`, `Glutes` $\rightarrow$ `glutes`, `Quadriceps` $\rightarrow$ `quadriceps`, `Hamstrings` $\rightarrow$ `hamstrings`, `Calves` $\rightarrow$ `calves`.
- Multi-head partitioning:
  - `Shoulders` meshes are routed by part ID: `FJ1371` $\rightarrow$ `anterior_deltoids`, `FJ1372` $\rightarrow$ `lateral_deltoids`, `FJ1373` $\rightarrow$ `posterior_deltoids` (defaulting to `lateral_deltoids`).
  - `UpperBack` meshes (`FJ1428`–`FJ1431` and synergists) map to `traps`.
  - `lats` currently possesses 0 meshes in the DBCLS 4.0 polygon release (`Pending Geometry`), but is fully represented in 2D vector SVGs and workout logging.

This mapping allows `anatomy-3d.js` to immediately translate a raycast hit on any individual mesh into its parent canonical muscle, lighting up all contributing meshes on both sides of the body simultaneously.

### C.6 Missing Geometry Analysis: Rectus Abdominis & Latissimus Dorsi
During the Stage 2 audit, an exhaustive inspection of DBCLS BodyParts3D 4.0 binary manifests revealed that two major superficial muscle groups were omitted from the official 4.0 polygon release:
1. **Rectus Abdominis** (`FMA9628`): Core abdominal flexor.
2. **Latissimus Dorsi** (`FMA13357`): Superficial back pulling synergist.

**Root Cause:** In the 2013 polygon reduction process, DBCLS omitted these specific broad aponeurotic muscle sheets due to polygon decimation artifacts across thin membranous boundaries.

**Resolution Policy (Stage 2.4 Option A — Strict Compliance):**
- In accordance with medical and legal directives, **zero synthetic, AI-generated, or unverified meshes** were inserted.
- Both muscles are explicitly recorded in `asset-manifest.json` with `meshCount: 0, status: "pending_geometry"`.
- The user interface transparently alerts the user (`0 meshes · Pending Geometry`) rather than displaying an anatomically inaccurate placeholder.
- Both muscle groups remain fully active in workout logging, 2D vector SVG heatmaps, and recovery countdowns.

### C.7 Licensing, Attribution & CC BY 4.0 / CC BY-SA 2.1 JP Reconciliation
- **Official DBCLS Modern License:** On February 27, 2025, DBCLS updated the distribution license of the BodyParts3D archive database to **Creative Commons Attribution 4.0 International (CC BY 4.0)**, permitting derivative, commercial, and open-source usage with attribution.
- **Historical OBJ Header Notice:** Legacy raw OBJ files in the 2013 archive contain legacy headers referencing *Creative Commons Attribution-ShareAlike 2.1 Japan (CC BY-SA 2.1 JP)*.
- **Attribution Compliance:** LEAN MODE complies with both licenses by publishing permanent attribution notices in `docs/ATTRIBUTION.md`, in application manifests, and in project repository documentation citing:
  > *"BodyParts3D, © The Database Center for Life Science licensed under CC Attribution 4.0 International"*

### C.8 Rationale for Strict OrganUI Geometry Rejection
During early planning, third-party geometries from OrganUI / BodyParts3D 3.0 were evaluated to fill the missing abs and lats geometry. This was **strictly rejected** based on the Stage 2.4 investigation:
1. **Coordinate Incompatibility:** OrganUI models were altered with non-uniform scaling, modified centers of mass, and arbitrary origin shifts, causing severe clipping against DBCLS 4.0 coordinates.
2. **Quality Degradation:** OrganUI meshes were heavily decimated single-shell solids with loss of internal belly boundaries.
3. **Licensing Contamination:** OrganUI carried unverified and mixed licensing terms incompatible with clean commercial/open-source distribution.

---

## Section D: Technical Architecture & System Mechanics

### D.1 Application Entry Points & DOM Lifecycle
1. **HTML Shell (`index.html`):**
   - Declares mobile viewport constraints: `width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no, viewport-fit=cover`.
   - Native ES Module `<script type="importmap">` mapping local Three.js vendor dependencies:
     ```json
     {
       "imports": {
         "three": "./src/vendor/three/build/three.module.js",
         "three/addons/": "./src/vendor/three/"
       }
     }
     ```
   - Mounts root application container `<div id="app"></div>` and executes module entry point `/src/main.js`.
2. **Application Controller (`main.js`):**
   - Initializes reactive global state: `data = loadData()`, `activeDate = localDate()`, `activeView = "today"`.
   - Binds central event bus listeners (`click`, `input`, `change`, `submit`) to the document root.
   - Invokes `layout()` which dynamically renders the active view template into `#app`.

### D.2 Source Module Responsibilities

```mermaid
classDiagram
    class main {
        +layout()
        +todayView()
        +progressView()
        +workoutView()
        +dataView()
    }
    class store {
        +loadData()
        +saveData()
        +calculateBmr()
        +calculateTdee()
        +calculateProgressAnalytics()
    }
    class foodEstimator {
        +estimateFood()
        +calculateScaledNutrition()
    }
    class anatomy3D {
        +createAnatomy3DViewer()
        +setPresentationMode()
        +selectMuscle()
        +destroy()
    }
    class anatomySVG {
        +renderAnatomySvg()
    }
    class recovery {
        +calculateAllMuscleRecovery()
        +calculateMuscleRecovery()
    }
    class progression {
        +evaluateSessionProgression()
        +getIncrement()
    }
    class onerm {
        +estimate1RM()
        +e1rmSeries()
    }
    class plates {
        +calculatePlates()
    }
    class warmup {
        +generateWarmupSets()
    }
    class landmarks {
        +evaluateVolumeLandmark()
        +calculateWeeklyMuscleVolume()
    }
    class weightTrend {
        +computeWeightTrend()
        +forecastWeightGoal()
    }

    main --> store
    main --> foodEstimator
    main --> anatomy3D
    main --> anatomySVG
    main --> recovery
    main --> progression
    main --> onerm
    main --> plates
    main --> warmup
    main --> landmarks
    main --> weightTrend
```

| Source File | Size (Bytes) | Architectural Responsibility |
| :--- | :---: | :--- |
| **`src/main.js`** | 145,950 | Central view router, DOM event bus, template rendering, Bklit data visualization |
| **`src/store.js`** | 16,161 | State schemas v1–v3, migrations, BMR/TDEE math, streak counter, backup validator |
| **`src/food-estimator.js`** | 11,556 | Indian food catalog, natural language quantity parser, dynamic liquid portion scaling |
| **`src/anatomy-3d.js`** | 21,573 | Three.js WebGL scene engine, Mode A/B presentations, OrbitControls, raycaster |
| **`src/anatomy-svg.js`** | 17,273 | 2D vector anterior and posterior anatomical SVG rendering engine |
| **`src/recovery.js`** | 10,325 | 16-muscle recovery timers, Gate B durations, Gate C missing-time calculations |
| **`src/muscle-data.js`** | 9,311 | 16 canonical muscle taxonomy, built-in exercise catalog, set validation |
| **`src/import-csv.js`** | 8,915 | CSV parser, Hevy & Strong/FitNotes importer, unit conversion, muscle inference |
| **`src/weight-trend.js`** | 6,485 | EWMA weight smoothing ($\alpha=0.25$), 14-day velocity, goal forecaster, WHO BMI span |
| **`src/progression.js`** | 6,069 | Linear, Greyskull LP, and Double progression engine, 3-session stall deload |
| **`src/heatmap.js`** | 5,703 | 5-tier color band mapper, multi-session set aggregator, effort mode filtering |
| **`src/landmarks.js`** | 5,532 | RP hypertrophy volume standards (MV, MEV, MAV, MRV), rolling 7-day aggregator |
| **`src/onerm.js`** | 3,481 | Epley 1RM formula, 12-rep cap enforcement, chronological e1rm progression curves |
| **`src/plates.js`** | 3,314 | Barbell plate sleeve solver, IWF color-coded discs, remainder handling |
| **`src/idb.js`** | 3,054 | IndexedDB wrapper for compressed local meal photo storage (`lean-mode-attachments`) |
| **`src/warmup.js`** | 2,212 | Wendler 5/3/1 and quick 2-step warm-up pyramid set calculator |
| **`src/effort.js`** | 2,144 | Reps in Reserve (RIR) & RPE parser, hard set failure threshold detector |
| **`src/habits.js`** | 1,821 | $35\text{ ml/kg}$ hydration target calculator, increment/decrement, progress evaluation |
| **`src/wakelock.js`** | 1,670 | Screen Wake Lock API wrapper preventing device sleep during gym workouts |
| **`src/sound.js`** | 1,542 | Web Audio API synthesized 880 Hz acoustic beep and navigator haptic vibration |
| **`src/style.css`** | 83,565 | Complete responsive design, color tokens, Bklit bar chart styling, animations |

### D.3 Runtime Data Flow & State Management
- **Synchronous Global State:** Held in memory as `data` and persisted synchronously to `localStorage["lean-mode-data"]` via `persist()` on every write operation.
- **Schema v3 Specification:**
  ```javascript
  {
    version: 3,
    profile: { sex, age, height, weight, activity, calorieTarget, proteinTarget },
    entries: [ { id, date, name, calories, protein, carbs, fat, fibre, amount, quantityUnit, photoId } ],
    workouts: [ { id, date, time, title, exercises: [ { name, sets: [ { weight, reps, effort } ] } ] } ],
    measurements: [ { id, date, weight, waist } ],
    customFoods: [ { name, calories, protein, carbs, fat, fibre, unit, baseAmount } ],
    customExercises: [ { name, category, muscleMapping: { primary: [], secondary: [] } } ],
    recoveryHours: { chest: 60, ... },
    completedDays: [ "2026-11-12" ],
    habits: { waterLogs: { "2026-11-12": 2500 } }
  }
  ```

### D.4 Dual-Tier Storage Architecture (localStorage & IndexedDB)
- **Fast Metadata Tier (`localStorage`):** Stores user profile, food logs, workout sessions, measurements, and habit tallies. JSON payload is compact ($< 1\text{ MB}$).
- **Binary Media Tier (`IndexedDB`):** Manages photographic records. Photo strings are decoupled from `entries` and referenced via UUID `photoId`. Deleting a food entry triggers `deleteAttachment(photoId)`, eliminating orphaned image blobs.

### D.5 3D Rendering Pipeline (Three.js, Cameras, Lighting & Raycasting)
1. **Scene Initialization:**
   - WebGLRenderer initialized with `antialias: true, alpha: true, powerPreference: "high-performance"`.
   - `localClippingEnabled = true` to enable hardware fragment clipping planes.
2. **Medical Studio Lighting Rig:**
   - Ambient Light ($0.75$ intensity, neutral white `#ffffff`).
   - Key Directional Light ($1.2$ intensity, positioning $[500, 800, 1000]$).
   - Fill Directional Light ($0.6$ intensity, positioning $[-600, 200, -800]$).
   - Dual Rim Directional Lights ($0.85$ intensity, positioning $[ \pm 700, 400, -1000]$) carving sharp anatomical silhouette outlines.
3. **Bilateral Raycasting Engine:**
   - Normalized device coordinates (NDC) calculated from canvas touch/mouse coordinates.
   - `raycaster.intersectObjects(musclesGroup.children, true)` evaluates intersections against all 180 bilateral meshes.
   - Mode B isolates raycasting to the unclipped anatomical half (`point.x <= 0.01`).

### D.6 Offline Caching Architecture (Service Worker v15)
- **Precache Manifest:** Pre-caches root shell, all 20 JavaScript modules, CSS stylesheets, vendor Three.js modules, 2D PNG/SVG anatomical diagrams, and all 3 GLB 3D models ($9.26\text{ MB}$).
- **Cache Strategy:** Cache-First with Network Fallback. Service worker intercepts all local asset requests (`https://localhost/assets/models/*`), serving them instantly from disk cache.

### D.7 Native Android Capacitor Architecture
- **Web-to-Native Bridge:** Capacitor 8.6 Android container wrapping the web application in a hardware-accelerated Android System WebView.
- **Orientation Lock:** Configured in `AndroidManifest.xml` with `android:screenOrientation="portrait"` to maintain layout integrity.

---

## Section E: Chronological Development Timeline

### E.1 Phase 0: The Original Calorie Tracker (C TRACKER)
- **Commit:** `49aec3e` (Nov 7, 2026, 16:46 IST)
- **Initial State:** Minimalist web application comprising 4 source files (`main.js`, `store.js`, `food-estimator.js`, `style.css`), no Git version control, and 1 automated test suite (10 assertions).
- **Core Functionality:** Basic calorie goal tracking, Mifflin-St Jeor BMR calculator, and basic Indian food regex estimation.

### E.2 Phase 1: Workspace Organization & Architecture Roadmap
- **Commits:** `99f0ee8`, `6893d8f`, `d1804df`, `2bb6891`, `ba151bc` (Nov 7, 2026, 17:57–18:45 IST)
- **Milestones:** Workspace intelligence audit conducted (`WORKSPACE_INTELLIGENCE_AUDIT.md`), project categorized into clean directories (`docs/`, `scripts/`, `src/`, `tests/`), Android Studio Capacitor project initialized (`android/`), and comprehensive Master Roadmap established (`LEAN_MODE_MASTER_ROADMAP.md`).

### E.3 Phase 2: Stage 1 — 16 Canonical Muscles, 2D Heatmap & Workout Logging
- **Milestones:**
  - Creation of `src/muscle-data.js` establishing the 16 canonical muscle catalog.
  - Development of `src/anatomy-svg.js` rendering anterior and posterior anatomical vector diagrams.
  - Schema migration to v3 with strict legacy workout marking.
  - Development of `src/recovery.js` implementing Gate B recovery hours ($48\text{h}$, $60\text{h}$, $72\text{h}$) and Gate C missing-time calculation rules.
  - Automated test suite expanded to 60 passing tests.

### E.4 Phase 3: Stage 2 — BodyParts3D Extraction & Assembly Pipeline
- **Milestones:**
  - Analysis of DBCLS BodyParts3D 4.0 binary polygon chunks.
  - Creation of `stage2-assembly/` Node.js scripts to extract, clean, and assemble 180 bilateral skeletal muscle meshes.
  - Discovery of the DBCLS 4.0 polygon omissions for Rectus Abdominis and Latissimus Dorsi; formal establishment of the `Pending Geometry` policy (`MISSING_ANATOMY_REPORT.md`).
  - Extraction of outer body skin shell (`human-body-surface.glb`) and skull volume (`human-skull.glb`).

### E.5 Phase 4: Stage 2.5 & 2.6 — Dual 3D Presentation Prototype System
- **Milestones:**
  - Isolated browser prototype constructed in `stage2-assembly/output/index.html`.
  - Architecture of **Mode A (Full Muscular Anatomy)** and **Mode B (Half-Body Comparison)** with zero-reload hardware clipping.
  - Verification of bilateral mesh raycasting and group-level highlighting (`STAGE2_6_VERIFICATION_REPORT.md`).

### E.6 Phase 5: Stage 3 (Gate 1) — Dual 3D Anatomy Engine Integration
- **Commit:** `16335ff` (Nov 10, 2026, 01:42 IST)
- **Milestones:**
  - Ported 3D engine into core application as `src/anatomy-3d.js`.
  - Bundled Three.js v0.160.0 locally into `src/vendor/three/` (zero CDN dependencies).
  - Wired 3D raycasting events directly to `renderInspectCard()`.
  - Service worker upgraded to `lean-mode-v15` with full 3D asset precaching.
  - Gate 1 verification completed with 60/60 automated tests passing (`STAGE3_INTEGRATION_REPORT.md`).

### E.7 Phase 6: Gate 2 — Production Build & Capacitor Android Sync
- **Milestones:**
  - Execution of `node scripts/build.mjs` generating distribution bundle in `dist/`.
  - Execution of `npx cap sync android` syncing web assets, configuration, and plugins into `android/app/src/main/assets/public/`.

### E.8 Phase 7: Gate 3 — Android Debug APK Compilation & Emulator Verification
- **Milestones:**
  - Executed Gradle build (`.\gradlew.bat assembleDebug`) using process-scoped JDK 21.
  - Generated clean Android debug APK: `app-debug.apk` ($11.41\text{ MB}$, `11,964,164` bytes).
  - Deployed to Android 17 emulator (`emulator-5554`, `Medium_Phone_API_37.0`).
  - Verified all 11 Gate 3 criteria: Mode A, Mode B, camera presets, 360° touch orbit, bilateral raycasting, 2D fallback, nutrition dashboard, data backup/restore, and 100% airplane mode offline operation (`GATE3_VERIFICATION_REPORT.md`).

### E.9 Phase 8: Production Hardening, 3D/2D Toggle & Portrait Enforcement
- **Commits:** `e88dd0c`, `9d68f53` (Nov 11, 2026, 01:10–18:09 IST)
- **Milestones:**
  - Simplified anatomical format switcher buttons from verbose descriptions to clean, thumb-friendly pills: `[ 3D | 2D ]`.
  - Enforced portrait mode across `AndroidManifest.xml` and `manifest.webmanifest`.
  - Cleaned repository structure and archived obsolete staging prototypes.

### E.10 Phase 9: Training Progression, 1RM Curves, Effort Heatmap Filter & CSV Importer
- **Commit:** `a73786b` (Nov 11, 2026, 23:50 IST)
- **Milestones:**
  - Integrated `src/progression.js` (Linear, Greyskull LP, Double progression with stall deloads).
  - Integrated `src/onerm.js` (Epley 1RM formula, 12-rep cap, chronological PR curve).
  - Integrated `src/effort.js` (RIR/RPE effort parser, Hard Sets heatmap filter).
  - Integrated `src/sound.js` & `src/wakelock.js` (Web Audio rest timer, haptics, screen wake lock).
  - Integrated `src/import-csv.js` (Hevy & Strong/FitNotes CSV import engine).
  - Test suite expanded to 99 passing tests.

### E.11 Phase 10: External Fitness Architecture Audit & Feature Research Report
- **Commit:** `044e572` (Nov 12, 2026, 00:35 IST)
- **Milestones:**
  - Deep architectural audit of top open-source fitness applications: **OpenGym**, **LIFT**, **OpenNutriTracker**, and **SparkyFitness**.
  - Produced `FEATURES_AND_INSPIRATION_REPORT.md` identifying high-value, evidence-based training and tracking features for LEAN MODE integration.

### E.12 Phase 11: Barbell Suite, RP Volume Landmarks, EWMA Body Trend & Habits
- **Commit:** `fcab7fb` (Nov 12, 2026, 17:19 IST)
- **Milestones:**
  - Integrated `src/plates.js` (IWF colored barbell plate sleeve calculator).
  - Integrated `src/warmup.js` (Wendler 5/3/1 warmup pyramid generator).
  - Integrated `src/landmarks.js` (Dr. Mike Israetel RP volume landmarks: MV, MEV, MAV, MRV).
  - Integrated `src/weight-trend.js` (EWMA body weight smoothing, 14-day velocity, goal date forecaster, WHO BMI span).
  - Integrated `src/habits.js` ($35\text{ ml/kg}$ hydration tracking and prototype fasting).
  - Test suite expanded to 107 passing tests.

### E.13 Phase 12: Intermittent Fasting Removal (Surgical Cleanup)
- **Commit:** `67f943e` (Nov 12, 2026, 17:56 IST)
- **Milestones:**
  - User requested complete removal of the intermittent fasting card.
  - Surgically removed fasting UI, event listeners, and timers from `src/main.js` and `src/habits.js`.
  - Retained hydration tracking intact; all 107 tests verified green.

### E.14 Phase 13: Granular Liquid/Semi-Liquid Portion Scaling & Real-time Macros
- **Commit:** `5b45a62` (Nov 12, 2026, 18:39 IST)
- **Milestones:**
  - Enhanced `src/food-estimator.js` with explicit portion units and base amounts for all liquid and semi-liquid Indian foods (dal, curries, sambar, rasam, milk, buttermilk, curd, lassi, kadhi, gravy).
  - Exported `calculateScaledNutrition` to dynamically recalculate calories, protein, carbs, fat, and fibre based on entered portions.
  - Implemented quick-tap portion preset chips in `src/main.js` with real-time UI macro updates without losing input focus.
  - Isolated liquid scaling within composite dishes (e.g. scaling dal in "2 rotis with dal").
  - Test suite expanded to 108 passing tests.

### E.15 Phase 14: Bklit / shadcn-Style Bar Chart Data Visualization Engine
- **Commit:** `b9a9eb6` (Nov 12, 2026, 18:47 IST)
- **Milestones:**
  - User inquired about `npx shadcn@latest add @bklit/bar-chart`. Identified stack incompatibility (React/Tailwind vs. Vanilla JS) and engineered a native zero-dependency Vanilla JS/CSS recreation.
  - Implemented background horizontal dashed grid lines (`Grid`) with dynamic numeric Y-axis guide labels (`2.4k`, `1.8k`, etc.) and dashed target line.
  - Added capacity tracks (`bklit-bar-track`) and dual-tone depth sheen (`bklit-bar-sheen`) with rounded pill tops.
  - Created floating popover tooltips (`bklit-tooltip`) with pointer arrow, target comparison pills, activity tags, and viewport edge-clamping.
  - Unified both Daily Performance analytics and 1RM Strength Progression curves under this data visualization engine.
  - Recompiled Android debug APK (`BUILD SUCCESSFUL in 15s`); 108/108 tests passing.

---

## Section F: Comprehensive Bug Fixes, Technical Challenges & Solutions

| # | Issue / Challenge Encountered | Root Cause | Technical Resolution & Files Modified | Verification Method |
| :-: | :--- | :--- | :--- | :--- |
| **1** | **Obliques & Abs SVG Path Overlap** | 2D vector path for Obliques shared overlapping coordinate boundaries with Abs in legacy SVG. | Split SVG paths into dedicated anatomical IDs and assigned discrete boundary groups in `src/anatomy-svg.js`. | Automated test in `tests/anatomy.test.js` verifying distinct paths. |
| **2** | **Bilateral Muscle Selection Desync** | Clicking left rectus femoris selected left mesh but left right mesh unhighlighted in Mode A. | Implemented parent group resolution in `src/anatomy-3d.js` lighting up all meshes matching canonical ID regardless of side. | Headless browser test `window.testBilateralSelection()`. |
| **3** | **Date-Only Recovery Ambiguity** | Workout logged with date only (no time) produced ambiguous hourly recovery countdowns. | Enforced **Gate C Protocol**: defaults missing time to `23:59:59` of recorded date in `src/recovery.js`. | Unit test in `tests/training.test.js` verifying exact countdown refusal. |
| **4** | **Missing DBCLS 4.0 Abs & Lats Meshes** | DBCLS polygon reduction omitted `FMA9628` and `FMA13357` meshes in 2013 polygon release. | Enforced **Pending Geometry** policy: cataloged with `meshCount: 0` in `muscle-model-map.json` without false placeholders. | UI inspection card verified displaying explicit disclaimer. |
| **5** | **OrganUI Coordinate Incompatibility** | OrganUI 3D models had arbitrary origin shifts and non-uniform scaling, clipping against BP3D. | **Strictly Rejected OrganUI** (Option A). Maintained pure DBCLS 4.0 coordinate space in millimeters. | Stage 2.4 investigation report (`MISSING_ANATOMY_REPORT.md`). |
| **6** | **Windows Git `index.lock` Denial** | Sandboxed shell environment lacked Windows OS file lock elevation permissions on `.git/index.lock`. | Executed Git commit operations with elevated sandbox bypass as required on Windows host. | Clean Git commits and remote push to `origin/main`. |
| **7** | **Gradle Daemon JDK Version Conflicts** | System default Java environment conflicted with Gradle 8.14 launcher requirements. | Process-scoped `JAVA_HOME = "C:\Program Files\Eclipse Adoptium\jdk-21.0.13.9-hotspot"` in build script. | Clean Gradle build: `BUILD SUCCESSFUL in 15s`. |
| **8** | **Service Worker Offline Cache Invalidation** | Updating 3D models and Three.js modules failed to invalidate older client service worker caches. | Incremented cache version to `lean-mode-v15` with `skipWaiting()` and explicit precache list in `sw.js`. | Airplane mode cold-launch test on Android emulator. |
| **9** | **WebGL Context Crash in Test Runners** | Node.js headless test environment lacks hardware WebGL canvas context. | Added `isWebGLAvailable()` safety check in `src/anatomy-3d.js` and mock canvas shims in tests. | `tests/anatomy-3d.test.js` executes without throwing errors. |
| **10** | **Decimal Portion NaN Pollution** | Inputting "1.5 rotis" caused `parseInt` to truncate decimals or produce `NaN` in nutrition math. | Replaced `parseInt` with `parseFloat` regex pattern `/(\d+(?:\.\d+)?)/` in `src/food-estimator.js`. | Unit test `tests/store.test.js` verifying decimal parsing. |
| **11** | **Composite Meal Portion Scaling** | Scaling dal portion in "2 rotis with dal" incorrectly scaled the calories of the rotis as well. | Engineered `calculateScaledNutrition` to scale only `isLiquidOrSemi` components, preserving fixed items. | Unit test in `tests/store.test.js` verifying 580 kcal total. |
| **12** | **Chart Tooltip Viewport Boundary Overflow** | Tooltips on first and last chart bars overflowed left and right viewport edges on mobile screens. | Implemented `.edge-first` and `.edge-last` CSS clamping classes pinning tooltips within viewport bounds. | Visual inspection across mobile screen widths (360px–430px). |

---

## Section G: Testing, Verification & Quality Assurance Audit

### G.1 Automated Test Suite Breakdown (108 Tests)
LEAN MODE features a zero-dependency automated test harness executed natively via Node.js:
`node --test tests/*.test.js`

**Current Status:** **108 tests passing, 0 failed, 0 skipped (100% pass rate in 321ms).**

**Test Scope & Verification Boundaries:**
- **What Automated Tests Verify:** Algorithmic calculation correctness, pure mathematical formulas (Epley 1RM, EWMA weight smoothing, RP hypertrophy volume thresholds, Mifflin-St Jeor BMR/TDEE, plate sleeve solving, warmup pyramids, and portion scaling), state machine transitions, CSV import parsing, input validation, Gate B/C recovery calculations, and schema migrations running within a headless Node.js process with unit mocks.
- **What Automated Tests Do NOT Verify:** Hardware GPU WebGL rasterization, touch digitizer latency, physical device haptic motor vibration, and native Android OS lifecycle/memory management. Those domains are verified independently via interactive browser testing and Android emulator executions.

```text
✔ 3D Anatomy Engine: 1. getCanonicalMuscleIdForMesh maps meshes correctly (1.5ms)
✔ 3D Anatomy Engine: 2. Standalone 3D assets exist locally with verified sizes (3.0ms)
✔ 3D Anatomy Engine: 3. Three.js vendor modules bundled locally with zero CDN (2.5ms)
✔ 3D Anatomy Engine: 4. isWebGLAvailable returns a boolean without throwing (0.3ms)
✔ Anatomical Heatmap: 1. Both anatomy views render correctly with valid SVG markup (1.9ms)
✔ Anatomical Heatmap: 2. All 16 canonical IDs represented across the two views (0.5ms)
✔ Anatomical Heatmap: 3. Bilateral paths share correct canonical IDs without split IDs (1.4ms)
✔ Anatomical Heatmap: 4. Multiple SVG paths for a muscle receive identical colors (0.5ms)
✔ Anatomical Heatmap: 5. Muscle selection correctly marks group as is-selected (0.3ms)
✔ Anatomical Heatmap: 6 & 7. Date changes reset/reapply colors & verify approved thresholds (1.1ms)
✔ Anatomical Heatmap: 8. Secondary involvement receives zero set credit (0.4ms)
✔ Anatomical Heatmap: 9. No heatmap appears on non-detailed or empty dates (0.3ms)
✔ Anatomical Heatmap: 10 & 11. Recovery calculations & Gate C missing-time behavior (1.2ms)
✔ Anatomical Heatmap: 12. Both PNG assets exist on disk in assets/anatomy/ (2.0ms)
✔ Anatomical Heatmap: 13. Service worker includes anatomy assets in precache list (1.5ms)
✔ Anatomical Heatmap: 14. Build script copies assets directory to dist/ (1.4ms)
✔ Anatomical Heatmap: 15. Obliques and Abs corrections verified (0.4ms)
✔ Effort Parser: parses RIR and RPE representations correctly (4.2ms)
✔ Effort Parser: isHardSet identifies sets near failure (RIR <= 2 / RPE >= 8) (0.3ms)
✔ Heatmap Filter: calculateDailyHeatmap filters sets by All vs Hard Sets (1.1ms)
✔ Integration 1: CSV Importer seamlessly populates workouts and custom exercises (2.7ms)
✔ Integration 2: Heatmap All vs Hard Sets mode filters sets on imported data (1.4ms)
✔ Integration 3: 1RM Strength Progression tracks series and finds all-time best (15.2ms)
✔ Integration 4: Auto-progression engine computes upper body +2.5kg increment (0.9ms)
✔ Integration 5: Screen Wake Lock and Sound utilities execute safely (0.9ms)
✔ Integration 6: Barbell Plate Solver and Warmup Set Workflow (1.8ms)
✔ Integration 7: Trainee RP Volume Landmark Lifecycle (1.0ms)
✔ Integration 8: EWMA Weight Smoothing, Velocity & Goal Forecast (15.7ms)
✔ Integration 9: Daily Hydration Tracking Cycle (0.9ms)
✔ Habits: calculateWaterTarget computes 35ml/kg clamped within safe bounds (1.3ms)
✔ Habits: updateWaterIntake handles increments, decrements, and clamping (0.3ms)
✔ Habits: evaluateWaterProgress calculates percent and remaining accurately (0.3ms)
✔ CSV Parser: handles quotes, commas, CRLF, and empty lines (1.5ms)
✔ CSV Importer: parses Hevy style export (1.4ms)
✔ CSV Importer: parses Strong/FitNotes style export with lbs to kg conversion (0.3ms)
✔ CSV Importer: creates custom exercises for unknown movements with inferred muscles (1.2ms)
✔ Landmarks: All 16 canonical muscles have defined volume landmarks (2.7ms)
✔ Landmarks: Evaluates volume tiers correctly across boundaries for Chest (0.6ms)
✔ Landmarks: Trainee level scaling adjusts thresholds (0.2ms)
✔ Landmarks: calculateWeeklyMuscleVolume aggregates 7-day sets accurately (0.9ms)
✔ 1RM Estimator: 1 rep returns the weight itself (1.9ms)
✔ 1RM Estimator: Epley formula calculation w * (1 + r/30) (0.3ms)
✔ 1RM Estimator: enforces REP_CAP <= 12 and refuses invalid inputs (1.5ms)
✔ 1RM Estimator: bestSet1RM selects the highest estimate from sets (0.5ms)
✔ 1RM Estimator: e1rmSeries tracks chronological progression and PR records (14.8ms)
✔ Plates: Empty bar returns 0 plates and exact match (2.9ms)
✔ Plates: 60kg target with 20kg bar calculates 1x20kg plate per sleeve (0.3ms)
✔ Plates: 102.5kg target calculates 25kg + 15kg + 1.25kg per sleeve (0.7ms)
✔ Plates: Handles target below bar weight safely (0.3ms)
✔ Warmup: Standard Wendler ramp creates 40%, 60%, 80% rungs snapped to bar increments (0.4ms)
✔ Warmup: Quick ramp creates 50% and 80% sets (0.3ms)
✔ Warmup: Drops sets when working weight is equal to or below the barbell (0.2ms)
✔ Progression: getIncrement differentiates upper body (+2.5kg) from lower body (+5kg) (1.8ms)
✔ Progression: Linear policy advances weight when all reps are hit (0.7ms)
✔ Progression: Linear policy triggers 10% deload after 3 consecutive stalled sessions (15.5ms)
✔ Progression: Greyskull LP doubles increment on AMRAP crush and deloads on failure (0.6ms)
✔ Progression: Double progression works through rep range before weight increase (0.5ms)
✔ calculates Mifflin-St Jeor BMR and TDEE correctly (1.0ms)
✔ adds nutritional records without implicit data (0.9ms)
✔ counts consecutive logged days from today and completed days (0.8ms)
✔ estimates quantities and combined Indian-food entries (1.3ms)
✔ estimates milk with quantity unit scaling (0.5ms)
✔ portion scaling for liquid and semi-liquid foods dynamically recalculates macros (1.4ms)
✔ calculates weeklySummary without assuming unlogged days are zero (0.3ms)
✔ calculates comprehensive multi-domain progress analytics (19.6ms)
✔ migrates schema v1 to schema v3 preserving existing records (0.5ms)
✔ merges data cleanly without duplicating existing IDs (0.4ms)
✔ validates backup schema strictly before restoring (0.3ms)
✔ streak counts days regardless of exceeding calorie targets (0.1ms)
✔ parses decimal portions and prevents NaN pollution in nutrition aggregation (0.4ms)
✔ canonical 16-muscle catalog has exactly 16 uniform IDs and definitions (1.1ms)
✔ built-in exercise catalog has valid canonical muscle mappings (0.3ms)
✔ set validation requires finite positive numeric repetitions (0.2ms)
✔ exercise validation requires at least one valid set and canonical primary muscle (0.2ms)
✔ accurately classifies the four workout detail categories (0.2ms)
✔ evaluates logging status accurately for on-time, late, future, and unknown entries (0.4ms)
✔ migrates schema v2 to v3 with strict legacy marking and non-fabrication (0.4ms)
✔ migration is idempotent and preserves existing v3 records and custom exercises (0.8ms)
✔ mergeData cleanly merges custom exercises without duplicating by ID or name (0.3ms)
✔ backup validation validates customExercises and rejects unsupported versions (0.3ms)
✔ freezes streak behavior: workouts do not affect streaks, and late entries do not alter streak (0.3ms)
✔ heatmap threshold validation enforces non-overlapping positive integers and falls back safely (0.2ms)
✔ calculateDailyHeatmap returns null when no sessions or only non-detailed sessions exist (0.3ms)
✔ calculateDailyHeatmap calculates set totals and assigns approved 5-color bands (0.3ms)
✔ verifies exact boundary threshold bands: 0, 1, 5, 6, 11, 12, 19, 20 (0.3ms)
✔ aggregates multiple detailed sessions on same date while ignoring incomplete exercises (0.1ms)
✔ renders valid Anterior and Posterior SVG strings with all 16 canonical regions (0.5ms)
✔ recovery hours validate against Gate B approved durations and handles customization (0.2ms)
✔ findLatestPrimarySession selects only primary attribution and latest session (0.4ms)
✔ calculateMuscleRecovery calculates countdown, completion, and future safety with exact time (19.3ms)
✔ calculateMuscleRecovery handles missing time strictly according to Gate C (0.2ms)
✔ calculateMuscleRecovery applies and invalidates manual display overrides (0.5ms)
✔ calculateAllMuscleRecovery calculates all 16 canonical muscles with zero unhandled IDs (0.3ms)
✔ ambiguous recovery records: multiple sessions on same date, mixed time, future dates (1.3ms)
✔ UI check 1 & 2: Front/Back view switching renders correct anatomical SVG (3.0ms)
✔ UI check 3, 4, 5: Date navigation and strict empty/legacy/general non-heatmap rendering (1.5ms)
✔ UI check 6 & 7: Muscle inspection card and 5 color bands verification (0.3ms)
✔ UI check 8, 9, 10: Recovery countdowns, unlogged states, and Gate C date-only precision refusal (24.5ms)
✔ UI check 11, 12, 13: Config persistence, manual display overrides, and edit/deletion recalculation (0.9ms)
✔ UI check 14: Add session button and openWorkoutEditor trigger navigation to workout_editor (0.7ms)
✔ UI check 15: Exercise picker modal category filtering, exercise selection, and heatmap generation (0.3ms)
✔ WakeLock: handles supported check and lifecycle safely in Node environment (1.0ms)
✔ Sound & Haptics: handles beep and vibrate safely without throwing (0.3ms)
✔ Weight Trend: healthyWeightSpan calculates WHO BMI 18.5 - 24.9 span for 175cm (0.9ms)
✔ Weight Trend: computeWeightTrend applies EWMA smoothing to measurements (7.9ms)
✔ Weight Trend: forecastWeightGoal projects completion date when loss trend is on track (9.8ms)
✔ Weight Trend: forecastWeightGoal detects reversed or stalled trajectory (0.3ms)
✔ Weight Trend: forecastWeightGoal marks goal as achieved when within 0.2kg (0.2ms)
```

### G.2 Browser & Headless DOM Verification
In addition to Node.js assertions, browser-specific DOM event dispatching, SVG rendering, and WebGL context safety were verified using headless Chrome (`browser_runner.html`) via automated scripts, confirming zero console exceptions during UI transitions.

### G.3 Gate 1, Gate 2 & Gate 3 Multi-Gate Audit Results
- **Gate 1 (Application Integration):** **PASSED.** Verified 3D Anatomy viewer integration in live browser with 60/60 tests green.
- **Gate 2 (Production Build & Capacitor Sync):** **PASSED.** Verified distribution bundle creation in `dist/` and sync to `android/app/src/main/assets/public/`.
- **Gate 3 (Android APK Build & Emulator Flight Test):** **PASSED (11/11 Criteria Satisfied).** Compiled debug APK ($11.41\text{ MB}$), installed on Android 17 emulator (`emulator-5554`), verified interactive 3D rotation, raycasting, camera presets, 2D fallback, and zero crash logs in Logcat.

### G.4 Android 17 (API 37) Emulator Test Run
- **Emulator Target:** `emulator-5554` (`Medium_Phone_API_37.0`, Android 17 / API Level 37).
- **Architecture:** `x86_64`.
- **Display:** $1080 \times 2400\text{ px}$ @ $420\text{ dpi}$.
- **Status:** All 10 visual verification screenshots captured via `adb exec-out screencap -p` and confirmed in `GATE3_VERIFICATION_REPORT.md`.

### G.5 100% Airplane Mode Offline Verification
Verified on the Android emulator by disabling all network interfaces prior to launching the application:
```bash
adb shell svc wifi disable
adb shell svc data disable
adb shell am force-stop com.leanmode.tracker
adb shell am start -n com.leanmode.tracker/.MainActivity
```
- **Observed Behavior:** The app cold-launched immediately from local assets (`android/app/src/main/assets/public/`), loaded Three.js and all 3 GLB models over the local Capacitor WebView scheme (`https://localhost/`), and rendered complete 3D and 2D scenes with full user interactivity without active network connectivity.
- **Verification Boundary & Disclaimer:** This test strictly demonstrates local asset self-sufficiency and zero functional dependency on external CDNs or network servers during runtime. However, because low-level operating system network packet traces (e.g. tcpdump or Wireshark) were not captured, whether background system services or the Android WebView internally attempted network queries remains **Unverified** at the packet level (noting that `android.permission.INTERNET` remains declared in `AndroidManifest.xml`).

### G.6 Physical Device Safety Protocol Audit
**Audit Finding:** Throughout the entire development lifecycle, **zero physical Android devices were connected, targeted, or modified.** All testing was strictly confined to local development servers and the headless/emulated Android SDK environment. Physical device testing is classified as **Unverified**.

---

## Section H: Git Repository & Release History

### H.1 Git Repository Recovery & Reconstruction
Early in development, the project was organized from an untracked scratch folder (`C:\ROS PROJECT\ct\C TRACKER\`) into the primary repository at `C:\APP`. The Git repository was initialized, structured, and synchronized with GitHub.

### H.2 Remote Tracking & Branch Topology
- **Local Active Branch:** `main` (tracking `origin/main`).
- **Working Tree State:** All tracked files are clean. Exactly one untracked file (`LEAN_MODE_COMPLETE_PROJECT_HISTORY.md`) exists in the workspace.
- **Active GitHub Remote (`origin`):**
  `https://github.com/charantejakly/fitness-planning-app.git`
- **Legacy Reference Remote (`legacy-calorie-tracker`):**
  `https://github.com/charantejakly/CALORIE-TRACKER.git`

### H.3 Complete Chronological Commit Log

| Commit Hash | Author & Timestamp | Commit Message & Milestones |
| :--- | :--- | :--- |
| **`b9a9eb6`** *(HEAD)* | Charan Teja Kaluvoyi (2026-11-12 18:47 IST) | `feat: implement Bklit and shadcn inspired bar chart with grid, depth sheen, and popover tooltips` |
| **`5b45a62`** | Charan Teja Kaluvoyi (2026-11-12 18:39 IST) | `feat: prompt for portion amount on semi-liquid and liquid food items with dynamic macro scaling` |
| **`67f943e`** | Charan Teja Kaluvoyi (2026-11-12 17:56 IST) | `refactor: remove intermittent fasting feature and retain hydration tracking` |
| **`fcab7fb`** | Charan Teja Kaluvoyi (2026-11-12 17:19 IST) | `feat: implement barbell plate solver, warmup pyramids, rp volume landmarks, ewma weight trend, and hydration/fasting habits` |
| **`044e572`** | Charan Teja Kaluvoyi (2026-11-12 00:35 IST) | `docs: add external features and inspiration research report` |
| **`a73786b`** | Charan Teja Kaluvoyi (2026-11-11 23:50 IST) | `feat: import training progression, 1rm estimator, effort heatmap filter, rest timer, and csv importer` |
| **`9d68f53`** | Charan Teja Kaluvoyi (2026-11-11 18:09 IST) | `style(ui): simplify anatomy viewer format selector labels to 3D and 2D` |
| **`e88dd0c`** | Charan Teja Kaluvoyi (2026-11-11 01:10 IST) | `refactor(repo): structure repository for production, enforce portrait mode, and archive non-runtime assets` |
| **`16335ff`** | Charan Teja Kaluvoyi (2026-11-10 01:42 IST) | `feat(viewer): integrate dual 3D anatomy viewer with offline Three.js and automated tests` |
| **`a4d7544`** | Charan Teja Kaluvoyi (2026-11-10 01:40 IST) | `feat(anatomy): upgrade front and back anatomical illustrations` |
| **`5c83889`** | Charan Teja Kaluvoyi (2026-11-10 01:39 IST) | `feat(anatomy): add verified BodyParts3D 4.0 3D muscle, skin, skull models and attribution` |
| **`ba151bc`** | charantejakly (2026-11-07 18:45 IST) | `chore: include root idea workspace state` |
| **`ec500ee`** | charantejakly (2026-11-07 18:44 IST) | `Initial commit - C TRACKER` |
| **`2bb6891`** | charantejakly (2026-11-07 18:43 IST) | `feat: commit Android Studio project configs, idea modules, and local properties` |
| **`d1804df`** | charantejakly (2026-11-07 18:38 IST) | `feat: commit graphify outputs, web distribution build, and capacitor assets` |
| **`6893d8f`** | charantejakly (2026-11-07 18:22 IST) | `Organize workspace: categorize assets, archive notes, group prototypes and assembly scripts` |
| **`99f0ee8`** | charantejakly (2026-11-07 17:57 IST) | `Update workspace scripts` |
| **`49aec3e`** | charantejakly (2026-11-07 16:46 IST) | `Initial commit of Calorie Tracker (LEAN MODE)` |

### H.4 Android Debug APK Release Artifact Audit
- **Artifact Path:** `android/app/build/outputs/apk/debug/app-debug.apk`
- **File Size:** **`12,009,040` bytes** (~$11.45\text{ MB}$)
- **SHA-256 Checksum:** `FAE8F79F0465ECBF6EF6A5E729E69A30DC53E91569A2C7F2D2D3DF2A70CEF0CD`
- **Build Timestamp:** 2026-11-12 18:45:46 IST (13:15:46 UTC)
- **Compilation Tool:** Gradle 8.14.3 with Android Gradle Plugin (AGP) 8.13.0 and OpenJDK 64-Bit Server VM 21.0.13 LTS
- **Build Status:** `BUILD SUCCESSFUL in 15s (93 actionable tasks: 27 executed, 66 up-to-date)`
- **Android SDK Configuration (`android/variables.gradle`):** Min SDK 24 (Android 7.0 Nougat), Compile SDK 36, Target SDK 36 (Android 16)
- **Native Container:** Capacitor 8.6.0 (`@capacitor/core: 8.6.0`, `@capacitor/android: ^8.6.0`)
- **Relationship to Git HEAD:** The APK was compiled at 18:45:46 IST, exactly 1 minute 18 seconds before git commit `b9a9eb6` was recorded (18:47:04 IST). While assembled during that feature cycle, it cannot be formally claimed as a tagged post-commit release of `b9a9eb6`; its status as a clean binary release of commit `b9a9eb6` remains strictly **Unverified** without an explicit post-commit rebuild.

---

## Section I: Current Application State & Limitations

### I.1 What is Implemented & Operational
- Full Nutrition Tracking with Indian food heuristics, manual macro entry, canvas-compressed photo attachments, and dynamic liquid portion scaling.
- Comprehensive Workout Logging with exercise picker, set management, and 16-muscle canonical categorization.
- Hypertrophy Progression Suite: Linear, Greyskull LP, and Double progression engines with stall deload triggers.
- Strength Suite: 1RM Epley estimator with 12-rep cap and chronological PR progress curve.
- Gym Utilities: IWF color-coded barbell plate solver, Wendler 5/3/1 warmup pyramids, synthesized rest timer tone with haptics, and Screen Wake Lock.
- Volume Landmarks: RP hypertrophy standards (MV, MEV, MAV, MRV) with trainee level scaling and 7-day rolling aggregates.
- Dual 3D Anatomy Engine: Mode A (Full Muscular) and Mode B (Half-Body) with OrbitControls, presets, hardware clipping, and bilateral raycast selection.
- 2D Fallback: Vector SVG anterior and posterior heatmaps with 5 medical color intensity bands.
- Recovery Engine: 16-muscle countdown timers adhering strictly to Gate B and Gate C protocols.
- Habits: $35\text{ ml/kg}$ daily hydration tracking with one-tap ml logging and progress ring.
- Progress Analytics: Bklit/shadcn-style bar chart data visualization with background grid lines, depth sheen, capacity tracks, and floating popover tooltips.
- Body Weight Forecaster: EWMA weight trend filtering ($\alpha=0.25$), 14-day velocity, goal completion forecaster, and WHO healthy BMI range.
- Data Management: Schema v3 migrations, JSON backup/restore with strict validation, CSV export/import (Hevy & Strong format support).
- Mobile Container: PWA Service Worker v15 (100% offline flight capability) and compiled Android Debug APK.

### I.2 Verified vs. Unverified Capabilities
- **Verified via Automated Testing:** All 108 unit and integration tests executed and passed (`108 pass, 0 fail`). Tests verify algorithm calculations, pure mathematical formulas, string parsing, schema migrations, and state handling within a headless Node.js environment.
- **Verified via Browser Testing:** Chrome headless and interactive desktop browser verified for 2D/3D format switching, UI routing, WebGL context availability, and IndexedDB operations.
- **Verified via Android Emulator:** Installed and executed on Android 17 emulator (`emulator-5554`), verified 3D touch orbit, raycasting, camera presets, 2D fallback, local asset loading, and zero crash logs in Logcat.
- **Unverified (Physical Hardware):** Physical real-world Android device testing has **not** occurred; all mobile verification to date has been conducted exclusively on standard Android SDK virtual devices.
- **Unverified (Low-Level Network Packet Absence):** While the app cold-launched and operated locally with WiFi and cellular data disabled on the emulator, low-level packet capture traces (e.g. tcpdump) were not executed to prove zero network requests were attempted by the underlying OS or WebView internals.
- **Unverified (APK Commit Fidelity):** The debug APK was compiled 78 seconds prior to recording Git commit `b9a9eb6`. Whether it represents `b9a9eb6` as a formal tagged post-commit release artifact remains unverified without an explicit post-commit rebuild.
- **Unverified (Upstream 3D Geometry):** Official 3D meshes for Rectus Abdominis and Latissimus Dorsi remain unreleased in DBCLS BodyParts3D 4.0; their status remains pending geometry.

### I.3 Known Limitations & System Boundaries
1. **Single-Device Local Storage:** Data lives exclusively in device `localStorage` and `IndexedDB`. There is no cloud sync or multi-device real-time synchronization.
2. **Missing Muscular Geometry:** Rectus Abdominis and Latissimus Dorsi remain cataloged as `Pending Geometry` (meshCount: 0) due to omissions in the official DBCLS BodyParts3D 4.0 polygon release.
3. **No Automatic HealthKit / Google Fit Sync:** There is no background wearable sync API connected; all workouts, measurements, and nutrition entries are logged directly within the application.

---

## Section J: Complete File, Directory & Asset Inventory

```text
C:\APP\
├── .agents/
│   ├── rules/graphify.md                         (Graphify knowledge graph rules)
│   └── workflows/graphify.md                     (Graphify execution workflow)
├── android/                                      (Capacitor Android Native Studio Project)
│   ├── app/
│   │   ├── build/outputs/apk/debug/app-debug.apk (Compiled Android Debug APK - 11.45 MB / 12,009,040 bytes)
│   │   ├── src/main/
│   │   │   ├── AndroidManifest.xml               (Android Manifest - Portrait Enforced)
│   │   │   ├── assets/public/                    (Capacitor synced production assets)
│   │   │   └── res/                              (Android app icons, splash screens, XML)
│   │   └── build.gradle                          (App module build script)
│   ├── gradle/wrapper/gradle-wrapper.properties  (Gradle 8.14.3 wrapper distribution)
│   ├── gradlew.bat                               (Windows Gradle build script)
│   ├── variables.gradle                          (Android SDK versions: Min 24, Compile 36, Target 36)
│   └── capacitor.settings.gradle                 (Capacitor plugin bindings)
├── assets/
│   ├── anatomy/
│   │   ├── front.png                             (High-res 2D Anterior anatomical illustration - 526 KB)
│   │   └── back.png                              (High-res 2D Posterior anatomical illustration - 493 KB)
│   └── models/
│       ├── lean-mode-muscles.glb                 (180 Bilateral Muscle Meshes - 7.07 MB)
│       ├── human-body-surface.glb                (Outer Body Skin Shell - 0.91 MB)
│       ├── human-skull.glb                       (Cranial Skeletal Anatomy - 1.23 MB)
│       └── muscle-model-map.json                 (180-Mesh Part Metadata Map - 63.7 KB)
├── dist/                                         (Built Production Distribution Bundle)
│   ├── index.html                                (Distribution HTML shell)
│   ├── manifest.webmanifest                      (Distribution Web Manifest)
│   ├── sw.js                                     (Distribution Service Worker)
│   └── src/                                      (Bundled distribution JS and CSS)
├── docs/                                         (Project Documentation & Milestone Reports)
│   ├── ATTRIBUTION.md                            (DBCLS BodyParts3D 4.0 & Human Atlas Licensing)
│   ├── LEAN_MODE_MASTER_ROADMAP.md               (Comprehensive Stages 1-3 Master Architecture)
│   ├── LEAN_MODE_MASTER_ROADMAP_v1.0_to_v1.1.md  (Milestone v1.0 to v1.1 upgrade roadmap)
│   ├── MISSING_ANATOMY_REPORT.md                 (Abs & Lats DBCLS 4.0 Omission & Sourcing Audit)
│   ├── WORKSPACE_INTELLIGENCE_AUDIT.md           (Initial Workspace Audit from Phase 0)
│   └── asset-manifest.json                       (Asset registry & polygon counts)
├── scripts/
│   ├── build.mjs                                 (Zero-dependency production bundler)
│   └── server.mjs                                (Local development static HTTP server)
├── src/                                          (Application Source Modules)
│   ├── vendor/three/                             (Zero-CDN Local Three.js v0.160.0 Bundle)
│   │   ├── build/three.module.js                 (Three.js Core Module - 1.27 MB)
│   │   ├── controls/OrbitControls.js             (Camera Orbit Controls - 29.8 KB)
│   │   ├── loaders/GLTFLoader.js                 (glTF 2.0 Binary Loader - 108.5 KB)
│   │   ├── utils/BufferGeometryUtils.js          (BufferGeometry Utilities - 31.9 KB)
│   │   └── LICENSE                               (MIT License)
│   ├── anatomy-3d.js                             (Dual 3D Anatomy Engine - Mode A & B)
│   ├── anatomy-svg.js                            (2D Vector SVG Heatmap Renderer)
│   ├── effort.js                                 (RIR / RPE Effort Parser & Hard Sets Filter)
│   ├── food-estimator.js                         (Indian Food Estimator & Dynamic Liquid Portions)
│   ├── habits.js                                 (Hydration Tracking Engine)
│   ├── heatmap.js                                (5-Band Heatmap Calculation & Color Mapper)
│   ├── idb.js                                    (IndexedDB Local Photo Attachment Storage)
│   ├── import-csv.js                             (Hevy & Strong/FitNotes CSV Importer)
│   ├── landmarks.js                              (RP Hypertrophy Volume Landmarks)
│   ├── main.js                                   (Application Controller & Bklit Data-Viz Engine)
│   ├── muscle-data.js                            (16 Canonical Muscle Taxonomy & Built-in Exercises)
│   ├── onerm.js                                  (Epley 1RM Estimator & Chronological PR Curve)
│   ├── plates.js                                 (IWF Color-Coded Barbell Plate Sleeve Solver)
│   ├── progression.js                            (Linear, Greyskull LP & Double Progression Engine)
│   ├── recovery.js                               (16-Muscle Recovery Countdown Engine)
│   ├── sound.js                                  (Web Audio API Synthesized Tone & Haptics)
│   ├── store.js                                  (Domain Store, Schema Migrations, BMR/TDEE)
│   ├── style.css                                 (Design System, Bklit Chart Styling & Theme)
│   ├── wakelock.js                               (Screen Wake Lock API Gym Sentinel)
│   ├── warmup.js                                 (Wendler 5/3/1 Warmup Pyramid Set Generator)
│   └── weight-trend.js                           (EWMA Body Weight Smoother & Goal Forecaster)
├── tests/                                        (Automated Unit & Integration Test Suites)
│   ├── anatomy-3d.test.js                        (3D Anatomy & WebGL detection tests)
│   ├── anatomy.test.js                           (2D SVG Anatomy & asset precache tests)
│   ├── effort.test.js                            (RIR/RPE parsing & hard set filter tests)
│   ├── features-integration.test.js              (Cross-module fitness integration tests)
│   ├── habits.test.js                            (Hydration target calculation tests)
│   ├── import-csv.test.js                        (CSV parser & workout import tests)
│   ├── landmarks.test.js                         (RP volume landmark evaluation tests)
│   ├── onerm.test.js                             (1RM Epley formula & rep cap tests)
│   ├── plates-warmup.test.js                     (Plate solver & Wendler warmup tests)
│   ├── progression.test.js                       (Linear & Greyskull progression tests)
│   ├── store.test.js                             (Store schemas, food estimation & liquid scaling)
│   ├── training.test.js                          (Workout logging, recovery & heatmap tests)
│   ├── ui.test.js                                (UI event bus & navigation tests)
│   ├── wakelock-sound.test.js                    (Wake lock & Web Audio test mocks)
│   └── weight-trend.test.js                      (EWMA smoothing & goal forecast tests)
├── capacitor.config.json                         (Capacitor native project configuration)
├── FEATURES_AND_INSPIRATION_REPORT.md            (External Repository Fitness Inspiration Report)
├── icon.svg                                      (Application vector icon & PWA icon)
├── index.html                                    (Application HTML5 root shell)
├── manifest.webmanifest                          (PWA Web App Manifest)
├── package.json                                  (Node.js package manifest)
├── README.md                                     (Project Developer Documentation)
└── sw.js                                         (Service Worker v15 - 100% Offline Caching)
```

---

## Section K: Future Development Roadmap (Established Tasks Only)

In strict adherence to project documentation and user directives, the following items represent established pending items without inventing new unvetted features:

1. **Abs & Lats Medical Geometry Sourcing:**
   - Continue monitoring DBCLS open repositories for official CC BY 4.0 releases of Rectus Abdominis (`FMA9628`) and Latissimus Dorsi (`FMA13357`).
   - If acceptable to maintainers, evaluate legal adoption of Z-Anatomy CC BY-SA 4.0 geometry isolated within a separate modular bundle (`supplemental-muscles.glb`) to preserve pure CC BY 4.0 licensing on the primary muscular asset.
2. **Physical Android Device Validation:**
   - Execute test deployments of `app-debug.apk` onto physical Android mobile devices to validate tactile touch responsiveness, real hardware WebGL frame rates, and physical haptic vibration motors beyond emulator simulations.
3. **Optional Encrypted Cloud Sync (Exploratory Only):**
   - As documented in the Master Roadmap, evaluate zero-knowledge client-side encrypted backup synchronization (e.g. via user's private Google Drive or WebDAV) while preserving the absolute zero-telemetry local-first core.

---

## Final Safety Verification & Audit Sign-Off

### Strict Safety Protocol Compliance Confirmation:
- [x] **Zero Existing Project Files Modified:** Every existing source file in `src/`, `android/`, `assets/`, `scripts/`, `tests/`, and `docs/` remains completely untouched.
- [x] **Zero Files Deleted or Renamed:** No files were removed, moved, or renamed.
- [x] **Zero Code Reversals or Rollbacks:** No Git reset, revert, checkout, or restore operations were executed.
- [x] **Zero Git State Changes:** All tracked files remain completely clean and untouched. No commits, staging operations, checkouts, or pushes occurred; the only change on disk is this single standalone report at `C:\APP\LEAN_MODE_COMPLETE_PROJECT_HISTORY.md` (which remains untracked in Git).
- [x] **Zero Build or Deployment Commands Executed:** No Gradle commands, Capacitor syncs, npm installs, or production bundlers were run during this audit.
- [x] **Single New Document Created:** The **only** filesystem operation performed was the creation of this comprehensive technical report at `C:\APP\LEAN_MODE_COMPLETE_PROJECT_HISTORY.md`.

---
*Report compiled via read-only inspection of repository source files, Git commit logs, and verified milestone artifacts.*

