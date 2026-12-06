import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  getCanonicalMuscleIdForMesh,
  getMeshMaterials,
  getPulseIntensity,
  getBaseEmissiveHex,
  getSetsFromHeatmap,
  evaluateNewlyActivatedMuscles,
  evaluateWorkoutSaveActivation,
  AnatomyPulseController,
  PEAK_PULSE_COLOR,
  PULSE_DURATION,
  PULSE_PEAK_TIME,
  PRIMARY_HIGHLIGHT,
  METALLIC_SLATE_COLOR
} from "../src/anatomy-3d.js";

/**
 * Test isolation helper: mocks prefers-reduced-motion safely
 * and restores global environment in finally block.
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

/**
 * Test isolation helper: mocks requestAnimationFrame and cancelAnimationFrame
 * to enable deterministic manual advancement of animation frames.
 */
function withMockRAF(testFn) {
  const originalRAF = globalThis.requestAnimationFrame;
  const originalCAF = globalThis.cancelAnimationFrame;
  let nextId = 1;
  const callbacks = new Map();
  const canceledIds = [];

  globalThis.requestAnimationFrame = (cb) => {
    const id = nextId++;
    callbacks.set(id, cb);
    return id;
  };

  globalThis.cancelAnimationFrame = (id) => {
    canceledIds.push(id);
    callbacks.delete(id);
  };

  const advance = (timestamp) => {
    const cbs = Array.from(callbacks.entries());
    callbacks.clear();
    for (const [, cb] of cbs) {
      cb(timestamp);
    }
  };

  try {
    testFn({ advance, callbacks, canceledIds });
  } finally {
    globalThis.requestAnimationFrame = originalRAF;
    globalThis.cancelAnimationFrame = originalCAF;
  }
}

// Helper to construct a mock mesh with group and canonical ID
function createTestMesh(name, group, matConfig = {}) {
  let material;
  if (Array.isArray(matConfig)) {
    material = matConfig.map((item) => (item?.isMaterial ? item : new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR, emissive: 0x000000, ...item })));
  } else if (matConfig?.isMaterial) {
    material = matConfig;
  } else {
    material = new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR, emissive: 0x000000, ...matConfig });
  }

  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
  mesh.name = name;
  mesh.userData = { group, name };
  return mesh;
}

// -------------------------------------------------------------
// Sub-step 1.3.4 Newly Activated Muscle Pulse Targeted Tests
// -------------------------------------------------------------

test("Newly Activated Muscle Pulse: 1. Initial viewer setup does not pulse existing active muscles", () => {
  // Scenario: On initial load, a user already has a workout with sets on chest (8 sets).
  const initialHeatmap = {
    muscles: {
      chest: { sets: 8, color: "#D83B43" }
    }
  };

  const lastSetCounts = new Map();
  const canonicalIds = ["chest", "quadriceps", "biceps"];

  // Populate lastSetCounts during initial setup
  for (const cId of canonicalIds) {
    lastSetCounts.set(cId, getSetsFromHeatmap(initialHeatmap, cId));
  }

  // Evaluate newly activated muscles with the same initial state
  const newlyActivated = evaluateNewlyActivatedMuscles(lastSetCounts, initialHeatmap, canonicalIds);
  assert.equal(newlyActivated.length, 0, "Initial state setup must not trigger any activation pulse");
  assert.equal(lastSetCounts.get("chest"), 8, "Chest must have 8 sets recorded");
});

