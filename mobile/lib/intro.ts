/**
 * Whether the intro screen has been passed on this device (D5, §7.3, §8.8). «Kom i gang» is the
 * consent, so nothing is sent to the API before it. Kept on the device only, as a small flag file.
 *
 * A device that already has a secret registered before the intro existed, so it counts as having
 * passed it (D5); the flag is written then, so later launches don't depend on the secret.
 */
import { useSyncExternalStore } from 'react';

export interface Flag {
  exists(): boolean;
  set(): void;
  clear(): void;
}

export class IntroStore {
  private passedCache: boolean | null = null;
  private listeners = new Set<() => void>();

  constructor(
    private readonly flag: Flag,
    /** Whether a device secret is stored. Read synchronously, at first launch only. */
    private readonly hasSecret: () => boolean,
  ) {}

  passed = (): boolean => {
    if (this.passedCache !== null) return this.passedCache;
    let passed = false;
    try {
      passed = this.flag.exists();
      if (!passed && this.hasSecret()) {
        passed = true;
        this.flag.set();
      }
    } catch (e) {
      // Showing the intro once too often is harmless; registering without it is not.
      console.warn('intro: could not read the flag', e);
    }
    this.passedCache = passed;
    return passed;
  };

  /** «Kom i gang». */
  pass(): void {
    try {
      this.flag.set();
    } catch (e) {
      console.warn('intro: could not save the flag', e);
    }
    this.update(true);
  }

  /** For «Slett alle data» (step 8), after the device secret is gone. */
  reset(): void {
    try {
      this.flag.clear();
    } catch (e) {
      console.warn('intro: could not remove the flag', e);
    }
    this.update(false);
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  private update(passed: boolean): void {
    this.passedCache = passed;
    this.listeners.forEach((l) => l());
  }
}

/** Re-renders when the intro is passed or reset. */
export function useIntroPassed(store: IntroStore): boolean {
  return useSyncExternalStore(store.subscribe, store.passed);
}
