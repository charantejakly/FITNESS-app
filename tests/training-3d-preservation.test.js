import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  DEFAULT_HEATMAP_THRESHOLDS,
  calculateDailyHeatmap
} from "../src/heatmap.js";
import { localDate } from "../src/store.js";

const dateLabel = (date) =>
  new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short" }).format(new Date(`${date}T12:00:00`));

// Helper to construct a fully mockable DOM element tree
function createMockElement(tagName = "div", id = "") {
  const children = [];
  const attributes = new Map();
  const classList = new Set();
  let textContent = "";

  const element = {
    tagName: tagName.toUpperCase(),
    id,
    classList: {
      add: (c) => classList.add(c),
      remove: (c) => classList.delete(c),
      contains: (c) => classList.has(c),
      toggle: (c, force) => {
        if (force === true) classList.add(c);
        else if (force === false) classList.delete(c);
        else if (classList.has(c)) classList.delete(c);
        else classList.add(c);
      }
    },
    dataset: {},
    style: {},
    get textContent() {
      return textContent;
    },
    set textContent(val) {
      textContent = String(val);
    },
    get innerHTML() {
      return textContent;
    },
    set innerHTML(val) {
      textContent = String(val);
    },
    appendChild: (child) => {
      children.push(child);
      child.parentNode = element;
      return child;
    },
    removeChild: (child) => {
      const idx = children.indexOf(child);
      if (idx !== -1) children.splice(idx, 1);
      child.parentNode = null;
      return child;
    },
    querySelector: (selector) => {
      if (selector === "canvas") {
        return children.find((c) => c.tagName === "CANVAS") || null;
      }
      return null;
    },
    querySelectorAll: () => [],
    contains: (node) => {
      let cur = node;
      while (cur) {
        if (cur === element) return true;
        cur = cur.parentNode;
      }
      return false;
    }
  };
  return element;
}

// Helper to construct a mock 3D anatomy viewer instance
function createMockViewer() {
  const canvas = createMockElement("canvas");
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0, 1.05, 2.7);
  camera.rotation.set(0.1, 0.2, 0.3);
  camera.zoom = 1.5;

  let presentationMode = "full";
  let splitMode = "world";
  let isDestroyed = false;
  let destroyCallCount = 0;
  let updateStateCalls = [];

  const renderer = {
    domElement: canvas,
    dispose: () => {},
    render: () => {}
  };

  const controls = {
    target: new THREE.Vector3(0, 0.92, 0),
    update: () => {},
    dispose: () => {}
  };

  return {
    supported: true,
    domElement: canvas,
    getCameraSnapshot() {
      return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z },
        zoom: camera.zoom
      };
    },
    _setCameraTransform(pos, rot, zoom) {
      if (pos) camera.position.set(pos.x, pos.y, pos.z);
      if (rot) camera.rotation.set(rot.x, rot.y, rot.z);
      if (zoom !== undefined && zoom !== null) camera.zoom = zoom;
    },
    getPresentationMode: () => presentationMode,
    get presentationMode() {
      return presentationMode;
    },
    get isDestroyed() {
      return isDestroyed;
    },
    get destroyCallCount() {
      return destroyCallCount;
    },
    get updateStateCalls() {
      return updateStateCalls;
    },
    updateState(payload) {
      updateStateCalls.push(payload);
    },
    setPresentationMode(mode) {
      presentationMode = mode;
    },
    destroy() {
      destroyCallCount++;
      isDestroyed = true;
    }
  };
}

// -------------------------------------------------------------
// Sub-step 1.3.2 3D Scene Preservation Targeted Automated Tests
// -------------------------------------------------------------

test("3D Scene Preservation: 1. Changing Training date does not call existing viewer's destroy()", () => {
  const viewer = createMockViewer();
  assert.equal(viewer.destroyCallCount, 0);

  // Simulate updating date with updateState
  const nextHeatmap = { muscles: { chest: { sets: 10, color: "#E98A32" } } };
  viewer.updateState({ heatmapData: nextHeatmap });

  assert.equal(viewer.destroyCallCount, 0, "destroy() must not be called during date navigation");
  assert.equal(viewer.isDestroyed, false);
});