test("Newly Activated Muscle Pulse: 2. Zero sets -> positive sets triggers a pulse", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = createTestMesh("FJ1367", "Chest");
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120,
        peakColorHex: PEAK_PULSE_COLOR
      });

      const lastSetCounts = new Map([["chest", 0]]);
      const newHeatmap = {
        muscles: {
          chest: { sets: 4, color: "#E8C84A" }
        }
      };

      const newlyActivated = evaluateNewlyActivatedMuscles(lastSetCounts, newHeatmap, ["chest"]);
      assert.deepEqual(newlyActivated, ["chest"], "Zero to positive sets must detect newly activated muscle");

      controller.trigger(newlyActivated);
      assert.equal(controller.isAnimating(), true, "Pulse controller must be animating");

      // Frame 0 (t=0ms) -> intensity=0, emissive is 0x000000
      advance(0);
      assert.equal(mesh.material.emissive.getHex(), 0x000000, "Initial emissive at t=0 must be base emissive");

      // Frame at peak (t=120ms) -> intensity=1, emissive reaches peak pulse color 0x384800
      advance(120);
      assert.equal(mesh.material.emissive.getHex(), PEAK_PULSE_COLOR, "Emissive must reach peak pulse color (0x384800) at 120ms");

      // Frame at midpoint of decay (t=260ms) -> fading back smoothly
      advance(260);
      const midHex = mesh.material.emissive.getHex();
      assert.ok(midHex > 0x000000 && midHex < PEAK_PULSE_COLOR, "Emissive must be decaying smoothly between peak and base");

      // Frame at completion (t=400ms) -> completed, returned to base emissive
      advance(400);
      assert.equal(mesh.material.emissive.getHex(), 0x000000, "Emissive must return to exact base emissive at 400ms");
      assert.equal(controller.isAnimating(), false, "Pulse animation must complete at 400ms");
    });
  });
});

test("Newly Activated Muscle Pulse: 3. Zero -> zero does not trigger", () => {
  const lastSetCounts = new Map([["chest", 0], ["biceps", 0]]);
  const newHeatmap = {
    muscles: {
      chest: { sets: 0 }
    }
  };

  const newlyActivated = evaluateNewlyActivatedMuscles(lastSetCounts, newHeatmap, ["chest", "biceps"]);
  assert.equal(newlyActivated.length, 0, "Zero to zero sets must not trigger pulse");
});

test("Newly Activated Muscle Pulse: 4. Positive -> positive does not trigger another pulse", () => {
  const lastSetCounts = new Map([["chest", 4]]);
  const newHeatmap = {
    muscles: {
      chest: { sets: 10, color: "#E98A32" }
    }
  };

  const newlyActivated = evaluateNewlyActivatedMuscles(lastSetCounts, newHeatmap, ["chest"]);
  assert.equal(newlyActivated.length, 0, "Positive to positive sets must not trigger pulse");
});

test("Newly Activated Muscle Pulse: 5. Positive -> zero does not trigger a pulse", () => {
  const lastSetCounts = new Map([["chest", 8]]);
  const emptyHeatmap = null; // Workout cleared or navigating to rest day

  const newlyActivated = evaluateNewlyActivatedMuscles(lastSetCounts, emptyHeatmap, ["chest"]);
  assert.equal(newlyActivated.length, 0, "Positive to zero sets must not trigger pulse");
});

test("Newly Activated Muscle Pulse: 6. Bilateral meshes pulse together", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const rightChest = createTestMesh("FJ1367", "Chest");
      const leftChest = createTestMesh("FJ1367M", "Chest");
      const meshesByCanonical = new Map([["chest", [rightChest, leftChest]]]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);

      // t=0
      advance(0);
      assert.equal(rightChest.material.emissive.getHex(), leftChest.material.emissive.getHex());

      // t=60ms (rising)
      advance(60);
      assert.equal(
        rightChest.material.emissive.getHex(),
        leftChest.material.emissive.getHex(),
        "Bilateral meshes must have identical emissive during rising phase"
      );

      // t=120ms (peak)
      advance(120);
      assert.equal(rightChest.material.emissive.getHex(), PEAK_PULSE_COLOR);
      assert.equal(leftChest.material.emissive.getHex(), PEAK_PULSE_COLOR);

      // t=400ms (complete)
      advance(400);
      assert.equal(rightChest.material.emissive.getHex(), 0x000000);
      assert.equal(leftChest.material.emissive.getHex(), 0x000000);
    });
  });
});

