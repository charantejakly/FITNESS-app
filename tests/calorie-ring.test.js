import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateRingMetrics,
  easeOutCubic,
  animateCalorieRing,
  cancelCalorieAnimation,
  prefersReducedMotion
} from "../src/calorie-ring.js";

/**
 * Test isolation helper: mocks prefers-reduced-motion query safely
 * and guarantees 100% restoration in finally block across Node.js & browser environments.
 */
function withMockReducedMotion(matches, testFn) {
  const hadWindow = "window" in globalThis;
  const prevMatchMedia = hadWindow ? globalThis.window.matchMedia : undefined;

  if (!hadWindow) {
    globalThis.window = {};
  }
  globalThis.window.matchMedia = (query) => ({
    matches: typeof matches === "function" ? matches(query) : !!matches,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  });

  try {
    testFn();
  } finally {
    if (!hadWindow) {
      delete globalThis.window;
    } else {
      if (prevMatchMedia !== undefined) {
        globalThis.window.matchMedia = prevMatchMedia;
      } else {
        delete globalThis.window.matchMedia;
      }
    }
  }
}

test("Calorie Ring: calculateRingMetrics handles standard target with remaining calories", () => {
  const metrics = calculateRingMetrics({ totalsCalories: 500, targetCalories: 2000 });
  assert.equal(metrics.hasTarget, true);
  assert.equal(metrics.targetPercent, 25);
  assert.equal(metrics.remaining, 1500);
  assert.equal(metrics.isOver, false);
  assert.equal(metrics.displayNumber, 1500);
  assert.equal(metrics.displayLabel, "kcal remaining");
});

test("Calorie Ring: calculateRingMetrics handles exact target hit", () => {
  const metrics = calculateRingMetrics({ totalsCalories: 2000, targetCalories: 2000 });
  assert.equal(metrics.hasTarget, true);
  assert.equal(metrics.targetPercent, 100);
  assert.equal(metrics.remaining, 0);
  assert.equal(metrics.isOver, false);
  assert.equal(metrics.displayNumber, 0);
  assert.equal(metrics.displayLabel, "kcal remaining");
});

test("Calorie Ring: calculateRingMetrics handles exceeded target (calories over)", () => {
  const metrics = calculateRingMetrics({ totalsCalories: 2350, targetCalories: 2000 });
  assert.equal(metrics.hasTarget, true);
  assert.equal(metrics.targetPercent, 100); // capped at 100% fill
  assert.equal(metrics.remaining, -350);
  assert.equal(metrics.isOver, true);
  assert.equal(metrics.displayNumber, 350);
  assert.equal(metrics.displayLabel, "kcal over");
});

test("Calorie Ring: calculateRingMetrics handles missing target (null/undefined)", () => {
  const metricsNull = calculateRingMetrics({ totalsCalories: 750, targetCalories: null });
  assert.equal(metricsNull.hasTarget, false);
  assert.equal(metricsNull.targetPercent, 0);
  assert.equal(metricsNull.remaining, null);
  assert.equal(metricsNull.isOver, false);
  assert.equal(metricsNull.displayNumber, 750);
  assert.equal(metricsNull.displayLabel, "kcal logged");

  const metricsUndef = calculateRingMetrics({ totalsCalories: 600 });
  assert.equal(metricsUndef.hasTarget, false);
  assert.equal(metricsUndef.targetPercent, 0);
  assert.equal(metricsUndef.displayNumber, 600);
  assert.equal(metricsUndef.displayLabel, "kcal logged");
});

test("Calorie Ring: calculateRingMetrics handles zero target", () => {
  const metrics = calculateRingMetrics({ totalsCalories: 400, targetCalories: 0 });
  assert.equal(metrics.hasTarget, false);
  assert.equal(metrics.targetPercent, 0);
  assert.equal(metrics.remaining, null);
  assert.equal(metrics.isOver, false);
  assert.equal(metrics.displayNumber, 400);
  assert.equal(metrics.displayLabel, "kcal logged");
});

test("Calorie Ring: calculateRingMetrics handles zero consumed with valid target", () => {
  const metrics = calculateRingMetrics({ totalsCalories: 0, targetCalories: 1800 });
  assert.equal(metrics.hasTarget, true);
  assert.equal(metrics.targetPercent, 0);
  assert.equal(metrics.remaining, 1800);
  assert.equal(metrics.isOver, false);
  assert.equal(metrics.displayNumber, 1800);
  assert.equal(metrics.displayLabel, "kcal remaining");
});

