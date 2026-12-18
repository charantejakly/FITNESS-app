// 3D Dual Anatomy Viewer Module for LEAN MODE
// Stage 3 Integration: Mode A (Full Muscular Anatomy - Default) & Mode B (Half-Body Comparison)
// Zero external CDN dependencies - bundles locally via Three.js vendor modules.

import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";

// Cached geometry template models, metadata, and shared-resource registry to prevent duplicate loads
let cachedMuscleModel = null;
let cachedSkinModel = null;
let cachedSkullModel = null;
let cachedMuscleMap = null;
let inFlightMuscleMapPromise = null;
const inFlightModelPromises = new Map();
const sharedGeometries = new Set();
const sharedTextures = new Set();
const activeViewerIds = new Set();
let viewerInstanceCounter = 0;

function collectModelSharedResources(root, geomSet = sharedGeometries, texSet = sharedTextures) {
  if (!root || typeof root.traverse !== "function") return;
  const texProps = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"];
  root.traverse((obj) => {
    if (obj && obj.geometry) {
      geomSet.add(obj.geometry);
    }
    const mats = getMeshMaterials(obj);
    for (const m of mats) {
      if (!m) continue;
      for (const prop of texProps) {
        if (m[prop]) texSet.add(m[prop]);
      }
    }
  });
}

function disposeMaterialAndInstanceTextures(mat, protectedTextures = sharedTextures) {
  if (!mat) return;
  const texProps = ["map", "normalMap", "roughnessMap", "metalnessMap", "emissiveMap", "aoMap", "alphaMap"];
  for (const prop of texProps) {
    const tex = mat[prop];
    if (tex && !protectedTextures.has(tex) && typeof tex.dispose === "function") {
      tex.dispose();
    }
  }
  if (typeof mat.dispose === "function") {
    mat.dispose();
  }
}

export function getSharedAnatomyAssetState() {
  return {
    hasMuscleModel: Boolean(cachedMuscleModel),
    hasSkinModel: Boolean(cachedSkinModel),
    hasSkullModel: Boolean(cachedSkullModel),
    hasMuscleMap: Boolean(cachedMuscleMap),
    sharedGeometryCount: sharedGeometries.size,
    sharedTextureCount: sharedTextures.size,
    activeViewerCount: activeViewerIds.size,
    inFlightLoads: inFlightModelPromises.size + (inFlightMuscleMapPromise ? 1 : 0)
  };
}

/**
 * Disposes shared template geometries and textures ONLY when no viewer is active
 * (unless force: true is passed in isolated cleanup).
 */
export function clearSharedAnatomyCache({ force = false } = {}) {
  if (!force && activeViewerIds.size > 0) {
    return false;
  }
  for (const geom of sharedGeometries) {
    if (geom && typeof geom.dispose === "function") geom.dispose();
  }
  for (const tex of sharedTextures) {
    if (tex && typeof tex.dispose === "function") tex.dispose();
  }
  sharedGeometries.clear();
  sharedTextures.clear();
  cachedMuscleModel = null;
  cachedSkinModel = null;
  cachedSkullModel = null;
  cachedMuscleMap = null;
  inFlightMuscleMapPromise = null;
  inFlightModelPromises.clear();
  return true;
}

/**
 * Pure event-driven / on-demand render loop scheduler.
 * Avoids spinning continuous RAF frames when the scene is static.
 */
export function createRenderScheduler({ renderFrame, shouldContinue } = {}) {
  let rafId = null;
  let dirty = false;
  let destroyed = false;

  const tick = () => {
    rafId = null;
    if (destroyed) return;

    const hadDirty = dirty;
    dirty = false;

    let keepAlive = false;
    if (hadDirty || (typeof shouldContinue === "function" && shouldContinue())) {
      const res = typeof renderFrame === "function" ? renderFrame() : false;
      keepAlive = Boolean(res) || (typeof shouldContinue === "function" && Boolean(shouldContinue()));
    }

    if (!destroyed && (dirty || keepAlive) && rafId === null && typeof requestAnimationFrame === "function") {
      rafId = requestAnimationFrame(tick);
    }
  };

  return {
    requestRender() {
      if (destroyed) return;
      dirty = true;
      if (rafId === null && typeof requestAnimationFrame === "function") {
        rafId = requestAnimationFrame(tick);
      }
    },
    isScheduled: () => rafId !== null,
    isDirty: () => dirty,
    isDestroyed: () => destroyed,
    destroy() {
      if (destroyed) return;
      destroyed = true;
      dirty = false;
      if (rafId !== null) {
        if (typeof cancelAnimationFrame === "function") {
          cancelAnimationFrame(rafId);
        }
        rafId = null;
      }
    }
  };
}

// Palette definitions matching Stage 2.6
export const METALLIC_SLATE_COLOR = 0x82888e;       // Mode A neutral sculpted medical slate
export const ANATOMICAL_TERRACOTTA_COLOR = 0xa85b50;// Mode B deep muscle terracotta
export const SKIN_COLOR = 0xdfc2b2;                 // Natural outer body surface
export const BONE_COLOR = 0xe5dfd2;                 // Mode B cranial bone ivory
export const BONE_SLATE_COLOR = 0x8a9098;           // Mode A cranial metallic tone
export const PRIMARY_HIGHLIGHT = 0xc9f25b;          // Signature LEAN MODE lime
export const MUTED_COLOR = 0x242a2f;                // Dimmed non-inspected muscles
export const PEAK_PULSE_COLOR = 0x384800;          // Subtle olive-lime emissive pulse for newly activated muscles
export const PULSE_DURATION = 400;                 // Total pulse duration (~400ms)
export const PULSE_PEAK_TIME = 120;                // Peak pulse intensity at ~120ms

export const ANATOMY_PALETTE = {
  METALLIC_SLATE: METALLIC_SLATE_COLOR,
  ANATOMICAL_TERRACOTTA: ANATOMICAL_TERRACOTTA_COLOR,
  SKIN: SKIN_COLOR,
  BONE: BONE_COLOR,
  BONE_SLATE: BONE_SLATE_COLOR,
  PRIMARY_HIGHLIGHT: PRIMARY_HIGHLIGHT,
  MUTED: MUTED_COLOR
};

// Clipping planes for Half-Body mode
// Anatomical right: X < 0, Anatomical left: X > 0
const skinClipPlane = new THREE.Plane(new THREE.Vector3(1, 0, 0), 0.0);
const muscleClipPlane = new THREE.Plane(new THREE.Vector3(-1, 0, 0), 0.0);

/**
 * Standard cubic ease-out curve for smooth visual deceleration: f(t) = 1 - (1 - t)^3
 */
export function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

/**
 * Evaluates whether prefers-reduced-motion is requested by user environment
 */