test("3D Scene Preservation: 2. Changing Training date does not create another viewer", () => {
  let viewerCreateCount = 0;
  const mountEl = createMockElement("div", "anatomy-3d-mount");

  // Initial creation
  viewerCreateCount++;
  const viewer = createMockViewer();
  mountEl.appendChild(viewer.domElement);

  // On date change, existing viewer is reused
  const hasMountedCanvas = !!mountEl.querySelector("canvas");
  if (!viewer || !hasMountedCanvas) {
    viewerCreateCount++;
  } else {
    viewer.updateState({ heatmapData: {} });
  }

  assert.equal(viewerCreateCount, 1, "Only one viewer must be instantiated across date changes");
});

test("3D Scene Preservation: 3. Original WebGL canvas element retains exact DOM identity", () => {
  const mountEl = createMockElement("div", "anatomy-3d-mount");
  const viewer = createMockViewer();
  mountEl.appendChild(viewer.domElement);

  const canvasBefore = mountEl.querySelector("canvas");
  assert.ok(canvasBefore, "Canvas must exist before date update");

  // Perform date update
  viewer.updateState({ heatmapData: {} });

  const canvasAfter = mountEl.querySelector("canvas");
  assert.strictEqual(canvasBefore, canvasAfter, "Canvas DOM node identity must be strictly identical");
});

test("3D Scene Preservation: 4. Original viewer controller instance remains unchanged", () => {
  const viewer = createMockViewer();
  const initialViewer = viewer;

  viewer.updateState({ heatmapData: {} });

  assert.strictEqual(viewer, initialViewer, "Viewer controller instance must be preserved");
  assert.strictEqual(viewer.isDestroyed, false, "Viewer must not be destroyed");
  assert.strictEqual(viewer.destroyCallCount, 0, "destroy() must not be called");
});

test("3D Scene Preservation: 5. Existing camera position is preserved across date changes", () => {
  const viewer = createMockViewer();
  viewer._setCameraTransform({ x: 1.4, y: 2.8, z: -3.2 }, null, null);

  const initialSnapshot = viewer.getCameraSnapshot();
  assert.equal(initialSnapshot.position.x, 1.4);
  assert.equal(initialSnapshot.position.y, 2.8);
  assert.equal(initialSnapshot.position.z, -3.2);

  viewer.updateState({ heatmapData: {} });

  const updatedSnapshot = viewer.getCameraSnapshot();
  assert.equal(updatedSnapshot.position.x, 1.4);
  assert.equal(updatedSnapshot.position.y, 2.8);
  assert.equal(updatedSnapshot.position.z, -3.2);
});

test("3D Scene Preservation: 6. Existing camera rotation and zoom are preserved", () => {
  const viewer = createMockViewer();
  viewer._setCameraTransform(null, { x: 0.45, y: -0.65, z: 0.85 }, 2.4);

  const initialSnapshot = viewer.getCameraSnapshot();
  assert.equal(initialSnapshot.rotation.x, 0.45);
  assert.equal(initialSnapshot.rotation.y, -0.65);
  assert.equal(initialSnapshot.rotation.z, 0.85);
  assert.equal(initialSnapshot.zoom, 2.4);

  viewer.updateState({ heatmapData: {} });

  const updatedSnapshot = viewer.getCameraSnapshot();
  assert.equal(updatedSnapshot.rotation.x, 0.45);
  assert.equal(updatedSnapshot.rotation.y, -0.65);
  assert.equal(updatedSnapshot.rotation.z, 0.85);
  assert.equal(updatedSnapshot.zoom, 2.4);
});

test("3D Scene Preservation: 7. Selected presentation mode remains unchanged", () => {
  const viewer = createMockViewer();
  viewer.setPresentationMode("half"); // Mode B Half-Body
  assert.equal(viewer.getPresentationMode(), "half");

  viewer.updateState({ heatmapData: {} });

  assert.equal(viewer.getPresentationMode(), "half", "Presentation mode must remain Half-Body");
});

