/**
 * «Slett alle data» (M2 step 8, §8.8): the device on the server first, then what is on the phone.
 * If the server can't be reached, nothing is removed on the phone and the error is thrown.
 */
import type { DeviceSession } from './device';
import type { IntroStore } from './intro';
import type { OpenedStore } from './opened';

export interface DeleteDeps {
  session: Pick<DeviceSession, 'deleteOnServer' | 'forget'>;
  intro: Pick<IntroStore, 'reset'>;
  opened: Pick<OpenedStore, 'clear'>;
}

export async function deleteAllData({ session, intro, opened }: DeleteDeps): Promise<void> {
  // The device, its places, push token, notifications, digest sends and feedback.
  await session.deleteOnServer();

  // On the phone. The intro flag first: from then on no device can be registered (D5), and the
  // app shows the intro. Each step runs even if one before it fails.
  const step = async (what: string, fn: () => unknown) => {
    try {
      await fn();
    } catch (e) {
      console.warn(`delete: could not remove ${what}`, e);
    }
  };
  await step('the intro flag', () => intro.reset());
  await step('the device secret', () => session.forget());
  await step('the opened incidents', () => opened.clear());
}
