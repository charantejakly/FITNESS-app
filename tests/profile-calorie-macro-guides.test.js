import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  assessCalorieTargetRecommendation,
  calculateBmr,
  calculateTdee,
  targetCalories
} from "../src/store.js";

test("Calorie Recommendation: BMI boundaries, BMR/TDEE reuse, and activity changes", () => {
  const base = { sex: "male", age: "25", height: "175", activity: "1.55" };

  // Underweight (< 18.5): 50 / 1.75^2 = 16.3
  const uw = assessCalorieTargetRecommendation({ ...base, weight: "50" });
  assert.equal(uw.status, "underweight");
  assert.equal(uw.bmi, 16.3);
  assert.equal(uw.suggestedTarget, null);
  assert.equal(uw.tdee, calculateTdee({ ...base, weight: "50" }));
  assert.match(uw.explanation, /deficit is not recommended/i);

  // Healthy (18.5–24.9): 70 / 1.75^2 = 22.9
  const healthy = assessCalorieTargetRecommendation({ ...base, weight: "70" });
  assert.equal(healthy.status, "healthy");
  assert.equal(healthy.bmi, 22.9);
  assert.equal(healthy.bmr, calculateBmr({ ...base, weight: "70" }));
  assert.equal(healthy.tdee, calculateTdee({ ...base, weight: "70" }));
  assert.equal(healthy.suggestedTarget, healthy.tdee);

  // Activity multiplier change updates TDEE and suggestedTarget
  const healthySed = assessCalorieTargetRecommendation({ ...base, weight: "70", activity: "1.2" });
  assert.ok(healthySed.tdee < healthy.tdee);
  assert.equal(healthySed.suggestedTarget, healthySed.tdee);

  // Overweight (25–29.9): 82 / 1.75^2 = 26.8
  const ow = assessCalorieTargetRecommendation({ ...base, weight: "82" });
  assert.equal(ow.status, "overweight");
  assert.equal(ow.bmi, 26.8);
  assert.equal(ow.suggestedTarget, Math.max(1500, ow.tdee - 300));
  assert.match(ow.explanation, /cannot distinguish muscle/i);

  // Obesity (>= 30): 100 / 1.75^2 = 32.7
  const ob = assessCalorieTargetRecommendation({ ...base, weight: "100" });
  assert.equal(ob.status, "obesity");
  assert.equal(ob.bmi, 32.7);
  assert.equal(ob.suggestedTarget, null);
  assert.match(ob.explanation, /healthcare professional/i);
});

test("Calorie Recommendation: handles missing/invalid info and under-20 safely", () => {
  const missing = assessCalorieTargetRecommendation({ sex: "male", age: "", height: "175", weight: "70" });
  assert.equal(missing.status, "missing_info");
  assert.equal(missing.tdee, null);
  assert.equal(missing.suggestedTarget, null);
  assert.ok(missing.missingFields.includes("age"));

  const teen = assessCalorieTargetRecommendation({ sex: "female", age: "17", height: "165", weight: "60", activity: "1.375" });
  assert.equal(teen.status, "under_20");
  assert.equal(teen.bmi, null);
  assert.equal(teen.suggestedTarget, null);
  assert.ok(teen.tdee > 0);
});

test("Calorie Recommendation: UI preserves manual target, updates dynamically, and populates on button click only", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /id="btn-calorie-info"[^>]*aria-label="Explain daily calorie target recommendation"/);
  assert.match(mainSrc, /id="calorie-info-popover"[^>]*hidden/);
  assert.match(mainSrc, /id="btn-use-suggested-calories"/);
  assert.match(mainSrc, /if \(inputEl && suggested\) \{\s*inputEl\.value = suggested;\s*inputEl\.focus\(\);\s*\}/);
  assert.equal(targetCalories({ sex: "male", age: "25", height: "175", weight: "82", activity: "1.55", targetCalories: "2100" }), 2100);
});

test("Macro Target Guide: icon, Calculator.net URL, fibre clarification, and accessibility", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /id="btn-macro-info"[^>]*aria-label="How to calculate macro targets"/);
  assert.match(mainSrc, /id="macro-info-popover"[^>]*hidden/);
  assert.match(mainSrc, /How to calculate your macro targets/);
  assert.match(mainSrc, /href="https:\/\/www\.calculator\.net\/macro-calculator\.html"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
  assert.match(mainSrc, /Fibre is optional and is not separately calculated by this website/);
});

test("Goal & Calorie Consistency: preserves conflicting manual/target choices without contradictory calorie targets", () => {
  const base = { sex: "male", age: "25", height: "175", activity: "1.55" };

  // Overweight BMI (26.8) + manual Gain -> preserves choice, explains discrepancy, no deficit target
  const owGain = assessCalorieTargetRecommendation({ ...base, weight: "82", goalMode: "manual", goal: "gain" });
  assert.equal(owGain.status, "overweight_conflict");
  assert.equal(owGain.suggestedTarget, null);
  assert.match(owGain.explanation, /differs from the Overweight BMI/i);

  // Overweight BMI (26.8) + explicit target equal to current weight -> Maintain
  const owMaintain = assessCalorieTargetRecommendation({ ...base, weight: "82", weightTarget: "82" });
  assert.equal(owMaintain.status, "overweight_maintain");
  assert.equal(owMaintain.suggestedTarget, owMaintain.tdee);

  // Underweight BMI (16.3) + manual Cut -> preserves choice, advises professional guidance, no deficit
  const uwCut = assessCalorieTargetRecommendation({ ...base, weight: "50", goalMode: "manual", goal: "cut" });
  assert.equal(uwCut.status, "underweight_conflict");
  assert.equal(uwCut.suggestedTarget, null);
  assert.match(uwCut.explanation, /healthcare professional/i);

  // Healthy BMI (22.9) + explicit target below weight -> conservative deficit strictly < tdee
  const healthyCut = assessCalorieTargetRecommendation({ ...base, weight: "70", weightTarget: "65" });
  assert.equal(healthyCut.status, "healthy");
  assert.ok(healthyCut.suggestedTarget < healthyCut.tdee);
});

test("Calorie Safety: low-TDEE overweight profile never suggests a deficit >= maintenance", () => {
  // Sedentary 65yo female, 150cm, 60kg -> BMI 26.7 (overweight), BMR ~1114, TDEE ~1337; deficit 1337-300=1037 < 1200 -> clamped to 1200 (< 1337)
  const lowFemale = assessCalorieTargetRecommendation({ sex: "female", age: "65", height: "150", weight: "60", activity: "1.2" });
  assert.ok(lowFemale.suggestedTarget < lowFemale.tdee);
  assert.equal(lowFemale.suggestedTarget, 1200);

  // Very low TDEE <= 1200 floor: 80yo female, 140cm, 52kg -> BMI 26.5, BMR ~946, TDEE ~1135 <= 1200 -> suggestedTarget must be null
  const floorFemale = assessCalorieTargetRecommendation({ sex: "female", age: "80", height: "140", weight: "52", activity: "1.2" });
  assert.ok(floorFemale.tdee <= 1200);
  assert.equal(floorFemale.suggestedTarget, null);
});