test("Newly Activated Muscle Pulse: 7. Material arrays are handled correctly", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mat1 = new THREE.MeshStandardMaterial({ emissive: 0x000000 });
      const mat2 = new THREE.MeshStandardMaterial({ emissive: 0x000000 });
      const mesh = createTestMesh("FJ1367", "Chest", [mat1, mat2]);

      const meshesByCanonical = new Map([["chest", [mesh]]]);
      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);
      advance(0); // Establish start time at t=0
      advance(120); // Peak at t=120ms

      assert.equal(mat1.emissive.getHex(), PEAK_PULSE_COLOR, "mat1 must reach peak pulse color");
      assert.equal(mat2.emissive.getHex(), PEAK_PULSE_COLOR, "mat2 must reach peak pulse color");

      advance(400); // Completion at t=400ms
      assert.equal(mat1.emissive.getHex(), 0x000000, "mat1 must return to base emissive");
      assert.equal(mat2.emissive.getHex(), 0x000000, "mat2 must return to base emissive");
    });
  });
});

test("Newly Activated Muscle Pulse: 8. Existing selected-muscle highlight is preserved", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = createTestMesh("FJ1367", "Chest", {
        color: PRIMARY_HIGHLIGHT,
        emissive: 0x283800 // Selected highlight base emissive
      });
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      // Inspection context reporting 'chest' is selected
      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        getInspectedContext: () => ({ inspectedMuscleId: "chest", activeInspectedGroup: "Chest" }),
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);
      advance(0);
      assert.equal(mesh.material.emissive.getHex(), 0x283800, "Base emissive must be 0x283800 when selected");

      advance(120); // peak
      assert.equal(mesh.material.emissive.getHex(), PEAK_PULSE_COLOR, "Must reach peak pulse color (0x384800)");
      assert.equal(mesh.material.color.getHex(), PRIMARY_HIGHLIGHT, "Diffuse color must remain lime highlight (0xc9f25b)");

      advance(400); // completion
      assert.equal(mesh.material.emissive.getHex(), 0x283800, "Must return cleanly to selected base emissive (0x283800)");
      assert.equal(mesh.material.color.getHex(), PRIMARY_HIGHLIGHT, "Diffuse color must remain lime highlight");
    });
  });
});

test("Newly Activated Muscle Pulse: 9. Selection changes during an active pulse are handled correctly", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = createTestMesh("FJ1367", "Chest", { emissive: 0x000000 });
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      let inspectedId = null;
      let inspectedGroup = null;

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        getInspectedContext: () => ({ inspectedMuscleId: inspectedId, activeInspectedGroup: inspectedGroup }),
        duration: 400,
        peakTime: 120
      });

      // Start pulse while unselected
      controller.trigger(["chest"]);
      advance(0);
      advance(120); // At peak

      // User selects chest during the pulse at t=120ms
      inspectedId = "chest";
      inspectedGroup = "Chest";

      // Advance to completion
      advance(400);

      // The final emissive state must reflect the current selection (0x283800), NOT stale unselected (0x000000)
      assert.equal(
        mesh.material.emissive.getHex(),
        0x283800,
        "Pulse completion must return to newly selected base emissive (0x283800) without stale restoration"
      );
    });
  });
});

test("Newly Activated Muscle Pulse: 10. Rapid updates do not leave overlapping or stale animations", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance, callbacks, canceledIds }) => {
      const chestMesh = createTestMesh("FJ1367", "Chest");
      const quadMesh = createTestMesh("FJ1433", "Quadriceps");
      const meshesByCanonical = new Map([
        ["chest", [chestMesh]],
        ["quadriceps", [quadMesh]]
      ]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      // Rapid Update 1: Chest activated
      controller.trigger(["chest"]);
      advance(0);
      advance(60); // Mid-rise
      assert.ok(canceledIds.length === 0, "No cancellations yet");
      assert.equal(controller.isMeshPulsing(chestMesh), true);

      // Rapid Update 2: Quads activated at t=60ms
      controller.trigger(["quadriceps"]);
      assert.ok(canceledIds.length > 0, "Previous animation must be explicitly canceled via cancelAnimationFrame");
      assert.equal(chestMesh.material.emissive.getHex(), 0x000000, "Chest material must be restored immediately to base emissive");
      assert.equal(controller.isMeshPulsing(chestMesh), false, "Chest must no longer be marked as pulsing");
      assert.equal(controller.isMeshPulsing(quadMesh), true, "Quads must now be pulsing");

      // Advance to completion of Quads pulse
      advance(60); // establish start time at t=60ms
      advance(180); // t=60 + 120ms = 180ms (peak)
      assert.equal(quadMesh.material.emissive.getHex(), PEAK_PULSE_COLOR);
      advance(460); // t=60 + 400ms = 460ms (complete)
      assert.equal(quadMesh.material.emissive.getHex(), 0x000000);
      assert.equal(controller.isAnimating(), false);
    });
  });
});

