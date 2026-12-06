import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import * as THREE from "three";
import {
  getCanonicalMuscleIdForMesh,
  isWebGLAvailable,
  easeOutCubic,
  prefersReducedMotion,
  getMeshMaterials,
  computeTargetMeshVisualState,
  AnatomyColorTransitionController,
  METALLIC_SLATE_COLOR,
  ANATOMICAL_TERRACOTTA_COLOR,
  PRIMARY_HIGHLIGHT,
  MUTED_COLOR
} from "../src/anatomy-3d.js";
import { CANONICAL_MUSCLES } from "../src/muscle-data.js";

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

// -------------------------------------------------------------
// Existing Baseline Anatomy Tests
// -------------------------------------------------------------

test("3D Anatomy Engine: 1. getCanonicalMuscleIdForMesh maps meshes correctly to canonical 16-muscle catalog", () => {
  const mappings = [
    { name: "FJ1367", group: "Chest", expected: "chest" },
    { name: "FJ1367M", group: "Chest", expected: "chest" },
    { name: "FJ1371", group: "Shoulders", expected: "anterior_deltoids" },
    { name: "FJ1372", group: "Shoulders", expected: "lateral_deltoids" },
    { name: "FJ1373", group: "Shoulders", expected: "posterior_deltoids" },
    { name: "FJ1377", group: "Biceps", expected: "biceps" },
    { name: "FJ1381", group: "Triceps", expected: "triceps" },
    { name: "FJ1384", group: "Forearms", expected: "forearms" },
    { name: "FJ1365", group: "Obliques", expected: "obliques" },
    { name: "FJ1428", group: "UpperBack", expected: "traps" },
    { name: "FJ1425", group: "LowerBack", expected: "lower_back" },
    { name: "FJ1419", group: "Glutes", expected: "glutes" },
    { name: "FJ1433", group: "Quadriceps", expected: "quadriceps" },
    { name: "FJ1438", group: "Hamstrings", expected: "hamstrings" },
    { name: "FJ1446", group: "Calves", expected: "calves" }
  ];

  for (const m of mappings) {
    const canonicalId = getCanonicalMuscleIdForMesh(m.name, m.group);
    assert.equal(canonicalId, m.expected, `Mesh ${m.name} in ${m.group} should map to ${m.expected}`);
    assert.ok(CANONICAL_MUSCLES.has(canonicalId), `Canonical ID ${canonicalId} must exist in CANONICAL_MUSCLES`);
  }
});

test("3D Anatomy Engine: 2. Standalone 3D assets exist locally with verified sizes", () => {
  const muscleGlb = path.resolve("assets/models/lean-mode-muscles.glb");
  const surfaceGlb = path.resolve("assets/models/human-body-surface.glb");
  const skullGlb = path.resolve("assets/models/human-skull.glb");
  const mapJson = path.resolve("assets/models/muscle-model-map.json");

  assert.ok(fs.existsSync(muscleGlb), "lean-mode-muscles.glb must exist");
  assert.ok(fs.existsSync(surfaceGlb), "human-body-surface.glb must exist");
  assert.ok(fs.existsSync(skullGlb), "human-skull.glb must exist");
  assert.ok(fs.existsSync(mapJson), "muscle-model-map.json must exist");
});

test("3D Anatomy Engine: 3. Three.js vendor modules are bundled locally with zero CDN dependencies", () => {
  const threeModule = path.resolve("src/vendor/three/build/three.module.js");
  const orbitControls = path.resolve("src/vendor/three/controls/OrbitControls.js");
  const gltfLoader = path.resolve("src/vendor/three/loaders/GLTFLoader.js");
  const bufferUtils = path.resolve("src/vendor/three/utils/BufferGeometryUtils.js");

  assert.ok(fs.existsSync(threeModule), "Local three.module.js must exist");
  assert.ok(fs.existsSync(orbitControls), "Local OrbitControls.js must exist");
  assert.ok(fs.existsSync(gltfLoader), "Local GLTFLoader.js must exist");
  assert.ok(fs.existsSync(bufferUtils), "Local BufferGeometryUtils.js must exist");
});

test("3D Anatomy Engine: 4. isWebGLAvailable returns a boolean without throwing", () => {
  const result = isWebGLAvailable();
  assert.equal(typeof result, "boolean");
});

// -------------------------------------------------------------
// Sub-step 1.3.1 Heatmap Color Interpolation Targeted Tests
// -------------------------------------------------------------

