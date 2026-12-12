/**
 * Innstillinger (app/settings/index.tsx) and «Kilder og lisenser» (app/settings/licenses.tsx):
 * the switches send only the field changed, a failed save moves the switch back with an error,
 * the note instead of the switches when iOS push is off, and the sources and licences.
 * The API session, router, push permission and in-app browser are stand-ins.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import Settings from '@/app/settings/index';
import Licenses from '@/app/settings/licenses';
import { ApiError } from '@/lib/api';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));
const mockPermission = jest.fn();
jest.mock('expo-notifications', () => ({ getPermissionsAsync: () => mockPermission() }));
jest.mock('expo-application', () => ({ nativeApplicationVersion: '0.1.0', nativeBuildVersion: '3' }));
const mockOpen = jest.fn((..._args: unknown[]) => Promise.resolve({ type: 'opened' }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: (...args: unknown[]) => mockOpen(...args) }));
const mockApi = { getDevice: jest.fn(), updateDevice: jest.fn() };
jest.mock('@/lib/session', () => ({ session: { call: (fn: (api: unknown) => unknown) => fn(mockApi) } }));

const device = (over = {}) => ({
  device_id: 'd1',
  platform: 'ios',
  tz: 'Europe/Oslo',
  has_push_token: true,
  alert_push: true,
  digest_push: true,
  ...over,
});

const flush = () => act(async () => {});

beforeEach(() => {
  jest.clearAllMocks();
  mockPermission.mockResolvedValue({ granted: true, canAskAgain: true });
  mockApi.getDevice.mockResolvedValue(device());
});

async function show() {
  await render(<Settings />);
  await flush();
}

describe('Innstillinger', () => {
  it('shows both switches as the server has them, the version and the feedback line', async () => {
    mockApi.getDevice.mockResolvedValue(device({ digest_push: false }));
    await show();
    expect(screen.getByText('Varsler om alvorlige hendelser')).toBeOnTheScreen();
    expect(screen.getByTestId('switch-alert_push').props.value).toBe(true);
    expect(screen.getByTestId('switch-digest_push').props.value).toBe(false);
    expect(screen.getByText('Kring 0.1.0 (3)')).toBeOnTheScreen();
    expect(screen.getByText(/gjennom TestFlight-appen/)).toBeOnTheScreen();
  });

  it('sends only the field that changed', async () => {
    mockApi.updateDevice.mockResolvedValue(device({ digest_push: false }));
    await show();
    await fireEvent(screen.getByTestId('switch-digest_push'), 'valueChange', false);
    await flush();
    expect(mockApi.updateDevice).toHaveBeenCalledTimes(1);
    expect(mockApi.updateDevice).toHaveBeenCalledWith({ digest_push: false });
    expect(screen.getByTestId('switch-digest_push').props.value).toBe(false);
    expect(screen.getByTestId('switch-alert_push').props.value).toBe(true);

    mockApi.updateDevice.mockResolvedValue(device({ alert_push: false, digest_push: false }));
    await fireEvent(screen.getByTestId('switch-alert_push'), 'valueChange', false);
    await flush();
    expect(mockApi.updateDevice).toHaveBeenLastCalledWith({ alert_push: false });
  });

  it('puts the switch back with an error when the save fails', async () => {
    let fail: (e: unknown) => void = () => {};
    mockApi.updateDevice.mockReturnValue(new Promise((_, reject) => (fail = reject)));
    await show();
    await fireEvent(screen.getByTestId('switch-alert_push'), 'valueChange', false);
    // It moves at once, and can't be moved again while saving.
    expect(screen.getByTestId('switch-alert_push').props.value).toBe(false);
    expect(screen.getByTestId('switch-alert_push').props.disabled).toBe(true);

    await act(async () => fail(new ApiError(0, 'network', 'offline')));
    expect(screen.getByTestId('switch-alert_push').props.value).toBe(true);
    expect(screen.getByTestId('switch-alert_push').props.disabled).toBe(false);
    expect(screen.getByTestId('error-alert_push')).toHaveTextContent(
      'Fikk ikke lagret endringen. Ingen forbindelse. Sjekk nettet og prøv igjen.',
    );
    expect(screen.queryByTestId('error-digest_push')).toBeNull();
  });

  it('shows a note and a link to the iOS settings instead of the switches when push is denied', async () => {
    mockPermission.mockResolvedValue({ granted: false, canAskAgain: false });
    const openSettings = jest.spyOn(Linking, 'openSettings').mockResolvedValue();
    await show();
    expect(screen.getByText(/Varsler er slått av for Kring i iOS-innstillingene/)).toBeOnTheScreen();
    expect(screen.queryByTestId('switch-alert_push')).toBeNull();
    expect(screen.queryByTestId('switch-digest_push')).toBeNull();
    await fireEvent.press(screen.getByText('Åpne innstillinger'));
    expect(openSettings).toHaveBeenCalled();
  });

  it('shows the switches when the user hasn\'t been asked about push yet', async () => {
    mockPermission.mockResolvedValue({ granted: false, canAskAgain: true });
    await show();
    expect(screen.getByTestId('switch-alert_push')).toBeOnTheScreen();
    expect(screen.queryByTestId('push-off')).toBeNull();
  });

  it('can try again when the settings fail to load', async () => {
    mockApi.getDevice.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await show();
    expect(screen.getByText(/Fikk ikke hentet innstillingene\./)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Prøv igjen'));
    await flush();
    expect(screen.getByTestId('switch-alert_push')).toBeOnTheScreen();
  });

  it('opens the privacy policy, the licences and «Slett alle data»', async () => {
    await show();
    await fireEvent.press(screen.getByText('Personvern'));
    expect(mockOpen).toHaveBeenCalledWith('https://salamhh.github.io/Kring/personvern.html');
    await fireEvent.press(screen.getByText('Kilder og lisenser'));
    expect(mockPush).toHaveBeenCalledWith('/settings/licenses');
    await fireEvent.press(screen.getByText('Slett alle data'));
    expect(mockPush).toHaveBeenCalledWith('/settings/delete');
  });
});

describe('Kilder og lisenser', () => {
  it('names the data sources with their licences, the fonts and the packages', async () => {
    await render(<Licenses />);
    expect(screen.getByText(/Politiloggen.*NLOD\) 2\.0/)).toBeOnTheScreen();
    expect(screen.getByText(/OpenStreetMap.*\(ODbL\).*OpenFreeMap/)).toBeOnTheScreen();
    expect(screen.getByText(/Adressesøket er fra Kartverket.*CC BY 4\.0/)).toBeOnTheScreen();
    expect(screen.getByText(/Inter og Space Grotesk, under SIL Open Font License 1\.1/)).toBeOnTheScreen();
    expect(screen.getByText('MapLibre Native')).toBeOnTheScreen();
    expect(screen.getByText('react-native')).toBeOnTheScreen();
    expect(screen.getByText('expo-router')).toBeOnTheScreen();

    await fireEvent.press(screen.getByTestId('license-nlod'));
    expect(mockOpen).toHaveBeenCalledWith('https://data.norge.no/nlod/no/2.0');
    await fireEvent.press(screen.getByTestId('license-odbl'));
    expect(mockOpen).toHaveBeenCalledWith('https://opendatacommons.org/licenses/odbl/1-0/');
  });

  it('shows a licence text on tap', async () => {
    await render(<Licenses />);
    expect(screen.queryByText(/Redistribution and use in source and binary forms/)).toBeNull();
    await fireEvent.press(screen.getByText('MapLibre Native'));
    expect(screen.getAllByText(/Redistribution and use in source and binary forms/).length).toBe(1);
    await fireEvent.press(screen.getByText(/Inter og Space Grotesk/));
    expect(screen.getByText(/PREAMBLE/)).toBeOnTheScreen();
  });
});