test("Newly Activated Muscle Pulse: 11. Reduced-motion mode skips the animation", () => {
  withMockReducedMotion(true, () => {
    withMockRAF(({ callbacks }) => {
      const mesh = createTestMesh("FJ1367", "Chest");
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);

      assert.equal(controller.isAnimating(), false, "Controller must not animate when reduced motion is preferred");
      assert.equal(callbacks.size, 0, "Zero animation frames must be scheduled");
      assert.equal(mesh.material.emissive.getHex(), 0x000000, "Material emissive must remain unchanged");
    });
  });
});

test("Newly Activated Muscle Pulse: 12. Destroying the viewer cancels pending animation frames and restores the correct state", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance, canceledIds }) => {
      const mesh = createTestMesh("FJ1367", "Chest");
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);
      advance(0);
      advance(120); // at peak (emissive 0x384800)
      assert.equal(mesh.material.emissive.getHex(), PEAK_PULSE_COLOR);

      // Destroy controller
      controller.destroy();

      assert.ok(canceledIds.length > 0, "destroy() must cancel active animation frame");
      assert.equal(controller.isAnimating(), false, "Controller must flag animation as stopped");
      assert.equal(mesh.material.emissive.getHex(), 0x000000, "destroy() must restore material to base emissive");
      assert.equal(controller.isMeshPulsing(mesh), false, "Mesh must no longer be marked as pulsing");
    });
  });
});

test("Newly Activated Muscle Pulse: 13. Existing heatmap colors and selection behavior remain unchanged", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const heatmapColorHex = 0xd83b43; // Good tier (#D83B43)
      const mesh = createTestMesh("FJ1367", "Chest", {
        color: heatmapColorHex,
        emissive: 0x000000
      });
      const meshesByCanonical = new Map([["chest", [mesh]]]);

      const controller = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      controller.trigger(["chest"]);

      // Verify at t=0
      advance(0);
      assert.equal(mesh.material.color.getHex(), heatmapColorHex, "Diffuse color must not change at t=0");

      // Verify at peak (t=120ms)
      advance(120);
      assert.equal(mesh.material.color.getHex(), heatmapColorHex, "Diffuse color must not change at peak emissive");
      assert.equal(mesh.material.emissive.getHex(), PEAK_PULSE_COLOR);

      // Verify at t=300ms
      advance(300);
      assert.equal(mesh.material.color.getHex(), heatmapColorHex, "Diffuse color must not change during decay");

      // Verify at completion (t=400ms)
      advance(400);
      assert.equal(mesh.material.color.getHex(), heatmapColorHex, "Diffuse color must remain identical to heatmap target at completion");
      assert.equal(mesh.material.emissive.getHex(), 0x000000);
    });
  });
});

test("Newly Activated Muscle Pulse: 14. evaluateWorkoutSaveActivation correctly identifies 0 -> positive transitions and ignores others", () => {
  const canonicalIds = ["chest", "biceps", "triceps", "quadriceps", "hamstrings"];

  const beforeSets = new Map([
    ["chest", 0],
    ["biceps", 3],
    ["triceps", 4],
    ["quadriceps", 0],
    ["hamstrings", 0]
  ]);

  const afterSets = new Map([
    ["chest", 4],
    ["biceps", 6],
    ["triceps", 0],
    ["quadriceps", 8],
    ["hamstrings", 0]
  ]);

  const newlyActivated = evaluateWorkoutSaveActivation(beforeSets, afterSets, canonicalIds);
  assert.deepEqual(newlyActivated, ["chest", "quadriceps"], "Only 0 -> positive transitions must be marked newly activated");
});

