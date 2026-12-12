/** The app's one DeviceSession, with the secret in the iOS Keychain / Android Keystore. */
import { getCalendars } from 'expo-localization';
import { Platform } from 'react-native';

import type { DeviceIn } from './api';
import { apiBaseUrl } from './config';
import { DeviceSession } from './device';
import { introStore } from './introFile';
import { secureStore } from './secureStore';

export function deviceInfo(): DeviceIn {
  const tz = getCalendars()[0]?.timeZone;
  return {
    platform: Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : null,
    ...(tz ? { tz } : {}),
  };
}

export const session = new DeviceSession({
  baseUrl: apiBaseUrl(),
  store: secureStore,
  registration: deviceInfo,
  // «Kom i gang» is the consent (D5): no device is registered before it, or after «Slett alle data».
  canRegister: () => introStore.passed(),
});
