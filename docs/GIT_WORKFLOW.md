# LEAN MODE — Git Workflow & Repository Hygiene

## 1. Branch & Remote Conventions
- Check current branch and remotes before staging:
  ```powershell
  git branch --show-current
  git remote -v
  git status --short
  ```
- Primary remote: `origin` (`https://github.com/charantejakly/fitness-planning-app.git`).

## 2. Safe Staging (Never `git add .` Blindly)
Always stage explicit file groups and inspect `git diff --check` before committing:
```powershell
git diff --check
git status --short
git add src/ tests/ docs/ index.html sw.js README.md .gitignore
```

### What Should Be Committed
- `src/`, `tests/`, `scripts/`, `assets/anatomy/`, `assets/models/`
- `docs/`, `README.md`, `.gitignore`
- `index.html`, `sw.js`, `manifest.webmanifest`, `icon.svg`, `capacitor.config.json`, `package.json`, `package-lock.json`
- Tracked Android configuration (`android/app/src/main/AndroidManifest.xml`, `android/app/build.gradle`, `android/variables.gradle`)

### What Should Stay Ignored / Local-Only
- `node_modules/`, `NO NEED/`, `.dedup-backup/`, `.idea/`
- `android/.gradle/`, `android/app/build/`, `android/capacitor-cordova-android-plugins/build/`
- `*.apk`, `*.aab`, `*.keystore`, `*.jks`, `.env`, `.env.*`
- `dist/` and `graphify-out/` are listed in `.gitignore` (note: previously tracked files in `dist/`, `android/app/src/main/assets/public/`, and `graphify-out/` on older commits will still show in `git status` until explicitly untracked or committed as synced build snapshots).

## 3. Commit & Push Workflow
```powershell
git commit -m "Describe the change clearly"
git push -u origin <branch-name>
```
Never force-push (`--force`) or commit signing secrets/keystores.
