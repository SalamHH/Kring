/**
 * The weekly digest in the app (M2 step 10, D3): the texts in lib/digest.ts, and the week screen
 * (app/digest.tsx) with its rows and usage pings. The API session and the router are stand-ins.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import WeekScreen from '@/app/digest';
import { ApiError } from '@/lib/api';
import {
  type Digest,
  type DigestPlace,
  digestCardText,
  placeLine,
  showDigestCard,
  weekDates,
  weekNumber,
  weekSummaryText,
} from '@/lib/digest';

jest.mock('react-native-safe-area-context', () => {
  const { View } = jest.requireActual('react-native');
  return { SafeAreaView: View };
});
const mockPush = jest.fn();
const mockParams = { current: {} as Record<string, string> };
jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams.current,
  useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true, replace: jest.fn() }),
}));
const mockApi = { digest: jest.fn(), usage: jest.fn() };
jest.mock('@/lib/session', () => ({ session: { call: (fn: (api: unknown) => unknown) => fn(mockApi) } }));

const place = (id: string, label: string, matched: number, severe = 0, imprecise_nearby = 0): DigestPlace => ({
  place_id: id,
  label,
  radius_m: 1000,
  matched,
  severe,
  imprecise_nearby,
});

const digest = (places: DigestPlace[], over: Partial<Digest> = {}): Digest => ({
  week: '2026-W49',
  from: '2026-11-29T18:00:00+01:00',
  to: '2026-12-06T18:00:00+01:00',
  places,
  totals: {
    matched: places.reduce((n, p) => n + p.matched, 0),
    severe: places.reduce((n, p) => n + p.severe, 0),
    imprecise_nearby: places.reduce((n, p) => n + p.imprecise_nearby, 0),
  },
  hidden_traffic: 0,
  ...over,
});

const WEEK = digest([place('p1', 'Hjemme', 3, 1), place('p2', 'Skolen', 0, 0, 2), place('p3', 'Hytta', 0)], {
  hidden_traffic: 1,
});

describe('the digest texts', () => {
  it('counts the week around several places', () => {
    expect(digestCardText(digest([place('a', 'Hjemme', 3, 1), place('b', 'Skolen', 1)]))).toBe(
      '4 hendelser rundt stedene dine, 1 alvorlig.',
    );
    expect(digestCardText(digest([place('a', 'Hjemme', 3, 2), place('b', 'Skolen', 0)], { hidden_traffic: 2 }))).toBe(
      '3 hendelser rundt stedene dine, 2 alvorlige. Trafikk og planlagte kontroller er skjult.',
    );
  });

  it('names the place when there is one', () => {
    expect(digestCardText(digest([place('a', 'Skolen', 1)]))).toBe('1 hendelse ved Skolen, ingen alvorlige.');
    expect(digestCardText(digest([place('a', 'Skolen', 0)]))).toBe('Rolig ved Skolen denne uken.');
  });

  it('says a quiet week is calm', () => {
    expect(digestCardText(digest([place('a', 'Hjemme', 0), place('b', 'Skolen', 0)]))).toBe(
      'Rolig rundt stedene dine denne uken.',
    );
  });

  it('adds the district-only incidents on the week screen', () => {
    expect(weekSummaryText(WEEK)).toBe(
      '3 hendelser rundt stedene dine, 1 alvorlig. 2 til er bare oppgitt med bydel. Trafikk og planlagte kontroller er skjult.',
    );
    expect(weekSummaryText(digest([place('a', 'Skolen', 0, 0, 1)]))).toBe(
      'Rolig ved Skolen denne uken. 1 i nærheten er bare oppgitt med bydel.',
    );
  });

  it('gives each place its counts, or «Rolig»', () => {
    expect(placeLine(place('a', 'Hjemme', 3, 1))).toBe('3 hendelser · 1 alvorlig');
    expect(placeLine(place('a', 'Hjemme', 1, 0, 2))).toBe('1 hendelse · 2 bare med bydel');
    expect(placeLine(place('a', 'Hjemme', 4, 2, 1))).toBe('4 hendelser · 2 alvorlige · 1 bare med bydel');
    expect(placeLine(place('a', 'Hytta', 0))).toBe('Rolig');
    expect(placeLine(place('a', 'Skolen', 0, 0, 2))).toBe('Rolig · 2 bare med bydel');
  });

  it('reads the week number and the dates', () => {
    expect(weekNumber('2026-W49')).toBe(49);
    expect(weekNumber('2027-W01')).toBe(1);
    expect(weekDates(WEEK)).toBe('29. nov.–6. des.');
  });

  it('shows the card only with a covered place', () => {
    expect(showDigestCard(null)).toBe(false);
    expect(showDigestCard(digest([]))).toBe(false);
    expect(showDigestCard(WEEK)).toBe(true);
  });
});

async function show(params: Record<string, string> = {}) {
  mockParams.current = params;
  await render(<WeekScreen />);
  await act(async () => {});
}

beforeEach(() => {
  jest.clearAllMocks();
  mockApi.digest.mockResolvedValue(WEEK);
  mockApi.usage.mockResolvedValue(undefined);
});

describe('the week screen', () => {
  it('shows the week, its dates, the summary and a row per place', async () => {
    await show();
    expect(screen.getByRole('header', { name: 'Uke 49' })).toBeOnTheScreen();
    expect(screen.getByTestId('week-dates')).toHaveTextContent('29. nov.–6. des., fra søndag kl. 18 til søndag kl. 18');
    expect(screen.getByTestId('week-summary')).toHaveTextContent(/^3 hendelser rundt stedene dine, 1 alvorlig\. 2 til/);
    expect(screen.getByTestId('week-place-p1')).toHaveTextContent(/Hjemme3 hendelser · 1 alvorlig/);
    expect(screen.getByTestId('week-place-p2')).toHaveTextContent(/SkolenRolig · 2 bare med bydel/);
    expect(screen.getByTestId('week-place-p3')).toHaveTextContent(/HyttaRolig/);
    expect(screen.getByTestId('week-place-p1').props.accessibilityLabel).toBe('Hjemme, 3 hendelser · 1 alvorlig');
  });

  it("opens a place's 30-day list, whose back says «Uke 49» (#61)", async () => {
    await show();
    await fireEvent.press(screen.getByTestId('week-place-p2'));
    expect(mockPush).toHaveBeenCalledWith({ pathname: '/place/[id]/events', params: { id: 'p2', back: 'Uke 49' } });
  });

  it('counts a view when it opens (D6)', async () => {
    await show();
    expect(mockApi.usage.mock.calls).toEqual([['digest_view']]);
  });

  it('counts a push open as well when the push opened it (D6)', async () => {
    await show({ from: 'push' });
    expect(mockApi.usage.mock.calls).toEqual([['digest_view'], ['digest_push_open']]);
  });

  it('drops a failed ping without a word', async () => {
    mockApi.usage.mockRejectedValue(new ApiError(0, 'network', 'offline'));
    await show({ from: 'push' });
    await act(async () => {});
    expect(mockApi.usage).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('header', { name: 'Uke 49' })).toBeOnTheScreen();
    expect(screen.queryByText(/forbindelse/)).toBeNull();
  });

  it('can try again when the digest fails to load', async () => {
    mockApi.digest.mockRejectedValueOnce(new ApiError(0, 'network', 'offline'));
    await show();
    expect(screen.getByText('Fikk ikke hentet ukesammendraget.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Prøv igjen'));
    await act(async () => {});
    expect(screen.getByRole('header', { name: 'Uke 49' })).toBeOnTheScreen();
    // The retry doesn't count another view.
    expect(mockApi.usage).toHaveBeenCalledTimes(1);
  });
});
