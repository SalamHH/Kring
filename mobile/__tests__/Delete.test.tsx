/**
 * «Slett alle data» (M2 step 8): the root layout with the real routes, a real DeviceSession on a
 * fake fetch, and the secret store, intro flag and opened-incidents file in memory. One log
 * records the server requests and the removals on the phone, in order.
 */
import { Alert } from 'react-native';
import { act, fireEvent, renderRouter, screen } from 'expo-router/testing-library';

import RootLayout from '@/app/_layout';
import Home from '@/app/index';
import Intro from '@/app/intro';
import DeleteAll from '@/app/settings/delete';
import { deleteAllData } from '@/lib/deleteAll';
import { DEVICE_ID_KEY, DeviceSession, NotRegisteredError, SECRET_KEY } from '@/lib/device';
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

const mock = {
  log: [] as string[],
  secrets: new Map<string, string>(),
  flag: true,
  openedFile: null as string | null,
  /** How DELETE /v1/devices/me answers: a status, or 'offline'. */
  deleteAnswer: 204 as number | 'offline',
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

const fakeFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? 'GET';
  mock.log.push(`${method} ${url.pathname}`);
  if (method === 'DELETE' && url.pathname === '/v1/devices/me') {
    if (mock.deleteAnswer === 'offline') throw new TypeError('Network request failed');
    if (mock.deleteAnswer === 204) return new Response(null, { status: 204 });
    return json({ error: 'unauthorized', message: 'unknown device' }, mock.deleteAnswer);
  }
  if (method === 'POST' && url.pathname === '/v1/devices') return json({ device_id: 'dev-2', secret: 'secret-2' }, 201);
  if (url.pathname === '/v1/places') return json([]);
  if (url.pathname === '/v1/health') return json({ last_success_at: null, last_attempt_at: null, ok: true });
  return json({ error: 'not_found', message: 'not found' }, 404);
});

function setUp() {
  mock.log = [];
  mock.flag = true;
  mock.deleteAnswer = 204;
  mock.openedFile = JSON.stringify({ e1: Date.now() });
  mock.secrets = new Map([
    [SECRET_KEY, 'secret-1'],
    [DEVICE_ID_KEY, 'dev-1'],
  ]);
  const store = {
    get: async (k: string) => mock.secrets.get(k) ?? null,
    set: async (k: string, v: string) => void mock.secrets.set(k, v),
    delete: async (k: string) => {
      if (mock.secrets.delete(k)) mock.log.push(`phone: ${k}`);
    },
  };
  mock.intro = new IntroStore(
    {
      exists: () => mock.flag,
      set: () => (mock.flag = true),
      clear: () => {
        mock.flag = false;
        mock.log.push('phone: intro flag');
      },
    },
    () => mock.secrets.has(SECRET_KEY),
  );
  mock.session = new DeviceSession({
    baseUrl: 'http://api.test',
    store,
    registration: () => ({ platform: 'ios', tz: 'Europe/Oslo' }),
    fetch: fakeFetch as unknown as typeof fetch,
    canRegister: () => mock.intro.passed(),
  });
  mock.opened = new OpenedStore({
    read: () => mock.openedFile,
    write: (t) => (mock.openedFile = t),
    remove: () => {
      mock.openedFile = null;
      mock.log.push('phone: opened incidents');
    },
  });
}

const routes = {
  _layout: RootLayout,
  index: Home,
  intro: Intro,
  'settings/delete': DeleteAll,
  'settings/index': () => null,
  'settings/licenses': () => null,
  'place/new': () => null,
  'place/[id]': () => null,
  'event/[id]': () => null,
};

const settle = () =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(100);
  });

/** Opens «Slett alle data» and answers the confirmation with `answer`. */
async function deleteAll(answer: 'Slett' | 'Avbryt' = 'Slett') {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation((_title, _body, buttons) => {
    buttons?.find((b) => b.text === answer)?.onPress?.();
  });
  await renderRouter(routes, { initialUrl: '/settings/delete' });
  await settle();
  mock.log = [];
  await fireEvent.press(screen.getByTestId('delete-all'));
  await settle();
  expect(alert).toHaveBeenCalledWith('Slette alle data?', expect.any(String), expect.any(Array));
  alert.mockRestore();
}

beforeEach(setUp);

