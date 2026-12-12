/** The device secret's store: the iOS Keychain / Android Keystore. */
import * as SecureStore from 'expo-secure-store';

import type { SecretStore } from './device';

// AFTER_FIRST_UNLOCK so the secret can be read when a notification is handled with the phone locked.
export const secureOptions: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK,
};

export const secureStore: SecretStore = {
  get: (key) => SecureStore.getItemAsync(key, secureOptions),
  set: (key, value) => SecureStore.setItemAsync(key, value, secureOptions),
  delete: (key) => SecureStore.deleteItemAsync(key, secureOptions),
};
