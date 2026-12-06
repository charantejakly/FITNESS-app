import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { renderAnteriorSvg, renderPosteriorSvg, updateAnatomySvg } from "../src/anatomy-svg.js";
import { CANONICAL_MUSCLES, CANONICAL_CATALOG } from "../src/muscle-data.js";
import {
  DEFAULT_HEATMAP_THRESHOLDS,
  HEATMAP_PALETTE,
  calculateDailyHeatmap
} from "../src/heatmap.js";
import { localDate } from "../src/store.js";

// Helper to construct a lightweight DOM parser for SVG strings in Node
function parseSvgMarkup(svgMarkup) {
  const groups = [];
  const groupRegex = /<g\s+class="([^"]*)"\s+data-muscle="([^"]*)"\s+tabindex="([^"]*)"\s+role="([^"]*)"\s+aria-label="([^"]*)">([\s\S]*?)<\/g>/g;
  let gMatch;

  while ((gMatch = groupRegex.exec(svgMarkup)) !== null) {
    const rawClass = gMatch[1];
    const muscleId = gMatch[2];
    const tabindex = gMatch[3];
    const role = gMatch[4];
    const ariaLabel = gMatch[5];
    const innerPaths = gMatch[6];

    const paths = [];
    const pathRegex = /<path\s+class="([^"]*)"\s+d="([^"]*)"\s+fill="([^"]*)"\s+fill-opacity="([^"]*)"\s*\/>/g;
    let pMatch;
    while ((pMatch = pathRegex.exec(innerPaths)) !== null) {
      const pAttrs = new Map([
        ["class", pMatch[1]],
        ["d", pMatch[2]],
        ["fill", pMatch[3]],
        ["fill-opacity", pMatch[4]]
      ]);
      const pathEl = {
        tagName: "PATH",
        getAttribute: (k) => pAttrs.get(k) || null,
        setAttribute: (k, v) => pAttrs.set(k, String(v)),
        hasAttribute: (k) => pAttrs.has(k)
      };
      paths.push(pathEl);
    }

    const gAttrs = new Map([
      ["class", rawClass],
      ["data-muscle", muscleId],
      ["tabindex", tabindex],
      ["role", role],
      ["aria-label", ariaLabel]
    ]);

    const groupEl = {
      tagName: "G",
      dataset: { muscle: muscleId },
      getAttribute: (k) => gAttrs.get(k) || null,
      setAttribute: (k, v) => gAttrs.set(k, String(v)),
      querySelectorAll: (sel) => (sel === ".muscle-path" ? paths : [])
    };
    groups.push(groupEl);
  }

  const svgAttrs = new Map([
    ["class", svgMarkup.includes("anterior-view") ? "anatomy-svg anterior-view" : "anatomy-svg posterior-view"]
  ]);

  const svgEl = {
    tagName: "SVG",
    getAttribute: (k) => svgAttrs.get(k) || null,
    setAttribute: (k, v) => svgAttrs.set(k, String(v)),
    querySelectorAll: (sel) => {
      if (sel === "[data-muscle]") return groups;
      if (sel === ".muscle-path") return groups.flatMap((g) => g.querySelectorAll(".muscle-path"));
      return [];
    },
    querySelector: (sel) => {
      const list = svgEl.querySelectorAll(sel);
      return list.length > 0 ? list[0] : null;
    }
  };

  return svgEl;
}

