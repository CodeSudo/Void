import { useEffect, useMemo, useRef, useState } from 'react';
import { APIs } from '../catalog/api';
import type { Track } from '../domain/music';
import { loadDraft, writeDraft } from './importDraft';
import { type ImportJob, type ImportPlan, type ImportSource, planImport, runImport, summary } from './importJob';
import type { ImportList } from './spotifyPlaylist';

type Status = 'loading' | 'idle' | 'running' | 'pausing' | 'saving';
export type SaveImport = (
  id: string,
  name: string,
  tracks: Track[],
  progress: (percent: number) => void,
) => Promise<void>;

export function useSpotifyImport(uid: string) {
  const [job, setJob] = useState<ImportJob | null>(null);
  const [status, setStatus] = useState<Status>('loading');
  const [error, setError] = useState('');
  const [temporary, setTemporary] = useState(false);
  const [remaining, setRemaining] = useState(0);
  const [saved, setSaved] = useState(0);
  const alive = useRef(false);
  const request = useRef<AbortController | null>(null);
  const results = useMemo(() => job && summary(job), [job]);

  useEffect(() => {
    let active = true;
    alive.current = true;
    loadDraft(uid)
      .then((stored) => {
        if (active) setJob(stored);
      })
      .catch(() => {
        if (active) setTemporary(true);
      })
      .finally(() => {
        if (active) setStatus('idle');
      });
    return () => {
      active = false;
      alive.current = false;
      request.current?.abort();
    };
  }, [uid]);

  async function persist(next: ImportJob, change: Parameters<typeof writeDraft>[2]) {
    try {
      await writeDraft(uid, next, change);
    } catch {
      if (alive.current) setTemporary(true);
    }
  }

  async function run(next: ImportJob, mode: 'start' | 'retry' | 'resume') {
    if (request.current || status !== 'idle') return;
    const controller = new AbortController();
    request.current = controller;
    setJob(next);
    setStatus('running');
    setError('');
    setRemaining(summary(next).pending.length);
    try {
      if (mode !== 'resume') await persist(next, mode === 'start' ? 'start' : 'plan');
      const result = await runImport(
        next,
        (source, q, signal) => APIs[source].search(q, signal),
        controller.signal,
        (n) => {
          if (alive.current) setRemaining(n);
        },
        async (updated, indexes) => {
          if (alive.current) setJob(updated);
          await persist(updated, indexes);
        },
      );
      if (alive.current && result === 'offline')
        setError(
          'Search is unavailable. Check your connection and resume when ready. Failed searches can be retried after matching.',
        );
    } finally {
      request.current = null;
      if (alive.current) setStatus('idle');
    }
  }

  function start(list: ImportList, provider: ImportSource) {
    const id = crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    return run(planImport(list, provider, id), 'start');
  }
  function pause() {
    if (!request.current) return;
    setStatus('pausing');
    request.current.abort();
  }
  function retry(provider: ImportSource) {
    if (job) return run({ ...job, plan: { ...job.plan, provider, attempt: job.plan.attempt + 1 } }, 'retry');
  }
  function updatePlan(change: Pick<ImportPlan, 'keepRepeats'>) {
    if (!job) return;
    const next = { ...job, plan: { ...job.plan, ...change } };
    setJob(next);
    void persist(next, 'plan');
  }
  function choose(index: number, selected: number) {
    const row = job?.rows[index];
    if (!job || !row) return;
    const rows = job.rows.slice();
    rows[index] = { ...row, selected };
    const next = { ...job, rows };
    setJob(next);
    void persist(next, [index]);
  }
  async function clear() {
    if (job) await persist(job, 'clear');
    if (!alive.current) return;
    setError('');
    setJob(null);
  }
  async function submit(save: SaveImport, close: () => void) {
    if (!job || !results?.selected.length || results.pending.length || status !== 'idle' || !job.plan.name.trim())
      return;
    setStatus('saving');
    setSaved(0);
    setError('');
    try {
      await save(job.plan.id, job.plan.name.trim(), results.selected, setSaved);
      await clear();
      if (alive.current) close();
    } catch {
      if (alive.current)
        setError('Couldn’t save the playlist. Your matches are still here. Check your connection and try again.');
    } finally {
      if (alive.current) setStatus('idle');
    }
  }
  return {
    job,
    results,
    error,
    temporary,
    status,
    remaining,
    saved,
    start,
    pause,
    resume: () => job && run(job, 'resume'),
    retry,
    choose,
    updatePlan,
    submit,
    clear,
  };
}
