/**
 * Hjem (app/index.tsx) rendered in Node: place cards with each status row, «N ny», the district
 * notice row, the poll status, and navigation. The API session, the router and the opened-file
 * are stand-ins.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import Home from '@/app/index';
import type { Digest } from '@/lib/digest';
import type { EventSummary, Notice, PlaceEvents } from '@/lib/home';
import { OpenedStore } from '@/lib/opened';
import { ALL_DAY, type Place, TEMPLATES } from '@/lib/places';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
jest.mock('@/lib/bootstrap', () => ({ useDeviceBootstrap: () => ({ state: 'pending' }) }));
const mockStore = { current: null as unknown as OpenedStore };
jest.mock('@/lib/openedFile', () => ({
  get openedStore() {
    return mockStore.current;
  },
}));
const mockApi = { listPlaces: jest.fn(), placeEvents: jest.fn(), health: jest.fn(), digest: jest.fn() };
jest.mock('@/lib/session', () => ({ session: { call: (fn: (api: unknown) => unknown) => fn(mockApi) } }));

const NOW = new Date(2026, 10, 15, 14, 0);
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

const place = (id: string, label: string, over: Partial<Place> = {}): Place => ({
  id,
  label,
  place_name: null,
  template: 'hjem',
  lat: 59.9,
  lon: 10.7,
  radius_m: 1000,
  categories: [...TEMPLATES.hjem.categories],
  time_window: ALL_DAY,
  push: true,
  kommunenummer: '0301',
  covered: true,
  created_at: '2026-11-01T00:00:00Z',
  ...over,
});

const event = (id: string, h: number, over: Partial<EventSummary> = {}): EventSummary => ({
  id,
  title: 'Brann · Hølandsgata',
  category: 'Brann',
  police_category: 'Brann',
  severity: 'severe',
  first_message_at: hoursAgo(h),
  last_message_at: hoursAgo(h),
  is_active: true,
  area: 'Kampen',
  municipality: 'Oslo',
  lat: 59.9,
  lon: 10.7,
  uncertainty_m: 40,
  precision_tier: 'gate',
  geocode_method: 'adresse',
  distance_m: 148,
  relation: 'match',
  pushed: true,
  ...over,
});

const NOTICE: Notice = {
  id: 'n1',
  title: 'Savnet · Oslo politidistrikt',
  category: 'Savnet',
  police_category: 'Savnet',
  district: 'Oslo politidistrikt',
  first_message_at: hoursAgo(3),
  last_message_at: hoursAgo(3),
  is_active: true,
};

const HJEMME = place('p1', 'Hjemme', { place_name: 'Hølandsgata 1A' });
const SKOLEN = place('p2', 'Skolen', {
  template: 'skole',
  place_name: 'Tøyen skole',
  time_window: TEMPLATES.skole.window,
});
const JOBBEN = place('p3', 'Jobben', { template: 'jobb', place_name: 'Grensen 10', radius_m: 500 });

const DIGEST: Digest = {
  week: '2026-W46',
  from: '2026-11-08T18:00:00+01:00',
  to: '2026-11-15T18:00:00+01:00',
  places: [
    { place_id: 'p1', label: 'Hjemme', radius_m: 1000, matched: 3, severe: 1, imprecise_nearby: 0 },
    { place_id: 'p2', label: 'Skolen', radius_m: 1000, matched: 1, severe: 0, imprecise_nearby: 2 },
  ],
  totals: { matched: 4, severe: 1, imprecise_nearby: 2 },
  hidden_traffic: 1,
};

const events = (place_id: string, list: EventSummary[], extra: Partial<PlaceEvents> = {}): PlaceEvents => ({
  place_id,
  days: 7,
  events: list,
  municipality_only: 0,
  district_notices: [],
  ...extra,
});

function serve(byPlace: Record<string, PlaceEvents | Error>) {
  mockApi.placeEvents.mockImplementation(async (id: string) => {
    const r = byPlace[id];
    if (r instanceof Error) throw r;
    return r;
  });
}

async function show() {
  await render(<Home />);
  await act(async () => {});
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockStore.current = new OpenedStore({ read: () => null, write: () => {}, remove: () => {} }, () => NOW.getTime());
  mockApi.health.mockResolvedValue({ status: 'ok', last_success_at: hoursAgo(0.05), age_s: 180 });
  mockApi.digest.mockResolvedValue(DIGEST);
  mockApi.listPlaces.mockResolvedValue([HJEMME, SKOLEN, JOBBEN]);
  serve({
    p1: events('p1', [event('e1', 1), event('e0', 30, { title: 'Vold · Kampen' })]),
    p2: events('p2', [event('far', 2, { relation: 'imprecise_nearby', precision_tier: 'bydel' })], {
      municipality_only: 5,
    }),
    p3: events('p3', [event('near', 2, { relation: 'imprecise_nearby', precision_tier: 'bydel' })], {
      municipality_only: 2,
    }),
  });
});

afterEach(() => jest.useRealTimers());

describe('Hjem', () => {
  it('shows the title, the poll status, the source and a card per place', async () => {
    await show();
    expect(screen.getByText('Dine steder')).toBeOnTheScreen();
    expect(screen.getByTestId('updated')).toHaveTextContent('Oppdatert for 3 minutter siden');
    expect(screen.getByText('Kilde: Politiloggen (NLOD 2.0). Kring er ikke tilknyttet politiet.')).toBeOnTheScreen();
    expect(screen.getByText('Hølandsgata 1A · 1 km · hele døgnet')).toBeOnTheScreen();
    expect(screen.getByText('Tøyen skole · 1 km · hverdager 08–16')).toBeOnTheScreen();
    expect(screen.getByText('Grensen 10 · 500 m · hele døgnet')).toBeOnTheScreen();
    expect(mockApi.placeEvents).toHaveBeenCalledWith('p1', 7);
  });

  it('shows each status: the swipe row, calm, and the small-radius note', async () => {
    await show();
    expect(screen.getByTestId('incident-e1')).toHaveTextContent(/Brann · Hølandsgata.*Gatenivå.*ca\. 150 m unna · 13:00/);
    expect(screen.getByTestId('incident-e0')).toHaveTextContent(/Vold · Kampen.*i går 08:00/);
    expect(screen.getByTestId('calm-p2')).toHaveTextContent(/Rolig siste 7 dager$/);
    expect(screen.getByTestId('imprecise-p3')).toHaveTextContent(/3 hendelser er bare oppgitt med bydel/);
  });

  it('puts the incidents of the last 7 days in the swipe row, newest first, then «Se alle»', async () => {
    serve({
      p1: events('p1', [
        event('e0', 30, { title: 'Vold · Kampen' }),
        event('e2', 7 * 24 + 1, { title: 'Brann · Gammel' }),
        event('e1', 1),
        event('n1', 2, { relation: 'imprecise_nearby', precision_tier: 'bydel' }),
      ]),
      p2: events('p2', []),
      p3: events('p3', []),
    });
    await show();
    const slides = within(screen.getByTestId('swipe-p1')).getAllByRole('button');
    expect(slides.map((s) => s.props.testID)).toEqual(['incident-e1', 'incident-e0', 'all-p1']);
    expect(slides.map((s) => s.props.accessibilityLabel)).toEqual([
      '1 av 3. Brann · Hølandsgata, Gatenivå, ca. 150 m unna, 13:00, ny',
      '2 av 3. Vold · Kampen, Gatenivå, ca. 150 m unna, i går 08:00, ny',
      '3 av 3. Se alle hendelser for Hjemme, siste 30 dager',
    ]);
    expect(screen.getByTestId('all-p1')).toHaveTextContent(/Se alle hendelser.*Siste 30 dager/);
    expect(screen.getByTestId('dot-p1-0-on', { includeHiddenElements: true })).toBeOnTheScreen();
    expect(screen.getByTestId('dot-p1-2', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('marks unopened slides «Ny», and not opened ones', async () => {
    await act(async () => mockStore.current.markOpened('e0'));
    await show();
    expect(within(screen.getByTestId('incident-e1')).getByText('Ny')).toBeOnTheScreen();
    expect(within(screen.getByTestId('incident-e0')).queryByText('Ny')).not.toBeOnTheScreen();
    expect(screen.getByTestId('incident-e0').props.accessibilityLabel).not.toMatch(/ny$/);
  });

  it('gives one incident a swipe of 2 (D1)', async () => {
    serve({ p1: events('p1', [event('e1', 1)]), p2: events('p2', []), p3: events('p3', []) });
    await show();
    const slides = within(screen.getByTestId('swipe-p1')).getAllByRole('button');
    expect(slides.map((s) => s.props.testID)).toEqual(['incident-e1', 'all-p1']);
    expect(slides[0].props.accessibilityLabel).toMatch(/^1 av 2\. /);
  });

  it('moves between slides with the VoiceOver actions', async () => {
    await show();
    const first = screen.getByTestId('incident-e1');
    expect(first.props.accessibilityActions).toEqual([{ name: 'next', label: 'Neste hendelse' }]);
    expect(screen.getByTestId('all-p1').props.accessibilityActions).toEqual([
      { name: 'previous', label: 'Forrige hendelse' },
    ]);
    await fireEvent(first, 'accessibilityAction', { nativeEvent: { actionName: 'next' } });
    expect(screen.getByTestId('dot-p1-1-on', { includeHiddenElements: true })).toBeOnTheScreen();
    await fireEvent(screen.getByTestId('incident-e0'), 'accessibilityAction', { nativeEvent: { actionName: 'previous' } });
    expect(screen.getByTestId('dot-p1-0-on', { includeHiddenElements: true })).toBeOnTheScreen();
  });

  it('opens the 30-day list from «Se alle», and from a calm place and the small-radius note (D2)', async () => {
    await show();
    await fireEvent.press(screen.getByTestId('all-p1'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/place/[id]/events', params: { id: 'p1' } });
    expect(screen.queryByTestId('calm-link-p1')).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('calm-link-p2'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/place/[id]/events', params: { id: 'p2' } });
    expect(screen.getByTestId('calm-link-p3')).toHaveTextContent(/^Se siste 30 dager/);
    await fireEvent.press(screen.getByTestId('calm-link-p3'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/place/[id]/events', params: { id: 'p3' } });
  });

  it('counts «N ny» and lowers it when an incident has been opened', async () => {
    await show();
    expect(screen.getByTestId('new-p1')).toHaveTextContent('2 ny');
    expect(screen.queryByTestId('new-p2')).not.toBeOnTheScreen();

    await act(async () => mockStore.current.markOpened('e1'));
    expect(screen.getByTestId('new-p1')).toHaveTextContent('1 ny');
    await act(async () => mockStore.current.markOpened('e0'));
    expect(screen.queryByTestId('new-p1')).not.toBeOnTheScreen();
  });

  it("opens the incident with its place, and the place's 30-day list from the card's head (D17)", async () => {
    await show();
    await fireEvent.press(screen.getByTestId('incident-e1'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[id]', params: { id: 'e1', place: 'p1' } });
    expect(screen.getByTestId('place-head-p2')).toHaveProp('accessibilityHint', 'Åpner hendelsene ved stedet de siste 30 dagene');
    await fireEvent.press(screen.getByTestId('place-head-p2'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/place/[id]/events', params: { id: 'p2' } });
    await fireEvent.press(screen.getByTestId('add-place'));
    expect(mockPush).toHaveBeenLastCalledWith('/place/new');
  });

  it('shows the digest card below the places, and opens the week screen (D3)', async () => {
    await show();
    expect(screen.getByText('Ukesammendrag · uke 46')).toBeOnTheScreen();
    expect(screen.getByTestId('digest-text')).toHaveTextContent(
      '4 hendelser rundt stedene dine, 1 alvorlig. Trafikk og planlagte kontroller er skjult.',
    );
    await fireEvent.press(screen.getByText('Se hele uken'));
    expect(mockPush).toHaveBeenLastCalledWith('/digest');
  });

  it('hides the digest card when the device has no covered place', async () => {
    mockApi.digest.mockResolvedValue({ ...DIGEST, places: [], totals: { matched: 0, severe: 0, imprecise_nearby: 0 } });
    await show();
    expect(screen.getByText('Hølandsgata 1A · 1 km · hele døgnet')).toBeOnTheScreen();
    expect(screen.queryByTestId('digest-card')).not.toBeOnTheScreen();
  });

  it('hides the digest card when the digest fails, and shows the rest', async () => {
    mockApi.digest.mockRejectedValue(new Error('offline'));
    await show();
    expect(screen.getByText('Hølandsgata 1A · 1 km · hele døgnet')).toBeOnTheScreen();
    expect(screen.queryByTestId('digest-card')).not.toBeOnTheScreen();
  });

  it('opens Innstillinger from the gear in the logo row', async () => {
    await show();
    await fireEvent.press(screen.getByRole('button', { name: 'Innstillinger' }));
    expect(mockPush).toHaveBeenLastCalledWith('/settings');
  });

  it('shows a district notice once (D2)', async () => {
    serve({
      p1: events('p1', [], { district_notices: [NOTICE] }),
      p2: events('p2', [], { district_notices: [NOTICE] }),
      p3: events('p3', []),
    });
    await show();
    expect(screen.getAllByText('Fra politidistriktet')).toHaveLength(1);
    await fireEvent.press(screen.getByTestId('notice-n1'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[id]', params: { id: 'n1' } });
  });

  it('has no notice row without notices', async () => {
    await show();
    expect(screen.queryByText('Fra politidistriktet')).not.toBeOnTheScreen();
  });

  it('pull to refresh loads again and shows the new data', async () => {
    await show();
    expect(screen.getByTestId('calm-p2')).toBeOnTheScreen();
    serve({
      p1: events('p1', []),
      p2: events('p2', [event('fresh', 0.1, { title: 'Vold · Tøyen' })]),
      p3: events('p3', []),
    });
    const calls = mockApi.listPlaces.mock.calls.length;
    await act(async () => {
      screen.getByTestId('home-scroll').props.refreshControl.props.onRefresh();
    });
    expect(mockApi.listPlaces.mock.calls.length).toBe(calls + 1);
    expect(screen.getByTestId('incident-fresh')).toHaveTextContent(/Vold · Tøyen/);
    expect(screen.queryByTestId('calm-p2')).not.toBeOnTheScreen();
  });

  it('keeps a card whose events failed, with a note', async () => {
    serve({ p1: new Error('boom'), p2: events('p2', []), p3: events('p3', []) });
    await show();
    expect(screen.getByText('Hjemme')).toBeOnTheScreen();
    expect(screen.getByText('Fikk ikke hentet hendelsene. Dra ned for å prøve igjen.')).toBeOnTheScreen();
    expect(screen.getByTestId('calm-p2')).toBeOnTheScreen();
  });

  it('shows the empty text without places, and no poll status when health fails', async () => {
    mockApi.listPlaces.mockResolvedValue([]);
    mockApi.health.mockRejectedValue(new Error('down'));
    await show();
    expect(screen.getByTestId('home-empty')).toBeOnTheScreen();
    expect(screen.queryByTestId('updated')).not.toBeOnTheScreen();
  });
});
