/**
 * The intro screen (D5): the root layout (app/_layout.tsx) with the real routes, a real
 * DeviceSession on a fake fetch that records every request, and the intro flag and secret store
 * in memory. Shown on first launch and not after «Kom i gang»; nothing reaches the API before it.
 */
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import Home from '@/app/index';
import Intro from '@/app/intro';
import { DeviceSession, SECRET_KEY } from '@/lib/device';
import { IntroStore } from '@/lib/intro';
import { OpenedStore } from '@/lib/opened';

jest.mock('expo-font', () => ({ ...jest.requireActual('expo-font'), useFonts: () => [true, null] }));
jest.mock('expo-web-browser', () => ({ openBrowserAsync: jest.fn(() => Promise.resolve({ type: 'opened' })) }));
jest.mock('@/lib/push', () => ({
  configureForegroundNotifications: jest.fn(),
  syncPushToken: jest.fn(() => Promise.resolve('denied')),
}));
jest.mock('expo-notifications', () => ({
  ...jest.requireActual('expo-notifications'),
  addPushTokenListener: () => ({ remove: () => {} }),
}));
jest.mock('@/lib/pushLinks', () => ({ usePushLinks: jest.fn() }));

// In-memory stand-ins, created per test.
const mock = {
  requests: [] as string[],
  secrets: new Map<string, string>(),
  flag: false,
  intro: null as unknown as IntroStore,
  session: null as unknown as DeviceSession,
  opened: null as unknown as OpenedStore,
};
jest.mock('@/lib/introFile', () => ({
  get introStore() {
    return mock.intro;
  },
}));
jest.mock('@/lib/session', () => ({
  get session() {
    return mock.session;
  },
}));
jest.mock('@/lib/openedFile', () => ({
  get openedStore() {
    return mock.opened;
  },
}));

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

/** Answers like the backend for what Hjem asks on an empty device. */
const fakeFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  mock.requests.push(`${method} ${url.pathname}`);
  if (method === 'POST' && url.pathname === '/v1/devices') return json({ device_id: 'dev-1', secret: 'secret-1' }, 201);
  if (url.pathname === '/v1/places') return json([]);
  if (url.pathname === '/v1/health') return json({ last_success_at: null, last_attempt_at: null, ok: true });
  return json({ error: { code: 'not_found', message: 'not found' } }, 404);
});

function setUp({ flag = false, secret = false } = {}) {
  mock.requests = [];
  mock.flag = flag;
  mock.secrets = new Map(secret ? [[SECRET_KEY, 'old-secret']] : []);
  const store = {
    get: async (k: string) => mock.secrets.get(k) ?? null,
    set: async (k: string, v: string) => void mock.secrets.set(k, v),
    delete: async (k: string) => void mock.secrets.delete(k),
  };
  mock.session = new DeviceSession({
    baseUrl: 'http://api.test',
    store,
    registration: () => ({ platform: 'ios', tz: 'Europe/Oslo' }),
    fetch: fakeFetch as unknown as typeof fetch,
  });
  mock.intro = new IntroStore(
    { exists: () => mock.flag, set: () => (mock.flag = true), clear: () => (mock.flag = false) },
    () => mock.secrets.has(SECRET_KEY),
  );
  mock.opened = new OpenedStore({ read: () => null, write: () => {}, remove: () => {} });
}

const routes = {
  _layout: RootLayout,
  index: Home,
  intro: Intro,
  'place/new': () => null,
  'place/[id]': () => null,
  'event/[id]': () => null,
};

/** Lets pending fetches and timers settle (renderRouter turns on fake timers). */
const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });

describe('Intro', () => {
  it('is shown on first launch, and nothing is sent before «Kom i gang»', async () => {
    setUp();
    await renderRouter(routes, { initialUrl: '/' });
    await settle();

    expect(screen.getByText('Ingen konto. Ingen sporing. Vi vet ikke hvem du er.')).toBeTruthy();
    expect(screen.getByText(/Stedene du legger til, og en push-token/)).toBeTruthy();
    expect(screen.getByText(/Politiloggen.*Kring er ikke tilknyttet politiet\./)).toBeTruthy();
    expect(screen.queryByText('Dine steder')).toBeNull();
    expect(mock.requests).toEqual([]);
    expect(mock.secrets.size).toBe(0);
    expect(mock.flag).toBe(false);
  });

  it('opens the privacy policy in the in-app browser, still without calling the API', async () => {
    setUp();
    const { openBrowserAsync } = jest.requireMock('expo-web-browser');
    await renderRouter(routes, { initialUrl: '/' });
    await fireEvent.press(screen.getByText('Les personvernerklæringen'));
    await settle();
    expect(openBrowserAsync).toHaveBeenCalledWith('https://salamhh.github.io/Kring/personvern.html');
    expect(mock.requests).toEqual([]);
  });

  it('«Kom i gang» stores the flag, opens Hjem and only then registers the device', async () => {
    setUp();
    await renderRouter(routes, { initialUrl: '/' });
    await settle();
    expect(mock.requests).toEqual([]);

    await fireEvent.press(screen.getByText('Kom i gang'));
    await settle();

    expect(mock.flag).toBe(true);
    expect(screen.getByText('Dine steder')).toBeTruthy();
    expect(screen.queryByText('Kom i gang')).toBeNull();
    // The device registers once; GET /v1/health needs no device and is asked at the same time.
    expect(mock.requests.filter((r) => r === 'POST /v1/devices')).toHaveLength(1);
    expect(mock.requests.filter((r) => r !== 'GET /v1/health')[0]).toBe('POST /v1/devices');
    expect(mock.secrets.get(SECRET_KEY)).toBe('secret-1');
  });

  it('is not shown again once passed', async () => {
    setUp({ flag: true });
    await renderRouter(routes, { initialUrl: '/' });
    await settle();
    expect(screen.getByText('Dine steder')).toBeTruthy();
    expect(screen.queryByText('Kom i gang')).toBeNull();
  });

  it('counts a device registered before the intro existed as passed (D5)', async () => {
    setUp({ secret: true });
    await renderRouter(routes, { initialUrl: '/' });
    await settle();
    expect(screen.getByText('Dine steder')).toBeTruthy();
    expect(screen.queryByText('Kom i gang')).toBeNull();
    expect(mock.flag).toBe(true);
    await settle();
    expect(mock.requests).not.toContain('POST /v1/devices');
  });
});

describe('IntroStore', () => {
  it('reset shows the intro again, once the secret is gone', () => {
    let flag = false;
    let secret = false;
    const store = new IntroStore(
      { exists: () => flag, set: () => (flag = true), clear: () => (flag = false) },
      () => secret,
    );
    const seen: boolean[] = [];
    store.subscribe(() => seen.push(store.passed()));
    expect(store.passed()).toBe(false);
    store.pass();
    secret = true;
    expect(store.passed()).toBe(true);
    secret = false;
    store.reset();
    expect(flag).toBe(false);
    expect(store.passed()).toBe(false);
    expect(seen).toEqual([true, false]);
  });

  it('shows the intro when the flag cannot be read', () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const store = new IntroStore(
      { exists: () => { throw new Error('disk'); }, set: () => {}, clear: () => {} },
      () => true,
    );
    expect(store.passed()).toBe(false);
    warn.mockRestore();
  });
});
