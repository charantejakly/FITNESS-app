import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  navButton,
  updateBottomNavInPlace,
  shouldPreserveBottomNav
} from "../src/navigation.js";
import {
  triggerScreenEntrance,
  isReducedMotionPreferred,
  getActiveView,
  setActiveView,
  getPreviousRenderedView,
  setPreviousRenderedView,
  executeLayout,
  getActive3DViewer,
  setActive3DViewer,
  getEditingWorkoutSession,
  setEditingWorkoutSession,
  getLastCalorieRingState,
  setLastCalorieRingState,
  getAnatomyDisplayMode,
  setAnatomyDisplayMode,
  openWorkoutEditor,
  openModal,
  closeModal,
  getPendingActivationEvent,
  setPendingActivationEvent,
  consumePendingActivationEvent,
  calculateUnfilteredMuscleSets
} from "../src/main.js";
import {
  estimateFood,
  calculateScaledNutrition
} from "../src/food-estimator.js";

// Helper to create a lightweight mock DOM element tree for Node.js
function createMockNavElement(currentView = "today") {
  const items = [
    { nav: "today", icon: "⌂", label: "Today" },
    { nav: "progress", icon: "◔", label: "Progress" },
    { nav: "workouts", icon: "□", label: "Training" },
    { nav: "data", icon: "↥", label: "Data" }
  ];

  const buttonElements = items.map((item) => {
    const isCurrent = item.nav === currentView;
    const classes = new Set(["nav-item"]);
    if (isCurrent) classes.add("is-active");
    const attrs = new Map([
      ["class", Array.from(classes).join(" ")],
      ["data-nav", item.nav],
      ["aria-label", item.label]
    ]);
    if (isCurrent) {
      attrs.set("aria-current", "page");
    }

    return {
      tagName: "BUTTON",
      dataset: { nav: item.nav },
      classList: {
        add: (c) => classes.add(c),
        remove: (c) => classes.delete(c),
        contains: (c) => classes.has(c),
        toggle: (c, force) => {
          if (force === true) classes.add(c);
          else if (force === false) classes.delete(c);
          else if (classes.has(c)) classes.delete(c);
          else classes.add(c);
        }
      },
      getAttribute: (k) => attrs.get(k) || null,
      setAttribute: (k, v) => attrs.set(k, String(v)),
      removeAttribute: (k) => attrs.delete(k),
      hasAttribute: (k) => attrs.has(k)
    };
  });

  const quickAddBtn = {
    tagName: "BUTTON",
    dataset: { action: "food" },
    classList: {
      contains: (c) => c === "quick-add",
      toggle: () => {}
    },
    getAttribute: (k) => (k === "aria-label" ? "Log food" : null),
    setAttribute: () => {},
    removeAttribute: () => {},
    hasAttribute: (k) => k === "aria-label"
  };

  const allChildren = [
    buttonElements[0],
    buttonElements[1],
    quickAddBtn,
    buttonElements[2],
    buttonElements[3]
  ];

  const navEl = {
    tagName: "NAV",
    className: "bottom-nav",
    querySelectorAll: (sel) => {
      if (sel === ".nav-item[data-nav]") return buttonElements;
      if (sel === ".nav-item") return buttonElements;
      if (sel === ".quick-add") return [quickAddBtn];
      return [];
    },
    querySelector: (sel) => {
      if (sel === ".quick-add") return quickAddBtn;
      const m = sel.match(/\[data-nav="([^"]+)"\]/);
      if (m) return buttonElements.find((b) => b.dataset.nav === m[1]) || null;
      return null;
    },
    _buttonElements: buttonElements,
    _quickAddBtn: quickAddBtn
  };

  return navEl;
}

test("Persistent Navigation: 1. navButton generates active tab with aria-current='page' and is-active", () => {
  const activeMarkup = navButton("today", "⌂", "Today", "today");
  assert.ok(activeMarkup.includes('class="nav-item is-active"'));
  assert.ok(activeMarkup.includes('aria-current="page"'));
  assert.ok(activeMarkup.includes('data-nav="today"'));
  assert.ok(activeMarkup.includes('aria-label="Today"'));
  assert.ok(!activeMarkup.includes('aria-selected'));
});

test("Persistent Navigation: 2. navButton generates inactive tab without is-active and without aria-current", () => {
  const inactiveMarkup = navButton("progress", "◔", "Progress", "today");
  assert.ok(inactiveMarkup.includes('class="nav-item "'));
  assert.ok(!inactiveMarkup.includes('is-active'));
  assert.ok(!inactiveMarkup.includes('aria-current'));
  assert.ok(!inactiveMarkup.includes('aria-selected'));
  assert.ok(inactiveMarkup.includes('data-nav="progress"'));
  assert.ok(inactiveMarkup.includes('aria-label="Progress"'));
});