export function prefersReducedMotion() {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Returns an array of materials from a mesh safely handling single and array material types
 */
export function getMeshMaterials(mesh) {
  if (!mesh || !mesh.material) return [];
  return Array.isArray(mesh.material) ? mesh.material : [mesh.material];
}

/**
 * Computes target visual state for a given mesh and heatmap/inspection context
 */
export function computeTargetMeshVisualState(mesh, heatmapData, inspectedMuscleId, presentationMode = "full", activeInspectedGroup = null) {
  const baseColorHex = presentationMode === "full" ? METALLIC_SLATE_COLOR : ANATOMICAL_TERRACOTTA_COLOR;
  const g = mesh.userData?.group || "General";
  const cId = getCanonicalMuscleIdForMesh(mesh.name, g);
  const isTrainedDay = heatmapData !== null && typeof heatmapData === "object" && !!heatmapData.muscles;

  if (inspectedMuscleId) {
    if (g === activeInspectedGroup || cId === inspectedMuscleId) {
      return {
        colorHex: PRIMARY_HIGHLIGHT,
        opacity: 1.0,
        transparent: false,
        emissiveHex: 0x283800,
        isInspectedHighlight: true,
        canonicalId: cId,
        group: g
      };
    } else {
      return {
        colorHex: MUTED_COLOR,
        opacity: 0.35,
        transparent: true,
        emissiveHex: 0x000000,
        isInspectedHighlight: false,
        canonicalId: cId,
        group: g
      };
    }
  } else if (isTrainedDay && heatmapData.muscles && heatmapData.muscles[cId]) {
    const mInfo = heatmapData.muscles[cId];
    const colorStr = mInfo.color || "#82888e";
    const hex = parseInt(colorStr.replace("#", "0x"), 16);
    return {
      colorHex: hex,
      opacity: 1.0,
      transparent: false,
      emissiveHex: 0x000000,
      isInspectedHighlight: false,
      canonicalId: cId,
      group: g
    };
  } else {
    return {
      colorHex: baseColorHex,
      opacity: 1.0,
      transparent: false,
      emissiveHex: 0x000000,
      isInspectedHighlight: false,
      canonicalId: cId,
      group: g
    };
  }
}

/**
 * Standalone color transition controller managing material interpolation across animation frames
 */
export class AnatomyColorTransitionController {
  constructor(options = {}) {
    this.getMeshes = typeof options.getMeshes === "function" ? options.getMeshes : (() => []);
    this.isMeshPulsing = typeof options.isMeshPulsing === "function" ? options.isMeshPulsing : null;
    this.onFrame = options.onFrame || null;
    this.onComplete = options.onComplete || null;
    this.duration = typeof options.duration === "number" ? options.duration : 300;
    this.animFrameId = null;
    this.activeEntries = [];
  }

  isAnimating() {
    return this.animFrameId !== null;
  }

  cancel() {
    if (this.animFrameId !== null) {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(this.animFrameId);
      }
      this.animFrameId = null;
    }
    this.activeEntries = [];
  }

  destroy() {
    this.cancel();
  }

  transition(options = {}) {
    const {
      heatmapData = null,
      inspectedMuscleId = null,
      presentationMode = "full",
      immediate = false,
      duration = this.duration
    } = options;

    // Cancel previous in-flight transition before starting new one
    this.cancel();

    const meshes = Array.from(this.getMeshes());
    if (!meshes.length) return;

    // Identify active inspected group if an inspectedMuscleId is active
    let activeInspectedGroup = null;
    if (inspectedMuscleId) {
      for (const mesh of meshes) {
        const cId = getCanonicalMuscleIdForMesh(mesh.name, mesh.userData?.group);
        if (cId === inspectedMuscleId) {
          activeInspectedGroup = mesh.userData?.group || null;
          break;
        }
      }
    }

    const shouldAnimate = !immediate && duration > 0 && !prefersReducedMotion();
    const entries = [];

    for (const mesh of meshes) {
      const targetState = computeTargetMeshVisualState(
        mesh,
        heatmapData,
        inspectedMuscleId,
        presentationMode,
        activeInspectedGroup
      );

      const materials = getMeshMaterials(mesh);
      for (const mat of materials) {
        if (!mat) continue;

        // Apply non-color visual properties immediately
        mat.opacity = targetState.opacity;
        mat.transparent = targetState.transparent;
        if (mat.emissive && typeof mat.emissive.setHex === "function") {
          if (!this.isMeshPulsing || !this.isMeshPulsing(mesh)) {
            mat.emissive.setHex(targetState.emissiveHex);
          }
        }

        if (!mat.color || typeof mat.color.copy !== "function") continue;

        if (!shouldAnimate) {
          mat.color.setHex(targetState.colorHex);
        } else {
          // If mesh is actively inspected highlight, preserve lime highlight immediately without lerping
          if (targetState.isInspectedHighlight) {
            mat.color.setHex(targetState.colorHex);
          } else {
            // Allocate / reuse persistent THREE.Color on material to avoid GC pressure
            if (!mat._leanStartColor) mat._leanStartColor = new THREE.Color();
            if (!mat._leanTargetColor) mat._leanTargetColor = new THREE.Color();

            // Starting color is the currently displayed/interpolated color
            mat._leanStartColor.copy(mat.color);
            mat._leanTargetColor.setHex(targetState.colorHex);

            entries.push({
              material: mat,
              startColor: mat._leanStartColor,
              targetColor: mat._leanTargetColor
            });
          }
        }
      }
    }

    if (!shouldAnimate || entries.length === 0) {
      if (typeof this.onComplete === "function") {
        this.onComplete();
      }
      return;
    }

    this.activeEntries = entries;
    let startTime = null;

    const step = (timestamp) => {
      const now = typeof timestamp === "number" ? timestamp : (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = now - startTime;
      const progress = Math.min(Math.max(elapsed / duration, 0), 1);
      const alpha = easeOutCubic(progress);

      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        entry.material.color.lerpColors(entry.startColor, entry.targetColor, alpha);
      }

      if (typeof this.onFrame === "function") {
        this.onFrame({ progress, alpha, elapsed });
      }

      if (progress < 1) {
        this.animFrameId = requestAnimationFrame(step);
      } else {
        // Guarantee final exact match to target color
        for (let i = 0; i < entries.length; i++) {
          const entry = entries[i];
          entry.material.color.copy(entry.targetColor);
        }
        this.animFrameId = null;
        this.activeEntries = [];
        if (typeof this.onComplete === "function") {
          this.onComplete();
        }
      }
    };

    this.animFrameId = requestAnimationFrame(step);
  }
}

/**
 * Safely extracts recorded set count for a canonical muscle ID from daily heatmap data
 */
