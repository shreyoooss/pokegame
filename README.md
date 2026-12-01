# Creature RPG

A 2D tile-based, multiplayer-ready, turn-based creature-collecting RPG built with
TypeScript, Phaser 3, and Colyseus.

---

## Dependency Direction

```
content  (JSON data only — no code dependencies)

shared   (pure game logic + types + Zod schemas)
  ↑               ↑
client          server
(Phaser 3)    (Colyseus + Drizzle)
```

> **Rule**: `client` and `server` may import from `shared`. Neither `shared`
> nor `content` imports from `client`, `server`, or each other.

---

## Packages

| Package | Description | Key Constraints |
|---|---|---|
| `@creature/shared` | Deterministic game logic, types, Zod schemas | No Phaser; no Node built-ins; no `Math.random`; no DOM |
| `@creature/content` | JSON game data (species, moves, items, maps, dialogue, quests) | Data only; validated by scripts |
| `@creature/client` | Phaser 3 + Vite front-end | Rendering and input only; delegates all game rules to `shared` |
| `@creature/server` | Authoritative Node.js game server (Colyseus, Phase 5) + Drizzle ORM | Phase 5+ |

---

## Architecture Rules

| Rule | Detail |
|---|---|
| **TypeScript strict** | `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` |
| **No `any`** | `@typescript-eslint/no-explicit-any: error` |
| **No default exports** | All exports are named |
| **No global mutable singletons** | State must be passed explicitly |
| **JSON-serializable state** | All game state must round-trip through `JSON.parse(JSON.stringify(...))` |
| **Injected RNG** | Use `createRng(seed)` from `@creature/shared`; never `Math.random` |
| **Result types** | Expected failures return `Result<T, E>` from `@creature/shared`; never throw |
| **TSDoc + tests** | Every public function has a TSDoc comment and a Vitest unit test |

---

## Directory Structure

```
creature-rpg/
├── packages/
│   ├── shared/            # Pure game logic + types
│   │   └── src/
│   │       ├── types/     # Base TypeScript interfaces
│   │       ├── schemas/   # Zod validation schemas
│   │       ├── rng/       # Seeded PRNG (mulberry32)
│   │       ├── creature/  # Creature/battle logic
│   │       ├── items/     # Item effects
│   │       ├── world/     # Map and tile logic
│   │       ├── state/     # Game state types
│   │       └── util/      # Result<T,E>, pure helpers
│   ├── content/           # JSON game data
│   │   ├── data/
│   │   │   ├── species/
│   │   │   ├── moves/
│   │   │   ├── abilities/
│   │   │   ├── items/
│   │   │   ├── maps/
│   │   │   ├── dialogue/
│   │   │   └── quests/
│   │   └── scripts/       # Validation scripts (Phase 2+)
│   ├── client/            # Phaser 3 front-end
│   │   └── src/
│   │       ├── scenes/    # Phaser Scenes
│   │       └── main.ts    # Entry point
│   └── server/            # Authoritative game server
│       └── src/
│           └── index.ts   # Entry point
├── tsconfig.base.json     # Shared TS base config
├── eslint.config.mjs      # ESLint flat config (v9)
├── vitest.workspace.ts    # Vitest workspace
└── pnpm-workspace.yaml
```

---

## Getting Started

```bash
# Install all dependencies
pnpm install

# Start the client dev server (Vite)
pnpm dev:client

# Start the server in watch mode (tsx)
pnpm dev:server

# Run all tests
pnpm test

# Type-check all packages
pnpm typecheck

# Lint
pnpm lint

# Validate game content JSON
pnpm validate-content

# Build all packages
pnpm build
```

---

## Phase Roadmap

| Phase | Milestone |
|---|---|
| **1** | Monorepo scaffold ← *you are here* |
| **2** | Core types: `Species`, `Move`, `Creature`, `Stat`, `Status` |
| **3** | Battle engine (turn queue, damage formula, status effects) |
| **4** | World/map engine (tile grid, NPCs, random encounters) |
| **5** | Multiplayer server (Colyseus rooms, Drizzle persistence) |
| **6** | Content pipeline (species/move JSON, map editor tooling) |
| **7** | Polish: audio, animations, UI |