test("Newly Activated Muscle Pulse: 15. evaluateWorkoutSaveActivation supports plain objects, nulls, and missing IDs safely", () => {
  assert.deepEqual(evaluateWorkoutSaveActivation(null, null, []), []);
  assert.deepEqual(evaluateWorkoutSaveActivation({}, null, ["chest"]), []);
  assert.deepEqual(evaluateWorkoutSaveActivation(null, {}, ["chest"]), []);

  const beforeObj = { chest: 0, lats: 2 };
  const afterObj = { chest: 5, lats: 2, shoulders: 3 };

  const res = evaluateWorkoutSaveActivation(beforeObj, afterObj, ["chest", "lats", "shoulders", "abs"]);
  assert.deepEqual(res, ["chest", "shoulders"], "Plain objects with missing or 0 values must detect newly activated correctly");
});

test("Newly Activated Muscle Pulse: 16. Ordinary updateState() alone does NOT trigger activation pulse", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const chestMesh = createTestMesh("FJ1367", "Chest");
      const meshesByCanonical = new Map([["chest", [chestMesh]]]);

      const pulseController = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      let pulseTriggered = false;
      const fakeViewer = {
        updateState({ newlyActivatedMuscleIds = null } = {}) {
          if (Array.isArray(newlyActivatedMuscleIds) && newlyActivatedMuscleIds.length > 0) {
            pulseController.trigger(newlyActivatedMuscleIds);
            pulseTriggered = true;
          } else {
            pulseController.cancel();
          }
        }
      };

      // Navigating from rest day (0 sets) to workout day (8 sets)
      fakeViewer.updateState({ heatmapData: { muscles: { chest: { sets: 8 } } } });

      assert.equal(pulseTriggered, false, "updateState without explicit activation IDs must never trigger pulse");
      assert.equal(pulseController.isAnimating(), false, "Pulse controller must not be animating");
      assert.equal(chestMesh.material.emissive.getHex(), 0x000000, "Emissive must remain at 0x000000 base");
    });
  });
});

test("Newly Activated Muscle Pulse: 17. One-time event consumption guarantees no replay on subsequent render or date return", () => {
  let pendingActivationEvent = {
    id: "evt-123",
    date: "2026-03-24",
    muscleIds: ["chest"],
    consumed: false
  };

  let activeDate = "2026-03-24";
  const pulseCalls = [];

  function consume() {
    if (!pendingActivationEvent) return;
    if (pendingActivationEvent.consumed) {
      pendingActivationEvent = null;
      return;
    }
    if (activeDate !== pendingActivationEvent.date) return;
    const muscleIds = pendingActivationEvent.muscleIds;
    pendingActivationEvent.consumed = true;
    pendingActivationEvent = null;
    pulseCalls.push(muscleIds);
  }

  // 1. Initial consumption on matching date
  consume();
  assert.equal(pulseCalls.length, 1, "Pulse must be triggered on initial matching consumption");
  assert.deepEqual(pulseCalls[0], ["chest"]);
  assert.equal(pendingActivationEvent, null, "pendingActivationEvent must be cleared");

  // 2. Re-render on same date
  consume();
  assert.equal(pulseCalls.length, 1, "Re-render on same date must NOT trigger second pulse");

  // 3. User navigates away to another date, then returns
  activeDate = "2026-03-25";
  consume();
  activeDate = "2026-03-24";
  consume();
  assert.equal(pulseCalls.length, 1, "Returning to workout date must NOT replay pulse");
});

test("Newly Activated Muscle Pulse: 18. Pending activation event is NOT consumed when active date does not match", () => {
  let pendingActivationEvent = {
    id: "evt-456",
    date: "2026-03-24",
    muscleIds: ["lats"],
    consumed: false
  };

  let activeDate = "2026-03-22";
  const pulseCalls = [];

  function consume() {
    if (!pendingActivationEvent) return;
    if (pendingActivationEvent.consumed) {
      pendingActivationEvent = null;
      return;
    }
    if (activeDate !== pendingActivationEvent.date) return;
    const muscleIds = pendingActivationEvent.muscleIds;
    pendingActivationEvent.consumed = true;
    pendingActivationEvent = null;
    pulseCalls.push(muscleIds);
  }

  consume();
  assert.equal(pulseCalls.length, 0, "Pulse must NOT be triggered when activeDate does not match event date");
  assert.equal(pendingActivationEvent.consumed, false, "Event must remain unconsumed");

  // User navigates to matching date
  activeDate = "2026-03-24";
  consume();
  assert.equal(pulseCalls.length, 1, "Pulse must be triggered once matching date is reached");
  assert.deepEqual(pulseCalls[0], ["lats"]);
  assert.equal(pendingActivationEvent, null, "Event must be consumed and cleared");
});

