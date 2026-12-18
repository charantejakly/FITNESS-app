import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("A11Y-1: keyboard activation handles Enter and Space on .empty[role='button'] without double-firing", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /role="button" tabindex="0"/);
  assert.match(mainSrc, /<button type="button" class="button ghost"/);
  assert.match(mainSrc, /event\.target\?\.closest\?\.\('\.empty\[role="button"\]\[data-action\]'\)/);
  assert.match(mainSrc, /if \(emptyBtn && event\.target === emptyBtn\)/);
  assert.match(mainSrc, /event\.preventDefault\(\);\s*emptyBtn\.click\(\);/);

  // Simulate Enter/Space on container vs nested button
  let containerClicks = 0;
  const emptyContainer = {
    closest: (sel) => (sel === '.empty[role="button"][data-action]' ? emptyContainer : null),
    click: () => { containerClicks++; }
  };
  const nestedButton = {
    closest: (sel) => (sel === '.empty[role="button"][data-action]' ? emptyContainer : null)
  };
  const handleKey = (event) => {
    if (event.key === "Enter" || event.key === " " || event.key === "Spacebar") {
      const emptyBtn = event.target?.closest?.('.empty[role="button"][data-action]');
      if (emptyBtn && event.target === emptyBtn) {
        event.preventDefault();
        emptyBtn.click();
      }
    }
  };

  let prevented = false;
  handleKey({ key: " ", target: emptyContainer, preventDefault: () => { prevented = true; } });
  assert.equal(prevented, true);
  assert.equal(containerClicks, 1);

  handleKey({ key: "Enter", target: emptyContainer, preventDefault: () => {} });
  assert.equal(containerClicks, 2);

  // Nested native button should NOT be activated by custom key handler (prevents double firing)
  let nestedPrevented = false;
  handleKey({ key: "Enter", target: nestedButton, preventDefault: () => { nestedPrevented = true; } });
  assert.equal(nestedPrevented, false);
  assert.equal(containerClicks, 2);
});

test("A11Y-2: modal focus management traps Tab/Shift+Tab, preserves Escape, and restores focus safely", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /function getModalFocusableElements\(modalEl\)/);
  assert.match(mainSrc, /if \(backdrop && event\.key === "Tab"\)/);
  assert.match(mainSrc, /if \(event\.shiftKey\)/);
  assert.match(mainSrc, /export function closeModal\(\{ restoreFocus = true \} = \{\}\)/);
  assert.match(mainSrc, /closeModal\(\{ restoreFocus: false \}\)/);
  assert.match(mainSrc, /if \(document\.contains\(target\) && typeof target\.focus === "function"\)/);
});

test("A11Y-3: CSS includes visible :focus-visible styling and 44px minimum touch targets", () => {
  const cssSrc = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(cssSrc, /button:focus-visible/);
  assert.match(cssSrc, /\[role="button"\]:focus-visible/);
  assert.match(cssSrc, /outline: 2px solid var\(--lime\);/);
  assert.match(cssSrc, /\.modal-close\s*\{[^}]*min-width:\s*44px;[^}]*min-height:\s*44px;/s);
  assert.match(cssSrc, /\.text-button\s*\{[^}]*min-height:\s*44px;/s);
});

test("DC-1: removed unused imports and dead state variables from src/main.js", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.equal(mainSrc.includes("editMeasurementId"), false);
  assert.equal(mainSrc.includes("editWorkoutId"), false);
  assert.equal(/\bweeklySummary\b/.test(mainSrc), false);
  assert.equal(/\bdeleteAttachmentIfUnreferenced\b/.test(mainSrc), false);
  assert.equal(/\bbestSet1RM\b/.test(mainSrc), false);
});
