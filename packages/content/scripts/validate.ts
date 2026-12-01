/**
 * @module content/scripts/validate
 *
 * CLI validator executed via `pnpm validate-content`.
 * Exits with code 1 if any schema, cross-reference, or lint error is detected.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  loadContentFromDirectory,
  validateContent,
  formatValidationReport,
} from '../src/validator.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');

const { input, readErrors } = loadContentFromDirectory(dataDir);
const result = validateContent(input, readErrors);

if (!result.ok) {
  console.error(formatValidationReport(result.error, process.stdout.isTTY ?? true));
  process.exit(1);
}

const { registry, maps } = result.value;
console.log(formatValidationReport([], process.stdout.isTTY ?? true));
console.log(
  `Loaded: ${registry.speciesCount} species, ${registry.moveCount} moves, ` +
    `${registry.abilityCount} abilities, ${registry.itemCount} items, ` +
    `${registry.natureCount} natures, ${maps.size} maps.`,
);
