import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, it, expect } from 'vitest';
import {
  loadContentFromDirectory,
  validateContent,
  formatValidationReport,
  type LoadedContentInput,
} from './validator.js';
import { compileContentBundle } from './bundler.js';
import { CONTENT_HASH } from './bundleMeta.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.resolve(__dirname, '..', 'data');
const bundlePath = path.resolve(__dirname, '..', 'content.bundle.json');

function cloneInput(input: LoadedContentInput): {
  species: Record<string, unknown>[];
  moves: Record<string, unknown>[];
  abilities: Record<string, unknown>[];
  items: Record<string, unknown>[];
  natures: Record<string, unknown>[];
  typeChart: unknown;
  maps: Array<{ id: string; raw: unknown; filePath: string }>;
  sources: LoadedContentInput['sources'];
} {
  return {
    species: JSON.parse(JSON.stringify(input.species)) as Record<string, unknown>[],
    moves: JSON.parse(JSON.stringify(input.moves)) as Record<string, unknown>[],
    abilities: JSON.parse(JSON.stringify(input.abilities)) as Record<string, unknown>[],
    items: JSON.parse(JSON.stringify(input.items)) as Record<string, unknown>[],
    natures: JSON.parse(JSON.stringify(input.natures)) as Record<string, unknown>[],
    typeChart: JSON.parse(JSON.stringify(input.typeChart)),
    maps: JSON.parse(JSON.stringify(input.maps)) as Array<{ id: string; raw: unknown; filePath: string }>,
    sources: input.sources,
  };
}