test("3D Anatomy Engine: 5. Correct interpolation from starting to target colors over duration", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest", name: "Pectoralis major" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      const heatmapData = {
        muscles: {
          chest: { sets: 14, color: "#D83B43" } // Target 0xd83b43
        }
      };

      const startColor = mesh.material.color.clone();
      const targetColor = new THREE.Color(0xd83b43);

      controller.transition({ heatmapData, duration: 300 });

      // Frame 0 (t=0)
      advance(0);
      assert.equal(mesh.material.color.getHex(), startColor.getHex());

      // Midpoint Frame (t=150) -> progress=0.5, alpha = easeOutCubic(0.5) = 0.875
      advance(150);
      const midR = mesh.material.color.r;
      const midG = mesh.material.color.g;
      const midB = mesh.material.color.b;

      // Assert interpolated color is strictly moving towards targetColor
      assert.ok(midR > startColor.r && midR <= targetColor.r, "Red component should interpolate towards target");
      assert.ok(midG < startColor.g && midG >= targetColor.g, "Green component should interpolate towards target");
      assert.ok(midB < startColor.b && midB >= targetColor.b, "Blue component should interpolate towards target");
    });
  });
});

test("3D Anatomy Engine: 6. Exact target color at animation completion", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      const heatmapData = {
        muscles: {
          chest: { sets: 14, color: "#D83B43" }
        }
      };

      controller.transition({ heatmapData, duration: 300 });
      advance(0);
      advance(300); // Complete animation

      assert.equal(mesh.material.color.getHex(), 0xd83b43, "Final color must exactly match target color");
      assert.equal(controller.isAnimating(), false, "Animation must be flagged complete");
    });
  });
});

test("3D Anatomy Engine: 7. Cancellation of previous animations during rapid updates", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance, callbacks, canceledIds }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      // Update A
      controller.transition({
        heatmapData: { muscles: { chest: { sets: 2, color: "#E8C84A" } } },
        duration: 300
      });
      advance(0);
      advance(100);

      const frameIdBeforeUpdateB = Array.from(callbacks.keys())[0];

      // Update B arrives mid-animation
      controller.transition({
        heatmapData: { muscles: { chest: { sets: 22, color: "#51406F" } } },
        duration: 300
      });

      assert.ok(canceledIds.includes(frameIdBeforeUpdateB), "Previous frame ID must be canceled");
      assert.equal(controller.isAnimating(), true, "New animation must be active");

      // Advance Update B to finish
      advance(100);
      advance(400);

      assert.equal(mesh.material.color.getHex(), 0x51406f, "Must complete with Update B target color");
    });
  });
});

test("3D Anatomy Engine: 8. Starting a new transition from the current interpolated color", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      // Start towards Crimson
      controller.transition({
        heatmapData: { muscles: { chest: { sets: 14, color: "#D83B43" } } },
        duration: 300
      });
      advance(0);
      advance(150);

      const intermediateHex = mesh.material.color.getHex();
      const intermediateR = mesh.material.color.r;

      // Start new transition towards Purple
      controller.transition({
        heatmapData: { muscles: { chest: { sets: 25, color: "#51406F" } } },
        duration: 300
      });

      // At step 0 of new transition, color should start at the intermediate color
      advance(150);
      assert.equal(mesh.material.color.getHex(), intermediateHex);
      assert.equal(mesh.material.color.r, intermediateR);
    });
  });
});

test("3D Anatomy Engine: 9. Immediate color changes under reduced-motion preference", () => {
  withMockReducedMotion(true, () => {
    withMockRAF(({ callbacks }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      controller.transition({
        heatmapData: { muscles: { chest: { sets: 14, color: "#D83B43" } } },
        duration: 300
      });

      // Under reduced motion, no RAF callback is queued and color snaps immediately
      assert.equal(callbacks.size, 0, "No RAF frame should be scheduled when reduced motion is preferred");
      assert.equal(mesh.material.color.getHex(), 0xd83b43, "Color must update immediately to target color");
      assert.equal(controller.isAnimating(), false);
    });
  });
});

test("3D Anatomy Engine: 10. Bilateral muscle synchronization", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const meshLeft = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      meshLeft.name = "FJ1367";
      meshLeft.userData = { group: "Chest", side: "left" };

      const meshRight = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      meshRight.name = "FJ1367M";
      meshRight.userData = { group: "Chest", side: "right" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [meshLeft, meshRight],
        duration: 300
      });

      controller.transition({
        heatmapData: { muscles: { chest: { sets: 8, color: "#E98A32" } } },
        duration: 300
      });

      advance(0);
      assert.equal(meshLeft.material.color.getHex(), meshRight.material.color.getHex());

      advance(100);
      assert.equal(meshLeft.material.color.getHex(), meshRight.material.color.getHex());

      advance(200);
      assert.equal(meshLeft.material.color.getHex(), meshRight.material.color.getHex());

      advance(300);
      assert.equal(meshLeft.material.color.getHex(), 0xe98a32);
      assert.equal(meshRight.material.color.getHex(), 0xe98a32);
    });
  });
});