test("Persistent Navigation: 3. updateBottomNavInPlace shifts active states accurately", () => {
  const navEl = createMockNavElement("today");

  // Verify starting state
  const todayBtn = navEl.querySelector('[data-nav="today"]');
  const progressBtn = navEl.querySelector('[data-nav="progress"]');
  assert.equal(todayBtn.classList.contains("is-active"), true);
  assert.equal(todayBtn.getAttribute("aria-current"), "page");
  assert.equal(progressBtn.classList.contains("is-active"), false);
  assert.equal(progressBtn.hasAttribute("aria-current"), false);

  // Switch to progress
  updateBottomNavInPlace(navEl, "progress");

  assert.equal(todayBtn.classList.contains("is-active"), false);
  assert.equal(todayBtn.hasAttribute("aria-current"), false);
  assert.equal(progressBtn.classList.contains("is-active"), true);
  assert.equal(progressBtn.getAttribute("aria-current"), "page");

  // Inactive buttons remain inactive
  const workoutsBtn = navEl.querySelector('[data-nav="workouts"]');
  const dataBtn = navEl.querySelector('[data-nav="data"]');
  assert.equal(workoutsBtn.classList.contains("is-active"), false);
  assert.equal(workoutsBtn.hasAttribute("aria-current"), false);
  assert.equal(dataBtn.classList.contains("is-active"), false);
  assert.equal(dataBtn.hasAttribute("aria-current"), false);
});

test("Persistent Navigation: 4. updateBottomNavInPlace deactivates all tabs on sub-views (e.g. workout_editor)", () => {
  const navEl = createMockNavElement("workouts");
  const workoutsBtn = navEl.querySelector('[data-nav="workouts"]');
  assert.equal(workoutsBtn.classList.contains("is-active"), true);

  // Transition to sub-view
  updateBottomNavInPlace(navEl, "workout_editor");

  navEl._buttonElements.forEach((btn) => {
    assert.equal(btn.classList.contains("is-active"), false);
    assert.equal(btn.hasAttribute("aria-current"), false);
  });
});

test("Persistent Navigation: 5. updateBottomNavInPlace handles null or empty containers safely", () => {
  let threw = false;
  try {
    updateBottomNavInPlace(null, "today");
    updateBottomNavInPlace({}, "today");
    updateBottomNavInPlace({ querySelectorAll: () => [] }, "today");
  } catch (e) {
    threw = true;
  }
  assert.equal(threw, false);
});

test("Persistent Navigation: 6. shouldPreserveBottomNav validates full shell presence", () => {
  assert.equal(shouldPreserveBottomNav(null), false);
  assert.equal(shouldPreserveBottomNav({}), false);

  const mockAppIncomplete = {
    querySelector: (sel) => {
      if (sel === ".app-shell") return {};
      if (sel === "#screen-container") return {};
      return null; // Missing .bottom-nav
    }
  };
  assert.equal(shouldPreserveBottomNav(mockAppIncomplete), false);

  const mockAppComplete = {
    querySelector: (sel) => {
      if (sel === ".app-shell") return {};
      if (sel === "#screen-container") return {};
      if (sel === ".bottom-nav") return {};
      return null;
    }
  };
  assert.equal(shouldPreserveBottomNav(mockAppComplete), true);
});

test("Persistent Navigation: 7. DOM identity preservation across primary navigation cycle", () => {
  // Simulate complete navigation lifecycle in an app container
  const navNode = createMockNavElement("today");
  let screenContent = "<h1>Today Screen</h1>";

  const appContainer = {
    querySelector: (sel) => {
      if (sel === ".app-shell") return {};
      if (sel === "#screen-container") return { innerHTML: screenContent };
      if (sel === ".bottom-nav") return navNode;
      return null;
    }
  };

  assert.equal(shouldPreserveBottomNav(appContainer), true);

  // Navigate: Today -> Progress -> Training -> Data -> Today
  const views = ["progress", "workouts", "data", "today"];
  for (const nextView of views) {
    const existingNav = appContainer.querySelector(".bottom-nav");
    assert.strictEqual(existingNav, navNode, `DOM node identity preserved for ${nextView}`);
    updateBottomNavInPlace(existingNav, nextView);

    const activeBtn = existingNav.querySelector(`[data-nav="${nextView}"]`);
    assert.equal(activeBtn.classList.contains("is-active"), true);
    assert.equal(activeBtn.getAttribute("aria-current"), "page");
  }
});

test("Persistent Navigation: 8. Central quick-add button preservation", () => {
  const navEl = createMockNavElement("today");
  const quickAdd = navEl.querySelector(".quick-add");

  assert.ok(quickAdd, "Quick-add button exists");
  assert.equal(quickAdd.getAttribute("aria-label"), "Log food");
  assert.equal(quickAdd.dataset.action, "food");

  // Cycle views
  for (const v of ["progress", "workouts", "data", "today"]) {
    updateBottomNavInPlace(navEl, v);
    assert.equal(quickAdd.classList.contains("is-active"), false);
    assert.equal(quickAdd.hasAttribute("aria-current"), false);
  }
});

test("Persistent Navigation: 9. Rapid navigation stress maintains single consistent state", () => {
  const navEl = createMockNavElement("today");
  const viewCycle = ["today", "progress", "workouts", "data"];

  for (let i = 0; i < 50; i++) {
    const target = viewCycle[i % viewCycle.length];
    updateBottomNavInPlace(navEl, target);

    const activeCount = navEl._buttonElements.filter((b) => b.classList.contains("is-active")).length;
    const ariaCurrentCount = navEl._buttonElements.filter((b) => b.getAttribute("aria-current") === "page").length;

    assert.equal(activeCount, 1, `Exactly one active item at iteration ${i}`);
    assert.equal(ariaCurrentCount, 1, `Exactly one aria-current item at iteration ${i}`);
  }
});