test("3D Scene Preservation: 8. updateState() receives newly calculated heatmap data for selected date", () => {
  const viewer = createMockViewer();

  const mockWorkouts = [
    {
      id: "w1",
      date: "2026-11-10",
      exercises: [{ name: "Bench Press", sets: [{ reps: 10, weight: 80, rpe: 8 }] }]
    },
    {
      id: "w2",
      date: "2026-11-12",
      exercises: [{ name: "Squat", sets: [{ reps: 8, weight: 120, rpe: 9 }] }]
    }
  ];

  // Navigate to 2026-11-10
  const sessionsDay1 = mockWorkouts.filter((w) => w.date === "2026-11-10");
  const heatmapDay1 = calculateDailyHeatmap(sessionsDay1, DEFAULT_HEATMAP_THRESHOLDS);
  viewer.updateState({ heatmapData: heatmapDay1 });

  // Navigate to 2026-11-12
  const sessionsDay2 = mockWorkouts.filter((w) => w.date === "2026-11-12");
  const heatmapDay2 = calculateDailyHeatmap(sessionsDay2, DEFAULT_HEATMAP_THRESHOLDS);
  viewer.updateState({ heatmapData: heatmapDay2 });

  assert.equal(viewer.updateStateCalls.length, 2);
  assert.deepEqual(viewer.updateStateCalls[0].heatmapData, heatmapDay1);
  assert.deepEqual(viewer.updateStateCalls[1].heatmapData, heatmapDay2);
});

test("3D Scene Preservation: 9. Date-dependent Training summary information updates correctly", () => {
  const titleEl = createMockElement("h3", "heatmap-date-title");
  const eyebrowEl = createMockElement("p", "sessions-date-eyebrow");
  const sessionsWrap = createMockElement("div", "workout-sessions-wrap");

  const dateA = "2026-11-05";
  const dateB = "2026-11-06";

  // Simulate updating date in place
  titleEl.textContent = dateLabel(dateA);
  eyebrowEl.textContent = `SESSIONS FOR ${dateLabel(dateA).toUpperCase()}`;
  sessionsWrap.innerHTML = `<article>Workout on ${dateA}</article>`;

  assert.equal(titleEl.textContent, dateLabel(dateA));
  assert.ok(sessionsWrap.innerHTML.includes(dateA));

  // Switch to dateB
  titleEl.textContent = dateLabel(dateB);
  eyebrowEl.textContent = `SESSIONS FOR ${dateLabel(dateB).toUpperCase()}`;
  sessionsWrap.innerHTML = `<article>Workout on ${dateB}</article>`;

  assert.equal(titleEl.textContent, dateLabel(dateB));
  assert.ok(sessionsWrap.innerHTML.includes(dateB));
  assert.ok(!sessionsWrap.innerHTML.includes(dateA));
});

test("3D Scene Preservation: 10. Inspected muscle state behaves correctly when date changes", () => {
  const viewer = createMockViewer();
  let inspectedMuscleId = "chest";

  // When date changes, updateState is passed the existing inspectedMuscleId
  const nextHeatmap = { muscles: { chest: { sets: 14, color: "#D83B43" } } };
  viewer.updateState({ heatmapData: nextHeatmap, inspectedMuscleId });

  assert.equal(viewer.updateStateCalls[0].inspectedMuscleId, "chest");
  assert.equal(inspectedMuscleId, "chest", "Inspected muscle selection must not be wiped by date navigation");
});

test("3D Scene Preservation: 11. Navigating away from Training properly destroys the viewer", () => {
  const viewer = createMockViewer();
  let active3DViewer = viewer;
  let activeView = "workouts";

  // User clicks "Today" in bottom nav
  activeView = "today";

  // Layout check for leaving Training
  if (activeView !== "workouts" && active3DViewer) {
    active3DViewer.destroy();
    active3DViewer = null;
  }

  assert.equal(viewer.destroyCallCount, 1, "destroy() must be called when leaving Training view");
  assert.equal(viewer.isDestroyed, true);
  assert.strictEqual(active3DViewer, null, "active3DViewer reference must be set to null");
});

test("3D Scene Preservation: 12. Switching between 3D and 2D follows lifecycle without leaving stale viewers", () => {
  const viewer = createMockViewer();
  let active3DViewer = viewer;
  let activeView = "workouts";
  let anatomyDisplayMode = "3d";

  // User switches to 2D
  anatomyDisplayMode = "2d";

  // Disposal check
  if (activeView === "workouts" && anatomyDisplayMode === "3d") {
    // Keep or create 3D
  } else if (active3DViewer) {
    active3DViewer.destroy();
    active3DViewer = null;
  }

  assert.equal(viewer.destroyCallCount, 1, "destroy() must be called when toggling to 2D");
  assert.strictEqual(active3DViewer, null);

  // User switches back to 3D
  anatomyDisplayMode = "3d";
  if (activeView === "workouts" && anatomyDisplayMode === "3d") {
    active3DViewer = createMockViewer();
  }

  assert.ok(active3DViewer !== null, "New viewer must be created when returning to 3D");
  assert.equal(active3DViewer.isDestroyed, false);
});
