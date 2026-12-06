/**
 * LEAN MODE — Calorie Ring Animation & Numerical Interpolation Engine
 * 
 * Manages smooth visual progression of the daily calorie ring and
 * central counter interpolation on the Today screen.
 * 
 * Zero external dependencies — relies purely on requestAnimationFrame
 * and standard CSS custom properties.
 */

/**
 * Calculates pure presentation metrics for the calorie ring.
 *
 * @param {Object} [params]
 * @param {number} [params.totalsCalories=0] Consumed calories logged on the active date
 * @param {number|null} [params.targetCalories=null] Daily calorie target (from profile / TDEE)
 * @returns {Object} Metric payload containing percentage, display value, label, and over-target flag
 */
export function calculateRingMetrics({ totalsCalories = 0, targetCalories = null } = {}) {
  const consumed = Math.max(0, Number(totalsCalories) || 0);
  const target = targetCalories !== null && targetCalories !== undefined && Number(targetCalories) > 0
    ? Number(targetCalories)
    : null;

  if (target === null) {
    return {
      hasTarget: false,
      targetPercent: 0,
      remaining: null,
      isOver: false,
      displayNumber: consumed,
      displayLabel: "kcal logged"
    };
  }

  const remaining = target - consumed;
  const isOver = remaining < 0;
  // Progress represents consumed calories toward target (clamped 0 to 100)
  const targetPercent = Math.min(100, Math.max(0, (consumed / target) * 100));

  return {
    hasTarget: true,
    targetPercent,
    remaining,
    isOver,
    displayNumber: Math.abs(remaining),
    displayLabel: isOver ? "kcal over" : "kcal remaining"
  };
}

/**
 * Standard cubic ease-out curve: decelerates smoothly to destination.
 * @param {number} t Normalized time [0, 1]
 * @returns {number} Eased progress [0, 1]
 */
export function easeOutCubic(t) {
  const clamped = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - clamped, 3);
}

// Module-level handle to cancel any running animation frame
let currentAnimationHandle = null;

/**
 * Cancels any currently active calorie ring animation frame.
 */
export function cancelCalorieAnimation() {
  if (currentAnimationHandle !== null) {
    if (typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(currentAnimationHandle);
    }
    currentAnimationHandle = null;
  }
}

/**
 * Checks whether the client has requested reduced motion.
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch (e) {
    return false;
  }
}

/**
 * Animates the calorie ring CSS custom property and central numerical counter.
 *
 * @param {HTMLElement} ringElement The .ring container element
 * @param {Object} [options={}] Configuration parameters
 * @param {number} [options.startPercent=0] Initial progress percentage (0 - 100)
 * @param {number} [options.targetPercent=0] Destination progress percentage (0 - 100)
 * @param {number} [options.startValue=0] Initial central number
 * @param {number} [options.targetValue=0] Destination central number
 * @param {number} [options.duration=550] Total animation duration in milliseconds
 * @param {Function} [options.formatNumber] Number formatting callback (defaults to Indian locale)
 * @param {Function} [options.onUpdate] Callback fired on each animation frame with { percent, value }
 * @param {Function} [options.onComplete] Callback fired when animation finishes with { percent, value }
 * @returns {Object} Controller object with cancel() method
 */
export function animateCalorieRing(ringElement, options = {}) {
  // Always cancel any existing animation before starting a new one
  cancelCalorieAnimation();

  if (!ringElement) {
    return { cancel: () => {} };
  }

  const {
    startPercent = 0,
    targetPercent = 0,
    startValue = 0,
    targetValue = 0,
    duration = 550,
    formatNumber = (n) => Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 }),
    onUpdate = null,
    onComplete = null
  } = options;

  const numberEl = ringElement.querySelector ? ringElement.querySelector("strong") : null;

  // Immediate completion if reduced motion is requested or invalid environment
  if (prefersReducedMotion() || typeof requestAnimationFrame !== "function" || duration <= 0) {
    if (ringElement.style && typeof ringElement.style.setProperty === "function") {
      ringElement.style.setProperty("--progress", `${targetPercent.toFixed(1)}%`);
    }
    if (numberEl) {
      numberEl.textContent = formatNumber(targetValue);
    }
    if (typeof onComplete === "function") {
      onComplete({ percent: targetPercent, value: targetValue });
    }
    return { cancel: () => {} };
  }

  // Set initial state
  if (ringElement.style && typeof ringElement.style.setProperty === "function") {
    ringElement.style.setProperty("--progress", `${startPercent.toFixed(1)}%`);
  }
  if (numberEl) {
    numberEl.textContent = formatNumber(startValue);
  }

  let startTime = null;

  function step(timestamp) {
    if (startTime === null) {
      startTime = timestamp;
    }

    const elapsed = timestamp - startTime;
    const progress = Math.min(1, elapsed / duration);
    const eased = easeOutCubic(progress);

    const currentPercent = startPercent + (targetPercent - startPercent) * eased;
    const currentValue = Math.round(startValue + (targetValue - startValue) * eased);

    if (ringElement.style && typeof ringElement.style.setProperty === "function") {
      ringElement.style.setProperty("--progress", `${currentPercent.toFixed(1)}%`);
    }
    if (numberEl) {
      numberEl.textContent = formatNumber(currentValue);
    }

    if (typeof onUpdate === "function") {
      onUpdate({ percent: currentPercent, value: currentValue });
    }

    if (progress < 1) {
      currentAnimationHandle = requestAnimationFrame(step);
    } else {
      // Snap to exact target values on final frame
      if (ringElement.style && typeof ringElement.style.setProperty === "function") {
        ringElement.style.setProperty("--progress", `${targetPercent.toFixed(1)}%`);
      }
      if (numberEl) {
        numberEl.textContent = formatNumber(targetValue);
      }
      currentAnimationHandle = null;
      if (typeof onComplete === "function") {
        onComplete({ percent: targetPercent, value: targetValue });
      }
    }
  }

  currentAnimationHandle = requestAnimationFrame(step);

  return {
    cancel: () => {
      cancelCalorieAnimation();
    }
  };
}