export function getSetsFromHeatmap(heatmapData, canonicalId) {
  if (!heatmapData || typeof heatmapData !== "object" || !heatmapData.muscles) return 0;
  const m = heatmapData.muscles[canonicalId];
  if (!m || typeof m.sets !== "number" || isNaN(m.sets) || m.sets <= 0) return 0;
  return m.sets;
}

/**
 * Evaluates which canonical muscle IDs have transitioned from 0 sets to >= 1 sets
 * as a result of a saved workout session.
 *
 * @param {Map<string, number>|Object} beforeSets - Map or object of canonical IDs to previous set counts
 * @param {Map<string, number>|Object} afterSets - Map or object of canonical IDs to new set counts
 * @param {Iterable<string>} canonicalIds - List or set of canonical IDs to evaluate
 * @returns {string[]} Array of newly activated canonical muscle IDs
 */
export function evaluateWorkoutSaveActivation(beforeSets, afterSets, canonicalIds) {
  const newlyActivated = [];
  if (!beforeSets || !afterSets || !canonicalIds) return newlyActivated;

  for (const cId of canonicalIds) {
    const prev = typeof beforeSets.get === "function" ? (beforeSets.get(cId) || 0) : (beforeSets[cId] || 0);
    const next = typeof afterSets.get === "function" ? (afterSets.get(cId) || 0) : (afterSets[cId] || 0);
    const prevCount = typeof prev === "number" && !isNaN(prev) ? prev : 0;
    const nextCount = typeof next === "number" && !isNaN(next) ? next : 0;

    if (prevCount === 0 && nextCount > 0) {
      newlyActivated.push(cId);
    }
  }

  return newlyActivated;
}

/**
 * Evaluates which canonical muscle IDs have transitioned from 0 sets to >= 1 sets
 *
 * @param {Map<string, number>} lastSetCounts - Map of canonical IDs to previous set counts
 * @param {Object|null} nextHeatmap - Current heatmap data
 * @param {Iterable<string>} canonicalIds - List or set of canonical IDs to evaluate
 * @returns {string[]} Array of newly activated canonical muscle IDs
 */
export function evaluateNewlyActivatedMuscles(lastSetCounts, nextHeatmap, canonicalIds) {
  const newlyActivated = [];
  if (!lastSetCounts || !canonicalIds) return newlyActivated;

  for (const cId of canonicalIds) {
    const prevSets = lastSetCounts.get(cId) || 0;
    const newSets = getSetsFromHeatmap(nextHeatmap, cId);
    if (prevSets === 0 && newSets > 0) {
      newlyActivated.push(cId);
    }
  }

  return newlyActivated;
}

/**
 * Returns the underlying base emissive hex for a mesh given current inspection context
 */
export function getBaseEmissiveHex(mesh, inspectedMuscleId, activeInspectedGroup) {
  if (inspectedMuscleId && mesh) {
    const g = mesh.userData?.group || "General";
    const cId = getCanonicalMuscleIdForMesh(mesh.name, g);
    if (g === activeInspectedGroup || cId === inspectedMuscleId) {
      return 0x283800; // Selected muscle inspection emissive highlight
    }
  }
  return 0x000000;
}

/**
 * Evaluates pulse intensity curve:
 * - 0ms -> 0.0
 * - 120ms -> 1.0 (smooth sine ease into peak)
 * - 400ms -> 0.0 (smooth cubic decay back to base)
 */
export function getPulseIntensity(elapsedMs, duration = PULSE_DURATION, peakTime = PULSE_PEAK_TIME) {
  if (elapsedMs <= 0) return 0;
  if (elapsedMs >= duration) return 0;

  if (elapsedMs <= peakTime) {
    const u = elapsedMs / peakTime;
    return Math.sin((u * Math.PI) / 2);
  } else {
    const v = (elapsedMs - peakTime) / (duration - peakTime);
    const rem = 1 - v;
    return rem * rem * rem;
  }
}

/**
 * Standalone pulse animation controller managing emissive highlight pulses for newly activated muscles
 */
export class AnatomyPulseController {
  constructor(options = {}) {
    this.getMeshesByCanonical = typeof options.getMeshesByCanonical === "function"
      ? options.getMeshesByCanonical
      : (() => new Map());
    this.getInspectedContext = typeof options.getInspectedContext === "function"
      ? options.getInspectedContext
      : (() => ({ inspectedMuscleId: null, activeInspectedGroup: null }));
    this.onFrame = options.onFrame || null;
    this.onComplete = options.onComplete || null;
    this.duration = typeof options.duration === "number" ? options.duration : PULSE_DURATION;
    this.peakTime = typeof options.peakTime === "number" ? options.peakTime : PULSE_PEAK_TIME;
    this.peakColorHex = typeof options.peakColorHex === "number" ? options.peakColorHex : PEAK_PULSE_COLOR;

    this.animFrameId = null;
    this.activePulses = new Map(); // canonicalId -> PulseEntry
    this.pulsingMeshSet = new Set(); // Set of meshes currently being animated

    this._tempBaseColor = new THREE.Color();
    this._tempPeakColor = new THREE.Color(this.peakColorHex);
  }

  isAnimating() {
    return this.animFrameId !== null;
  }

  isMeshPulsing(mesh) {
    return this.pulsingMeshSet.has(mesh);
  }

  restoreBaseEmissive() {
    const { inspectedMuscleId, activeInspectedGroup } = this.getInspectedContext();
    for (const entry of this.activePulses.values()) {
      for (const item of entry.items) {
        const baseHex = getBaseEmissiveHex(item.mesh, inspectedMuscleId, activeInspectedGroup);
        for (const mat of item.materials) {
          if (mat && mat.emissive && typeof mat.emissive.setHex === "function") {
            mat.emissive.setHex(baseHex);
          }
        }
      }
    }
  }

  cancel() {
    if (this.animFrameId !== null) {
      if (typeof cancelAnimationFrame === "function") {
        cancelAnimationFrame(this.animFrameId);
      }
      this.animFrameId = null;
    }
    this.restoreBaseEmissive();
    this.activePulses.clear();
    this.pulsingMeshSet.clear();
  }

  destroy() {
    this.cancel();
  }