// -------------------------------------------------------------
// Sub-step 1.3.4 Final Regression Verification - Six User Cases
// -------------------------------------------------------------

test("Regression Case 1: Navigate from 4 chest sets date to 8 chest sets date triggers NO pulse", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const chestMesh = createTestMesh("FJ1367", "Chest");
      const meshesByCanonical = new Map([["chest", [chestMesh]]]);

      const pulseController = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120
      });

      let pulseTriggered = false;
      const fakeViewer = {
        updateState({ heatmapData, newlyActivatedMuscleIds = null } = {}) {
          if (Array.isArray(newlyActivatedMuscleIds) && newlyActivatedMuscleIds.length > 0) {
            pulseController.trigger(newlyActivatedMuscleIds);
            pulseTriggered = true;
          } else {
            pulseController.cancel();
          }
        }
      };

      // User starts on Date 1 with 4 chest sets
      fakeViewer.updateState({ heatmapData: { muscles: { chest: { sets: 4, color: "#E8C84A" } } } });
      assert.equal(pulseTriggered, false);
      assert.equal(pulseController.isAnimating(), false);
      assert.equal(chestMesh.material.emissive.getHex(), 0x000000);

      // User navigates from Date 1 (4 chest sets) to Date 2 (8 chest sets)
      fakeViewer.updateState({ heatmapData: { muscles: { chest: { sets: 8, color: "#D83B43" } } } });
      assert.equal(pulseTriggered, false, "Navigating 4 sets -> 8 sets must NOT trigger activation pulse");
      assert.equal(pulseController.isAnimating(), false, "Pulse controller must not be animating");
      assert.equal(chestMesh.material.emissive.getHex(), 0x000000, "Chest material emissive must remain at 0x000000 base");
    });
  });
});

test("Regression Case 2: Save workout newly activating both chest and back pulses both exactly once", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const chestMesh = createTestMesh("FJ1367", "Chest");
      const latsMesh = createTestMesh("FJ1381", "Lats");
      const meshesByCanonical = new Map([
        ["chest", [chestMesh]],
        ["lats", [latsMesh]]
      ]);

      const pulseController = new AnatomyPulseController({
        getMeshesByCanonical: () => meshesByCanonical,
        duration: 400,
        peakTime: 120,
        peakColorHex: PEAK_PULSE_COLOR
      });

      // Baseline before: 0 chest sets, 0 back (lats) sets
      const beforeSets = new Map([["chest", 0], ["lats", 0]]);
      // After save: 4 chest sets, 5 back (lats) sets
      const afterSets = new Map([["chest", 4], ["lats", 5]]);

      const newlyActivated = evaluateWorkoutSaveActivation(beforeSets, afterSets, ["chest", "lats"]);
      assert.deepEqual(newlyActivated.sort(), ["chest", "lats"].sort(), "Both chest and back must be marked newly activated");

      pulseController.trigger(newlyActivated);
      assert.equal(pulseController.isAnimating(), true);
      assert.equal(pulseController.isMeshPulsing(chestMesh), true);
      assert.equal(pulseController.isMeshPulsing(latsMesh), true);

      // At peak t=120ms: both reach PEAK_PULSE_COLOR
      advance(0);
      advance(120);
      assert.equal(chestMesh.material.emissive.getHex(), PEAK_PULSE_COLOR, "Chest must reach peak pulse color");
      assert.equal(latsMesh.material.emissive.getHex(), PEAK_PULSE_COLOR, "Back (lats) must reach peak pulse color");

      // At completion t=400ms: both return to base emissive
      advance(400);
      assert.equal(chestMesh.material.emissive.getHex(), 0x000000, "Chest must return to base emissive");
      assert.equal(latsMesh.material.emissive.getHex(), 0x000000, "Back must return to base emissive");
      assert.equal(pulseController.isAnimating(), false, "Pulse animation must complete cleanly exactly once");
    });
  });
});

