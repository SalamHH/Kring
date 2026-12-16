/**
 * The 30-day list (app/place/[id]/events.tsx, M2 step 9): the place header, the summary, the
 * groups, the district-only section and the municipality note, and where the rows lead.
 * The API session and the router are stand-ins.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react-native';

import PlaceEventList from '@/app/place/[id]/events';
import { ApiError } from '@/lib/api';
import type { EventSummary, PlaceEvents } from '@/lib/home';
import { OpenedStore } from '@/lib/opened';
import { ALL_DAY, type Place, TEMPLATES } from '@/lib/places';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
const mockPush = jest.fn();
const mockBack = jest.fn();
const mockParams = { current: { id: 'p1' } as { id: string; back?: string } };
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useLocalSearchParams: () => mockParams.current,
    useRouter: () => ({ push: mockPush, back: mockBack, canGoBack: () => true, replace: jest.fn() }),
    useFocusEffect: (effect: () => void) => useEffect(effect, [effect]),
  };
});
const mockStore = { current: null as unknown as OpenedStore };
jest.mock('@/lib/openedFile', () => ({
  get openedStore() {
    return mockStore.current;
  },
}));
const mockApi = { listPlaces: jest.fn(), placeEvents: jest.fn() };
jest.mock('@/lib/session', () => ({ session: { call: (fn: (api: unknown) => unknown) => fn(mockApi) } }));

const NOW = new Date(2026, 10, 20, 12, 0); // 20 Nov 2026 12:00, local time
const at = (d: number, h: number, m = 0) => new Date(2026, 10, d, h, m).toISOString();

const HJEMME: Place = {
  id: 'p1',
  label: 'Hjemme',
  place_name: 'Kampen',
  template: 'hjem',
  lat: 59.91,
  lon: 10.78,
  radius_m: 1000,
  categories: [...TEMPLATES.hjem.categories],
  time_window: ALL_DAY,
  push: true,
  kommunenummer: '0301',
  covered: true,
  created_at: at(1, 8),
};

const event = (id: string, title: string, first: string, over: Partial<EventSummary> = {}): EventSummary => ({
  id,
  title,
  category: title.split(' · ')[0],
  police_category: 'Brann',
  severity: 'normal',
  first_message_at: first,
  last_message_at: first,
  is_active: false,
  area: null,
  municipality: 'Oslo',
  lat: 59.9,
  lon: 10.7,
  uncertainty_m: 100,
  precision_tier: 'gate',
  geocode_method: 'adresse',
  distance_m: 150,
  relation: 'match',
  pushed: false,
  ...over,
});

const PE: PlaceEvents = {
  place_id: 'p1',
  days: 30,
  events: [
    event('e1', 'Brann · Hølandsgata', at(20, 8, 23), { severity: 'severe' }),
    event('e2', 'Innbrudd · Normannsgata', at(19, 22, 10), { precision_tier: 'nabolag', distance_m: 400 }),
    event('e3', 'Ro og orden · Tøyengata', at(18, 1, 40), { distance_m: 700 }),
    event('e4', 'Vold · Jens Bjelkes gate', at(12, 21, 40), { severity: 'severe', distance_m: 850 }),
    event('b1', 'Vold · Gamle Oslo', at(15, 2, 30), { relation: 'imprecise_nearby', precision_tier: 'bydel' }),
  ],
  municipality_only: 4,
  district_notices: [],
};

async function show() {
  await render(<PlaceEventList />);
  await act(async () => {});
}

beforeEach(() => {
  mockParams.current = { id: 'p1' };
  jest.useFakeTimers({ now: NOW });
  jest.clearAllMocks();
  mockStore.current = new OpenedStore({ read: () => null, write: () => {}, remove: () => {} }, () => NOW.getTime());
  mockApi.listPlaces.mockResolvedValue([HJEMME]);
  mockApi.placeEvents.mockResolvedValue(PE);
});

afterEach(() => jest.useRealTimers());

describe('Siste 30 dager for a place', () => {
  it('loads 30 days and shows the place and the summary', async () => {
    await show();
    expect(mockApi.placeEvents).toHaveBeenCalledWith('p1', 30);
    expect(screen.getByRole('header', { name: 'Hjemme' })).toBeOnTheScreen();
    expect(screen.getByText('Kampen · 1 km · hele døgnet')).toBeOnTheScreen();
    expect(screen.getByTestId('list-summary')).toHaveTextContent(
      'Siste 30 dager4 hendelser innenfor 1 km, 2 alvorlige. Viser bare kategoriene du følger: Vold, Brann, Ro og orden, Innbrudd.',
    );
  });

  it('groups the matches into the last 7 days and 8–30 days ago, newest first, with «Ny» in the first group', async () => {
    await act(async () => mockStore.current.markOpened('e2'));
    await show();
    const recent = within(screen.getByTestId('group-recent'));
    expect(recent.getByText('Siste 7 dager')).toBeOnTheScreen();
    expect(recent.getAllByRole('button').map((b) => b.props.testID)).toEqual(['row-e1', 'row-e2', 'row-e3']);
    expect(screen.getByTestId('row-e1')).toHaveTextContent(/Brann · HølandsgataNy.*Gatenivåca\. 150 m unna · i dag 08:23/);
    expect(screen.getByTestId('row-e2')).toHaveTextContent(/Nabolagca\. 400 m unna · i går 22:10/);
    expect(within(screen.getByTestId('row-e2')).queryByText('Ny')).not.toBeOnTheScreen();
    expect(screen.getByTestId('row-e3')).toHaveTextContent(/18\. nov\. 01:40/);

    const older = within(screen.getByTestId('group-older'));
    expect(older.getByText('8–30 dager siden')).toBeOnTheScreen();
    expect(older.getAllByRole('button').map((b) => b.props.testID)).toEqual(['row-e4']);
    expect(within(screen.getByTestId('row-e4')).queryByText('Ny')).not.toBeOnTheScreen();
  });

  it('shows the district-only incidents apart, and the municipality note', async () => {
    await show();
    const nearby = within(screen.getByTestId('group-nearby'));
    expect(nearby.getByText('I nærheten, bare oppgitt med bydel')).toBeOnTheScreen();
    expect(nearby.getByText(/De gir aldri push\./)).toBeOnTheScreen();
    expect(screen.getByTestId('row-b1')).toHaveTextContent(/Vold · Gamle OsloBydel15\. nov\. 02:30/);
    expect(screen.getByTestId('list-municipality')).toHaveTextContent(
      /4 hendelser er bare oppgitt med kommune og vises ikke her\.$/,
    );
  });

  it('leaves out empty groups and the note when there is nothing', async () => {
    mockApi.placeEvents.mockResolvedValue({ ...PE, events: [], municipality_only: 0 });
    await show();
    expect(screen.getByTestId('list-summary')).toHaveTextContent(/Ingen hendelser innenfor 1 km\./);
    expect(screen.queryByTestId('group-recent')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('group-older')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('group-nearby')).not.toBeOnTheScreen();
    expect(screen.queryByTestId('list-municipality')).not.toBeOnTheScreen();
  });

  it("opens Hendelse with the place and its name for Hendelse's back (#61), «Endre» and the way back", async () => {
    await show();
    await fireEvent.press(screen.getByTestId('row-e4'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[id]', params: { id: 'e4', place: 'p1', back: 'Hjemme' } });
    await fireEvent.press(screen.getByTestId('row-b1'));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/event/[id]', params: { id: 'b1', place: 'p1', back: 'Hjemme' } });
    await fireEvent.press(screen.getByRole('button', { name: 'Endre Hjemme' }));
    expect(mockPush).toHaveBeenLastCalledWith({ pathname: '/place/[id]', params: { id: 'p1' } });
    await fireEvent.press(screen.getByTestId('list-back'));
    expect(mockBack).toHaveBeenCalled();
  });

  it('says «Dine steder» on its back when opened from Hjem (#61)', async () => {
    await show();
    expect(screen.getByTestId('list-back')).toHaveTextContent('Dine steder', { exact: false });
    expect(screen.getByRole('button', { name: 'Dine steder' })).toBeOnTheScreen();
  });

  it('names the week on its back when opened from the week screen (#61)', async () => {
    mockParams.current = { id: 'p1', back: 'Uke 49' };
    await show();
    expect(screen.getByTestId('list-back')).toHaveTextContent('Uke 49', { exact: false });
    expect(screen.getByRole('button', { name: 'Uke 49' })).toBeOnTheScreen();
  });

  it('can try again when the list fails to load', async () => {
    mockApi.placeEvents.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await show();
    expect(screen.getByText('Fikk ikke hentet hendelsene.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Prøv igjen'));
    await act(async () => {});
    expect(screen.getByTestId('row-e1')).toBeOnTheScreen();
  });
});