test("Calorie Ring: calculateRingMetrics safely handles negative consumed values", () => {
  const metrics = calculateRingMetrics({ totalsCalories: -100, targetCalories: 2000 });
  assert.equal(metrics.hasTarget, true);
  assert.equal(metrics.targetPercent, 0);
  assert.equal(metrics.remaining, 2000);
  assert.equal(metrics.displayNumber, 2000);
});

test("Calorie Ring: easeOutCubic follows smooth deceleration curve", () => {
  assert.equal(easeOutCubic(0), 0);
  assert.equal(easeOutCubic(1), 1);
  assert.ok(easeOutCubic(0.5) > 0.5, "Ease-out should lead linear progress early");
  assert.equal(easeOutCubic(0.5), 0.875); // 1 - (0.5)^3 = 0.875

  // Strictly monotonic
  let prev = -1;
  for (let t = 0; t <= 1; t += 0.1) {
    const val = easeOutCubic(t);
    assert.ok(val >= prev);
    prev = val;
  }
});

test("Calorie Ring: prefersReducedMotion evaluates without throwing", () => {
  const result = prefersReducedMotion();
  assert.equal(typeof result, "boolean");
});

test("Calorie Ring: animateCalorieRing animates smoothly and completes at target values", () => {
  withMockReducedMotion(false, () => {
    const properties = {};
    const strongEl = { textContent: "0" };
    const mockEl = {
      style: {
        setProperty: (prop, val) => {
          properties[prop] = val;
        }
      },
      querySelector: (sel) => (sel === "strong" ? strongEl : null)
    };

    // Mock requestAnimationFrame
    let queuedCallbacks = [];
    let nextId = 1;
    const originalRAF = globalThis.requestAnimationFrame;
    const originalCAF = globalThis.cancelAnimationFrame;

    globalThis.requestAnimationFrame = (cb) => {
      const id = nextId++;
      queuedCallbacks.push({ id, cb });
      return id;
    };
    globalThis.cancelAnimationFrame = (id) => {
      queuedCallbacks = queuedCallbacks.filter((item) => item.id !== id);
    };

    try {
      let completed = false;
      let finalPayload = null;

      animateCalorieRing(mockEl, {
        startPercent: 0,
        targetPercent: 50,
        startValue: 0,
        targetValue: 1000,
        duration: 200,
        formatNumber: (n) => String(n),
        onComplete: (payload) => {
          completed = true;
          finalPayload = payload;
        }
      });

      // Check initial state
      assert.equal(properties["--progress"], "0.0%");
      assert.equal(strongEl.textContent, "0");

      // Execute first frame at t=0
      const frame1 = queuedCallbacks.shift();
      assert.ok(frame1);
      frame1.cb(100); // timestamp = 100ms (t0)

      // Execute midpoint frame at t=100ms (progress = 0.5)
      const frame2 = queuedCallbacks.shift();
      assert.ok(frame2);
      frame2.cb(200); // elapsed = 100ms / 200ms = 0.5; eased = 0.875
      // targetPercent = 50 * 0.875 = 43.75 -> 43.8%
      assert.equal(properties["--progress"], "43.8%");
      // targetValue = 1000 * 0.875 = 875
      assert.equal(strongEl.textContent, "875");

      // Execute final frame at t=200ms (progress = 1.0)
      const frame3 = queuedCallbacks.shift();
      assert.ok(frame3);
      frame3.cb(300); // elapsed = 200ms >= duration

      assert.equal(completed, true);
      assert.equal(properties["--progress"], "50.0%");
      assert.equal(strongEl.textContent, "1000");
      assert.deepEqual(finalPayload, { percent: 50, value: 1000 });
    } finally {
      globalThis.requestAnimationFrame = originalRAF;
      globalThis.cancelAnimationFrame = originalCAF;
    }
  });
});