describe('Slett alle data', () => {
  it('lists what is deleted', async () => {
    await renderRouter(routes, { initialUrl: '/settings/delete' });
    await settle();
    expect(screen.getByText(/^Stedene dine/)).toBeTruthy();
    expect(screen.getByText(/^Push-tokenet/)).toBeTruthy();
    expect(screen.getByText(/^Den anonyme enheten/)).toBeTruthy();
    expect(screen.getByText(/hvilke hendelser du har åpnet, og at du har sett introen/)).toBeTruthy();
  });

  it('deletes on the server first, then on the phone, and returns to the intro', async () => {
    await deleteAll();
    expect(mock.log).toEqual([
      'DELETE /v1/devices/me',
      'phone: intro flag',
      `phone: ${SECRET_KEY}`,
      `phone: ${DEVICE_ID_KEY}`,
      'phone: opened incidents',
    ]);
    expect(mock.secrets.size).toBe(0);
    expect(mock.flag).toBe(false);
    expect(mock.openedFile).toBeNull();
    expect(mock.opened.isOpened('e1')).toBe(false);
    expect(screen.getByText('Ingen konto. Ingen sporing. Vi vet ikke hvem du er.')).toBeTruthy();
  });

  it('registers nothing again until «Kom i gang»', async () => {
    await deleteAll();
    await settle();
    expect(mock.log.filter((l) => !l.startsWith('phone:'))).toEqual(['DELETE /v1/devices/me']);

    await fireEvent.press(screen.getByText('Kom i gang'));
    await settle();
    expect(mock.log).toContain('POST /v1/devices');
    expect(mock.secrets.get(SECRET_KEY)).toBe('secret-2');
    expect(screen.getByText('Dine steder')).toBeTruthy();
  });

  it('keeps everything on the phone when the server can\'t be reached, and says so', async () => {
    mock.deleteAnswer = 'offline';
    await deleteAll();
    expect(mock.log).toEqual(['DELETE /v1/devices/me']);
    expect(mock.secrets.get(SECRET_KEY)).toBe('secret-1');
    expect(mock.flag).toBe(true);
    expect(mock.openedFile).not.toBeNull();
    expect(screen.getByTestId('delete-error')).toHaveTextContent(
      'Ingenting er slettet. Ingen forbindelse. Sjekk nettet og prøv igjen.',
    );
    expect(screen.getByText('Slett alt')).toBeTruthy();
  });

  it('keeps everything when the server fails', async () => {
    mock.deleteAnswer = 500;
    await deleteAll();
    expect(mock.secrets.get(SECRET_KEY)).toBe('secret-1');
    expect(mock.flag).toBe(true);
    expect(screen.getByTestId('delete-error')).toHaveTextContent(/^Ingenting er slettet\./);
  });

  it('counts a device the server no longer knows (401) as deleted, without registering a new one', async () => {
    mock.deleteAnswer = 401;
    await deleteAll();
    expect(mock.log).not.toContain('POST /v1/devices');
    expect(mock.secrets.size).toBe(0);
    expect(mock.flag).toBe(false);
  });

  it('does nothing when the confirmation is cancelled', async () => {
    await deleteAll('Avbryt');
    expect(mock.log).toEqual([]);
    expect(mock.secrets.get(SECRET_KEY)).toBe('secret-1');
  });
});

describe('deleteAllData', () => {
  it('still removes the rest on the phone when one removal fails', async () => {
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    const calls: string[] = [];
    await deleteAllData({
      session: {
        deleteOnServer: async () => void calls.push('server'),
        forget: async () => {
          calls.push('secret');
          throw new Error('keychain');
        },
      },
      intro: { reset: () => void calls.push('intro') },
      opened: { clear: () => void calls.push('opened') },
    });
    expect(calls).toEqual(['server', 'intro', 'secret', 'opened']);
    warn.mockRestore();
  });
});

describe('DeviceSession', () => {
  it('registers no device while canRegister is false (D5)', async () => {
    const f = jest.fn();
    const s = new DeviceSession({
      baseUrl: 'http://api.test',
      store: { get: async () => null, set: async () => {}, delete: async () => {} },
      registration: () => ({}),
      fetch: f as unknown as typeof fetch,
      canRegister: () => false,
    });
    await expect(s.ensure()).rejects.toBeInstanceOf(NotRegisteredError);
    await expect(s.call((api) => api.listPlaces())).rejects.toBeInstanceOf(NotRegisteredError);
    await s.deleteOnServer();
    expect(f).not.toHaveBeenCalled();
  });
});