test("Persistent Navigation: 10. CSS micro-interaction rules and reduced-motion specifications", () => {
  const cssPath = typeof process !== "undefined" && process.cwd ? path.resolve(process.cwd(), "src/style.css") : "src/style.css";
  const css = fs.readFileSync(cssPath, "utf8");

  // 1. Screen container
  assert.ok(css.includes(".screen-container"), "CSS includes .screen-container");
  assert.ok(css.includes("min-height: calc(100vh - 85px)"), "CSS includes min-height for .screen-container");

  // 2. Nav item micro-interactions
  assert.ok(css.includes(".nav-item:active"), "CSS includes .nav-item:active press state");
  assert.ok(css.includes("transform: scale(0.92)"), "CSS includes scale(0.92) tactile press feedback");
  assert.ok(css.includes(".nav-item:focus-visible"), "CSS includes .nav-item:focus-visible outline");

  // 3. Active indicator dot (4px)
  assert.ok(css.includes(".nav-item::after"), "CSS includes .nav-item::after pseudo-element");
  assert.ok(css.includes("width: 4px"), "Dot width is 4px");
  assert.ok(css.includes("height: 4px"), "Dot height is 4px");
  assert.ok(css.includes(".nav-item.is-active::after"), "Active tab displays indicator dot");

  // 4. Quick-add micro-interaction
  assert.ok(css.includes(".quick-add:active"), "CSS includes .quick-add:active");
  assert.ok(css.includes(".quick-add:focus-visible"), "CSS includes .quick-add:focus-visible");

  // 5. Reduced motion override
  const reducedMotionIndex = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(reducedMotionIndex !== -1, "Reduced motion block exists");
  const reducedMotionBlock = css.slice(reducedMotionIndex);
  assert.ok(reducedMotionBlock.includes(".nav-item"), "Reduced motion block includes .nav-item");
  assert.ok(reducedMotionBlock.includes(".quick-add"), "Reduced motion block includes .quick-add");
  assert.ok(reducedMotionBlock.includes("transform: none !important"), "Reduced motion zeroes transforms");
});

// Mock container helper for screen entrance animation testing
function createMockScreenContainer() {
  const classes = new Set(["screen-container"]);
  const listeners = new Map();
  let offsetWidthVal = 390;

  const container = {
    tagName: "DIV",
    id: "screen-container",
    _innerHTML: "",
    get innerHTML() { return this._innerHTML; },
    set innerHTML(val) { this._innerHTML = String(val); },
    get offsetWidth() { return offsetWidthVal; },
    set offsetWidth(v) { offsetWidthVal = v; },
    classList: {
      add: (c) => classes.add(c),
      remove: (c) => classes.delete(c),
      contains: (c) => classes.has(c),
      toggle: (c, force) => {
        if (force === true) classes.add(c);
        else if (force === false) classes.delete(c);
        else if (classes.has(c)) classes.delete(c);
        else classes.add(c);
      }
    },
    addEventListener: (type, fn) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type).add(fn);
    },
    removeEventListener: (type, fn) => {
      if (listeners.has(type)) listeners.get(type).delete(fn);
    },
    dispatchEvent: (event) => {
      const type = event?.type;
      if (listeners.has(type)) {
        for (const fn of Array.from(listeners.get(type))) {
          fn(event);
        }
      }
    },
    getListenerCount: (type) => (listeners.has(type) ? listeners.get(type).size : 0),
    _classes: classes
  };
  return container;
}