test("Calorie Ring: animation cancellation prevents frame leaks on rapid re-renders", () => {
  withMockReducedMotion(false, () => {
    const properties = {};
    const mockEl = {
      style: {
        setProperty: (prop, val) => {
          properties[prop] = val;
        }
      },
      querySelector: () => ({ textContent: "" })
    };

    let canceledIds = [];
    const originalRAF = globalThis.requestAnimationFrame;
    const originalCAF = globalThis.cancelAnimationFrame;

    globalThis.requestAnimationFrame = () => 42;
    globalThis.cancelAnimationFrame = (id) => {
      canceledIds.push(id);
    };

    try {
      // Start first animation
      animateCalorieRing(mockEl, { targetPercent: 30, targetValue: 500, duration: 500 });
      // Immediately start second animation (simulating rapid date change)
      animateCalorieRing(mockEl, { targetPercent: 60, targetValue: 1200, duration: 500 });

      assert.ok(canceledIds.includes(42), "Previous animation frame must be canceled");

      // Explicit manual cancel
      cancelCalorieAnimation();
      assert.ok(canceledIds.length >= 2);
    } finally {
      globalThis.requestAnimationFrame = originalRAF;
      globalThis.cancelAnimationFrame = originalCAF;
    }
  });
});

test("Calorie Ring: logging food on same date interpolates from previous percentage", () => {
  withMockReducedMotion(false, () => {
    // Scenario: User already has 500 kcal logged (25% of 2000 target).
    // User logs 300 kcal more -> new consumed = 800 kcal (40% of 2000 target).
    const initialMetrics = calculateRingMetrics({ totalsCalories: 500, targetCalories: 2000 });
    const updatedMetrics = calculateRingMetrics({ totalsCalories: 800, targetCalories: 2000 });

    assert.equal(initialMetrics.targetPercent, 25);
    assert.equal(initialMetrics.displayNumber, 1500); // 1500 remaining

    assert.equal(updatedMetrics.targetPercent, 40);
    assert.equal(updatedMetrics.displayNumber, 1200); // 1200 remaining

    const properties = {};
    const strongEl = { textContent: "1500" };
    const mockEl = {
      style: { setProperty: (p, v) => { properties[p] = v; } },
      querySelector: () => strongEl
    };

    const originalRAF = globalThis.requestAnimationFrame;
    const originalCAF = globalThis.cancelAnimationFrame;
    let queuedCallbacks = [];

    globalThis.requestAnimationFrame = (cb) => {
      queuedCallbacks.push(cb);
      return 1;
    };
    globalThis.cancelAnimationFrame = () => {};

    try {
      animateCalorieRing(mockEl, {
        startPercent: initialMetrics.targetPercent,
        targetPercent: updatedMetrics.targetPercent,
        startValue: initialMetrics.displayNumber,
        targetValue: updatedMetrics.displayNumber,
        formatNumber: (n) => String(n),
        duration: 300
      });

      assert.equal(properties["--progress"], "25.0%");
      assert.equal(strongEl.textContent, "1500");

      // Step to completion
      const stepFn = queuedCallbacks.pop();
      stepFn(0); // t0
      // Finish step
      const finishStepFn = queuedCallbacks.pop();
      finishStepFn(300);

      assert.equal(properties["--progress"], "40.0%");
      assert.equal(strongEl.textContent, "1200");
    } finally {
      globalThis.requestAnimationFrame = originalRAF;
      globalThis.cancelAnimationFrame = originalCAF;
    }
  });
});

test("Calorie Ring: prefers-reduced-motion completes immediately without scheduling animation frames", () => {
  withMockReducedMotion(true, () => {
    const properties = {};
    const strongEl = { textContent: "0" };
    const mockEl = {
      style: {
        setProperty: (p, v) => { properties[p] = v; }
      },
      querySelector: (s) => (s === "strong" ? strongEl : null)
    };

    let rafCalled = false;
    const originalRAF = globalThis.requestAnimationFrame;
    globalThis.requestAnimationFrame = () => {
      rafCalled = true;
      return 999;
    };

    let completedPayload = null;
    try {
      animateCalorieRing(mockEl, {
        startPercent: 0,
        targetPercent: 75,
        startValue: 0,
        targetValue: 1500,
        duration: 500,
        formatNumber: (n) => String(n),
        onComplete: (payload) => {
          completedPayload = payload;
        }
      });

      // When reduced motion is active, requestAnimationFrame must NEVER be called
      assert.equal(rafCalled, false, "requestAnimationFrame must not be scheduled when reduced motion is preferred");
      // Target values must be applied immediately
      assert.equal(properties["--progress"], "75.0%");
      assert.equal(strongEl.textContent, "1500");
      assert.deepEqual(completedPayload, { percent: 75, value: 1500 });
    } finally {
      globalThis.requestAnimationFrame = originalRAF;
    }
  });
});
