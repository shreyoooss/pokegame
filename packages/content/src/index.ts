/**
 * @module @creature/content
 * Browser-safe public entry point exporting compiled bundle types and `CONTENT_HASH`.
 * Node-only validation & bundling helpers live under `@creature/content/node`.
 */
export { CONTENT_HASH } from './bundleMeta.js';
export type { CompiledContentBundle } from './bundleTypes.js';