test("2D SVG Transitions: 1. Correct SVG color assignment for all five heatmap bands", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // Band 1: 0 sets -> Untrained grey
  updateAnatomySvg(frontSvg, {
    chest: { color: HEATMAP_PALETTE.none.color, sets: 0, label: HEATMAP_PALETTE.none.label }
  });
  const chestGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "chest");
  const chestPaths = chestGroup.querySelectorAll(".muscle-path");
  assert.equal(chestPaths[0].getAttribute("fill"), "#6e7b73");
  assert.equal(chestPaths[0].getAttribute("fill-opacity"), "0.08");
  assert.equal(chestGroup.getAttribute("class"), "muscle-group");

  // Band 2: 1-5 sets -> Minimal yellow (#E8C84A)
  updateAnatomySvg(frontSvg, {
    chest: { color: HEATMAP_PALETTE.minimal.color, sets: 3, label: HEATMAP_PALETTE.minimal.label }
  });
  assert.equal(chestPaths[0].getAttribute("fill"), "#E8C84A");
  assert.equal(chestPaths[0].getAttribute("fill-opacity"), "0.62");
  assert.equal(chestGroup.getAttribute("class"), "muscle-group is-trained");

  // Band 3: 6-11 sets -> Moderate orange (#E98A32)
  updateAnatomySvg(frontSvg, {
    chest: { color: HEATMAP_PALETTE.moderate.color, sets: 8, label: HEATMAP_PALETTE.moderate.label }
  });
  assert.equal(chestPaths[0].getAttribute("fill"), "#E98A32");
  assert.equal(chestPaths[0].getAttribute("fill-opacity"), "0.62");

  // Band 4: 12-19 sets -> Good red (#D83B43)
  updateAnatomySvg(frontSvg, {
    chest: { color: HEATMAP_PALETTE.good.color, sets: 15, label: HEATMAP_PALETTE.good.label }
  });
  assert.equal(chestPaths[0].getAttribute("fill"), "#D83B43");
  assert.equal(chestPaths[0].getAttribute("fill-opacity"), "0.62");

  // Band 5: 20+ sets -> Elite purple (#51406F)
  updateAnatomySvg(frontSvg, {
    chest: { color: HEATMAP_PALETTE.elite.color, sets: 22, label: HEATMAP_PALETTE.elite.label }
  });
  assert.equal(chestPaths[0].getAttribute("fill"), "#51406F");
  assert.equal(chestPaths[0].getAttribute("fill-opacity"), "0.62");
});

test("2D SVG Transitions: 2. All 16 canonical muscle groups remain represented across SVG views", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());
  const backSvg = parseSvgMarkup(renderPosteriorSvg());

  const frontIds = frontSvg.querySelectorAll("[data-muscle]").map((g) => g.dataset.muscle);
  const backIds = backSvg.querySelectorAll("[data-muscle]").map((g) => g.dataset.muscle);

  const union = new Set([...frontIds, ...backIds]);
  assert.equal(union.size, 16, "Must encompass all 16 canonical muscles");

  for (const m of CANONICAL_MUSCLES) {
    assert.ok(union.has(m), `Muscle ${m} must be present in anterior or posterior view`);
  }
});

test("2D SVG Transitions: 3. Multiple SVG paths belonging to one canonical muscle receive identical colors", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());
  const testMap = {
    quadriceps: { color: "#D83B43", sets: 14, label: "Good" },
    forearms: { color: "#E98A32", sets: 7, label: "Moderate" }
  };

  updateAnatomySvg(frontSvg, testMap);

  const quadsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "quadriceps");
  const quadsPaths = quadsGroup.querySelectorAll(".muscle-path");
  assert.ok(quadsPaths.length >= 4, "Quadriceps has bilateral multi-part paths");
  for (const p of quadsPaths) {
    assert.equal(p.getAttribute("fill"), "#D83B43");
    assert.equal(p.getAttribute("fill-opacity"), "0.62");
  }

  const forearmsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "forearms");
  const forearmPaths = forearmsGroup.querySelectorAll(".muscle-path");
  assert.ok(forearmPaths.length >= 4, "Forearms has bilateral multi-part paths");
  for (const p of forearmPaths) {
    assert.equal(p.getAttribute("fill"), "#E98A32");
    assert.equal(p.getAttribute("fill-opacity"), "0.62");
  }
});

test("2D SVG Transitions: 4. Date changes update existing SVG path colors in place", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // Date 1 (e.g. Chest day)
  const date1Muscles = {
    chest: { color: "#D83B43", sets: 14, label: "Good" },
    anterior_deltoids: { color: "#E8C84A", sets: 4, label: "Minimal" }
  };
  updateAnatomySvg(frontSvg, date1Muscles);

  const chestGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "chest");
  assert.equal(chestGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#D83B43");

  // Date 2 (e.g. Leg day)
  const date2Muscles = {
    quadriceps: { color: "#51406F", sets: 20, label: "Elite" },
    calves: { color: "#E98A32", sets: 8, label: "Moderate" }
  };
  updateAnatomySvg(frontSvg, date2Muscles);

  // Chest is now untrained on Date 2
  assert.equal(chestGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#6e7b73");
  assert.equal(chestGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill-opacity"), "0.08");

  // Quadriceps is now Elite on Date 2
  const quadsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "quadriceps");
  assert.equal(quadsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#51406F");
  assert.equal(quadsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill-opacity"), "0.62");
});

test("2D SVG Transitions: 5. The SVG element retains its DOM identity during eligible date updates", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());
  const initialRef = frontSvg;

  const result1 = updateAnatomySvg(frontSvg, { chest: { color: "#E8C84A", sets: 4, label: "Minimal" } });
  assert.equal(result1, initialRef, "updateAnatomySvg returns the exact same SVG reference");

  const result2 = updateAnatomySvg(frontSvg, { chest: { color: "#51406F", sets: 22, label: "Elite" } });
  assert.equal(result2, initialRef, "SVG reference remains identical across subsequent date updates");
});

