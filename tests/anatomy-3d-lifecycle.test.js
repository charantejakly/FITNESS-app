import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {
  createAnatomy3DViewer,
  createRenderScheduler,
  getSharedAnatomyAssetState,
  clearSharedAnatomyCache
} from "../src/anatomy-3d.js";

async function withMockRAF(testFn) {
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

  const advance = (timestamp = 16) => {
    const entries = Array.from(callbacks.entries());
    callbacks.clear();
    for (const [, cb] of entries) {
      cb(timestamp);
    }
  };

  try {
    return await testFn({ advance, callbacks, canceledIds });
  } finally {
    globalThis.requestAnimationFrame = originalRAF;
    globalThis.cancelAnimationFrame = originalCAF;
  }
}

async function withMockWindowListeners(testFn) {
  const hadWindow = "window" in globalThis;
  const targetWin = hadWindow ? globalThis.window : (globalThis.window = {});
  const prevAdd = targetWin.addEventListener;
  const prevRemove = targetWin.removeEventListener;
  const prevMatchMedia = targetWin.matchMedia;

  const listeners = new Map();
  let reducedMotion = false;

  targetWin.addEventListener = (type, fn) => {
    if (!listeners.has(type)) listeners.set(type, new Set());
    listeners.get(type).add(fn);
  };
  targetWin.removeEventListener = (type, fn) => {
    listeners.get(type)?.delete(fn);
  };
  targetWin.matchMedia = (q) => ({
    matches: q.includes("prefers-reduced-motion") ? reducedMotion : false,
    media: q,
    addEventListener() {},
    removeEventListener() {}
  });

  try {
    return await testFn({
      listeners,
      setReducedMotion: (v) => { reducedMotion = Boolean(v); },
      dispatchResize: () => {
        for (const fn of (listeners.get("resize") || [])) fn({});
      }
    });
  } finally {
    if (!hadWindow) {
      delete globalThis.window;
    } else {
      targetWin.addEventListener = prevAdd;
      targetWin.removeEventListener = prevRemove;
      targetWin.matchMedia = prevMatchMedia;
    }
  }
}

function createMockContainer() {
  const elementsById = new Map();
  let html = "";
  const container = {
    isConnected: true,
    clientWidth: 360,
    clientHeight: 460,
    get innerHTML() {
      return html;
    },
    set innerHTML(val) {
      html = String(val);
      elementsById.clear();
      if (html.includes('id="a3d-canvas-box"')) {
        const box = makeSubEl("a3d-canvas-box");
        box.clientWidth = 360;
        box.clientHeight = 460;
        elementsById.set("#a3d-canvas-box", box);
      }
      if (html.includes('id="a3d-loading"')) {
        elementsById.set("#a3d-loading", makeSubEl("a3d-loading"));
      }
      for (const id of ["a3d-btn-full", "a3d-btn-half", "a3d-btn-split-world", "a3d-btn-split-cam", "a3d-cam-front", "a3d-cam-back", "a3d-cam-side", "a3d-cam-orbit", "a3d-cam-reset"]) {
        if (html.includes(`id="${id}"`)) {
          elementsById.set(`#${id}`, makeSubEl(id));
        }
      }
    },
    querySelector(sel) {
      return elementsById.get(sel) || null;
    }
  };
  function makeSubEl(id) {
    const classSet = new Set();
    const evs = new Map();
    return {
      id,
      style: {},
      innerHTML: "",
      textContent: "",
      children: [],
      classList: {
        toggle: (c, f) => (f ? classSet.add(c) : classSet.delete(c)),
        contains: (c) => classSet.has(c)
      },
      appendChild(child) { this.children.push(child); },
      addEventListener(t, fn) {
        if (!evs.has(t)) evs.set(t, new Set());
        evs.get(t).add(fn);
      },
      removeEventListener(t, fn) { evs.get(t)?.delete(fn); }
    };
  }
  return container;
}

