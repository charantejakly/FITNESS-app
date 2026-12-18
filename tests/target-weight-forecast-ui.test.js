import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { forecastWeightGoal } from "../src/weight-trend.js";

test("TW-2: forecastWeightGoal returns no_goal without inventing target or forecastDate when target is empty", () => {
  const measurements = [
    { date: "2026-11-01", weight: 80.0 },
    { date: "2026-11-08", weight: 79.4 }
  ];
  const res = forecastWeightGoal(measurements, "");
  assert.equal(res.status, "no_goal");
  assert.equal(res.forecastDate, null);
  assert.equal(res.daysRemaining, null);
});

test("TW-2: forecastWeightGoal preserves valid target projection and handles insufficient history", () => {
  const measurements = [
    { date: "2026-11-01", weight: 80.0 },
    { date: "2026-11-08", weight: 79.0 }
  ];
  const onTrack = forecastWeightGoal(measurements, "75");
  assert.equal(onTrack.status, "on_track");
  assert.ok(onTrack.forecastDate);
  assert.ok(onTrack.daysRemaining > 0);

  const single = forecastWeightGoal([{ date: "2026-11-01", weight: 80.0 }], "75");
  assert.equal(single.status, "insufficient_data");

  const empty = forecastWeightGoal([], "75");
  assert.equal(empty.status, "no_data");
});

test("TW-2: Progress forecaster UI renders no-target summary, data-nav='profile' shortcut, and escapes target", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /if \(!trend \|\| trend\.length === 0\) \{\s*if \(hasTarget\) return "";/);
  assert.match(mainSrc, /Weight history is not available yet\. Set a target weight in Profile to see goal projections\./);
  assert.match(mainSrc, /Latest observed weight: \$\{latest\.rawWeight\} kg/);
  assert.match(mainSrc, /Trend: \$\{latest\.trendWeight\} kg \(from \$\{trend\[0\]\.trendWeight\} kg\)/);
  assert.match(mainSrc, /if \(!hasTarget \|\| forecast\.status === "no_goal"\)/);
  assert.match(mainSrc, /GOAL FORECASTER \(NO TARGET SET\)/);
  assert.match(mainSrc, /data-nav="profile">Set target in Profile<\/button>/);
  assert.match(mainSrc, /GOAL FORECASTER \(\$\{esc\(data\.profile\.weightTarget\)\} kg Target\)/);
});

test("TW-2: zero, one, and multiple weight-history records never fabricate targets or forecast dates", () => {
  const zero = forecastWeightGoal([], "");
  assert.equal(zero.status, "no_data");
  assert.equal(zero.forecastDate, null);

  const one = forecastWeightGoal([{ date: "2026-11-01", weight: 80.5 }], "");
  assert.equal(one.status, "insufficient_data");
  assert.equal(one.forecastDate, null);
  assert.equal(one.daysRemaining, null);

  const multi = forecastWeightGoal([
    { date: "2026-11-01", weight: 80.5 },
    { date: "2026-11-08", weight: 79.8 }
  ], "");
  assert.equal(multi.status, "no_goal");
  assert.equal(multi.forecastDate, null);
  assert.equal(multi.daysRemaining, null);
});
