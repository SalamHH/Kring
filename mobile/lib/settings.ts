/**
 * Innstillinger's state (F9, D4): the two device-wide push switches from GET /v1/devices/me,
 * and whether iOS allows Kring to notify at all.
 *
 * A switch moves at once and sends only its own field. If the save fails it moves back, with
 * an error under it.
 */
import * as Notifications from 'expo-notifications';
import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';

import { errorText } from './errors';
import { session } from './session';

export type PushSwitch = 'alert_push' | 'digest_push';

export type Switches = Record<PushSwitch, boolean>;

export type SettingsState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ok'; switches: Switches };

/** 'denied' only when iOS will not ask again; the switches are shown otherwise. */
export type Permission = 'granted' | 'undetermined' | 'denied' | 'unknown';

async function readPermission(): Promise<Permission> {
  try {
    const { granted, canAskAgain } = await Notifications.getPermissionsAsync();
    if (granted) return 'granted';
    return canAskAgain ? 'undetermined' : 'denied';
  } catch (e) {
    console.warn('settings: could not read the push permission', e);
    return 'unknown';
  }
}

/** The push permission, read again whenever the app comes back, such as from the iOS settings. */
export function usePushPermission(): Permission {
  const [permission, setPermission] = useState<Permission>('unknown');
  useEffect(() => {
    let alive = true;
    const read = () => readPermission().then((p) => alive && setPermission(p));
    read();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && read());
    return () => {
      alive = false;
      sub.remove();
    };
  }, []);
  return permission;
}

export function useSettings() {
  const [state, setState] = useState<SettingsState>({ status: 'loading' });
  const [saving, setSaving] = useState<Partial<Record<PushSwitch, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<PushSwitch, string>>>({});
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    session.call((api) => api.getDevice()).then(
      (d) => alive && setState({ status: 'ok', switches: { alert_push: d.alert_push, digest_push: d.digest_push } }),
      (e) => alive && setState({ status: 'error', message: errorText(e) }),
    );
    return () => {
      alive = false;
    };
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  const set = useCallback(async (field: PushSwitch, value: boolean) => {
    const move = (v: boolean) =>
      setState((s) => (s.status === 'ok' ? { ...s, switches: { ...s.switches, [field]: v } } : s));
    move(value);
    setSaving((s) => ({ ...s, [field]: true }));
    setErrors((e) => ({ ...e, [field]: undefined }));
    try {
      const d = await session.call((api) => api.updateDevice({ [field]: value }));
      move(d[field]);
    } catch (e) {
      move(!value);
      setErrors((errs) => ({ ...errs, [field]: errorText(e) }));
    } finally {
      setSaving((s) => ({ ...s, [field]: false }));
    }
  }, []);

  return { state, saving, errors, set, retry };
}
