/**
 * @module content/validator
 *
 * Comprehensive content dataset loader and validator.
 * Loads JSON data files (`species`, `moves`, `abilities`, `items`, `natures`,
 * `typechart.json`) and Tiled `.tmj` maps, runs shared `buildRegistry()` and
 * `parseTiledMap()`, and enforces additional integrity lints (duplicate IDs,
 * evolution cycles, orphaned moves, missing sprite keys, invalid map warps,
 * and undefined item references).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  buildRegistry,
  parseTiledMap,
  CollisionGrid,
  PassabilityBits,
  ok,
  err,
  type GameRegistry,
  type MapData,
  type MapId,
  type RawContentBundle,
  type Result,
  type ValidationError,
} from '@creature/shared';

// ── Diagnostic Types ──────────────────────────────────────────────────────────

/** Diagnostic error code emitted by the content validator. */
export type ContentDiagnosticCode =
  | 'JSON_PARSE_ERROR'
  | 'SCHEMA_ERROR'
  | 'CROSS_REF_ERROR'
  | 'DUPLICATE_ID'
  | 'EVOLUTION_LOOP'
  | 'ORPHANED_MOVE'
  | 'MISSING_SPRITE_KEY'
  | 'UNDEFINED_ITEM_REF'
  | 'MAP_PARSE_ERROR'
  | 'MAP_WARP_TARGET_MISSING'
  | 'MAP_WARP_OUT_OF_BOUNDS'
  | 'MAP_WARP_NON_WALKABLE';

/** A single structured content validation diagnostic with file path and JSON pointer. */
export interface ContentDiagnostic {
  readonly code: ContentDiagnosticCode;
  /** Relative path to the source JSON / TMJ file. */
  readonly filePath: string;
  /** RFC 6901 JSON Pointer inside the file (e.g. `"/2/learnset/0/moveId"`). */
  readonly pointer: string;
  readonly message: string;
}

/** Provenance tracking where each raw item in a collection originated. */
export interface SourceRef {
  readonly filePath: string;
  readonly pointerPrefix: string;
}

/** Complete unparsed content loaded from disk or fixtures, with provenance. */
export interface LoadedContentInput {
  readonly species: readonly unknown[];
  readonly moves: readonly unknown[];
  readonly abilities: readonly unknown[];
  readonly items: readonly unknown[];
  readonly natures: readonly unknown[];
  readonly typeChart: unknown;
  readonly maps: ReadonlyArray<{ readonly id: string; readonly raw: unknown; readonly filePath: string }>;
  readonly sources?: {
    readonly species?: readonly SourceRef[];
    readonly moves?: readonly SourceRef[];
    readonly abilities?: readonly SourceRef[];
    readonly items?: readonly SourceRef[];
    readonly natures?: readonly SourceRef[];
    readonly typeChartFile?: string;
  } | undefined;
}

/** Successful output of content validation. */
export interface ValidatedContent {
  readonly registry: GameRegistry;
  readonly maps: ReadonlyMap<string, MapData>;
  readonly rawBundle: RawContentBundle;
  readonly rawMaps: Readonly<Record<string, unknown>>;
}

// ── File Discovery Helpers ────────────────────────────────────────────────────

function collectJsonFiles(dir: string, extension = '.json'): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) =>
    a.name.localeCompare(b.name),
  );
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectJsonFiles(full, extension));
    } else if (entry.isFile() && entry.name.endsWith(extension)) {
      files.push(full);
    }
  }
  return files;
}

