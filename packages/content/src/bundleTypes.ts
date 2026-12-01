/**
 * @module content/bundleTypes
 * Browser-safe TypeScript interfaces for the compiled content bundle.
 */
import type { RawContentBundle } from '@creature/shared';

/** Schema-versioned compiled content bundle consumed by client and server. */
export interface CompiledContentBundle {
  readonly schemaVersion: 1;
  readonly hash: string;
  readonly data: RawContentBundle;
  readonly maps: Readonly<Record<string, unknown>>;
}