  trigger(canonicalIds = [], options = {}) {
    if (!Array.isArray(canonicalIds) || canonicalIds.length === 0) return;
    if (prefersReducedMotion()) return;

    const duration = typeof options.duration === "number" ? options.duration : this.duration;
    const peakTime = typeof options.peakTime === "number" ? options.peakTime : this.peakTime;

    // Cancel and safely replace previous in-flight pulses before starting new activation
    this.cancel();

    const meshesByCanonical = this.getMeshesByCanonical();

    for (const cId of canonicalIds) {
      const meshes = meshesByCanonical.get(cId) || [];
      if (!meshes.length) continue;

      const items = [];
      for (const mesh of meshes) {
        this.pulsingMeshSet.add(mesh);
        items.push({
          mesh,
          materials: getMeshMaterials(mesh)
        });
      }

      this.activePulses.set(cId, {
        canonicalId: cId,
        startTime: null,
        duration,
        peakTime,
        items
      });
    }

    if (this.activePulses.size === 0) return;

    const step = (timestamp) => {
      const now = typeof timestamp === "number" ? timestamp : (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
      const { inspectedMuscleId, activeInspectedGroup } = this.getInspectedContext();
      let allDone = true;

      for (const [cId, entry] of Array.from(this.activePulses.entries())) {
        if (entry.startTime === null) {
          entry.startTime = now;
        }
        const elapsed = now - entry.startTime;
        if (elapsed >= entry.duration) {
          for (const item of entry.items) {
            this.pulsingMeshSet.delete(item.mesh);
            const baseHex = getBaseEmissiveHex(item.mesh, inspectedMuscleId, activeInspectedGroup);
            for (const mat of item.materials) {
              if (mat && mat.emissive && typeof mat.emissive.setHex === "function") {
                mat.emissive.setHex(baseHex);
              }
            }
          }
          this.activePulses.delete(cId);
        } else {
          allDone = false;
          const intensity = getPulseIntensity(elapsed, entry.duration, entry.peakTime);

          for (const item of entry.items) {
            const baseHex = getBaseEmissiveHex(item.mesh, inspectedMuscleId, activeInspectedGroup);
            this._tempBaseColor.setHex(baseHex);

            for (const mat of item.materials) {
              if (mat && mat.emissive && typeof mat.emissive.lerpColors === "function") {
                mat.emissive.lerpColors(this._tempBaseColor, this._tempPeakColor, intensity);
              }
            }
          }
        }
      }

      if (typeof this.onFrame === "function") {
        this.onFrame({ activeCount: this.activePulses.size });
      }

      if (!allDone && this.activePulses.size > 0) {
        this.animFrameId = requestAnimationFrame(step);
      } else {
        this.animFrameId = null;
        this.pulsingMeshSet.clear();
        if (typeof this.onComplete === "function") {
          this.onComplete();
        }
      }
    };

    this.animFrameId = requestAnimationFrame(step);
  }
}

/**
 * Maps a 3D mesh part/group to its corresponding canonical 16-muscle identifier
 */
export function getCanonicalMuscleIdForMesh(meshName, group) {
  if (group === "Chest") return "chest";
  if (group === "Biceps") return "biceps";
  if (group === "Triceps") return "triceps";
  if (group === "Forearms") return "forearms";
  if (group === "Abs") return "abs";
  if (group === "Obliques") return "obliques";
  if (group === "LowerBack") return "lower_back";
  if (group === "Glutes") return "glutes";
  if (group === "Quadriceps") return "quadriceps";
  if (group === "Hamstrings") return "hamstrings";
  if (group === "Calves") return "calves";

  if (group === "Shoulders") {
    // Deltoid heads
    if (meshName.includes("FJ1371")) return "anterior_deltoids";
    if (meshName.includes("FJ1372")) return "lateral_deltoids";
    if (meshName.includes("FJ1373")) return "posterior_deltoids";
    return "lateral_deltoids";
  }

  if (group === "UpperBack") {
    // Trapezius vs others
    if (meshName.includes("FJ1428") || meshName.includes("FJ1429") || meshName.includes("FJ1430") || meshName.includes("FJ1431")) {
      return "traps";
    }
    return "traps"; // Rhomboids, levators, teres default to traps/upper back tracking
  }

  return "chest";
}

/**
 * Tests WebGL support safely
 */
export function isWebGLAvailable() {
  try {
    const canvas = document.createElement("canvas");
    return !!(window.WebGLRenderingContext && (canvas.getContext("webgl") || canvas.getContext("experimental-webgl")));
  } catch {
    return false;
  }
}

/**
 * Initializes the standalone 3D Dual Anatomy Viewer
 */
export async function createAnatomy3DViewer(container, options = {}) {
  const checkWebGL = typeof options.isWebGLAvailableFn === "function" ? options.isWebGLAvailableFn : isWebGLAvailable;
  if (!checkWebGL()) {
    return { supported: false };
  }

  const {
    heatmapData = null,
    onMuscleSelect = null,
    initialPresentationMode = "full", // "full" (Mode A Default) | "half" (Mode B)
    initialSplitMode = "world",       // "world" (True Sagittal) | "camera" (View-Aligned)
    inspectedMuscleId = null,
    gltfLoader = null,
    fetchFn = typeof fetch === "function" ? fetch : null,
    rendererFactory = null,
    controlsFactory = null,
    _allowDetachedForTest = false
  } = options;

  // Cancel any stale pending or active viewer attached to this container before replacing DOM
  if (typeof container.__a3d_pendingDestroy === "function") {
    try { container.__a3d_pendingDestroy(); } catch (_) {}
  }
  if (container.__a3d_viewer && typeof container.__a3d_viewer.destroy === "function") {
    try { container.__a3d_viewer.destroy(); } catch (_) {}
  }

  const instanceId = ++viewerInstanceCounter;
  container.__a3d_mountId = instanceId;
  activeViewerIds.add(instanceId);

  let presentationMode = initialPresentationMode;
  let splitMode = initialSplitMode;
  let currentInspectedId = inspectedMuscleId;
  let currentHeatmapData = heatmapData;
  let autoRotate = false;
  let destroyed = false;
  let modelsReady = false;
  const abortController = typeof AbortController === "function" ? new AbortController() : null;

  // Root wrapper layout
  container.innerHTML = `
    <div class="anatomy-3d-wrapper">
      <div class="anatomy-3d-loading" id="a3d-loading">Loading 3D Anatomy Engine...</div>

      <!-- Top Mode Selector Bar -->
      <div class="anatomy-3d-topbar">
        <div class="anatomy-3d-pill-group">
          <button type="button" class="a3d-pill ${presentationMode === 'full' ? 'active' : ''}" id="a3d-btn-full" data-mode="full">Full Muscular</button>
          <button type="button" class="a3d-pill ${presentationMode === 'half' ? 'active' : ''}" id="a3d-btn-half" data-mode="half">Half-Body</button>
        </div>
        <div class="anatomy-3d-split-group" id="a3d-split-ctrls" style="display:${presentationMode === 'half' ? 'flex' : 'none'};">
          <button type="button" class="a3d-subpill ${splitMode === 'world' ? 'active' : ''}" id="a3d-btn-split-world">Sagittal</button>
          <button type="button" class="a3d-subpill ${splitMode === 'camera' ? 'active' : ''}" id="a3d-btn-split-cam">View</button>
        </div>
      </div>

      <!-- WebGL Canvas Mount -->
      <div class="anatomy-3d-canvas-mount" id="a3d-canvas-box"></div>

      <!-- Bottom Camera Bar -->
      <div class="anatomy-3d-botbar">
        <button type="button" class="a3d-btn-cam" id="a3d-cam-front">Front</button>
        <button type="button" class="a3d-btn-cam" id="a3d-cam-back">Back</button>
        <button type="button" class="a3d-btn-cam" id="a3d-cam-side">Side</button>
        <button type="button" class="a3d-btn-cam" id="a3d-cam-orbit">Orbit</button>
        <button type="button" class="a3d-btn-cam" id="a3d-cam-reset">Reset</button>
      </div>
    </div>
  `;

  const canvasBox = container.querySelector("#a3d-canvas-box");
  const loadingEl = container.querySelector("#a3d-loading");

  const width = (canvasBox && canvasBox.clientWidth) || 360;
  const height = (canvasBox && canvasBox.clientHeight) || 460;

  // 1. Scene & Camera
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a100d);