function loadCollectionDir(
  rootDir: string,
  subDir: string,
  diagnostics: ContentDiagnostic[],
): { readonly items: unknown[]; readonly sources: SourceRef[] } {
  const dir = path.join(rootDir, subDir);
  const files = collectJsonFiles(dir, '.json');
  const items: unknown[] = [];
  const sources: SourceRef[] = [];

  for (const absPath of files) {
    const relPath = path.relative(path.dirname(rootDir), absPath).replace(/\\/g, '/');
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(absPath, 'utf8'));
    } catch (e) {
      diagnostics.push({
        code: 'JSON_PARSE_ERROR',
        filePath: relPath,
        pointer: '',
        message: e instanceof Error ? e.message : 'Invalid JSON syntax',
      });
      continue;
    }

    if (Array.isArray(parsed)) {
      parsed.forEach((entry, idx) => {
        items.push(entry);
        sources.push({ filePath: relPath, pointerPrefix: `/${idx}` });
      });
    } else {
      items.push(parsed);
      sources.push({ filePath: relPath, pointerPrefix: '' });
    }
  }

  return { items, sources };
}

/**
 * Loads all JSON and Tiled map fixtures from a content `data/` directory.
 *
 * @param dataDir - Absolute path to the `data` directory.
 */
export function loadContentFromDirectory(
  dataDir: string,
): { readonly input: LoadedContentInput; readonly readErrors: readonly ContentDiagnostic[] } {
  const readErrors: ContentDiagnostic[] = [];

  const speciesLoaded = loadCollectionDir(dataDir, 'species', readErrors);
  const movesLoaded = loadCollectionDir(dataDir, 'moves', readErrors);
  const abilitiesLoaded = loadCollectionDir(dataDir, 'abilities', readErrors);
  const itemsLoaded = loadCollectionDir(dataDir, 'items', readErrors);
  const naturesLoaded = loadCollectionDir(dataDir, 'natures', readErrors);

  const typeChartPath = path.join(dataDir, 'typechart.json');
  const relTypeChart = path.relative(path.dirname(dataDir), typeChartPath).replace(/\\/g, '/');
  let typeChart: unknown = {};
  if (!fs.existsSync(typeChartPath)) {
    readErrors.push({
      code: 'JSON_PARSE_ERROR',
      filePath: relTypeChart,
      pointer: '',
      message: 'Missing required typechart.json file',
    });
  } else {
    try {
      typeChart = JSON.parse(fs.readFileSync(typeChartPath, 'utf8'));
    } catch (e) {
      readErrors.push({
        code: 'JSON_PARSE_ERROR',
        filePath: relTypeChart,
        pointer: '',
        message: e instanceof Error ? e.message : 'Invalid JSON in typechart.json',
      });
    }
  }

  const mapFiles = collectJsonFiles(path.join(dataDir, 'maps'), '.tmj');
  const maps: Array<{ id: string; raw: unknown; filePath: string }> = [];
  for (const absMap of mapFiles) {
    const relMap = path.relative(path.dirname(dataDir), absMap).replace(/\\/g, '/');
    const id = path.basename(absMap, '.tmj');
    try {
      const raw = JSON.parse(fs.readFileSync(absMap, 'utf8'));
      maps.push({ id, raw, filePath: relMap });
    } catch (e) {
      readErrors.push({
        code: 'JSON_PARSE_ERROR',
        filePath: relMap,
        pointer: '',
        message: e instanceof Error ? e.message : 'Invalid JSON in map file',
      });
    }
  }

  return {
    input: {
      species: speciesLoaded.items,
      moves: movesLoaded.items,
      abilities: abilitiesLoaded.items,
      items: itemsLoaded.items,
      natures: naturesLoaded.items,
      typeChart,
      maps,
      sources: {
        species: speciesLoaded.sources,
        moves: movesLoaded.sources,
        abilities: abilitiesLoaded.sources,
        items: itemsLoaded.sources,
        natures: naturesLoaded.sources,
        typeChartFile: relTypeChart,
      },
    },
    readErrors,
  };
}

// ── JSON Pointer Translation ──────────────────────────────────────────────────