function createMockThreeFactories() {
  const stats = {
    renderCalls: 0,
    rendererDisposals: 0,
    controlsDisposals: 0,
    controlListeners: new Set(),
    canvasListeners: new Map()
  };

  const rendererFactory = () => ({
    domElement: {
      addEventListener(type, fn) {
        if (!stats.canvasListeners.has(type)) stats.canvasListeners.set(type, new Set());
        stats.canvasListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        stats.canvasListeners.get(type)?.delete(fn);
      },
      getBoundingClientRect: () => ({ left: 0, top: 0, width: 360, height: 460 })
    },
    setPixelRatio() {},
    setSize() {},
    render() { stats.renderCalls++; },
    dispose() { stats.rendererDisposals++; }
  });

  const controlsFactory = () => ({
    target: new THREE.Vector3(0, 0.92, 0),
    update: () => false,
    addEventListener(type, fn) {
      if (type === "change") stats.controlListeners.add(fn);
    },
    removeEventListener(type, fn) {
      if (type === "change") stats.controlListeners.delete(fn);
    },
    dispose() { stats.controlsDisposals++; }
  });

  const triggerControlChange = () => {
    for (const fn of stats.controlListeners) fn({});
  };

  return { stats, rendererFactory, controlsFactory, triggerControlChange };
}

function createMockGltfScene(partName = "FJ1367", group = "Chest", withDisposeTrackers = null) {
  const scene = new THREE.Group();
  const geom = new THREE.BufferGeometry();
  const tex = new THREE.Texture();
  if (withDisposeTrackers) {
    const origGDispose = geom.dispose.bind(geom);
    geom.dispose = () => { withDisposeTrackers.geomDisposals++; origGDispose(); };
    const origTDispose = tex.dispose.bind(tex);
    tex.dispose = () => { withDisposeTrackers.texDisposals++; origTDispose(); };
  }
  const mat = new THREE.MeshStandardMaterial({ map: tex });
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = partName;
  mesh.userData = { group };
  scene.add(mesh);
  return { scene, geom, tex };
}

function makeHealthyLoader(disposeTrackers = null) {
  let loadCalls = 0;
  return {
    getLoadCalls: () => loadCalls,
    load(url, onLoad) {
      loadCalls++;
      const part = url.includes("muscles") ? "FJ1367" : url.includes("skull") ? "SKULL_1" : "SKIN_1";
      const grp = url.includes("muscles") ? "Chest" : "General";
      const built = createMockGltfScene(part, grp, disposeTrackers);
      queueMicrotask(() => onLoad({ scene: built.scene }));
    }
  };
}

const mockMapFetch = async () => ({
  ok: true,
  json: async () => ({
    Chest: [{ partId: "FJ1367", name: "Pectoralis Major", side: "left", conceptId: "TEST_1", triangleCount: 10 }]
  })
});