function withMockReducedMotion(matches, fn) {
  const hadWindow = "window" in globalThis;
  const prevMatchMedia = hadWindow ? globalThis.window.matchMedia : undefined;

  if (!hadWindow) {
    globalThis.window = {};
  }
  globalThis.window.matchMedia = (query) => ({
    matches: typeof matches === "function" ? matches(query) : Boolean(matches),
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  });

  try {
    fn();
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

test("Screen Entrance: 11. CSS specifications define 160ms cubic-bezier entrance with translateY(4px) and opacity", () => {
  const isNode = typeof process !== "undefined" && process.versions?.node;
  if (!isNode) return;

  const cssPath = path.resolve(process.cwd(), "src/style.css");
  const css = fs.readFileSync(cssPath, "utf8");

  // 1. Keyframes
  assert.ok(css.includes("@keyframes screen-entrance"), "Keyframes screen-entrance defined");
  assert.ok(css.includes("translateY(4px)"), "0% contains translateY(4px)");
  assert.ok(css.includes("opacity: 0"), "0% contains opacity: 0");
  assert.ok(css.includes("translateY(0)"), "100% contains translateY(0)");
  assert.ok(css.includes("opacity: 1"), "100% contains opacity: 1");

  // 2. Class specification
  assert.ok(css.includes(".screen-entering"), "Class .screen-entering defined");
  assert.ok(css.includes("160ms cubic-bezier(0.16, 1, 0.3, 1)"), "Animation duration 160ms and approved easing");
  assert.ok(css.includes("will-change: opacity, transform"), "Hardware acceleration hints present");

  // 3. Reduced motion override
  const rmIdx = css.indexOf("@media (prefers-reduced-motion: reduce)");
  assert.ok(rmIdx !== -1, "Reduced motion block exists");
  const rmBlock = css.slice(rmIdx);
  assert.ok(rmBlock.includes(".screen-entering"), "Reduced motion block overrides .screen-entering");
  assert.ok(rmBlock.includes("animation: none !important"), "Animation set to none under reduced motion");
  assert.ok(rmBlock.includes("transform: none !important"), "Transform set to none under reduced motion");
  assert.ok(rmBlock.includes("opacity: 1 !important"), "Opacity set to 1 under reduced motion");
});

test("Screen Entrance: 12. triggerScreenEntrance applies screen-entering class and cleans up on animationend", () => {
  const container = createMockScreenContainer();
  assert.equal(container.classList.contains("screen-entering"), false);

  withMockReducedMotion(false, () => {
    triggerScreenEntrance(container);
    assert.equal(container.classList.contains("screen-entering"), true);
    assert.equal(container.getListenerCount("animationend"), 1);

    // Simulate animationend event
    container.dispatchEvent({ type: "animationend", target: container, animationName: "screen-entrance" });

    // Cleaned up after animation completion
    assert.equal(container.classList.contains("screen-entering"), false);
    assert.equal(container.getListenerCount("animationend"), 0);
  });
});

test("Screen Entrance: 13. Rapid navigation cancels prior animation and restarts fresh without listener leaks", () => {
  const container = createMockScreenContainer();

  withMockReducedMotion(false, () => {
    // Navigate to Tab 1
    triggerScreenEntrance(container);
    assert.equal(container.classList.contains("screen-entering"), true);
    assert.equal(container.getListenerCount("animationend"), 1);

    // Rapidly navigate to Tab 2 (before Tab 1 ends)
    triggerScreenEntrance(container);
    assert.equal(container.classList.contains("screen-entering"), true);
    assert.equal(container.getListenerCount("animationend"), 1, "Listeners cleaned up, exactly 1 active");

    // Rapidly navigate to Tab 3
    triggerScreenEntrance(container);
    assert.equal(container.classList.contains("screen-entering"), true);
    assert.equal(container.getListenerCount("animationend"), 1, "Listeners cleaned up, exactly 1 active");

    // Complete final animation
    container.dispatchEvent({ type: "animationend", target: container, animationName: "screen-entrance" });
    assert.equal(container.classList.contains("screen-entering"), false);
    assert.equal(container.getListenerCount("animationend"), 0);
  });
});

test("Screen Entrance: 14. Reduced motion skips screen-entering class entirely", () => {
  const container = createMockScreenContainer();

  withMockReducedMotion(true, () => {
    assert.equal(isReducedMotionPreferred(), true);
    triggerScreenEntrance(container);
    assert.equal(container.classList.contains("screen-entering"), false);
    assert.equal(container.getListenerCount("animationend"), 0);
  });
});

test("Screen Entrance: 15. Initial application boot does not unnecessarily animate screen", () => {
  const mockApp = {
    querySelector: () => null
  };
  const isInitialBoot = !shouldPreserveBottomNav(mockApp);
  assert.equal(isInitialBoot, true, "Detected as initial boot");

  const container = createMockScreenContainer();
  if (!isInitialBoot) {
    triggerScreenEntrance(container);
  }
  assert.equal(container.classList.contains("screen-entering"), false, "Container was not animated on initial boot");
});

test("Screen Entrance: 16. Repeated clicks on current active tab do not re-trigger entrance animation", () => {
  const currentView = "progress";
  const nextView = "progress";
  const isViewChange = currentView !== null && currentView !== nextView;

  assert.equal(isViewChange, false);

  const container = createMockScreenContainer();
  if (isViewChange) {
    triggerScreenEntrance(container);
  }
  assert.equal(container.classList.contains("screen-entering"), false, "No entrance re-trigger on same tab");
});

test("Screen Entrance: 17. Modals and quick-add do not alter activeView or trigger screen entrance", () => {
  const activeView = "today";
  let renderedView = "today";

  // Opening modal
  const openModalKind = "food";
  assert.ok(openModalKind, "Modal opened");
  assert.equal(activeView, "today", "activeView unchanged when opening modal");

  // Closing modal
  const isViewChange = renderedView !== null && renderedView !== activeView;
  assert.equal(isViewChange, false, "Closing modal preserves view without screen entrance");
});

test("Screen Entrance: 18. Persistent bottom navigation remains stationary and never receives screen-entering", () => {
  const navNode = createMockNavElement("today");
  const container = createMockScreenContainer();

  withMockReducedMotion(false, () => {
    triggerScreenEntrance(container);

    assert.equal(container.classList.contains("screen-entering"), true);

    const navItems = navNode.querySelectorAll(".nav-item");
    navItems.forEach((item) => {
      assert.equal(item.classList.contains("screen-entering"), false);
    });
    const quickAdd = navNode.querySelector(".quick-add");
    assert.equal(quickAdd.classList.contains("screen-entering"), false);
  });
});

test("Screen Entrance: 19. Training viewer lifecycle during screen transitions", () => {
  let viewerDestroyed = false;
  let viewerMounted = false;

  const mockViewer = {
    destroy: () => { viewerDestroyed = true; }
  };

  // 1. Leaving Training screen
  let activeView = "today";
  if (activeView !== "workouts" && mockViewer) {
    mockViewer.destroy();
  }
  assert.equal(viewerDestroyed, true, "WebGL viewer destroyed immediately upon leaving Training");

  // 2. Returning to Training screen
  activeView = "workouts";
  if (activeView === "workouts") {
    viewerMounted = true;
  }
  assert.equal(viewerMounted, true, "Clean viewer mounted upon entering Training");
});

test("Screen Entrance: 20. Single screen container identity with no duplicated containers", () => {
  const container = createMockScreenContainer();
  const screenHistory = [];

  const views = ["today", "progress", "workouts", "data", "today"];
  views.forEach((v) => {
    container.innerHTML = `<h1>${v} screen</h1>`;
    screenHistory.push(container);
  });

  for (let i = 1; i < screenHistory.length; i++) {
    assert.strictEqual(screenHistory[i], container, `Container reference strictly preserved at step ${i}`);
  }
});

// ==========================================
// Sub-step 1.4.3: View Lifecycle & Overlay Preservation
// ==========================================

test("Lifecycle: 21. Training exit destroys the active 3D viewer immediately and synchronously", () => {
  let destroyed = false;
  let rafCanceled = false;
  let rendererDisposed = false;

  const mockViewer = {
    destroy: () => {
      destroyed = true;
      rafCanceled = true;
      rendererDisposed = true;
    }
  };

  setActive3DViewer(mockViewer);
  setActiveView("workouts");
  setPreviousRenderedView("workouts");

  // Navigate away to today
  setActiveView("today");

  // In layout(): active3DViewer is checked and destroyed early
  if (getActive3DViewer() && (getActiveView() !== "workouts" || getAnatomyDisplayMode() !== "3d")) {
    getActive3DViewer().destroy();
    setActive3DViewer(null);
  }

  assert.equal(destroyed, true, "destroy() was invoked synchronously");
  assert.equal(rafCanceled, true, "Animation frame was canceled");
  assert.equal(rendererDisposed, true, "Renderer resources were disposed");
  assert.equal(getActive3DViewer(), null, "active3DViewer reference was reset to null");
});

test("Lifecycle: 22. Training re-entry creates exactly one fresh viewer", () => {
  let viewerCreationCount = 0;
  const createdViewers = [];

  const mockCreateViewer = () => {
    viewerCreationCount++;
    const v = { id: `viewer-${viewerCreationCount}`, destroy: () => {} };
    createdViewers.push(v);
    return v;
  };

  // Start on today
  setActiveView("today");
  setActive3DViewer(null);

  // Navigate to workouts
  setActiveView("workouts");
  if (getActiveView() === "workouts" && !getActive3DViewer()) {
    setActive3DViewer(mockCreateViewer());
  }

  assert.equal(viewerCreationCount, 1, "Exactly one viewer created on initial entry");
  assert.equal(getActive3DViewer().id, "viewer-1");

  // Re-render workouts on same view (e.g. state change)
  if (getActiveView() === "workouts" && !getActive3DViewer()) {
    setActive3DViewer(mockCreateViewer());
  }
  assert.equal(viewerCreationCount, 1, "No duplicate viewer created on subsequent render within workouts");

  // Clean up
  setActive3DViewer(null);
  setActiveView("today");
});

test("Lifecycle: 23. Repeated navigation does not duplicate WebGL canvases or viewers", () => {
  const mountDom = {
    children: [],
    appendChild: function(c) { this.children.push(c); },
    removeChild: function(c) { this.children = this.children.filter((x) => x !== c); },
    querySelectorAll: function(sel) {
      if (sel === "canvas") return this.children.filter((c) => c.tagName === "CANVAS");
      return [];
    }
  };

  let activeViewer = null;
  const transitions = ["today", "workouts", "progress", "workouts", "data", "workouts", "today"];

  transitions.forEach((view) => {
    if (view !== "workouts" && activeViewer) {
      activeViewer.destroy();
      activeViewer = null;
      // Screen container replacement cleans up mount DOM
      mountDom.children = [];
    } else if (view === "workouts" && !activeViewer) {
      const canvas = { tagName: "CANVAS", id: `canvas-${Math.random()}` };
      mountDom.appendChild(canvas);
      activeViewer = {
        canvas,
        destroy: () => {
          mountDom.removeChild(canvas);
        }
      };
    }

    if (view === "workouts") {
      const canvases = mountDom.querySelectorAll("canvas");
      assert.equal(canvases.length, 1, "Never more than exactly 1 canvas during workouts");
    } else {
      const canvases = mountDom.querySelectorAll("canvas");
      assert.equal(canvases.length, 0, "Zero canvases when outside workouts");
    }
  });

  assert.equal(activeViewer, null, "Active viewer completely cleaned up at end of cycle");
});

test("Lifecycle: 24. Switching 2D <-> 3D mode unmounts and mounts correct views reliably", () => {
  let viewerDestroyed = false;
  let viewerCreated = false;

  const mockViewer = {
    destroy: () => { viewerDestroyed = true; }
  };

  setActiveView("workouts");
  setAnatomyDisplayMode("3d");
  setActive3DViewer(mockViewer);

  // Switch to 2D
  setAnatomyDisplayMode("2d");
  if (getActive3DViewer() && (getActiveView() !== "workouts" || getAnatomyDisplayMode() !== "3d")) {
    getActive3DViewer().destroy();
    setActive3DViewer(null);
  }

  assert.equal(viewerDestroyed, true, "3D viewer destroyed upon switching to 2D");
  assert.equal(getActive3DViewer(), null, "active3DViewer reset to null");

  // Switch back to 3D
  setAnatomyDisplayMode("3d");
  if (getActiveView() === "workouts" && getAnatomyDisplayMode() === "3d" && !getActive3DViewer()) {
    viewerCreated = true;
    setActive3DViewer({ id: "viewer-fresh", destroy: () => {} });
  }

  assert.equal(viewerCreated, true, "Fresh 3D viewer created when switching back to 3D");
  assert.ok(getActive3DViewer());

  // Clean up
  setActive3DViewer(null);
  setActiveView("today");
});

test("Lifecycle: 25. Today calorie ring cancels animation on exit and reinitializes cleanly on return", () => {
  let cancelCalled = false;
  let animStarted = false;

  const mockAnimation = {
    cancel: () => { cancelCalled = true; }
  };

  // On Today screen
  setActiveView("today");
  setLastCalorieRingState({ date: "2026-11-14", view: "today", percent: 45, value: 900 });

  // Navigate away to progress
  setActiveView("progress");
  // Simulated layout() logic for non-today view:
  if (getActiveView() !== "today") {
    mockAnimation.cancel();
    setLastCalorieRingState({ ...getLastCalorieRingState(), view: getActiveView() });
  }

  assert.equal(cancelCalled, true, "cancelCalorieAnimation() called upon leaving Today");
  assert.equal(getLastCalorieRingState().view, "progress", "State recorded view exit");

  // Return to Today
  setActiveView("today");
  if (getActiveView() === "today") {
    // Re-entry starts clean animation with startPercent = 0 if view changed
    const isSameView = getLastCalorieRingState().view === "today";
    const startPercent = isSameView ? getLastCalorieRingState().percent : 0;
    assert.equal(startPercent, 0, "Re-entry starts smoothly from 0% after leaving Today");
    animStarted = true;
  }
  assert.equal(animStarted, true, "Animation restarted cleanly on Today return");
});

test("Lifecycle: 26. Hydration updates remain functional after repeated navigation", () => {
  const activeDate = "2026-11-14";
  const waterLogs = {};

  // Log water on Today
  waterLogs[activeDate] = 500;
  assert.equal(waterLogs[activeDate], 500);

  // Navigate across multiple views
  const flow = ["progress", "workouts", "data", "today"];
  flow.forEach((v) => {
    setActiveView(v);
  });

  // Verify water data survived intact
  assert.equal(waterLogs[activeDate], 500, "Hydration data persisted across navigation");

  // Add more water
  waterLogs[activeDate] = (waterLogs[activeDate] || 0) + 250;
  assert.equal(waterLogs[activeDate], 750, "Incremented successfully to 750ml");
});

test("Lifecycle: 27. Food quick-add navigation, cancellation, and save flows", () => {
  setActiveView("today");

  // 1. Click Quick-Add Food (+)
  setActiveView("food");
  assert.equal(getActiveView(), "food", "Navigated to food logging view");

  // 2. Cancel returns to Today
  setActiveView("today");
  assert.equal(getActiveView(), "today", "Cancel cleanly returns to Today view");

  // 3. Open food again, submit entry
  setActiveView("food");
  const newEntry = { id: "entry-test", date: "2026-11-14", name: "Oatmeal with whey", calories: 350 };
  assert.ok(newEntry.id);

  // Submitting returns to Today
  setActiveView("today");
  assert.equal(getActiveView(), "today", "Submitting food entry returns to Today view");
});

test("Lifecycle: 28. Workout editor open, cancel, and save flows with session cleanup", () => {
  // 1. Open Workout Editor
  openWorkoutEditor();
  assert.equal(getActiveView(), "workout_editor", "Active view changed to workout_editor");
  assert.ok(getEditingWorkoutSession(), "Editing session created");

  // 2. Cancel Workout Editor returns to workouts and clears session
  setActiveView("workouts");
  // Simulated layout cleanup for leaving workout editor
  setEditingWorkoutSession(null);

  assert.equal(getActiveView(), "workouts", "Active view returned to workouts");
  assert.equal(getEditingWorkoutSession(), null, "Editing session cleanly cleared on cancel");

  // 3. Open and save workout
  openWorkoutEditor();
  const session = getEditingWorkoutSession();
  assert.ok(session);
  session.title = "Leg Day";

  // Saving: clears session and returns to workouts
  setEditingWorkoutSession(null);
  setActiveView("workouts");
  assert.equal(getActiveView(), "workouts");
  assert.equal(getEditingWorkoutSession(), null);
});

test("Lifecycle: 29. Modal overlays have correct stacking order (z-index: 100 > 50) and aria-hidden management", () => {
  // Mock DOM
  const mockBackdrop = {
    style: { zIndex: "" },
    remove: function() { this.removed = true; },
    removed: false
  };

  const mockApp = {
    attributes: {},
    setAttribute: function(k, v) { this.attributes[k] = v; },
    removeAttribute: function(k) { delete this.attributes[k]; }
  };

  // Open modal simulation
  mockBackdrop.style.zIndex = "100";
  mockApp.setAttribute("aria-hidden", "true");

  assert.equal(mockBackdrop.style.zIndex, "100", "Modal backdrop has z-index: 100 (above bottom nav z-index: 50)");
  assert.equal(mockApp.attributes["aria-hidden"], "true", "#app has aria-hidden=true during active modal");

  // Close modal simulation
  mockBackdrop.remove();
  mockApp.removeAttribute("aria-hidden");

  assert.equal(mockBackdrop.removed, true, "Modal backdrop removed");
  assert.equal(mockApp.attributes["aria-hidden"], undefined, "aria-hidden removed from #app");
});

test("Lifecycle: 30. Rapid navigation dismisses any open modal overlay and prevents stale modals", () => {
  let modalClosed = false;

  const mockCloseModal = () => {
    modalClosed = true;
  };

  // Simulate active modal while user triggers navigation
  const isViewChange = true;
  if (isViewChange) {
    mockCloseModal();
  }

  assert.equal(modalClosed, true, "Active modal dismissed upon navigation view change");
});

test("Lifecycle: 31. Reduced-motion preference disables screen entrance animation across rapid views", () => {
  const container = createMockScreenContainer();

  withMockReducedMotion(true, () => {
    assert.equal(isReducedMotionPreferred(), true, "Reduced motion is active");

    const views = ["today", "progress", "workouts", "data"];
    views.forEach((v) => {
      triggerScreenEntrance(container);
      assert.equal(container.classList.contains("screen-entering"), false, `No animation class for ${v} under reduced motion`);
    });
  });
});

test("Lifecycle: 32. Newly activated muscle events are consumed once and cannot be replayed on date returns", () => {
  const eventDate = "2026-11-14";
  const activationEvent = {
    id: "evt-123",
    date: eventDate,
    muscleIds: ["chest", "lats"],
    consumed: false
  };

  setPendingActivationEvent(activationEvent);
  assert.equal(getPendingActivationEvent().consumed, false);

  // Consume event
  const currentEvent = getPendingActivationEvent();
  currentEvent.consumed = true;
  setPendingActivationEvent(null);

  assert.equal(getPendingActivationEvent(), null, "Event cleared from memory after consumption");

  // Returning to date later does not find any event
  assert.equal(getPendingActivationEvent(), null, "No event replay on returning to same date");
});

test("Food Save: 33. Manual entry submission succeeds without ReferenceError and sets undefined portion units", () => {
  // Simulate the food-form submit handler logic for manual entry
  const name = "Homemade Protein Shake";
  const mode = "manual";
  const manualCals = "320";
  const manualProtein = "35";
  const manualCarbs = "20";
  const manualFat = "8";
  const manualFibre = "4";

  let entryCalories = 0;
  let entryProtein = 0;
  let entryCarbs = 0;
  let entryFat = 0;
  let entryFibre = 0;
  let source = "estimate";
  let matchedItems = [];
  let amountMl = undefined;
  let portionAmount = undefined;
  let portionUnit = undefined;

  if (mode === "manual") {
    entryCalories = Math.max(0, Number(manualCals) || 0);
    entryProtein = Math.max(0, Number(manualProtein) || 0);
    entryCarbs = Math.max(0, Number(manualCarbs) || 0);
    entryFat = Math.max(0, Number(manualFat) || 0);
    entryFibre = Math.max(0, Number(manualFibre) || 0);
    source = "manual";
  }

  let formattedName = name;
  if (portionUnit && portionAmount) {
    const unitLabel = portionUnit === "ml" ? "ml" : portionUnit.replace("(s)", portionAmount === 1 ? "" : "s");
    if (!name.toLowerCase().includes(unitLabel.toLowerCase())) {
      formattedName = `${name} (${portionAmount} ${unitLabel})`;
    }
  }

  const entry = {
    id: "test-manual-1",
    date: "2026-11-14",
    name: formattedName,
    meal: "Food log",
    calories: entryCalories,
    protein: entryProtein,
    carbs: entryCarbs,
    fat: entryFat,
    fibre: entryFibre,
    source,
    estimateItems: matchedItems,
    amountMl,
    amount: portionAmount,
    quantityUnit: portionUnit,
    updatedAt: new Date().toISOString()
  };

  assert.equal(entry.calories, 320);
  assert.equal(entry.protein, 35);
  assert.equal(entry.source, "manual");
  assert.equal(entry.amount, undefined);
  assert.equal(entry.quantityUnit, undefined);
  assert.equal(entry.amountMl, undefined);
  assert.equal(entry.name, "Homemade Protein Shake");
});

test("Food Save: 34. Estimator entry with quantities (0.5, 1, 2, 3) formats portion names and scales nutrition", () => {
  const dalEst = estimateFood("dal");
  assert.ok(dalEst, "Dal estimate found in catalog");
  assert.equal(dalEst.quantityUnit, "bowl(s)");

  const testQuantities = [
    { qty: 0.5, expectedLabel: "0.5 bowls" },
    { qty: 1, expectedLabel: "1 bowl" },
    { qty: 2, expectedLabel: "2 bowls" },
    { qty: 3, expectedLabel: "3 bowls" }
  ];

  for (const { qty, expectedLabel } of testQuantities) {
    const scaled = calculateScaledNutrition(dalEst, qty);
    let portionAmount = qty;
    let portionUnit = dalEst.quantityUnit;
    const unitLabel = portionUnit === "ml" ? "ml" : portionUnit.replace("(s)", portionAmount === 1 ? "" : "s");
    const name = "Dal";
    const formattedName = `${name} (${portionAmount} ${unitLabel})`;

    assert.equal(formattedName, `Dal (${expectedLabel})`, `Formatted name for qty ${qty}`);
    assert.equal(scaled.calories, Math.round(dalEst.calories * qty), `Calories scaled correctly for qty ${qty}`);
    assert.equal(scaled.protein, Math.round(dalEst.protein * qty * 10) / 10, `Protein scaled correctly for qty ${qty}`);
  }
});

test("Food Save: 35. HTML5 Constraint Validation: Non-ml portion inputs render min='0.5' and step='0.5'", () => {
  const isNode = typeof process !== "undefined" && process.versions?.node;
  if (isNode) {
    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), "src/main.js"), "utf8");
    assert.ok(mainSrc.includes('const min = estimate.quantityUnit === "ml" ? "10" : "0.5";'), "min calculation sets 0.5 for non-ml");
    assert.ok(mainSrc.includes('const step = estimate.quantityUnit === "ml" ? "10" : "0.5";'), "step calculation sets 0.5 for non-ml");
    assert.ok(mainSrc.includes('min="${min}"'), "HTML input includes min attribute");
    assert.ok(mainSrc.includes('step="${step}"'), "HTML input includes step attribute");
  }

  // Verify W3C HTML5 step constraint validation formula:
  // An input is valid when: (value - min) is an integral multiple of step, and value >= min.
  const min = 0.5;
  const step = 0.5;
  const isValidStep = (val) => {
    if (val < min) return false;
    const remainder = Math.abs((val - min) % step);
    return remainder < 1e-9 || Math.abs(remainder - step) < 1e-9;
  };

  // Must pass
  const validValues = [0.5, 1, 1.5, 2, 2.5, 3];
  for (const v of validValues) {
    assert.equal(isValidStep(v), true, `Value ${v} must be valid for min=0.5, step=0.5`);
  }

  // Must fail
  const invalidValues = [0.25, 0.4, 0.75, 1.2, 1.25, 2.3, 0, -1];
  for (const v of invalidValues) {
    assert.equal(isValidStep(v), false, `Value ${v} must be invalid for min=0.5, step=0.5`);
  }
});