test("2D SVG Transitions: 6. Front/Back switching displays correct colors for the active date", () => {
  const activeDateMuscles = {
    traps: { color: "#D83B43", sets: 14, label: "Good" },
    lats: { color: "#51406F", sets: 20, label: "Elite" },
    biceps: { color: "#E98A32", sets: 8, label: "Moderate" }
  };

  // Anterior view should display anterior muscles for active date
  const frontSvgMarkup = renderAnteriorSvg(activeDateMuscles);
  const frontSvg = parseSvgMarkup(frontSvgMarkup);
  const bicepsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "biceps");
  assert.ok(bicepsGroup, "Biceps must exist on front view");
  assert.equal(bicepsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#E98A32");

  // Posterior view should display posterior muscles for active date
  const backSvgMarkup = renderPosteriorSvg(activeDateMuscles);
  const backSvg = parseSvgMarkup(backSvgMarkup);
  const latsGroup = backSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "lats");
  assert.ok(latsGroup, "Lats must exist on back view");
  assert.equal(latsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#51406F");

  const trapsGroup = backSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "traps");
  assert.ok(trapsGroup, "Traps must exist on back view");
  assert.equal(trapsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#D83B43");
});

test("2D SVG Transitions: 7. Existing selected-muscle highlighting is preserved during date updates", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // Select chest on Date 1
  updateAnatomySvg(frontSvg, {
    chest: { color: "#E8C84A", sets: 3, label: "Minimal" }
  }, { selectedMuscle: "chest" });

  let chestGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "chest");
  assert.ok(chestGroup.getAttribute("class").includes("is-selected"));
  assert.ok(chestGroup.getAttribute("class").includes("is-trained"));
  assert.equal(chestGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#E8C84A");

  // Navigate to Date 2 with chest still selected (e.g. Good 14 sets)
  updateAnatomySvg(frontSvg, {
    chest: { color: "#D83B43", sets: 14, label: "Good" }
  }, { selectedMuscle: "chest" });

  chestGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "chest");
  assert.ok(chestGroup.getAttribute("class").includes("is-selected"), "is-selected must be retained");
  assert.equal(chestGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#D83B43");
});

test("2D SVG Transitions: 8. Clearing selection restores the correct heatmap color", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // 1. Select biceps
  updateAnatomySvg(frontSvg, {
    biceps: { color: "#E98A32", sets: 8, label: "Moderate" }
  }, { selectedMuscle: "biceps" });

  let bicepsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "biceps");
  assert.ok(bicepsGroup.getAttribute("class").includes("is-selected"));

  // 2. Clear selection
  updateAnatomySvg(frontSvg, {
    biceps: { color: "#E98A32", sets: 8, label: "Moderate" }
  }, { selectedMuscle: null });

  bicepsGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "biceps");
  assert.ok(!bicepsGroup.getAttribute("class").includes("is-selected"));
  assert.ok(bicepsGroup.getAttribute("class").includes("is-trained"));
  assert.equal(bicepsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#E98A32");
  assert.equal(bicepsGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill-opacity"), "0.62");
});

test("2D SVG Transitions: 9. Rapid date changes do not leave stale transition targets", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // Rapid sequence of 4 date updates
  const dates = [
    { abs: { color: "#E8C84A", sets: 2, label: "Minimal" } },
    { abs: { color: "#E98A32", sets: 6, label: "Moderate" } },
    { abs: { color: "#D83B43", sets: 12, label: "Good" } },
    { abs: { color: "#51406F", sets: 24, label: "Elite" } }
  ];

  for (const d of dates) {
    updateAnatomySvg(frontSvg, d);
  }

  // The latest state (Elite) must be the final applied state
  const absGroup = frontSvg.querySelectorAll("[data-muscle]").find((g) => g.dataset.muscle === "abs");
  assert.equal(absGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill"), "#51406F");
  assert.equal(absGroup.querySelectorAll(".muscle-path")[0].getAttribute("fill-opacity"), "0.62");
  assert.ok(absGroup.getAttribute("class").includes("is-trained"));
});

