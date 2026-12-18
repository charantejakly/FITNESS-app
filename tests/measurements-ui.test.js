import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { validateMeasurementInput, normalizeMeasurement } from "../src/store.js";

test("M-1: progressView renders Measurements section, Log Check-in button, and .metric-list", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /<p class="eyebrow">MEASUREMENTS<\/p>/);
  assert.match(mainSrc, /data-action="measurement">\+ Log Check-in<\/button>/);
  assert.match(mainSrc, /openModal\(action\.dataset\.action\)/);
  assert.match(mainSrc, /<div class="metric-list">/);
  assert.match(mainSrc, /No check-ins logged yet/);
});

test("M-1: measurement history sorts reverse-chronologically, omits missing fields, and escapes user text", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /sort\(\(a, b\) => String\(b\.date \|\| ""\)\.localeCompare\(String\(a\.date \|\| ""\)\)\)/);
  assert.match(mainSrc, /if \(m\.weight !== undefined && m\.weight !== null && m\.weight !== ""\)/);
  assert.match(mainSrc, /const waistVal = m\.waist !== undefined && m\.waist !== null && m\.waist !== "" \? m\.waist : m\.lowerWaist;/);
  assert.match(mainSrc, /if \(m\.upperAbdomen !== undefined && m\.upperAbdomen !== null && m\.upperAbdomen !== ""\)/);
  assert.match(mainSrc, /\$\{esc\(m\.note\)\}/);
  assert.match(mainSrc, /data-edit-measurement="\$\{esc\(m\.id\)\}"/);
  assert.match(mainSrc, /data-delete-measurement="\$\{esc\(m\.id\)\}"/);
});

test("M-2: validateMeasurementInput rejects empty and whitespace-only submissions", () => {
  const empty = validateMeasurementInput({ date: "2026-11-10", weight: "", waist: "", upperAbdomen: "" });
  assert.equal(empty.valid, false);
  assert.ok(empty.errors.form);

  const noteOnly = validateMeasurementInput({ date: "2026-11-10", weight: "  ", waist: "", upperAbdomen: "", note: "   " });
  assert.equal(noteOnly.valid, false);
  assert.ok(noteOnly.errors.form);
});

test("M-2: validateMeasurementInput accepts valid decimals and omits empty optional fields", () => {
  const res = validateMeasurementInput({ date: "2024-02-29", weight: "74.36", waist: "", upperAbdomen: "81.2" });
  assert.equal(res.valid, true);
  assert.equal(res.sanitized.date, "2024-02-29");
  assert.equal(res.sanitized.weight, 74.4);
  assert.equal(res.sanitized.upperAbdomen, 81.2);
  assert.equal("waist" in res.sanitized, false);

  const normalized = normalizeMeasurement({ id: "m1", ...res.sanitized });
  assert.equal(normalized.id, "m1");
  assert.equal(normalized.waist, undefined);

  // Non-negative waist = 0 is allowed
  const zeroWaist = validateMeasurementInput({ date: "2026-11-10", weight: "", waist: "0", upperAbdomen: "" });
  assert.equal(zeroWaist.valid, true);
  assert.equal(zeroWaist.sanitized.waist, 0);
});

test("M-2: validateMeasurementInput rejects invalid, negative, zero weight, non-finite, out-of-range, and bad dates", () => {
  const badWeightZero = validateMeasurementInput({ date: "2026-11-10", weight: "0" });
  assert.equal(badWeightZero.valid, false);
  assert.ok(badWeightZero.errors.weight);

  const badWeightInf = validateMeasurementInput({ date: "2026-11-10", weight: "Infinity" });
  assert.equal(badWeightInf.valid, false);
  assert.ok(badWeightInf.errors.weight);

  const badWaistNeg = validateMeasurementInput({ date: "2026-11-10", waist: "-1" });
  assert.equal(badWaistNeg.valid, false);
  assert.ok(badWaistNeg.errors.waist);

  const badAbdomenRange = validateMeasurementInput({ date: "2026-11-10", upperAbdomen: "251" });
  assert.equal(badAbdomenRange.valid, false);
  assert.ok(badAbdomenRange.errors.upperAbdomen);

  const badDate = validateMeasurementInput({ date: "2026-02-30", weight: "75" });
  assert.equal(badDate.valid, false);
  assert.ok(badDate.errors.date);
});

test("M-2: measurement modal escapes date and renders accessible error containers", () => {
  const mainSrc = readFileSync(new URL("../src/main.js", import.meta.url), "utf8");
  assert.match(mainSrc, /value="\$\{esc\(existing\?\.date \|\| activeDate\)\}"/);
  assert.match(mainSrc, /id="err-measure-form"/);
  assert.match(mainSrc, /aria-describedby="err-measure-weight"/);
  assert.match(mainSrc, /validateMeasurementInput\(values\)/);
});
