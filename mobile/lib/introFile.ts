/** The app's IntroStore: a flag file in the app's document directory. */
import { File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';

import { SECRET_KEY } from './device';
import { IntroStore } from './intro';
import { secureOptions } from './secureStore';

const file = new File(Paths.document, 'intro-passed');

export const introStore = new IntroStore(
  {
    exists: () => file.exists,
    set: () => {
      if (!file.exists) file.create();
    },
    clear: () => {
      if (file.exists) file.delete();
    },
  },
  () => !!SecureStore.getItem(SECRET_KEY, secureOptions),
);