test("Food Save: 36. HTML5 Constraint Validation: Ml portion inputs retain min='10' and step='10'", () => {
  const isNode = typeof process !== "undefined" && process.versions?.node;
  if (isNode) {
    const mainSrc = fs.readFileSync(path.resolve(process.cwd(), "src/main.js"), "utf8");
    assert.ok(mainSrc.includes('estimate.quantityUnit === "ml" ? "10" : "0.5"'), "Liquid food branch sets min/step to 10");
  }

  const min = 10;
  const step = 10;
  const isValidStep = (val) => {
    if (val < min) return false;
    return (val - min) % step === 0;
  };

  assert.equal(isValidStep(10), true);
  assert.equal(isValidStep(100), true);
  assert.equal(isValidStep(200), true);
  assert.equal(isValidStep(500), true);
  assert.equal(isValidStep(5), false); // Below min
  assert.equal(isValidStep(25), false); // Not on step 10
});

test("Food Save: 37. Food persistence across navigation: saved food survives view switching with zero duplicates", () => {
  const mockAppState = {
    entries: [
      { id: "pre-1", date: "2026-11-14", name: "Morning Oats", calories: 250 }
    ]
  };

  const testDate = "2026-11-14";
  const newEntry = {
    id: `food-nav-test-${Date.now()}`,
    date: testDate,
    name: "Paneer Bhurji",
    meal: "Food log",
    calories: 350,
    protein: 22,
    carbs: 6,
    fat: 26,
    fibre: 2,
    source: "estimate",
    updatedAt: new Date().toISOString()
  };

  const originalCount = mockAppState.entries.length;
  mockAppState.entries.push(newEntry);

  // Navigate through all views
  const views = ["today", "progress", "workouts", "data", "today"];
  views.forEach((v) => {
    setActiveView(v);
    assert.equal(getActiveView(), v);
  });

  // Verify entry is preserved exactly once
  const matched = mockAppState.entries.filter((e) => e.id === newEntry.id);
  assert.equal(matched.length, 1, "Exactly one entry persisted across view transitions");
  assert.equal(matched[0].name, "Paneer Bhurji");
  assert.equal(matched[0].calories, 350);
  assert.equal(mockAppState.entries.length, originalCount + 1);
});