  const camera = new THREE.PerspectiveCamera(36, width / height, 0.05, 50);
  camera.position.set(0, 1.05, 2.7);

  // 2. Renderer
  const renderer = typeof rendererFactory === "function"
    ? rendererFactory({ width, height })
    : new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance", preserveDrawingBuffer: true });
  if (typeof renderer.setPixelRatio === "function" && typeof window !== "undefined") {
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  }
  if (typeof renderer.setSize === "function") {
    renderer.setSize(width, height);
  }
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  renderer.localClippingEnabled = true;
  if (canvasBox && renderer.domElement) {
    canvasBox.appendChild(renderer.domElement);
  }

  // 3. OrbitControls
  const controls = typeof controlsFactory === "function"
    ? controlsFactory(camera, renderer.domElement)
    : new OrbitControls(camera, renderer.domElement);
  if (controls.target && typeof controls.target.set === "function") {
    controls.target.set(0, 0.92, 0);
  }
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minDistance = 0.4;
  controls.maxDistance = 5.0;

  // 4. Studio Lighting Setup matching medical reference photos
  const hemiLight = new THREE.HemisphereLight(0xffffff, 0x2a3238, 1.25);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight(0xfffbf5, 1.8);
  keyLight.position.set(2.6, 3.8, 3.2);
  scene.add(keyLight);

  const fillLight = new THREE.DirectionalLight(0xdae8f5, 1.2);
  fillLight.position.set(-2.6, 2.2, 2.2);
  scene.add(fillLight);

  const rimLight1 = new THREE.DirectionalLight(0xffffff, 1.3);
  rimLight1.position.set(2.2, 2.8, -3.0);
  scene.add(rimLight1);

  const rimLight2 = new THREE.DirectionalLight(0xbad2ff, 1.0);
  rimLight2.position.set(-2.2, 2.8, -3.0);
  scene.add(rimLight2);

  const bounceLight = new THREE.DirectionalLight(0x384540, 0.45);
  bounceLight.position.set(0, -3.0, 0.5);
  scene.add(bounceLight);