function toJsonPointer(dotPath: string, prefix = ''): string {
  const normalized = dotPath
    .replace(/\[(\d+)\]/g, '.$1')
    .split('.')
    .filter((s) => s.length > 0)
    .map((seg) => seg.replace(/~/g, '~0').replace(/\//g, '~1'));
  const tail = normalized.length > 0 ? `/${normalized.join('/')}` : '';
  return `${prefix}${tail}` || '/';
}

function resolveRegistryErrorLocation(
  errObj: ValidationError,
  input: LoadedContentInput,
  speciesIdToSource: ReadonlyMap<string, SourceRef>,
): { readonly filePath: string; readonly pointer: string } {
  const pathStr = errObj.path;

  // Pattern: collectionName[idx].rest...
  const arrayMatch = /^(species|moves|abilities|items|natures)\[(\d+)\]\.?(.*)$/.exec(pathStr);
  if (arrayMatch) {
    const col = arrayMatch[1] as 'species' | 'moves' | 'abilities' | 'items' | 'natures';
    const idx = Number(arrayMatch[2]);
    const rest = arrayMatch[3] ?? '';
    const ref = input.sources?.[col]?.[idx];
    return {
      filePath: ref?.filePath ?? `data/${col}`,
      pointer: toJsonPointer(rest, ref?.pointerPrefix ?? `/${idx}`),
    };
  }

  // Pattern: species.<speciesId>.rest... (from validateCrossRefs)
  const speciesRefMatch = /^species\.([a-z0-9_]+)\.?(.*)$/.exec(pathStr);
  if (speciesRefMatch) {
    const spId = speciesRefMatch[1] ?? '';
    const rest = speciesRefMatch[2] ?? '';
    const ref = speciesIdToSource.get(spId);
    return {
      filePath: ref?.filePath ?? 'data/species',
      pointer: toJsonPointer(rest, ref?.pointerPrefix ?? ''),
    };
  }

  if (pathStr.startsWith('typeChart')) {
    const rest = pathStr.replace(/^typeChart\.?/, '');
    return {
      filePath: input.sources?.typeChartFile ?? 'data/typechart.json',
      pointer: toJsonPointer(rest, ''),
    };
  }

  return { filePath: 'data', pointer: toJsonPointer(pathStr, '') };
}

// ── Core Validation Pipeline ──────────────────────────────────────────────────

/**
 * Validates an entire content bundle (schemas, cross-references, duplicate IDs,
 * evolution cycles, orphaned moves, missing sprite keys, undefined items, and map warps).
 *
 * @param input - Loaded raw content collections and maps.
 * @param preReadErrors - Optional file-read/JSON syntax errors collected prior to validation.
 */
export function validateContent(
  input: LoadedContentInput,
  preReadErrors: readonly ContentDiagnostic[] = [],
): Result<ValidatedContent, readonly ContentDiagnostic[]> {
  const diagnostics: ContentDiagnostic[] = [...preReadErrors];

  const speciesIdToSource = new Map<string, SourceRef>();

  // 1. Duplicate ID & raw sprite key checks per collection
  const checkCollectionDuplicates = (
    colName: 'species' | 'moves' | 'abilities' | 'items' | 'natures',
    arr: readonly unknown[],
  ): void => {
    const seenIds = new Map<string, number>();
    arr.forEach((raw, idx) => {
      if (typeof raw !== 'object' || raw === null) return;
      const rec = raw as Record<string, unknown>;
      const ref = input.sources?.[colName]?.[idx] ?? {
        filePath: `data/${colName}`,
        pointerPrefix: `/${idx}`,
      };
      const id = rec['id'];
      if (typeof id === 'string') {
        if (colName === 'species' && !speciesIdToSource.has(id)) {
          speciesIdToSource.set(id, ref);
        }
        const firstIdx = seenIds.get(id);
        if (firstIdx !== undefined) {
          diagnostics.push({
            code: 'DUPLICATE_ID',
            filePath: ref.filePath,
            pointer: `${ref.pointerPrefix}/id`,
            message: `Duplicate ${colName} id '${id}' (first defined at entry #${firstIdx})`,
          });
        } else {
          seenIds.set(id, idx);
        }
      }

      if (colName === 'species') {
        const spriteKey = rec['spriteKey'];
        if (typeof spriteKey !== 'string' || spriteKey.trim().length === 0) {
          diagnostics.push({
            code: 'MISSING_SPRITE_KEY',
            filePath: ref.filePath,
            pointer: `${ref.pointerPrefix}/spriteKey`,
            message: `Species '${typeof id === 'string' ? id : `#${idx}`}' must have a non-empty spriteKey`,
          });
        }
      }
    });
  };

  checkCollectionDuplicates('species', input.species);
  checkCollectionDuplicates('moves', input.moves);
  checkCollectionDuplicates('abilities', input.abilities);
  checkCollectionDuplicates('items', input.items);
  checkCollectionDuplicates('natures', input.natures);

  // Duplicate dexNumber check on species
  const seenDex = new Map<number, string>();
  input.species.forEach((raw, idx) => {
    if (typeof raw !== 'object' || raw === null) return;
    const rec = raw as Record<string, unknown>;
    const dex = rec['dexNumber'];
    const id = typeof rec['id'] === 'string' ? rec['id'] : `#${idx}`;
    if (typeof dex === 'number') {
      const prev = seenDex.get(dex);
      if (prev !== undefined) {
        const ref = input.sources?.species?.[idx];
        diagnostics.push({
          code: 'DUPLICATE_ID',
          filePath: ref?.filePath ?? 'data/species',
          pointer: `${ref?.pointerPrefix ?? `/${idx}`}/dexNumber`,
          message: `Duplicate dexNumber ${dex} on species '${id}' (already used by '${prev}')`,
        });
      } else {
        seenDex.set(dex, id);
      }
    }
  });

  // 2. Build shared GameRegistry (runs Zod schemas + cross-reference checks)
  const rawBundle: RawContentBundle = {
    species: input.species,
    moves: input.moves,
    abilities: input.abilities,
    items: input.items,
    natures: input.natures,
    typeChart: input.typeChart,
  };

  const registryRes = buildRegistry(rawBundle);
  if (!registryRes.ok) {
    for (const regErr of registryRes.error) {
      // Avoid emitting redundant MISSING_SPRITE_KEY schema error if we already flagged MISSING_SPRITE_KEY
      if (
        regErr.code === 'SCHEMA_ERROR' &&
        regErr.path.endsWith('.spriteKey') &&
        diagnostics.some((d) => d.code === 'MISSING_SPRITE_KEY')
      ) {
        continue;
      }
      const loc = resolveRegistryErrorLocation(regErr, input, speciesIdToSource);
      diagnostics.push({
        code: regErr.code,
        filePath: loc.filePath,
        pointer: loc.pointer,
        message: regErr.message,
      });
    }
  }

  // 3. Evolution loop detection & orphaned moves check (can run on parsed species/moves objects)
  const registry = registryRes.ok ? registryRes.value : null;

  if (registry) {
    // 3a. Evolution cycle detection (DFS)
    const evoTargets = new Map<string, readonly string[]>();
    for (const sp of registry.allSpecies()) {
      evoTargets.set(
        sp.id,
        sp.evolutions.map((e) => e.to),
      );
    }

    const visitState = new Map<string, 'visiting' | 'visited'>();
    const reportedLoops = new Set<string>();

    const dfs = (node: string, stack: string[]): void => {
      visitState.set(node, 'visiting');
      const nexts = evoTargets.get(node) ?? [];
      for (const next of nexts) {
        const state = visitState.get(next);
        if (state === 'visiting') {
          const cycleStart = stack.indexOf(next);
          const cycle = [...stack.slice(cycleStart), next].join(' -> ');
          if (!reportedLoops.has(cycle)) {
            reportedLoops.add(cycle);
            const ref = speciesIdToSource.get(node);
            diagnostics.push({
              code: 'EVOLUTION_LOOP',
              filePath: ref?.filePath ?? 'data/species',
              pointer: `${ref?.pointerPrefix ?? ''}/evolutions`,
              message: `Evolution loop detected: ${cycle}`,
            });
          }
        } else if (state === undefined && evoTargets.has(next)) {
          dfs(next, [...stack, next]);
        }
      }
      visitState.set(node, 'visited');
    };

    for (const spId of evoTargets.keys()) {
      if (!visitState.has(spId)) {
        dfs(spId, [spId]);
      }
    }

    // 3b. Orphaned moves check (not in any species learnset/TM/tutor or TM item effect)
    const referencedMoves = new Set<string>();
    for (const sp of registry.allSpecies()) {
      for (const entry of sp.learnset) referencedMoves.add(entry.moveId);
      for (const m of sp.tmMoves ?? []) referencedMoves.add(m);
      for (const m of sp.tutorMoves ?? []) referencedMoves.add(m);
    }
    for (const rawItem of input.items) {
      if (typeof rawItem === 'object' && rawItem !== null) {
        const eff = (rawItem as Record<string, unknown>)['effect'] as
          | Record<string, unknown>
          | undefined;
        if (eff && eff['kind'] === 'teach_move' && typeof eff['moveId'] === 'string') {
          referencedMoves.add(eff['moveId']);
        }
      }
    }

    let moveIdx = 0;
    for (const move of registry.allMoves()) {
      if (!referencedMoves.has(move.id)) {
        const ref = input.sources?.moves?.[moveIdx];
        diagnostics.push({
          code: 'ORPHANED_MOVE',
          filePath: ref?.filePath ?? 'data/moves',
          pointer: `${ref?.pointerPrefix ?? `/${moveIdx}`}/id`,
          message: `Orphaned move '${move.id}' is not present in any species learnset, TM, or tutor list`,
        });
      }
      moveIdx++;
    }
  }

  // 4. Parse all Tiled maps and check warps + entity item references
  const itemIds = new Set<string>();
  for (const rawItem of input.items) {
    if (typeof rawItem === 'object' && rawItem !== null) {
      const id = (rawItem as Record<string, unknown>)['id'];
      if (typeof id === 'string') itemIds.add(id);
    }
  }

  const parsedMaps = new Map<string, { data: MapData; grid: CollisionGrid; filePath: string }>();
  const rawMapsRecord: Record<string, unknown> = {};
  const seenMapIds = new Map<string, string>();

  for (const mapEntry of input.maps) {
    const parseRes = parseTiledMap(mapEntry.raw, mapEntry.id as MapId);
    if (!parseRes.ok) {
      for (const mErr of parseRes.error) {
        diagnostics.push({
          code: 'MAP_PARSE_ERROR',
          filePath: mapEntry.filePath,
          pointer: '/layers',
          message: `[${mErr.code}] ${mErr.message}`,
        });
      }
      continue;
    }

    const mapData = parseRes.value;
    if (seenMapIds.has(mapData.id)) {
      diagnostics.push({
        code: 'DUPLICATE_ID',
        filePath: mapEntry.filePath,
        pointer: '/properties',
        message: `Duplicate map id '${mapData.id}' (already defined in ${seenMapIds.get(mapData.id)})`,
      });
      continue;
    }
    seenMapIds.set(mapData.id, mapEntry.filePath);
    rawMapsRecord[mapData.id] = mapEntry.raw;
    parsedMaps.set(mapData.id, {
      data: mapData,
      grid: new CollisionGrid(mapData),
      filePath: mapEntry.filePath,
    });
  }

  // Validate map warps and item_pickup entity references across all parsed maps
  for (const [, entry] of parsedMaps) {
    const { data: mapData, filePath } = entry;

    mapData.triggers.forEach((trigger, tIdx) => {
      if (trigger.type !== 'warp') return;
      const targetMapRaw = trigger.properties['targetMap'];
      const targetXRaw = trigger.properties['targetX'];
      const targetYRaw = trigger.properties['targetY'];
      const pointer = `/triggers/${tIdx}/properties`;

      if (typeof targetMapRaw !== 'string' || !parsedMaps.has(targetMapRaw)) {
        diagnostics.push({
          code: 'MAP_WARP_TARGET_MISSING',
          filePath,
          pointer,
          message: `Warp '${trigger.name || trigger.id}' targets nonexistent map '${String(targetMapRaw)}'`,
        });
        return;
      }

      if (typeof targetXRaw !== 'number' || typeof targetYRaw !== 'number') {
        diagnostics.push({
          code: 'MAP_WARP_OUT_OF_BOUNDS',
          filePath,
          pointer,
          message: `Warp '${trigger.name || trigger.id}' is missing numeric targetX/targetY coordinates`,
        });
        return;
      }

      const targetEntry = parsedMaps.get(targetMapRaw)!;
      if (!targetEntry.grid.isInBounds(targetXRaw, targetYRaw)) {
        diagnostics.push({
          code: 'MAP_WARP_OUT_OF_BOUNDS',
          filePath,
          pointer,
          message: `Warp '${trigger.name || trigger.id}' targets out-of-bounds coords (${targetXRaw}, ${targetYRaw}) on '${targetMapRaw}' (${targetEntry.data.width}x${targetEntry.data.height})`,
        });
        return;
      }

      const pass = targetEntry.grid.getPassability(targetXRaw, targetYRaw);
      if (pass !== PassabilityBits.NONE) {
        diagnostics.push({
          code: 'MAP_WARP_NON_WALKABLE',
          filePath,
          pointer,
          message: `Warp '${trigger.name || trigger.id}' lands on non-walkable tile (${targetXRaw}, ${targetYRaw}) on '${targetMapRaw}' (passability=${pass})`,
        });
      }
    });

    mapData.entities.forEach((entity, eIdx) => {
      if (entity.type !== 'item_pickup') return;
      const itemId = entity.properties['itemId'];
      if (typeof itemId !== 'string' || !itemIds.has(itemId)) {
        diagnostics.push({
          code: 'UNDEFINED_ITEM_REF',
          filePath,
          pointer: `/entities/${eIdx}/properties/itemId`,
          message: `Map item_pickup entity '${entity.entityId}' references undefined item '${String(itemId)}'`,
        });
      }
    });
  }

  if (diagnostics.length > 0 || !registry) {
    return err(diagnostics);
  }

  const mapsOut = new Map<string, MapData>();
  for (const [id, entry] of parsedMaps) {
    mapsOut.set(id, entry.data);
  }

  return ok({
    registry,
    maps: mapsOut,
    rawBundle,
    rawMaps: rawMapsRecord,
  });
}

// ── Color-Coded Grouped Report Formatter ──────────────────────────────────────

const ANSI = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  gray: '\x1b[90m',
} as const;

/**
 * Formats validation diagnostics grouped by file path with ANSI color coding.
 *
 * @param diagnostics - Errors collected by {@link validateContent}.
 * @param useColor - Whether to emit ANSI color escapes (defaults to true).
 */
export function formatValidationReport(
  diagnostics: readonly ContentDiagnostic[],
  useColor = true,
): string {
  const c = (code: string, text: string): string => (useColor ? `${code}${text}${ANSI.reset}` : text);

  if (diagnostics.length === 0) {
    return c(ANSI.green, '✓ Content validation passed with 0 errors.');
  }

  const grouped = new Map<string, ContentDiagnostic[]>();
  for (const diag of diagnostics) {
    const list = grouped.get(diag.filePath) ?? [];
    list.push(diag);
    grouped.set(diag.filePath, list);
  }

  const lines: string[] = [
    c(ANSI.red, `✗ Content validation failed with ${diagnostics.length} error(s):`),
    '',
  ];

  for (const [filePath, items] of grouped) {
    lines.push(c(ANSI.bold + ANSI.cyan, filePath));
    for (const item of items) {
      const pointerBadge = c(ANSI.yellow, item.pointer || '/');
      const codeBadge = c(ANSI.gray, `[${item.code}]`);
      lines.push(`  ${pointerBadge} ${codeBadge} ${item.message}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