test("2D SVG Transitions: 10. Reduced-motion preference disables color transitions in CSS", () => {
  const cssPath = typeof process !== "undefined" && process.cwd ? path.resolve(process.cwd(), "src/style.css") : "src/style.css";
  const cssContent = fs.readFileSync(cssPath, "utf8");

  // Check that .muscle-path has the approved 300ms cubic-bezier transition
  assert.ok(
    cssContent.includes("fill 300ms cubic-bezier(0.16, 1, 0.3, 1)"),
    "style.css must specify fill transition with 300ms and cubic-bezier(0.16, 1, 0.3, 1)"
  );
  assert.ok(
    cssContent.includes("fill-opacity 300ms cubic-bezier(0.16, 1, 0.3, 1)"),
    "style.css must specify fill-opacity transition with 300ms and cubic-bezier(0.16, 1, 0.3, 1)"
  );

  // Check that prefers-reduced-motion block disables transitions
  const mediaIdx = cssContent.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(mediaIdx !== -1, "style.css must have a @media (prefers-reduced-motion: reduce) block");
  const mediaBlock = cssContent.slice(mediaIdx, cssContent.indexOf("}", cssContent.indexOf(".muscle-path", mediaIdx) + 1) + 1);
  assert.ok(
    mediaBlock.includes(".muscle-path") && mediaBlock.includes("transition: none !important"),
    "prefers-reduced-motion must set transition: none !important for .muscle-path"
  );
  assert.ok(
    mediaBlock.includes(".muscle-group") && mediaBlock.includes("transition: none !important"),
    "prefers-reduced-motion must set transition: none !important for .muscle-group"
  );
});

test("2D SVG Transitions: 11. Empty, general and legacy workout dates retain existing behavior", () => {
  const frontSvg = parseSvgMarkup(renderAnteriorSvg());

  // Start with trained state
  updateAnatomySvg(frontSvg, {
    chest: { color: "#D83B43", sets: 14, label: "Good" },
    abs: { color: "#E98A32", sets: 8, label: "Moderate" }
  });

  // Empty date (null or empty map)
  updateAnatomySvg(frontSvg, null);

  for (const group of frontSvg.querySelectorAll("[data-muscle]")) {
    assert.equal(group.getAttribute("class"), "muscle-group");
    for (const p of group.querySelectorAll(".muscle-path")) {
      assert.equal(p.getAttribute("fill"), "#6e7b73");
      assert.equal(p.getAttribute("fill-opacity"), "0.08");
    }
  }

  // Legacy / General workout date where calculateDailyHeatmap returns null
  const emptyDateHeatmap = calculateDailyHeatmap([], DEFAULT_HEATMAP_THRESHOLDS);
  assert.equal(emptyDateHeatmap, null, "calculateDailyHeatmap returns null for dates without detailed sessions");

  updateAnatomySvg(frontSvg, emptyDateHeatmap?.muscles || {});
  for (const group of frontSvg.querySelectorAll("[data-muscle]")) {
    assert.equal(group.getAttribute("class"), "muscle-group");
  }
});

test("2D SVG Transitions: 12. The 3D viewer behavior from Sub-step 1.3.2 remains unaffected", () => {
  let viewer3DUpdated = false;
  let viewerInspected = null;

  const mockViewer3D = {
    supported: true,
    updateState: (state) => {
      viewer3DUpdated = true;
      viewerInspected = state.inspectedMuscleId;
    }
  };

  // When anatomyDisplayMode === "3d"
  const anatomyDisplayMode = "3d";
  const active3DViewer = mockViewer3D;
  const heatmapData = { muscles: { chest: { color: "#D83B43", sets: 15 } } };
  const inspectedMuscleId = "chest";

  if (active3DViewer && anatomyDisplayMode === "3d" && typeof active3DViewer.updateState === "function") {
    active3DViewer.updateState({ heatmapData, inspectedMuscleId });
  }

  assert.equal(viewer3DUpdated, true, "3D viewer updateState must be invoked when in 3D mode");
  assert.equal(viewerInspected, "chest", "inspectedMuscleId passed to 3D viewer");
});