describe('Content Dataset & Validator', () => {
  it('validates the full starter dataset cleanly with expected counts and move effect coverage', () => {
    const { input, readErrors } = loadContentFromDirectory(dataDir);
    expect(readErrors).toHaveLength(0);

    const res = validateContent(input, readErrors);
    expect(res.ok).toBe(true);
    if (!res.ok) return;

    const { registry, maps } = res.value;
    expect(registry.speciesCount).toBe(12);
    expect(registry.moveCount).toBe(40);
    expect(registry.abilityCount).toBe(10);
    expect(registry.itemCount).toBe(12);
    expect(registry.natureCount).toBe(25);
    expect(maps.size).toBe(2);

    // Verify all MoveEffect kinds are covered across the 40 moves
    const effectKinds = new Set<string>();
    let hasPriority = false;
    let hasAoe = false;
    for (const move of registry.allMoves()) {
      if (move.priority > 0) hasPriority = true;
      if (move.target === 'all_enemies' || move.target === 'all_others') hasAoe = true;
      for (const eff of move.effects) {
        effectKinds.add(eff.kind);
      }
    }
    expect(hasPriority).toBe(true);
    expect(hasAoe).toBe(true);
    expect(effectKinds).toEqual(
      new Set([
        'damage_modifier',
        'inflict_status',
        'stat_stage',
        'recoil',
        'drain',
        'heal',
        'multi_hit',
        'flinch',
        'custom',
      ]),
    );
  });

  it('produces compiled bundle matching CONTENT_HASH', () => {
    const compiled = compileContentBundle(dataDir);
    expect(compiled.hash).toBe(CONTENT_HASH);
    expect(fs.existsSync(bundlePath)).toBe(true);
    const diskBundle = JSON.parse(fs.readFileSync(bundlePath, 'utf8')) as { hash: string };
    expect(diskBundle.hash).toBe(compiled.hash);
  });

  it('reports CROSS_REF_ERROR for bad move references in species learnsets', () => {
    const { input } = loadContentFromDirectory(dataDir);
    const broken = cloneInput(input);
    const firstSpecies = broken.species[0]!;
    (firstSpecies['learnset'] as Array<{ level: number; moveId: string }>).push({
      level: 99,
      moveId: 'nonexistent_hyper_move',
    });

    const res = validateContent(broken);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    expect(res.error.some((d) => d.code === 'CROSS_REF_ERROR' && d.message.includes('nonexistent_hyper_move'))).toBe(true);
    const report = formatValidationReport(res.error, false);
    expect(report).toContain('data/species/species.json');
  });

  it('reports EVOLUTION_LOOP when species evolutions contain a cycle', () => {
    const { input } = loadContentFromDirectory(dataDir);
    const broken = cloneInput(input);
    const finalStarter = broken.species[2]!; // pyrocelot -> loops back to sparkit
    finalStarter['evolutions'] = [{ to: 'sparkit', method: { kind: 'level', level: 50 } }];

    const res = validateContent(broken);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    const loopErr = res.error.find((d) => d.code === 'EVOLUTION_LOOP');
    expect(loopErr).toBeDefined();
    expect(loopErr?.message).toContain('sparkit');
  });

  it('reports DUPLICATE_ID when duplicate species or move IDs exist', () => {
    const { input } = loadContentFromDirectory(dataDir);
    const broken = cloneInput(input);
    const duplicate = JSON.parse(JSON.stringify(broken.species[0])) as Record<string, unknown>;
    duplicate['dexNumber'] = 999;
    broken.species.push(duplicate);

    const res = validateContent(broken);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    expect(res.error.some((d) => d.code === 'DUPLICATE_ID' && d.message.includes('sparkit'))).toBe(true);
  });

  it('reports ORPHANED_MOVE and MISSING_SPRITE_KEY lint violations', () => {
    const { input } = loadContentFromDirectory(dataDir);
    const broken = cloneInput(input);

    broken.moves.push({
      id: 'unused_secret_beam',
      name: 'Unused Secret Beam',
      type: 'psychic',
      category: 'special',
      power: 75,
      accuracy: 100,
      pp: 15,
      priority: 0,
      target: 'single_enemy',
      flags: ['protectable'],
      critStage: 0,
      effects: [],
    });
    broken.species[0]!['spriteKey'] = '   ';

    const res = validateContent(broken);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    expect(res.error.some((d) => d.code === 'ORPHANED_MOVE' && d.message.includes('unused_secret_beam'))).toBe(true);
    expect(res.error.some((d) => d.code === 'MISSING_SPRITE_KEY')).toBe(true);
  });

  it('reports warps targeting missing maps or non-walkable tiles and undefined item refs', () => {
    const { input } = loadContentFromDirectory(dataDir);
    const broken = cloneInput(input);

    const townRaw = broken.maps.find((m) => m.id === 'town_start')!.raw as {
      layers: Array<{ name: string; objects?: Array<Record<string, unknown>> }>;
    };
    const triggerLayer = townRaw.layers.find((l) => l.name === 'triggers')!;
    triggerLayer.objects!.push(
      {
        id: 901,
        name: 'bad_map_warp',
        type: 'warp',
        x: 16,
        y: 16,
        width: 16,
        height: 16,
        properties: [
          { name: 'targetMap', type: 'string', value: 'missing_dungeon' },
          { name: 'targetX', type: 'int', value: 1 },
          { name: 'targetY', type: 'int', value: 1 },
        ],
      },
      {
        id: 902,
        name: 'bad_wall_warp',
        type: 'warp',
        x: 32,
        y: 16,
        width: 16,
        height: 16,
        properties: [
          { name: 'targetMap', type: 'string', value: 'house_player' },
          { name: 'targetX', type: 'int', value: 0 }, // (0,0) perimeter wall in house_player
          { name: 'targetY', type: 'int', value: 0 },
        ],
      },
    );

    const entityLayer = townRaw.layers.find((l) => l.name === 'entities')!;
    entityLayer.objects!.push({
      id: 903,
      name: 'bad_pickup',
      type: 'item_pickup',
      x: 48,
      y: 48,
      point: true,
      properties: [{ name: 'itemId', type: 'string', value: 'nonexistent_item' }],
    });

    const res = validateContent(broken);
    expect(res.ok).toBe(false);
    if (res.ok) return;

    expect(res.error.some((d) => d.code === 'MAP_WARP_TARGET_MISSING')).toBe(true);
    expect(res.error.some((d) => d.code === 'MAP_WARP_NON_WALKABLE')).toBe(true);
    expect(res.error.some((d) => d.code === 'UNDEFINED_ITEM_REF')).toBe(true);
  });
});