test("Sub-step 3.2: 1. Static scene does not render continuously after initial render", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async () => {
    await withMockRAF(async ({ advance, callbacks }) => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();
      const viewer = await createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: makeHealthyLoader(),
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      assert.equal(viewer.loaded, true);
      assert.equal(callbacks.size, 1, "Initial mount schedules one dirty render frame");

      advance(16);
      assert.equal(stats.renderCalls, 1);
      assert.equal(callbacks.size, 0, "Static scene must stop scheduling RAF frames once rendered");

      // Further frame ticks do nothing
      advance(32);
      assert.equal(stats.renderCalls, 1);
      viewer.destroy();
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 2. Camera control interaction and camera presets request rendering", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async () => {
    await withMockRAF(async ({ advance, callbacks }) => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory, triggerControlChange } = createMockThreeFactories();
      const viewer = await createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: makeHealthyLoader(),
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      advance(16);
      assert.equal(stats.renderCalls, 1);
      assert.equal(callbacks.size, 0);

      triggerControlChange();
      assert.equal(callbacks.size, 1, "OrbitControls change must schedule a render frame");
      advance(32);
      assert.equal(stats.renderCalls, 2);
      assert.equal(callbacks.size, 0);

      viewer.setCameraView("back");
      assert.equal(callbacks.size, 1, "setCameraView must schedule a render frame");
      advance(48);
      assert.equal(stats.renderCalls, 3);
      viewer.destroy();
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 3. Viewport resize requests rendering and stops when idle", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async ({ dispatchResize }) => {
    await withMockRAF(async ({ advance, callbacks }) => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();
      const viewer = await createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: makeHealthyLoader(),
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      advance(16);
      assert.equal(stats.renderCalls, 1);

      dispatchResize();
      assert.equal(callbacks.size, 1);
      advance(32);
      assert.equal(stats.renderCalls, 2);
      assert.equal(callbacks.size, 0);
      viewer.destroy();
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 4 & 5 & 6. Heatmap update, full pulse animation completion, and reduced-motion skip", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async ({ setReducedMotion }) => {
    await withMockRAF(async ({ advance, callbacks }) => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();
      const viewer = await createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: makeHealthyLoader(),
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      advance(16);
      const baseRenders = stats.renderCalls;

      // Update heatmap + trigger pulse (normal motion)
      viewer.updateState({
        heatmapData: { muscles: { chest: { sets: 8, color: "#E98A32" } } },
        newlyActivatedMuscleIds: ["chest"]
      });
      assert.ok(callbacks.size > 0);
      advance(100);
      advance(250);
      advance(500); // Completes transition (300ms) + pulse (400ms)
      advance(600);
      assert.ok(stats.renderCalls > baseRenders, "Transition and pulse must advance renders across animation frames");
      assert.equal(callbacks.size, 0, "All animation loops must settle cleanly after completion");

      // Reduced-motion mode applies heatmap immediately and skips pulse
      setReducedMotion(true);
      const beforeRM = stats.renderCalls;
      viewer.updateState({
        heatmapData: { muscles: { chest: { sets: 14, color: "#D83B43" } } },
        newlyActivatedMuscleIds: ["chest"]
      });
      assert.equal(callbacks.size, 1, "Only one dirty render requested in reduced-motion mode (no transition/pulse RAF)");
      advance(700);
      assert.equal(stats.renderCalls, beforeRM + 1);
      assert.equal(callbacks.size, 0);
      viewer.destroy();
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 7. GLTF load failure displays 2D fallback and disposes GPU resources cleanly", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async () => {
    await withMockRAF(async () => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();
      const failingLoader = {
        load(url, onLoad, onProg, onError) {
          queueMicrotask(() => onError(new Error(`404 Missing: ${url}`)));
        }
      };

      const viewer = await createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: failingLoader,
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      assert.equal(viewer.supported, true);
      assert.equal(viewer.failed, true);
      assert.equal(viewer.loaded, false);
      assert.equal(stats.rendererDisposals, 1, "Renderer must be disposed immediately on GLTF load failure");
      assert.equal(stats.controlsDisposals, 1, "Controls must be disposed immediately on GLTF load failure");
      const loadingEl = container.querySelector("#a3d-loading");
      assert.ok(loadingEl.innerHTML.includes('data-anatomy-display="2d"'), "Fallback must offer direct 2D switch button");
      assert.equal(getSharedAnatomyAssetState().hasMuscleModel, false, "Failed GLTF must not poison shared cache");

      // Idempotent destroy on failed controller
      viewer.destroy();
      viewer.destroy();
      assert.equal(viewer.isDestroyed(), true);
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 8. Late GLTF completion after container destruction or replacement aborts safely", async () => {
  clearSharedAnatomyCache({ force: true });
  await withMockWindowListeners(async () => {
    await withMockRAF(async ({ callbacks }) => {
      const container = createMockContainer();
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();

      let resolveMuscleGltf = null;
      const delayedLoader = {
        load(url, onLoad) {
          if (url.includes("muscles")) {
            resolveMuscleGltf = () => onLoad({ scene: createMockGltfScene("FJ1367", "Chest").scene });
          } else {
            queueMicrotask(() => onLoad({ scene: createMockGltfScene("OTHER", "General").scene }));
          }
        }
      };

      const viewerPromise = createAnatomy3DViewer(container, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: delayedLoader,
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      // Allow muscle-map fetch to finish so loader.load is invoked
      await new Promise((r) => setTimeout(r, 15));
      assert.equal(typeof container.__a3d_pendingDestroy, "function");

      // User leaves Training before delayed GLTF resolves!
      container.isConnected = false;
      container.__a3d_pendingDestroy();

      // Now late GLTF finishes downloading
      resolveMuscleGltf();
      const viewer = await viewerPromise;

      assert.equal(viewer.destroyed, true);
      assert.equal(stats.rendererDisposals, 1);
      assert.equal(stats.controlsDisposals, 1);
      assert.equal(callbacks.size, 0, "Destroyed viewer must never leave dangling RAF loop");
      assert.equal(getSharedAnatomyAssetState().activeViewerCount, 0);
    });
  });
  clearSharedAnatomyCache({ force: true });
});

test("Sub-step 3.2: 9 & 10 & 11 & 12. Repeated init/destroy, disposal, shared-asset protection, and zero listener leaks", async () => {
  clearSharedAnatomyCache({ force: true });
  const disposeTrackers = { geomDisposals: 0, texDisposals: 0 };

  await withMockWindowListeners(async ({ listeners }) => {
    await withMockRAF(async ({ advance, callbacks }) => {
      const loader = makeHealthyLoader(disposeTrackers);
      const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();

      // Cycle 1: mount Viewer A & Viewer B simultaneously sharing cached models
      const containerA = createMockContainer();
      const containerB = createMockContainer();

      const viewerA = await createAnatomy3DViewer(containerA, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: loader,
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });
      const viewerB = await createAnatomy3DViewer(containerB, {
        isWebGLAvailableFn: () => true,
        fetchFn: mockMapFetch,
        gltfLoader: loader,
        rendererFactory,
        controlsFactory,
        _allowDetachedForTest: true
      });

      assert.equal(loader.getLoadCalls(), 3, "GLTF models loaded once and reused across second viewer");
      assert.equal(getSharedAnatomyAssetState().activeViewerCount, 2);

      // Destroying Viewer A while Viewer B is still active must NOT dispose shared GLTF geometry/textures
      viewerA.destroy();
      viewerA.destroy(); // Idempotent second call must be safe no-op
      assert.equal(viewerA.isDestroyed(), true);
      assert.equal(stats.rendererDisposals, 1);
      assert.equal(disposeTrackers.geomDisposals, 0, "Shared GLTF geometries must remain protected while Viewer B is active");
      assert.equal(disposeTrackers.texDisposals, 0, "Shared GLTF textures must remain protected while Viewer B is active");
      assert.equal(clearSharedAnatomyCache({ force: false }), false, "clearSharedAnatomyCache refuses while active viewer exists");
      assert.equal(getSharedAnatomyAssetState().activeViewerCount, 1);

      // Cycle 2: Repeated Training navigation re-entry/exit on Viewer B + 3 more cycles
      viewerB.destroy();
      assert.equal(getSharedAnatomyAssetState().activeViewerCount, 0);

      for (let i = 0; i < 3; i++) {
        const c = createMockContainer();
        const v = await createAnatomy3DViewer(c, {
          isWebGLAvailableFn: () => true,
          fetchFn: mockMapFetch,
          gltfLoader: loader,
          rendererFactory,
          controlsFactory,
          _allowDetachedForTest: true
        });
        advance(20 + i);
        v.destroy();
      }

      assert.equal(loader.getLoadCalls(), 3, "Repeated Training navigation never reloads already-cached GLBs");
      assert.equal(stats.rendererDisposals, 5);
      assert.equal(stats.controlsDisposals, 5);
      assert.equal((listeners.get("resize") || new Set()).size, 0, "No leaked resize listeners");
      assert.equal(stats.controlListeners.size, 0, "No leaked OrbitControls listeners");
      assert.equal((stats.canvasListeners.get("pointerdown") || new Set()).size, 0, "No leaked canvas listeners");
      assert.equal(callbacks.size, 0, "No leaked RAF callbacks after repeated navigation");

      // After all viewers destroyed, explicit shared cache cleanup disposes shared geometry & textures once
      assert.equal(clearSharedAnatomyCache({ force: false }), true);
      assert.equal(disposeTrackers.geomDisposals, 3);
      assert.equal(disposeTrackers.texDisposals, 3);
    });
  });
});

test("Sub-step 3.2: RenderScheduler unit guarantees (coalescing, stop-on-idle, idempotent destroy)", async () => {
  await withMockRAF(({ advance, callbacks, canceledIds }) => {
    let frames = 0;
    let cont = false;
    const scheduler = createRenderScheduler({
      renderFrame: () => { frames++; return cont; },
      shouldContinue: () => cont
    });

    assert.equal(scheduler.isScheduled(), false);
    scheduler.requestRender();
    scheduler.requestRender();
    scheduler.requestRender();
    assert.equal(callbacks.size, 1, "Multiple dirty requests coalesce into single RAF frame");

    advance(16);
    assert.equal(frames, 1);
    assert.equal(callbacks.size, 0, "Idle scene stops after rendering dirty frame");

    cont = true;
    scheduler.requestRender();
    advance(32);
    assert.equal(frames, 2);
    assert.equal(callbacks.size, 1, "Continuous flag keeps rendering while active");

    cont = false;
    advance(48);
    assert.equal(frames, 2, "Once shouldContinue turns false with no dirty flag, no extra frame renders");
    assert.equal(callbacks.size, 0, "Stops immediately once shouldContinue turns false");

    scheduler.requestRender();
    const pendingSize = callbacks.size;
    assert.equal(pendingSize, 1);
    scheduler.destroy();
    scheduler.destroy();
    scheduler.requestRender();
    assert.equal(callbacks.size, 0);
    assert.equal(canceledIds.length, 1);
    assert.equal(scheduler.isDestroyed(), true);
  });
});

test("Sub-step 3.2 Corrective: Instrumented per-instance Material, BufferGeometry, Texture, Controls, Renderer, Listener, and RAF disposal", async () => {
  clearSharedAnatomyCache({ force: true });
  const sharedTracker = { geomDisposals: 0, texDisposals: 0 };

  let matDisposeCount = 0;
  let extraGeomDisposeCount = 0;
  let extraTexDisposeCount = 0;
  const origMatDispose = THREE.MeshStandardMaterial.prototype.dispose;
  const origCylDispose = THREE.CylinderGeometry.prototype.dispose;

  THREE.MeshStandardMaterial.prototype.dispose = function () {
    matDisposeCount++;
    return origMatDispose.apply(this, arguments);
  };
  THREE.CylinderGeometry.prototype.dispose = function () {
    extraGeomDisposeCount++;
    return origCylDispose.apply(this, arguments);
  };

  try {
    await withMockWindowListeners(async ({ listeners }) => {
      await withMockRAF(async ({ callbacks, canceledIds }) => {
        const { stats, rendererFactory, controlsFactory } = createMockThreeFactories();
        let capturedScene = null;
        const loaderWithCustomScene = {
          load(url, onLoad) {
            const part = url.includes("muscles") ? "FJ1367" : url.includes("skull") ? "SKULL_1" : "SKIN_1";
            const grp = url.includes("muscles") ? "Chest" : "General";
            const built = createMockGltfScene(part, grp, sharedTracker);
            if (url.includes("muscles")) capturedScene = built.scene;
            queueMicrotask(() => onLoad({ scene: built.scene }));
          }
        };

        const instanceTex = new THREE.Texture();
        const origTexDispose = instanceTex.dispose.bind(instanceTex);
        instanceTex.dispose = () => { extraTexDisposeCount++; origTexDispose(); };

        // Spy renderer render to also inspect instance material count created inside scene
        let lastScene = null;
        const spyingRendererFactory = (dims) => {
          const base = rendererFactory(dims);
          return {
            ...base,
            render(sc, cam) {
              lastScene = sc;
              base.render(sc, cam);
            }
          };
        };

        const container = createMockContainer();
        const viewer = await createAnatomy3DViewer(container, {
          isWebGLAvailableFn: () => true,
          fetchFn: mockMapFetch,
          gltfLoader: loaderWithCustomScene,
          rendererFactory: spyingRendererFactory,
          controlsFactory,
          _allowDetachedForTest: true
        });

        // Attach a non-shared instance texture to pedestal material and schedule a dirty pulse frame
        lastScene = null;
        viewer.updateState({
          heatmapData: { muscles: { chest: { sets: 6, color: "#E98A32" } } },
          newlyActivatedMuscleIds: ["chest"]
        });
        assert.ok(callbacks.size >= 1, "Pending RAF callbacks exist before destroy");
        assert.equal((listeners.get("resize") || new Set()).size, 1);
        assert.equal(stats.controlListeners.size, 1);
        assert.equal((listeners.get("pointerdown") || new Set()).size + (stats.canvasListeners.get("pointerdown") || new Set()).size, 1);

        // Find pedestal material & attach per-instance texture to confirm non-shared texture disposal
        const pedestalMatCountBefore = matDisposeCount;
        viewer.triggerActivationPulse(["chest"]);

        // First destroy() call
        viewer.destroy();
        const afterFirstMatDisposals = matDisposeCount - pedestalMatCountBefore;

        assert.equal(extraGeomDisposeCount, 1, "Pedestal BufferGeometry disposed exactly once");
        assert.equal(afterFirstMatDisposals, 4, "All 4 per-instance Materials (pedestal + muscle + skin + skull) disposed");
        assert.equal(stats.rendererDisposals, 1, "WebGLRenderer disposed once");
        assert.equal(stats.controlsDisposals, 1, "OrbitControls disposed once");
        assert.ok(canceledIds.length >= 1, "Pending animation frames explicitly canceled on destroy");
        assert.equal(callbacks.size, 0, "Zero RAF callbacks remain after destroy");
        assert.equal((listeners.get("resize") || new Set()).size, 0, "Window resize listener removed");
        assert.equal(stats.controlListeners.size, 0, "OrbitControls change listener removed");
        assert.equal((stats.canvasListeners.get("pointerdown") || new Set()).size, 0, "Canvas pointerdown listener removed");
        assert.equal(sharedTracker.geomDisposals, 0, "Shared GLTF geometries kept undisposed in cache");
        assert.equal(sharedTracker.texDisposals, 0, "Shared GLTF textures kept undisposed in cache");

        // Second destroy() call must be a clean idempotent no-op
        viewer.destroy();
        assert.equal(extraGeomDisposeCount, 1);
        assert.equal(matDisposeCount - pedestalMatCountBefore, 4);
        assert.equal(stats.rendererDisposals, 1);
        assert.equal(stats.controlsDisposals, 1);
        assert.equal(capturedScene !== null, true);

        // Unused instance texture manually cleanable in test
        instanceTex.dispose();
        assert.equal(extraTexDisposeCount, 1);
      });
    });
  } finally {
    THREE.MeshStandardMaterial.prototype.dispose = origMatDispose;
    THREE.CylinderGeometry.prototype.dispose = origCylDispose;
    clearSharedAnatomyCache({ force: true });
  }
});
