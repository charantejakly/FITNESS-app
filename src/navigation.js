/**
 * LEAN MODE - Navigation System (Phase 1.4)
 * Persistent bottom navigation and active tab micro-interactions.
 */

/**
 * Generates the HTML markup for a bottom navigation button.
 * Uses aria-current="page" when active; omits aria-current when inactive.
 *
 * @param {string} view - The view identifier (e.g., "today", "progress", "workouts", "data")
 * @param {string} icon - The icon character
 * @param {string} label - Accessible label text
 * @param {string} [currentView] - The currently active view
 * @returns {string} HTML markup string
 */
export function navButton(view, icon, label, currentView) {
  const isActive = currentView === view;
  const currentAttr = isActive ? ' aria-current="page"' : "";
  return `<button class="nav-item ${isActive ? "is-active" : ""}" data-nav="${view}" aria-label="${label}"${currentAttr}>
    <span>${icon}</span>
    <small>${label}</small>
  </button>`;
}

/**
 * Updates active navigation states in place on an existing .bottom-nav DOM element.
 * Toggles the 'is-active' class and sets/removes aria-current="page".
 * Central quick-add button (+) and non-nav elements are untouched.
 *
 * @param {Element|null} navEl - The .bottom-nav container element
 * @param {string} currentView - The view identifier that should be active
 */
export function updateBottomNavInPlace(navEl, currentView) {
  if (!navEl) return;
  const navItems = typeof navEl.querySelectorAll === "function" ? navEl.querySelectorAll(".nav-item[data-nav]") : [];
  navItems.forEach((btn) => {
    const isCurrent = btn.dataset?.nav === currentView;
    if (btn.classList && typeof btn.classList.toggle === "function") {
      btn.classList.toggle("is-active", isCurrent);
    }
    if (isCurrent) {
      if (typeof btn.setAttribute === "function") {
        btn.setAttribute("aria-current", "page");
      }
    } else {
      if (typeof btn.removeAttribute === "function") {
        btn.removeAttribute("aria-current");
      }
    }
  });
}

/**
 * Verifies whether the persistent application shell exists with screen container
 * and bottom navigation element.
 *
 * @param {Element|null} rootApp - The root #app container
 * @returns {boolean} True if .app-shell, #screen-container, and .bottom-nav all exist
 */
export function shouldPreserveBottomNav(rootApp) {
  if (!rootApp || typeof rootApp.querySelector !== "function") return false;
  const shell = rootApp.querySelector(".app-shell");
  const screen = rootApp.querySelector("#screen-container");
  const nav = rootApp.querySelector(".bottom-nav");
  return Boolean(shell && screen && nav);
}

