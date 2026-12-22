import bundled from '../data/recalls-snapshot.json' with { type: 'json' };
import { buildIndex, type RecallIndex } from './recalls/match.ts';
import type { RecallSnapshot } from './recalls/types.ts';

const RECHECK_MS = 10 * 60 * 1000;
const shipped = bundled as RecallSnapshot;

// Built while the Worker starts, so the first visitor does not wait for it.
let index: RecallIndex = buildIndex(shipped);
let checkedAt = 0;

/**
 * Notices ship inside the Worker, so no page ever waits on a government server abroad.
 * A newer collection put into KV wins; its small meta key is read first to avoid parsing the same data again.
 */
export async function loadRecalls(kv: KVNamespace | undefined): Promise<RecallIndex> {
  if (!kv || Date.now() - checkedAt < RECHECK_MS) return index;
  checkedAt = Date.now();
  try {
    const meta = await kv.get<{ collected_at_kst: string }>('recalls:v1:meta', 'json');
    if (meta && meta.collected_at_kst > index.snapshot.collected_at_kst) {
      const newer = await kv.get<RecallSnapshot>('recalls:v1:snapshot', 'json');
      if (newer?.schema_version === 1) index = buildIndex(newer);
    }
  } catch (error) {
    console.error('recall snapshot in KV could not be read', error);
  }
  return index;
}
