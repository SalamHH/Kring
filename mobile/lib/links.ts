/** Web pages open in an in-app browser (D7), so the user stays in Kring. */
import * as WebBrowser from 'expo-web-browser';

import { PRIVACY_URL } from './config';

export function openWebPage(url: string): void {
  WebBrowser.openBrowserAsync(url).catch((e) => console.warn('could not open', url, e));
}

export function openPrivacyPolicy(): void {
  openWebPage(PRIVACY_URL);
}
