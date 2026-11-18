/**
 * React hook (web). Example only — copy into your app; it needs `react` ≥ 18.
 *
 *   const { progress, recognitions, track } = useMutanafisoon('u_7f3a');
 *   <button onClick={() => track({ type: 'reading.completed', ref: '67' })}>قرأت الملك</button>
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  LocalStorageAdapter,
  createMutanafisoon,
  type Mutanafisoon,
  type MutanafisoonEvent,
  type MutanafisoonOptions,
  type Progress,
  type Recognition,
} from '@tajweedoo/mutanafisoon';

type EventInput = MutanafisoonEvent extends infer E ? (E extends { learnerId: string } ? Omit<E, 'learnerId'> : never) : never;

let shared: Mutanafisoon | null = null;

/** One engine per page, so the per-learner queue is shared by all components. */
export function getEngine(options?: MutanafisoonOptions): Mutanafisoon {
  if (!shared) {
    shared = createMutanafisoon({
      storage: new LocalStorageAdapter(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
      ...options,
    });
  }
  return shared;
}

export function useMutanafisoon(learnerId: string, options?: MutanafisoonOptions) {
  const engine = useMemo(() => getEngine(options), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [progress, setProgress] = useState<Progress | null>(null);
  const [recognitions, setRecognitions] = useState<Recognition[]>([]);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let alive = true;
    engine.getProgress(learnerId).then((p) => alive && setProgress(p), (e) => alive && setError(e));
    return () => {
      alive = false;
    };
  }, [engine, learnerId]);

  const track = useCallback(
    async (event: EventInput) => {
      try {
        const recs = await engine.track({ ...event, learnerId } as MutanafisoonEvent);
        setRecognitions(recs);
        setProgress(await engine.getProgress(learnerId));
        return recs;
      } catch (e) {
        setError(e as Error);
        return [];
      }
    },
    [engine, learnerId],
  );

  return { progress, recognitions, error, track, erase: () => engine.erase(learnerId) };
}
