export const fs = {
  existsSync(p) { return true; },
  statSync(p) { return { size: 120000 }; },
  readFileSync(p) {
    if (p.includes('sw.js')) return 'const ASSETS = ["/assets/anatomy/front.png", "/assets/anatomy/back.png"];';
    if (p.includes('build.mjs')) return 'await cp(resolve(root, "assets"), resolve(output, "assets"));';
    if (p.includes('style.css')) return '.muscle-path { transition: fill 300ms cubic-bezier(0.16, 1, 0.3, 1), fill-opacity 300ms cubic-bezier(0.16, 1, 0.3, 1); }\n@media (prefers-reduced-motion: reduce) {\n  .muscle-path,\n  .muscle-group {\n    transition: none !important;\n  }\n}\n.screen-container { width: 100%; min-height: calc(100vh - 85px); position: relative; }\n.nav-item:active { transform: scale(0.92); }\n.nav-item:focus-visible { outline: 2px solid var(--lime); }\n.nav-item::after { width: 4px; height: 4px; }\n.nav-item.is-active::after { opacity: 1; }\n.quick-add:active { transform: scale(0.92); }\n.quick-add:focus-visible { outline: 2px solid var(--lime); }\n@media (prefers-reduced-motion: reduce) { .nav-item, .nav-item:active, .quick-add, .quick-add:active { transform: none !important; } }';
    return '';
  }
};
export default fs;