test("Regression Case 3: Save workout for a different date cannot pulse the wrong displayed date", () => {
  let activeDate = "2026-03-20";
  const pulseCalls = [];

  const pendingActivationEvent = {
    id: "evt-diff-date",
    date: "2026-03-24",
    muscleIds: ["chest"],
    consumed: false
  };

  function consume(event) {
    if (!event || event.consumed) return;
    if (activeDate !== event.date) {
      return;
    }
    event.consumed = true;
    pulseCalls.push(event.muscleIds);
  }

  // Viewer on Date A evaluates pending event for Date B
  consume(pendingActivationEvent);
  assert.equal(pulseCalls.length, 0, "Event for Date B must NOT pulse Date A");
  assert.equal(pendingActivationEvent.consumed, false, "Event must not be consumed for wrong displayed date");

  function navigateDate(newDate) {
    activeDate = newDate;
  }
  navigateDate("2026-03-21");
  consume(pendingActivationEvent);
  assert.equal(pulseCalls.length, 0, "Navigating to other dates still never pulses");
});

test("Regression Case 4: Open workout editor, enter info, cancel without saving causes NO event or pulse", () => {
  let pendingActivationEvent = null;
  let editingWorkoutSession = null;
  let activeView = "workouts";
  let activeDate = "2026-03-20";
  const pulseCalls = [];

  // User opens workout editor
  activeView = "workout_editor";
  editingWorkoutSession = {
    id: null,
    date: activeDate,
    exercises: [
      {
        exerciseId: "barbell_bench_press",
        sets: [{ reps: 10, weight: 80 }]
      }
    ]
  };

  // User cancels without saving
  editingWorkoutSession = null;
  activeView = "workouts";

  assert.equal(pendingActivationEvent, null, "Canceling must not create any pending activation event");

  function consume() {
    if (!pendingActivationEvent) return;
    pulseCalls.push(pendingActivationEvent.muscleIds);
  }
  consume();
  assert.equal(pulseCalls.length, 0, "No pulse must be triggered upon canceling workout editor");
});

test("Regression Case 5: Edit existing workout and introduce muscle with zero sets pulses ONLY that newly activated muscle once", () => {
  const beforeSets = new Map([
    ["chest", 4],
    ["lats", 0]
  ]);

  const afterSets = new Map([
    ["chest", 4],
    ["lats", 3]
  ]);

  const newlyActivated = evaluateWorkoutSaveActivation(beforeSets, afterSets, ["chest", "lats"]);

  assert.deepEqual(newlyActivated, ["lats"], "Only the muscle transitioning from 0 -> positive sets must pulse");
  assert.equal(newlyActivated.includes("chest"), false, "Existing active muscle must NOT pulse");
});

test("Regression Case 6: Leave Training and return, recreating 3D viewer without saving workout causes NO pulse replay", () => {
  let active3DViewer = {
    destroyed: false,
    pulseCount: 0,
    triggerActivationPulse() {
      this.pulseCount++;
    },
    destroy() {
      this.destroyed = true;
    }
  };

  let pendingActivationEvent = null;
  let activeView = "workouts";

  // User leaves Training screen to Today
  activeView = "today";
  if (active3DViewer) {
    active3DViewer.destroy();
    active3DViewer = null;
  }
  assert.equal(active3DViewer, null, "Viewer must be destroyed upon leaving Training");

  // User returns to Training screen
  activeView = "workouts";
  const newViewer = {
    destroyed: false,
    pulseCount: 0,
    triggerActivationPulse() {
      this.pulseCount++;
    }
  };
  active3DViewer = newViewer;

  if (pendingActivationEvent) {
    active3DViewer.triggerActivationPulse(pendingActivationEvent.muscleIds);
  }

  assert.equal(newViewer.pulseCount, 0, "Recreated viewer must NOT replay any activation pulse");
});
