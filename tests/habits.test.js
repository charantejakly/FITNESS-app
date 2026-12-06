import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateWaterTarget,
  updateWaterIntake,
  evaluateWaterProgress,
  formatWaterAnnouncement,
  shouldAnnounceWaterUpdate
} from "../src/habits.js";

test("Habits: calculateWaterTarget computes 35ml/kg clamped within safe bounds", () => {
  assert.equal(calculateWaterTarget(70), 2450); // 70 * 35 = 2450
  assert.equal(calculateWaterTarget(30), 1500); // Clamped minimum
  assert.equal(calculateWaterTarget(150), 4500); // Clamped maximum
  assert.equal(calculateWaterTarget(null), 2450); // Default fallback (70kg)
  assert.equal(calculateWaterTarget(undefined), 2450); // Default fallback (70kg)
});

test("Habits: updateWaterIntake handles increments, decrements, and non-negative clamping", () => {
  let logs = {};
  logs = updateWaterIntake(logs, "2026-11-12", 250);
  assert.equal(logs["2026-11-12"], 250);

  logs = updateWaterIntake(logs, "2026-11-12", 500);
  assert.equal(logs["2026-11-12"], 750);

  logs = updateWaterIntake(logs, "2026-11-12", -250);
  assert.equal(logs["2026-11-12"], 500);

  // Clamping at zero
  logs = updateWaterIntake(logs, "2026-11-12", -1000);
  assert.equal(logs["2026-11-12"], 0);
});

test("Habits: updateWaterIntake deterministically accumulates rapid sequential multi-taps", () => {
  let logs = {};
  const date = "2026-11-13";
  // Simulate 4 rapid user taps of +250ml
  for (let i = 0; i < 4; i++) {
    logs = updateWaterIntake(logs, date, 250);
  }
  assert.equal(logs[date], 1000);

  // Rapidly add +500ml twice
  logs = updateWaterIntake(logs, date, 500);
  logs = updateWaterIntake(logs, date, 500);
  assert.equal(logs[date], 2000);

  // Rapidly subtract -250ml
  logs = updateWaterIntake(logs, date, -250);
  assert.equal(logs[date], 1750);
});

test("Habits: evaluateWaterProgress calculates percent and remaining accurately", () => {
  const logs = { "2026-11-12": 1500 };
  const progress = evaluateWaterProgress(logs, "2026-11-12", 2000);
  assert.equal(progress.currentMl, 1500);
  assert.equal(progress.targetMl, 2000);
  assert.equal(progress.percent, 75);
  assert.equal(progress.remainingMl, 500);
});

test("Habits: evaluateWaterProgress safely caps percent at 100% when goal is exceeded", () => {
  const logs = { "2026-11-13": 3200 };
  const progress = evaluateWaterProgress(logs, "2026-11-13", 2500);
  assert.equal(progress.currentMl, 3200);
  assert.equal(progress.targetMl, 2500);
  assert.equal(progress.percent, 100); // capped at 100%
  assert.equal(progress.remainingMl, 0); // 0 remaining
});

test("Habits: evaluateWaterProgress handles empty, missing, or zero intake safely", () => {
  const progressEmpty = evaluateWaterProgress({}, "2026-11-13", 2500);
  assert.equal(progressEmpty.currentMl, 0);
  assert.equal(progressEmpty.targetMl, 2500);
  assert.equal(progressEmpty.percent, 0);
  assert.equal(progressEmpty.remainingMl, 2500);

  const progressNull = evaluateWaterProgress(null, "2026-11-13", 2000);
  assert.equal(progressNull.currentMl, 0);
  assert.equal(progressNull.percent, 0);
  assert.equal(progressNull.remainingMl, 2000);
});

test("Habits: formatWaterAnnouncement formats polite screen reader text accurately", () => {
  const ann1 = formatWaterAnnouncement(750, 2800);
  assert.equal(ann1, "Water intake: 750 of 2,800 milliliters.");

  const ann2 = formatWaterAnnouncement(0, 2500);
  assert.equal(ann2, "Water intake: 0 of 2,500 milliliters.");

  const ann3 = formatWaterAnnouncement(3000, 2500);
  assert.equal(ann3, "Water intake: 3,000 of 2,500 milliliters.");

  const ann4 = formatWaterAnnouncement(null, undefined);
  assert.equal(ann4, "Water intake: 0 of 0 milliliters.");
});

test("Habits: shouldAnnounceWaterUpdate suppresses announcement on no-op subtraction at 0ml clamping", () => {
  // Scenario: Water intake is already 0 ml, user taps -250ml
  let logs = { "2026-11-13": 0 };
  const prevMl = Number(logs["2026-11-13"]) || 0;
  logs = updateWaterIntake(logs, "2026-11-13", -250);
  const nextMl = Number(logs["2026-11-13"]) || 0;

  // Stored value clamped at 0ml
  assert.equal(nextMl, 0);
  assert.equal(prevMl, nextMl);

  // Must NOT announce when actual stored value has not changed
  const shouldAnnounce = shouldAnnounceWaterUpdate(prevMl, nextMl, -250);
  assert.equal(shouldAnnounce, false, "Live region must NOT announce on clamped 0ml no-op subtraction");

  // Counter-scenario: Subtraction when intake is positive (500ml -> 250ml) MUST announce
  const prevPositive = 500;
  const updatedPositiveLogs = updateWaterIntake({ "2026-11-13": prevPositive }, "2026-11-13", -250);
  const nextPositive = Number(updatedPositiveLogs["2026-11-13"]) || 0;
  assert.equal(nextPositive, 250);
  assert.equal(shouldAnnounceWaterUpdate(prevPositive, nextPositive, -250), true, "Genuine subtraction MUST announce");

  // Addition from 0ml (0ml -> 250ml) MUST announce
  assert.equal(shouldAnnounceWaterUpdate(0, 250, 250), true, "Intake addition MUST announce");

  // Passive render / zero delta MUST NOT announce
  assert.equal(shouldAnnounceWaterUpdate(0, 0, 0), false, "Passive render MUST NOT announce");
});