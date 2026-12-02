/**
 * The contacts section's one dynamic import: `routes.tsx` loads the section
 * through this file, so its list page and its detail page arrive as one
 * chunk — one module is one chunk, never one file for all five sections.
 */
export { default as Contacts } from "../pages/Contacts";
export { default as Contact } from "../pages/Contact";
