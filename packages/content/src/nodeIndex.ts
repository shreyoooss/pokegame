/**
 * @module @creature/content/node
 * Node-only exports for filesystem content validation and bundling.
 */
export * from './index.js';
export type {
  ContentDiagnostic,
  ContentDiagnosticCode,
  LoadedContentInput,
  SourceRef,
  ValidatedContent,
} from './validator.js';
export {
  loadContentFromDirectory,
  validateContent,
  formatValidationReport,
} from './validator.js';
export { compileContentBundle, computeContentHash } from './bundler.js';
