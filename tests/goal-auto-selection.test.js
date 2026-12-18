import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  DEFAULT_PROFILE,
  recommendGoalFromProfile,
  resolveProfileGoal,
  calculateBmr,
  calculateTdee,
  targetCalories,
  migrateData
} from "../src/store.js";

test("Auto Goal: Priority A uses explicit target weight with 0.5 kg tolerance", () => {
  const lose = recommendGoalFromProfile({ weight: "80", weightTarget: "74", age: "25", height: "178" });
  assert.equal(lose.goal, "cut");
  assert.equal(lose.source, "target_weight");

  const gain = recommendGoalFromProfile({ weight: "60", weightTarget: "66", age: "25", height: "178" });
  assert.equal(gain.goal, "gain");
  assert.equal(gain.source, "target_weight");

  const maintainTol = recommendGoalFromProfile({ weight: "70", weightTarget: "70.4", age: "25", height: "178" });
  assert.equal(maintainTol.goal, "maintain");
  assert.equal(maintainTol.source, "target_weight");
});

test("Auto Goal: Priority B applies adult BMI screening boundaries (>= 20) with screening disclaimer", () => {
  // Underweight: 50 kg / 1.75m^2 = 16.3
  const uw = recommendGoalFromProfile({ weight: "50", height: "175", age: "24", weightTarget: "" });
  assert.equal(uw.goal, "gain");
  assert.equal(uw.source, "bmi");
  assert.match(uw.reason, /screening measure/i);

  // Normal: 70 kg / 1.75m^2 = 22.9
  const norm = recommendGoalFromProfile({ weight: "70", height: "175", age: "24", weightTarget: "" });
  assert.equal(norm.goal, "maintain");
  assert.equal(norm.source, "bmi");

  // Overweight: 82 kg / 1.75m^2 = 26.8
  const ow = recommendGoalFromProfile({ weight: "82", height: "175", age: "24", weightTarget: "" });
  assert.equal(ow.goal, "cut");
  assert.equal(ow.tentative, true);
  assert.equal(ow.professionalGuidance, undefined);

  // Obese: 100 kg / 1.75m^2 = 32.7
  const ob = recommendGoalFromProfile({ weight: "100", height: "175", age: "24", weightTarget: "" });
  assert.equal(ob.goal, "cut");
  assert.equal(ob.tentative, true);
  assert.equal(ob.professionalGuidance, true);
  assert.match(ob.reason, /healthcare professional/i);
});

test("Auto Goal: Priority C handles under-20 and insufficient profile data safely", () => {
  const teen = recommendGoalFromProfile({ weight: "95", height: "170", age: "18", weightTarget: "" });
  assert.equal(teen.goal, "maintain");
  assert.equal(teen.source, "under_20");

  // Explicit target weight still works for under-20
  const teenTarget = recommendGoalFromProfile({ weight: "95", height: "170", age: "18", weightTarget: "85" });
  assert.equal(teenTarget.goal, "cut");
  assert.equal(teenTarget.source, "target_weight");

  const missing = recommendGoalFromProfile({ weight: "", height: "175", age: "25", weightTarget: "" });
  assert.equal(missing.goal, "maintain");
  assert.equal(missing.source, "insufficient_data");
});

test("Auto Goal: manual override persists across profile changes and can return to automatic mode", () => {
  const manualProfile = { weight: "80", height: "175", age: "25", weightTarget: "70", goal: "gain", goalMode: "manual" };
  const resManual = resolveProfileGoal(manualProfile);
  assert.equal(resManual.isManual, true);
  assert.equal(resManual.goal, "gain");

  // Changing weight/target does not overwrite manual override
  const updatedManual = resolveProfileGoal({ ...manualProfile, weight: "85" });
  assert.equal(updatedManual.isManual, true);
  assert.equal(updatedManual.goal, "gain");

  // Returning to automatic mode uses dynamic recommendation
  const autoAgain = resolveProfileGoal({ ...manualProfile, goalMode: "auto" });
  assert.equal(autoAgain.isManual, false);
  assert.equal(autoAgain.goal, "cut");
});

test("Auto Goal: preserves BMR/TDEE/targetCalories, legacy compatibility, and Profile UI structure", () => {
  assert.equal(DEFAULT_PROFILE.goalMode, "auto");
  const legacy = migrateData({ schemaVersion: 2, profile: { name: "Sam", sex: "male", age: "25", height: "178", weight: "80", activity: "1.55" }, entries: [], workouts: [], measurements: [] });
  assert.equal(legacy.profile.goalMode, "auto");

  const bmr = calculateBmr(legacy.profile);
  const tdee = calculateTdee(legacy.profile);
  assert.equal(targetCalories({ ...legacy.profile, goal: "cut" }), tdee);
  assert.equal(targetCalories({ ...legacy.profile, goal: "gain" }), tdee);
  assert.ok(bmr > 0 && tdee > bmr);

  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /id="goal-override-panel"[^>]*hidden/);
  assert.match(mainSrc, /id="btn-toggle-goal-override"[^>]*>Change goal<\/button>/);
  assert.match(mainSrc, /id="btn-use-auto-goal">Use automatic recommendation<\/button>/);
});
