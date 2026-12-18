import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculateTdee, calculateBmr } from "../src/store.js";

test("TDEE Info Popover: icon button and popover markup use exact supported activity options", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /<label for="profile-activity"[^>]*>Activity used for TDEE<\/label>/);
  assert.match(mainSrc, /<button type="button" class="info-icon-btn" id="btn-tdee-info" aria-label="Explain activity levels" aria-expanded="false" aria-controls="tdee-info-popover">i<\/button>/);
  assert.match(mainSrc, /id="tdee-info-title"[^>]*>What is Activity Level\?<\/strong>/);
  assert.match(mainSrc, /Sedentary \(1\.2\):/);
  assert.match(mainSrc, /Light \(1\.375\):/);
  assert.match(mainSrc, /Moderate \(1\.55\):/);
  assert.match(mainSrc, /Very active \(1\.725\):/);
  assert.equal(mainSrc.includes("Extremely Active"), false);
});

test("TDEE Info Popover: toggle, close, outside-click, and Escape handlers are wired", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /if \(event\.target\.id === "btn-tdee-info"\)/);
  assert.match(mainSrc, /if \(event\.target\.id === "btn-tdee-info-close"\)/);
  assert.match(mainSrc, /if \(openTdeePopover && !openTdeePopover\.hidden && !openTdeePopover\.contains\(event\.target\) && event\.target\.id !== "btn-tdee-info"\)/);
  assert.match(mainSrc, /if \(tdeePopover && !tdeePopover\.hidden && \(event\.key === "Escape" \|\| event\.key === "Esc"\)\)/);
});

test("TDEE Info Popover: CSS ensures responsive containment and accessible touch area", () => {
  const cssSrc = readFileSync(new URL("../src/style.css", import.meta.url), "utf8");
  assert.match(cssSrc, /\.info-icon-btn\s*\{/);
  assert.match(cssSrc, /\.info-icon-btn::after\s*\{[^}]*inset:\s*-11px;/s);
  assert.match(cssSrc, /\.info-popover\s*\{[^}]*max-width:\s*100%;[^}]*box-sizing:\s*border-box;/s);
});

test("TDEE Info Popover: TDEE calculations and existing multipliers remain unchanged", () => {
  const baseProfile = { sex: "male", age: "25", height: "178", weight: "80" };
  const bmr = calculateBmr(baseProfile);
  assert.equal(calculateTdee({ ...baseProfile, activity: "1.2" }), Math.round(bmr * 1.2));
  assert.equal(calculateTdee({ ...baseProfile, activity: "1.375" }), Math.round(bmr * 1.375));
  assert.equal(calculateTdee({ ...baseProfile, activity: "1.55" }), Math.round(bmr * 1.55));
  assert.equal(calculateTdee({ ...baseProfile, activity: "1.725" }), Math.round(bmr * 1.725));
});