  // Pedestal
  const pedestal = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.58, 0.02, 64),
    new THREE.MeshStandardMaterial({ color: 0x141f19, roughness: 0.8, metalness: 0.1 })
  );
  pedestal.position.set(0, -0.01, 0);
  scene.add(pedestal);

  let skinModel = null;
  let skullModel = null;
  let muscleModel = null;
  let pointerListenerAttached = false;
  let resizeListenerAttached = false;
  let gpuDisposed = false;
  let controlsChangeHandler = null;
  let onResizeHandler = null;
  let onPointerDownHandler = null;

  const isStaleOrDestroyed = () =>
    destroyed ||
    container.__a3d_mountId !== instanceId ||
    (!_allowDetachedForTest && typeof container.isConnected === "boolean" && !container.isConnected);

  function updateCameraSplit() {
    if (presentationMode === "half" && splitMode === "camera") {
      const camRight = new THREE.Vector3();
      camRight.crossVectors(camera.up, camera.getWorldDirection(new THREE.Vector3())).normalize();
      skinClipPlane.set(camRight, 0.0);
      muscleClipPlane.set(camRight.clone().negate(), 0.0);
    }
  }

  // On-demand / dirty-flag scheduler (renders ONLY when dirty, autoRotating, or damping)
  const renderScheduler = createRenderScheduler({
    renderFrame: () => {
      if (destroyed || gpuDisposed) return false;
      if (autoRotate) {
        if (muscleModel) muscleModel.rotation.y += 0.007;
        if (skinModel) skinModel.rotation.y += 0.007;
        if (skullModel) skullModel.rotation.y += 0.007;
      }
      const dampingChanged = typeof controls.update === "function" ? Boolean(controls.update()) : false;
      updateCameraSplit();
      if (typeof renderer.render === "function") {
        renderer.render(scene, camera);
      }
      return autoRotate || dampingChanged;
    },
    shouldContinue: () => !destroyed && !gpuDisposed && autoRotate
  });

  function requestRender() {
    if (!isStaleOrDestroyed() && !gpuDisposed) {
      renderScheduler.requestRender();
    }
  }

  controlsChangeHandler = requestRender;
  if (typeof controls.addEventListener === "function") {
    controls.addEventListener("change", controlsChangeHandler);
  }

  // 6. Controllers & Loaders
  const loader = gltfLoader || new GLTFLoader();
  const muscleMeshes = new Map();
  const meshesByCanonical = new Map();
  const lastSetCounts = new Map();
  const createdMaterials = [pedestal.material];

  function getActiveInspectedGroup() {
    if (!currentInspectedId) return null;
    const meshes = meshesByCanonical.get(currentInspectedId);
    if (meshes && meshes[0] && meshes[0].userData?.group) {
      return meshes[0].userData.group;
    }
    return null;
  }

  const pulseController = new AnatomyPulseController({
    getMeshesByCanonical: () => meshesByCanonical,
    getInspectedContext: () => ({
      inspectedMuscleId: currentInspectedId,
      activeInspectedGroup: getActiveInspectedGroup()
    }),
    onFrame: requestRender,
    onComplete: requestRender,
    duration: PULSE_DURATION,
    peakTime: PULSE_PEAK_TIME,
    peakColorHex: PEAK_PULSE_COLOR
  });

  const transitionController = new AnatomyColorTransitionController({
    getMeshes: () => Array.from(muscleMeshes.values()),
    isMeshPulsing: (mesh) => pulseController.isMeshPulsing(mesh),
    onFrame: requestRender,
    onComplete: requestRender,
    duration: 300
  });

  function disposeGpuAndListeners({ clearDom = false } = {}) {
    if (!gpuDisposed) {
      gpuDisposed = true;
      renderScheduler.destroy();
      transitionController.destroy();
      pulseController.destroy();

      if (resizeListenerAttached && onResizeHandler && typeof window !== "undefined") {
        window.removeEventListener("resize", onResizeHandler);
        resizeListenerAttached = false;
      }
      if (controlsChangeHandler && typeof controls.removeEventListener === "function") {
        controls.removeEventListener("change", controlsChangeHandler);
      }
      if (pointerListenerAttached && onPointerDownHandler && renderer.domElement && typeof renderer.domElement.removeEventListener === "function") {
        renderer.domElement.removeEventListener("pointerdown", onPointerDownHandler);
        pointerListenerAttached = false;
      }
      if (typeof controls.dispose === "function") {
        controls.dispose();
      }
      if (pedestal.geometry && typeof pedestal.geometry.dispose === "function") {
        pedestal.geometry.dispose();
      }
      for (const mat of createdMaterials) {
        disposeMaterialAndInstanceTextures(mat, sharedTextures);
      }
      // Dispose any instance-specific non-shared geometry or extra scene children
      scene.traverse((obj) => {
        if (obj !== pedestal && obj.geometry && !sharedGeometries.has(obj.geometry) && typeof obj.geometry.dispose === "function") {
          obj.geometry.dispose();
        }
      });
      scene.clear();
      muscleMeshes.clear();
      meshesByCanonical.clear();
      skinModel = null;
      skullModel = null;
      muscleModel = null;

      if (typeof renderer.dispose === "function") {
        renderer.dispose();
      }
    }
    if (clearDom && container.__a3d_mountId === instanceId) {
      container.innerHTML = "";
    }
  }

  function destroyViewer({ clearDom = true } = {}) {
    if (destroyed) return;
    destroyed = true;
    activeViewerIds.delete(instanceId);
    if (abortController && !abortController.signal.aborted) {
      try { abortController.abort(); } catch (_) {}
    }
    disposeGpuAndListeners({ clearDom });
    if (container.__a3d_pendingDestroy) {
      try { delete container.__a3d_pendingDestroy; } catch (_) {}
    }
    if (container.__a3d_viewer === viewerController) {
      try { delete container.__a3d_viewer; } catch (_) {}
    }
  }

  container.__a3d_pendingDestroy = () => destroyViewer({ clearDom: true });

  // Deduplicated Asset Metadata Load (clears inFlight promise on failure so next attempt retries)
  async function loadMuscleMapOnce() {
    if (cachedMuscleMap) return cachedMuscleMap;
    if (!fetchFn) return null;
    if (!inFlightMuscleMapPromise) {
      inFlightMuscleMapPromise = (async () => {
        try {
          const resp = await fetchFn("/assets/models/muscle-model-map.json");
          if (resp && resp.ok) {
            const nextMap = new Map();
            const json = await resp.json();
            for (const grp in json) {
              const list = json[grp];
              if (Array.isArray(list)) {
                list.forEach((m) => {
                  nextMap.set(m.partId, {
                    group: grp,
                    name: m.name,
                    side: m.side,
                    conceptId: m.conceptId,
                    triangleCount: m.triangleCount
                  });
                });
              }
            }
            cachedMuscleMap = nextMap;
            return cachedMuscleMap;
          }
        } catch (e) {
          console.warn("Could not load muscle-model-map.json:", e);
        }
        return null;
      })().finally(() => {
        inFlightMuscleMapPromise = null;
      });
    }
    return inFlightMuscleMapPromise;
  }

  function loadModelOnce(url, getCached, setCached) {
    const existing = getCached();
    if (existing) return Promise.resolve(existing);
    if (inFlightModelPromises.has(url)) {
      return inFlightModelPromises.get(url);
    }
    const p = new Promise((resolveModel, rejectModel) => {
      try {
        loader.load(
          url,
          (gltf) => {
            if (!gltf || !gltf.scene) {
              rejectModel(new Error(`Invalid GLTF payload for ${url}`));
              return;
            }
            collectModelSharedResources(gltf.scene);
            setCached(gltf.scene);
            resolveModel(gltf.scene);
          },
          undefined,
          (err) => {
            rejectModel(err || new Error(`Failed to load GLTF model: ${url}`));
          }
        );
      } catch (err) {
        rejectModel(err);
      }
    }).finally(() => {
      inFlightModelPromises.delete(url);
    });
    inFlightModelPromises.set(url, p);
    return p;
  }

  // Forward declarations cleanly bound after models instantiate
  let viewerController;

  await loadMuscleMapOnce();
  if (isStaleOrDestroyed()) {
    destroyViewer({ clearDom: false });
    return {
      supported: true,
      destroyed: true,
      loaded: false,
      isDestroyed: () => true,
      destroy() {},
      updateState() {},
      setPresentationMode() {},
      setCameraView() {},
      getPresentationMode: () => presentationMode,
      getCameraSnapshot: () => ({
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z },
        zoom: camera.zoom
      }),
      triggerActivationPulse() {},
      getLastTriggeredPulse: () => null
    };
  }

  let loadError = null;
  try {
    await Promise.all([
      loadModelOnce("/assets/models/lean-mode-muscles.glb", () => cachedMuscleModel, (s) => { cachedMuscleModel = s; }),
      loadModelOnce("/assets/models/human-body-surface.glb", () => cachedSkinModel, (s) => { cachedSkinModel = s; }),
      loadModelOnce("/assets/models/human-skull.glb", () => cachedSkullModel, (s) => { cachedSkullModel = s; })
    ]);
  } catch (err) {
    loadError = err;
    console.warn("3D GLTF model loading failed:", err);
  }

  if (isStaleOrDestroyed()) {
    destroyViewer({ clearDom: false });
    return {
      supported: true,
      destroyed: true,
      loaded: false,
      isDestroyed: () => true,
      destroy() {},
      updateState() {},
      setPresentationMode() {},
      setCameraView() {},
      getPresentationMode: () => presentationMode,
      getCameraSnapshot: () => ({
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z },
        zoom: camera.zoom
      }),
      triggerActivationPulse() {},
      getLastTriggeredPulse: () => null
    };
  }

  if (loadError || !cachedMuscleModel || !cachedSkinModel || !cachedSkullModel) {
    // Cleanly dispose WebGL resources on failure so zero GPU contexts leak
    disposeGpuAndListeners({ clearDom: false });
    if (loadingEl) {
      loadingEl.innerHTML = `<div style="text-align:center; padding:12px;">
        <p style="margin:0 0 8px;">3D anatomy models are unavailable offline right now.</p>
        <button type="button" class="button ghost small-button" data-anatomy-display="2d">Switch to 2D View</button>
      </div>`;
      loadingEl.style.display = "flex";
    }
    viewerController = {
      supported: true,
      loaded: false,
      failed: true,
      isDestroyed: () => destroyed,
      getPresentationMode: () => presentationMode,
      getCameraSnapshot: () => ({
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z },
        zoom: camera.zoom
      }),
      updateState() {},
      setPresentationMode() {},
      setCameraView() {},
      triggerActivationPulse() {},
      getLastTriggeredPulse: () => null,
      destroy: () => destroyViewer({ clearDom: true })
    };
    try {
      container.__a3d_viewer = viewerController;
      delete container.__a3d_pendingDestroy;
    } catch (_) {}
    return viewerController;
  }

  // Instantiate per-viewer clones sharing underlying cached BufferGeometry without cross-viewer mutation
  muscleModel = typeof cachedMuscleModel.clone === "function" ? cachedMuscleModel.clone(true) : cachedMuscleModel;
  skinModel = typeof cachedSkinModel.clone === "function" ? cachedSkinModel.clone(true) : cachedSkinModel;
  skullModel = typeof cachedSkullModel.clone === "function" ? cachedSkullModel.clone(true) : cachedSkullModel;

  // Configure skin
  skinModel.traverse((child) => {
    if (child.isMesh) {
      const mat = new THREE.MeshStandardMaterial({
        color: SKIN_COLOR,
        roughness: 0.62,
        metalness: 0.04,
        side: THREE.DoubleSide,
        clippingPlanes: [skinClipPlane],
        clipShadows: true
      });
      createdMaterials.push(mat);
      child.material = mat;
      child.raycast = () => {}; // Never intercept raycasting
    }
  });

  // Configure skull
  skullModel.traverse((child) => {
    if (child.isMesh) {
      const mat = new THREE.MeshStandardMaterial({
        color: presentationMode === "full" ? BONE_SLATE_COLOR : BONE_COLOR,
        roughness: 0.46,
        metalness: 0.15,
        side: THREE.DoubleSide,
        clippingPlanes: presentationMode === "full" ? [] : [muscleClipPlane],
        clipShadows: true
      });
      createdMaterials.push(mat);
      child.material = mat;
      child.raycast = () => {};
    }
  });

  // Configure muscles
  muscleModel.traverse((child) => {
    if (child.isMesh) {
      const info = cachedMuscleMap?.get(child.name);
      child.userData = info || {
        group: "General",
        name: child.name,
        side: child.name.endsWith("M") ? "left" : "right",
        conceptId: "DBCLS 4.0"
      };
      const mat = new THREE.MeshStandardMaterial({
        color: METALLIC_SLATE_COLOR,
        roughness: 0.42,
        metalness: 0.18,
        side: THREE.DoubleSide,
        clippingPlanes: presentationMode === "full" ? [] : [muscleClipPlane],
        clipShadows: true
      });
      createdMaterials.push(mat);
      child.material = mat;
      muscleMeshes.set(child.name, child);
    }
  });

  for (const mesh of muscleMeshes.values()) {
    const g = mesh.userData?.group || "General";
    const cId = getCanonicalMuscleIdForMesh(mesh.name, g);
    let list = meshesByCanonical.get(cId);
    if (!list) {
      list = [];
      meshesByCanonical.set(cId, list);
    }
    list.push(mesh);
  }

  for (const cId of meshesByCanonical.keys()) {
    lastSetCounts.set(cId, getSetsFromHeatmap(currentHeatmapData, cId));
  }

  skinModel.visible = (presentationMode === "half");
  scene.add(skinModel);
  scene.add(skullModel);
  scene.add(muscleModel);
  modelsReady = true;

  // 7. Shading & Heatmap Coloring Logic
  function recolorMuscles(options = {}) {
    if (destroyed || !modelsReady) return;
    const { immediate = false, duration = 300 } = options;
    transitionController.transition({
      heatmapData: currentHeatmapData,
      inspectedMuscleId: currentInspectedId,
      presentationMode,
      immediate,
      duration
    });
  }

  recolorMuscles({ immediate: true });
  if (loadingEl) loadingEl.style.display = "none";
  requestRender();

  // 8. Presentation Mode & Split Control
  function setPresentationMode(mode) {
    presentationMode = mode;
    const btnFull = container.querySelector("#a3d-btn-full");
    const btnHalf = container.querySelector("#a3d-btn-half");
    const splitCtrls = container.querySelector("#a3d-split-ctrls");

    if (btnFull) btnFull.classList.toggle("active", mode === "full");
    if (btnHalf) btnHalf.classList.toggle("active", mode === "half");
    if (splitCtrls) splitCtrls.style.display = (mode === "half" ? "flex" : "none");

    if (mode === "full") {
      // Mode A: Full Muscular Anatomy (Bilateral)
      if (skinModel) skinModel.visible = false;
      muscleMeshes.forEach((mesh) => {
        mesh.material.clippingPlanes = [];
        mesh.material.needsUpdate = true;
      });
      if (skullModel) {
        skullModel.traverse((child) => {
          if (child.isMesh) {
            child.material.clippingPlanes = [];
            child.material.color.setHex(BONE_SLATE_COLOR);
            child.material.needsUpdate = true;
          }
        });
      }
    } else {
      // Mode B: Half-Body Comparison
      if (skinModel) {
        skinModel.visible = true;
        skinModel.traverse((child) => {
          if (child.isMesh) {
            child.material.clippingPlanes = [skinClipPlane];
            child.material.needsUpdate = true;
          }
        });
      }
      muscleMeshes.forEach((mesh) => {
        mesh.material.clippingPlanes = [muscleClipPlane];
        mesh.material.needsUpdate = true;
      });
      if (skullModel) {
        skullModel.traverse((child) => {
          if (child.isMesh) {
            child.material.clippingPlanes = [muscleClipPlane];
            child.material.color.setHex(BONE_COLOR);
            child.material.needsUpdate = true;
          }
        });
      }
    }

    recolorMuscles({ immediate: true });
    requestRender();
  }

  function setSplitMode(mode) {
    if (destroyed) return;
    splitMode = mode;
    const btnW = container.querySelector("#a3d-btn-split-world");
    const btnC = container.querySelector("#a3d-btn-split-cam");
    if (btnW) btnW.classList.toggle("active", mode === "world");
    if (btnC) btnC.classList.toggle("active", mode === "camera");

    if (mode === "world") {
      skinClipPlane.set(new THREE.Vector3(1, 0, 0), 0.0);
      muscleClipPlane.set(new THREE.Vector3(-1, 0, 0), 0.0);
    }
    requestRender();
  }

  // 9. Camera Controls & Presets
  function setCameraView(view) {
    if (destroyed) return;
    if (view === "front") {
      camera.position.set(0, 1.05, 2.7);
      if (controls.target && typeof controls.target.set === "function") controls.target.set(0, 0.92, 0);
    } else if (view === "back") {
      camera.position.set(0, 1.05, -2.7);
      if (controls.target && typeof controls.target.set === "function") controls.target.set(0, 0.92, 0);
    } else if (view === "side") {
      camera.position.set(-2.7, 1.05, 0);
      if (controls.target && typeof controls.target.set === "function") controls.target.set(0, 0.92, 0);
    } else if (view === "reset") {
      camera.position.set(0, 1.05, 2.7);
      if (controls.target && typeof controls.target.set === "function") controls.target.set(0, 0.92, 0);
      currentInspectedId = null;
      pulseController.cancel();
      recolorMuscles({ immediate: true });
      if (onMuscleSelect) onMuscleSelect(null);
    }
    if (typeof controls.update === "function") controls.update();
    requestRender();
  }

  // 10. Pointer Raycasting for Muscle Selection
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();

  onPointerDownHandler = function onPointerDown(e) {
    if (destroyed || !renderer.domElement || typeof renderer.domElement.getBoundingClientRect !== "function") return;
    const rect = renderer.domElement.getBoundingClientRect();
    mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const activeMeshes = Array.from(muscleMeshes.values());
    const intersects = raycaster.intersectObjects(activeMeshes);

    if (intersects.length > 0) {
      let hit = null;
      if (presentationMode === "full") {
        hit = intersects[0];
      } else {
        if (splitMode === "world") {
          hit = intersects.find((h) => h.point.x <= 0.01);
        } else {
          hit = intersects.find((h) => muscleClipPlane.distanceToPoint(h.point) >= 0);
        }
      }

      if (hit && hit.object) {
        const mesh = hit.object;
        const data = mesh.userData || {};
        const group = data.group || "General";
        const cId = getCanonicalMuscleIdForMesh(mesh.name, group);

        currentInspectedId = cId;
        recolorMuscles({ immediate: true });

        if (onMuscleSelect) {
          onMuscleSelect({
            muscleId: cId,
            name: data.name || mesh.name,
            side: data.side || (mesh.name.endsWith("M") ? "left" : "right"),
            group,
            conceptId: data.conceptId || "FMA",
            meshName: mesh.name
          });
        }
        return;
      }
    }

    // Deselect if background clicked
    currentInspectedId = null;
    recolorMuscles({ immediate: true });
    if (onMuscleSelect) onMuscleSelect(null);
  };

  if (renderer.domElement && typeof renderer.domElement.addEventListener === "function") {
    renderer.domElement.addEventListener("pointerdown", onPointerDownHandler);
    pointerListenerAttached = true;
  }

  // Bind UI Buttons
  container.querySelector("#a3d-btn-full")?.addEventListener("click", () => setPresentationMode("full"));
  container.querySelector("#a3d-btn-half")?.addEventListener("click", () => setPresentationMode("half"));
  container.querySelector("#a3d-btn-split-world")?.addEventListener("click", () => setSplitMode("world"));
  container.querySelector("#a3d-btn-split-cam")?.addEventListener("click", () => setSplitMode("camera"));

  container.querySelector("#a3d-cam-front")?.addEventListener("click", () => setCameraView("front"));
  container.querySelector("#a3d-cam-back")?.addEventListener("click", () => setCameraView("back"));
  container.querySelector("#a3d-cam-side")?.addEventListener("click", () => setCameraView("side"));
  container.querySelector("#a3d-cam-reset")?.addEventListener("click", () => setCameraView("reset"));

  const btnOrbit = container.querySelector("#a3d-cam-orbit");
  btnOrbit?.addEventListener("click", () => {
    autoRotate = !autoRotate;
    btnOrbit.classList.toggle("active", autoRotate);
    if (autoRotate) requestRender();
  });

  // Resize handler
  onResizeHandler = function onResize() {
    if (destroyed || !canvasBox) return;
    const w = canvasBox.clientWidth || 360;
    const h = canvasBox.clientHeight || 460;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (typeof renderer.setSize === "function") {
      renderer.setSize(w, h);
    }
    requestRender();
  };

  if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
    window.addEventListener("resize", onResizeHandler);
    resizeListenerAttached = true;
  }

  let lastPulseEvent = null;

  // Return public controller interface
  viewerController = {
    supported: true,
    loaded: true,
    isDestroyed: () => destroyed,
    getCameraSnapshot() {
      return {
        position: { x: camera.position.x, y: camera.position.y, z: camera.position.z },
        rotation: { x: camera.rotation.x, y: camera.rotation.y, z: camera.rotation.z },
        zoom: camera.zoom
      };
    },
    getPresentationMode: () => presentationMode,
    triggerActivationPulse(canonicalIds) {
      if (destroyed || prefersReducedMotion()) return;
      if (Array.isArray(canonicalIds) && canonicalIds.length > 0) {
        lastPulseEvent = { timestamp: performance.now(), ids: [...canonicalIds] };
        pulseController.trigger(canonicalIds);
        requestRender();
      }
    },
    getLastTriggeredPulse: () => (lastPulseEvent ? { timestamp: lastPulseEvent.timestamp, ids: [...lastPulseEvent.ids] } : null),
    updateState({ heatmapData: nextHeatmap, inspectedMuscleId: nextInspectedId, immediate = false, duration = 300, newlyActivatedMuscleIds = null } = {}) {
      if (destroyed) return;
      const hasNewHeatmap = nextHeatmap !== undefined;
      currentHeatmapData = hasNewHeatmap ? nextHeatmap : currentHeatmapData;
      currentInspectedId = nextInspectedId !== undefined ? nextInspectedId : currentInspectedId;

      if (hasNewHeatmap) {
        for (const cId of meshesByCanonical.keys()) {
          lastSetCounts.set(cId, getSetsFromHeatmap(currentHeatmapData, cId));
        }
      }

      recolorMuscles({ immediate, duration });

      if (Array.isArray(newlyActivatedMuscleIds) && newlyActivatedMuscleIds.length > 0 && !prefersReducedMotion()) {
        pulseController.trigger(newlyActivatedMuscleIds);
      } else {
        pulseController.cancel();
      }
      requestRender();
    },
    setPresentationMode,
    setCameraView,
    destroy: () => destroyViewer({ clearDom: true })
  };

  try {
    delete container.__a3d_pendingDestroy;
    container.__a3d_viewer = viewerController;
  } catch (_) {}

  return viewerController;
}
