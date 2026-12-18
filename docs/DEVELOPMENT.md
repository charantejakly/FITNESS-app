# LEAN MODE — Development & Testing Guide

## 1. Local Development
- Start the static dev server:
  ```powershell
  npm start
  ```
  Serves `C:\APP` on `http://localhost:5173` with `Cache-Control: no-cache, no-store` headers.

## 2. Automated Testing
- **Node Test Suite:**
  ```powershell
  npm test
  ```
  Runs `node --test tests/*.test.js` covering store/schema/resilience, IndexedDB lifecycle, CSV import, food estimation, 3D/2D anatomy, training analytics, accessibility, Service Worker, and UI logic.
- **Browser Test Runner:**
  Start `npm start` and open `http://localhost:5173/tests/browser_runner.html` in Chrome/Edge.

## 3. Production Build & Preview
```powershell
npm run build
npm run preview
```
- `scripts/build.mjs` cleans and rebuilds `dist/` with `index.html`, `manifest.webmanifest`, `icon.svg`, `sw.js`, `src/`, and `assets/`.
- When adding a new `src/*.js` module or runtime asset, add its path to `ASSETS` in `sw.js` and bump the `CACHE` version string.

## 4. Android Debug APK Workflow
```powershell
npm run build
npx cap sync android
cd android
.\gradlew.bat assembleDebug --no-daemon
```
- Output: `android/app/build/outputs/apk/debug/app-debug.apk`.
- Install without clearing existing app data:
  ```powershell
  adb install -r android\app\build\outputs\apk\debug\app-debug.apk
  ```
- Release signing is not configured in `android/app/build.gradle`; keep any future `.keystore`/`.jks` files outside version control.

## 5. Safe Development Practices
- Keep all `commitDataUpdate()` persistence-first guarantees intact.
- Escape all user-controlled text with `esc()` when rendering HTML/SVG.
- Update the Graphify knowledge graph after code changes: `graphify update .`.
