import type { OpenStudy } from '@openstudy/core';
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';
import {
  openStudy,
  saveSettings,
  takeSnapshot,
  type InitialState,
  type Settings,
  type Snapshot,
} from './storage.js';

interface StudyState extends Snapshot {
  settings: Settings;
  /**
   * Runs a change, then reloads every figure. Shows `done`, or the text the action
   * returns. Resolves to false if it failed.
   */
  change: (action: (study: OpenStudy) => Promise<unknown>, done?: string) => Promise<boolean>;
  /** The engine itself, for reading without changing anything. */
  study: OpenStudy;
  updateSettings: (settings: Settings) => Promise<void>;
  message: { text: string; failed: boolean } | null;
  dismissMessage: () => void;
}

const StudyContext = createContext<StudyState | null>(null);

export function StudyProvider({
  initial,
  children,
}: {
  initial: InitialState;
  children: ReactNode;
}) {
  const [settings, setSettings] = useState(initial.settings);
  const [snapshot, setSnapshot] = useState(initial.snapshot);
  const [message, setMessage] = useState<StudyState['message']>(null);
  const study = useMemo(() => openStudy(settings), [settings]);

  const change = useCallback<StudyState['change']>(
    async (action, done) => {
      try {
        const result = await action(study);
        const text = done ?? (typeof result === 'string' ? result : null);
        setSnapshot(await takeSnapshot(study));
        setMessage(text ? { text, failed: false } : null);
        return true;
      } catch (error) {
        const text = error instanceof Error ? error.message : 'Something went wrong.';
        setMessage({ text, failed: true });
        return false;
      }
    },
    [study],
  );

  const updateSettings = useCallback(async (next: Settings) => {
    const snapshotWithNext = await takeSnapshot(openStudy(next));
    saveSettings(next);
    setSettings(next);
    setSnapshot(snapshotWithNext);
  }, []);

  const value = useMemo(
    () => ({
      ...snapshot,
      settings,
      study,
      change,
      updateSettings,
      message,
      dismissMessage: () => setMessage(null),
    }),
    [snapshot, settings, study, change, updateSettings, message],
  );
  return <StudyContext value={value}>{children}</StudyContext>;
}

export function useStudy(): StudyState {
  const state = useContext(StudyContext);
  if (!state) throw new Error('useStudy must be used inside StudyProvider');
  return state;
}