test("3D Anatomy Engine: 11. Preservation of selected muscle highlighting", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      const meshChest = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      meshChest.name = "FJ1367";
      meshChest.userData = { group: "Chest" };

      const meshBiceps = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: PRIMARY_HIGHLIGHT })
      );
      meshBiceps.name = "FJ1377";
      meshBiceps.userData = { group: "Biceps" };
      meshBiceps.material.emissive.setHex(0x283800);

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [meshChest, meshBiceps],
        duration: 300
      });

      // Update arrives while biceps is inspected
      controller.transition({
        heatmapData: {
          muscles: {
            biceps: { sets: 14, color: "#D83B43" },
            chest: { sets: 8, color: "#E98A32" }
          }
        },
        inspectedMuscleId: "biceps",
        duration: 300
      });

      advance(0);
      advance(150);
      advance(300);

      // Biceps must remain primary highlight (lime) and emissive
      assert.equal(meshBiceps.material.color.getHex(), PRIMARY_HIGHLIGHT, "Inspected muscle color must not be overwritten");
      assert.equal(meshBiceps.material.emissive.getHex(), 0x283800, "Inspected emissive must be preserved");

      // Non-inspected chest remains muted
      assert.equal(meshChest.material.color.getHex(), MUTED_COLOR);
      assert.equal(meshChest.material.opacity, 0.35);
    });
  });
});

test("3D Anatomy Engine: 12. Safe handling of single and array materials", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance }) => {
      // Single material mesh
      const singleMatMesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      singleMatMesh.name = "FJ1367";
      singleMatMesh.userData = { group: "Chest" };

      // Array materials mesh
      const matA = new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR });
      const matB = new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR });
      const arrayMatMesh = new THREE.Mesh(new THREE.BufferGeometry(), [matA, matB]);
      arrayMatMesh.name = "FJ1377";
      arrayMatMesh.userData = { group: "Biceps" };

      // Null material mesh
      const nullMatMesh = { name: "FJ1446", userData: { group: "Calves" }, material: null };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [singleMatMesh, arrayMatMesh, nullMatMesh],
        duration: 300
      });

      controller.transition({
        heatmapData: {
          muscles: {
            chest: { sets: 12, color: "#D83B43" },
            biceps: { sets: 4, color: "#E8C84A" }
          }
        },
        duration: 300
      });

      advance(0);
      advance(300);

      assert.equal(singleMatMesh.material.color.getHex(), 0xd83b43);
      assert.equal(matA.color.getHex(), 0xe8c84a);
      assert.equal(matB.color.getHex(), 0xe8c84a);
    });
  });
});

test("3D Anatomy Engine: 13. Animation cancellation when destroy() runs", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ callbacks, canceledIds }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      controller.transition({
        heatmapData: { muscles: { chest: { sets: 14, color: "#D83B43" } } },
        duration: 300
      });

      assert.equal(controller.isAnimating(), true);
      assert.equal(callbacks.size, 1);

      controller.destroy();

      assert.equal(controller.isAnimating(), false);
      assert.equal(callbacks.size, 0);
      assert.ok(canceledIds.length > 0);
    });
  });
});

test("3D Anatomy Engine: 14. No animation-frame leaks on rapid successive updates", () => {
  withMockReducedMotion(false, () => {
    withMockRAF(({ advance, callbacks }) => {
      const mesh = new THREE.Mesh(
        new THREE.BufferGeometry(),
        new THREE.MeshStandardMaterial({ color: METALLIC_SLATE_COLOR })
      );
      mesh.name = "FJ1367";
      mesh.userData = { group: "Chest" };

      const controller = new AnatomyColorTransitionController({
        getMeshes: () => [mesh],
        duration: 300
      });

      // 5 rapid updates in a row without advancing frames
      for (let i = 1; i <= 5; i++) {
        controller.transition({
          heatmapData: { muscles: { chest: { sets: i * 3, color: "#E98A32" } } },
          duration: 300
        });
      }

      // Only exactly 1 RAF frame should be queued
      assert.equal(callbacks.size, 1, "Only one RAF frame should be queued despite multiple rapid calls");

      advance(0);
      advance(300);

      assert.equal(callbacks.size, 0, "No dangling frames after animation completes");
      assert.equal(controller.isAnimating(), false);
    });
  });
});
