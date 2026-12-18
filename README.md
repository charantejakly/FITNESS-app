# LEAN MODE

A privacy-focused, offline-first personal nutrition, hydration, body-measurement, and resistance-training tracker for web (PWA) and Android APK.

## Core Invariants
- **Track, never coach:** No meal plans, diet prescriptions, or workout prescriptions.
- **Cardio insight on-request only:** Cardio calculations appear only on explicit user action.
- **No data fabrication:** Unknown foods route to manual entry; incomplete sets or missing measurements are never fabricated as zero.
- **Independent streaks:** Streaks count logged or completed days; exceeding calorie targets does not break streaks.
- **Local-first storage:** Structured data resides in `localStorage` (`lean-mode-data`, schema v3); meal photos reside in `IndexedDB` (`lean-mode-db`). No backend, cloud, or telemetry.

## Technology Stack
- **Frontend:** Vanilla JavaScript ES Modules, HTML5, CSS3
- **3D Anatomy:** Vendored Three.js v0.160.0 (`GLTFLoader`, `OrbitControls`, `BufferGeometryUtils`) + 2D SVG fallback
- **PWA / Offline:** `manifest.webmanifest` + `sw.js` (`lean-mode-v18`, network-first with precached offline fallback)
- **Native Wrapper:** Capacitor 8 (`com.leanmode.tracker`, Android project in `android/`)
- **Testing:** Node.js built-in test runner (`node --test`) + `tests/browser_runner.html`

## Prerequisites
- Node.js (v20+ recommended; verified on Node v24)
- Java 21 (OpenJDK 21) & Android SDK (for Android APK builds)

## Quick Start & Commands

```powershell
# Install Capacitor dependencies (if needed)
npm install

# 1. Start local development server (http://localhost:5173)
npm start

# 2. Run automated Node test suite
npm test

# 3. Build production bundle into dist/
npm run build

# 4. Preview production dist/ bundle
npm run preview

# 5. Build dist/ and sync assets into Android
npm run sync
```

## Android Debug APK Build
1. Run `npm run build` and `npx cap sync android` (or `npm run sync`).
2. Build the debug APK:
   ```powershell
   cd android
   .\gradlew.bat assembleDebug --no-daemon
   ```
3. Output APK is written to:
   `android/app/build/outputs/apk/debug/app-debug.apk`

*(Production release signing requires configuring a private keystore outside version control in `android/app/build.gradle`.)*

## Project Structure
See [docs/WORKSPACE_STRUCTURE.md](docs/WORKSPACE_STRUCTURE.md) for the full directory map, [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module and storage architecture, [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md) for workflows, and [docs/GIT_WORKFLOW.md](docs/GIT_WORKFLOW.md) for Git practices.

```text
├── android/          # Capacitor Android project
├── assets/           # 2D anatomy PNGs (anatomy/) and 3D GLB models (models/)
├── dist/             # Production web bundle built by scripts/build.mjs
├── docs/             # Architecture, development, Git guides, roadmaps & reports
├── graphify-out/     # Generated Graphify code knowledge graph
├── NO NEED/          # Preserved archives, backups, scratch scripts & reference repos
├── scripts/          # build.mjs and server.mjs
├── src/              # Production ES modules, style.css, and vendored Three.js
├── tests/            # 31 Node test files, Node shims, and browser_runner.html
├── index.html        # Application shell & importmap
├── manifest.webmanifest
├── package.json
└── sw.js             # Service Worker precache & offline handler
```
