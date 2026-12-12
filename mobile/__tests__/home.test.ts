/** lib/home.ts (Hjem's texts and status row) and lib/opened.ts («N ny» on the device). */
import {
  distanceText,
  districtNotices,
  eventGroups,
  type EventSummary,
  impreciseText,
  longTimeText,
  municipalityText,
  summaryText,
  newCount,
  type Notice,
  placeMeta,
  placeStatus,
  type PlaceEvents,
  radiusShort,
  timeText,
  updatedText,
} from '@/lib/home';
import { OpenedStore, type TextFile } from '@/lib/opened';
import { ALL_DAY, APP_CATEGORIES, TEMPLATES } from '@/lib/places';

const NOW = new Date(2026, 10, 15, 14, 0); // 15 Nov 2026 14:00, local time
const hoursAgo = (h: number) => new Date(NOW.getTime() - h * 3600_000).toISOString();

function ev(id: string, h: number, over: Partial<EventSummary> = {}): EventSummary {
  return {
    id,
    title: `Brann · ${id}`,
    category: 'Brann',
    police_category: 'Brann',
    severity: 'severe',
    first_message_at: hoursAgo(h),
    last_message_at: hoursAgo(h),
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
  };
}

function pe(events: EventSummary[], municipality_only = 0, district_notices: Notice[] = []): PlaceEvents {
  return { place_id: 'p', days: 7, events, municipality_only, district_notices };
}

describe('status row', () => {
  it('shows the matched incidents of the last 7 days, newest first (the swipe row)', () => {
    const s = placeStatus(
      { radius_m: 1000 },
      pe([ev('a', 30), ev('b', 2), ev('n', 1, { relation: 'imprecise_nearby' }), ev('old', 7 * 24 + 1)]),
      NOW,
    );
    expect(s.kind).toBe('incidents');
    expect(s.kind === 'incidents' && s.events.map((e) => e.id)).toEqual(['b', 'a']);
  });

  it('is calm without matches, also with imprecise events, at 1 km and more', () => {
    expect(placeStatus({ radius_m: 1000 }, pe([]), NOW)).toEqual({ kind: 'calm' });
    expect(placeStatus({ radius_m: 1000 }, pe([ev('n', 3, { relation: 'imprecise_nearby' })], 4), NOW)).toEqual({
      kind: 'calm',
    });
  });

  it('ignores matches older than 7 days', () => {
    expect(placeStatus({ radius_m: 1000 }, pe([ev('old', 7 * 24 + 1)]), NOW)).toEqual({ kind: 'calm' });
  });

  it('under 1 km, counts district- and municipality-only incidents in the note (D1)', () => {
    const s = placeStatus({ radius_m: 500 }, pe([ev('n', 3, { relation: 'imprecise_nearby' })], 2), NOW);
    expect(s).toEqual({ kind: 'imprecise', count: 3 });
    expect(impreciseText(3)).toBe(
      'Ingen gatepresise hendelser denne uken. 3 hendelser er bare oppgitt med bydel eller kommune og vises ikke i et så lite område.',
    );
    expect(impreciseText(1)).toContain('1 hendelse er');
    expect(placeStatus({ radius_m: 500 }, pe([]), NOW)).toEqual({ kind: 'calm' });
  });
});

describe('«N ny»', () => {
  it('counts matched incidents of the last 7 days not opened on this device', () => {
    const data = pe([
      ev('a', 1),
      ev('b', 5),
      ev('c', 200), // older than 7 days
      ev('d', 2, { relation: 'imprecise_nearby' }),
    ]);
    expect(newCount(data, () => false, NOW)).toBe(2);
    expect(newCount(data, (id) => id === 'a', NOW)).toBe(1);
    expect(newCount(pe([]), () => false, NOW)).toBe(0);
  });
});

describe('card texts', () => {
  it('writes the radius short', () => {
    expect([300, 500, 1000, 1500, 2000].map(radiusShort)).toEqual(['300 m', '500 m', '1 km', '1,5 km', '2 km']);
  });

  it('writes the meta line as in §7.2', () => {
    expect(placeMeta({ place_name: 'Kampen', radius_m: 1000, time_window: ALL_DAY })).toBe('Kampen · 1 km · hele døgnet');
    expect(placeMeta({ place_name: 'Tøyen skole', radius_m: 1000, time_window: TEMPLATES.skole.window })).toBe(
      'Tøyen skole · 1 km · hverdager 08–16',
    );
    expect(placeMeta({ place_name: null, radius_m: 500, time_window: ALL_DAY })).toBe('500 m · hele døgnet');
  });

  it('rounds distances as the push title does', () => {
    expect(distanceText(12)).toBe('ca. 50 m unna');
    expect(distanceText(149)).toBe('ca. 150 m unna');
    expect(distanceText(974)).toBe('ca. 950 m unna');
    expect(distanceText(1249)).toBe('ca. 1,2 km unna');
    expect(distanceText(2000)).toBe('ca. 2,0 km unna');
  });

  it('writes times as today, yesterday or a date', () => {
    expect(timeText(new Date(2026, 10, 15, 8, 23).toISOString(), NOW)).toBe('08:23');
    expect(timeText(new Date(2026, 10, 14, 22, 5).toISOString(), NOW)).toBe('i går 22:05');
    expect(timeText(new Date(2026, 10, 9, 12, 0).toISOString(), NOW)).toBe('9. nov.');
  });

  it('says how old the last poll is', () => {
    const h = (age_s: number | null) => ({ status: 'ok' as const, last_success_at: null, age_s });
    expect(updatedText(null)).toBeNull();
    expect(updatedText(h(null))).toBeNull();
    expect(updatedText(h(30))).toBe('Oppdatert nå nettopp');
    expect(updatedText(h(70))).toBe('Oppdatert for 1 minutt siden');
    expect(updatedText(h(125))).toBe('Oppdatert for 2 minutter siden');
    expect(updatedText(h(3700))).toBe('Oppdatert for 1 time siden');
    expect(updatedText(h(3 * 3600 + 5))).toBe('Oppdatert for 3 timer siden');
  });
});

describe('district notices (D2)', () => {
  const notice = (id: string, h: number): Notice => ({
    id,
    title: `Savnet · Oslo politidistrikt`,
    category: 'Savnet',
    police_category: 'Savnet',
    district: 'Oslo politidistrikt',
    first_message_at: hoursAgo(h),
    last_message_at: hoursAgo(h),
    is_active: true,
  });

  it('lists each notice once, newest first, across places', () => {
    const all = [pe([], 0, [notice('x', 5), notice('y', 1)]), pe([], 0, [notice('y', 1)])];
    expect(districtNotices(all).map((n) => n.id)).toEqual(['y', 'x']);
    expect(districtNotices([pe([])])).toEqual([]);
  });
});

describe('OpenedStore', () => {
  class Memory implements TextFile {
    text: string | null = null;
    writes = 0;
    read() {
      return this.text;
    }
    write(t: string) {
      this.text = t;
      this.writes++;
    }
    remove() {
      this.text = null;
    }
  }

  it('remembers opened incidents across launches', () => {
    const file = new Memory();
    const a = new OpenedStore(file, () => NOW.getTime());
    expect(a.isOpened('e1')).toBe(false);
    a.markOpened('e1');
    a.markOpened('e1');
    expect(file.writes).toBe(1);
    expect(new OpenedStore(file, () => NOW.getTime()).isOpened('e1')).toBe(true);
  });

  it('forgets entries older than 30 days, and survives a broken file', () => {
    const file = new Memory();
    file.text = JSON.stringify({ old: NOW.getTime() - 31 * 24 * 3600_000, recent: NOW.getTime() - 1000 });
    const s = new OpenedStore(file, () => NOW.getTime());
    expect(s.isOpened('old')).toBe(false);
    expect(s.isOpened('recent')).toBe(true);

    file.text = '{not json';
    const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(new OpenedStore(file).isOpened('recent')).toBe(false);
    warn.mockRestore();
  });

  it('tells subscribers when something is opened', () => {
    const s = new OpenedStore(new Memory());
    const listener = jest.fn();
    const unsubscribe = s.subscribe(listener);
    s.markOpened('e1');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(s.getVersion()).toBe(1);
    unsubscribe();
    s.markOpened('e2');
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe('the 30-day list', () => {
  it('groups matches into the last 7 days and 8–30 days ago, and the district-only ones apart, newest first', () => {
    const g = eventGroups(
      pe([
        ev('old', 20 * 24),
        ev('new', 2),
        ev('mid', 6 * 24),
        ev('older', 8 * 24),
        ev('by2', 3, { relation: 'imprecise_nearby', precision_tier: 'bydel' }),
        ev('by1', 30, { relation: 'imprecise_nearby', precision_tier: 'bydel' }),
      ]),
      NOW,
    );
    expect(g.recent.map((e) => e.id)).toEqual(['new', 'mid']);
    expect(g.older.map((e) => e.id)).toEqual(['older', 'old']);
    expect(g.nearby.map((e) => e.id)).toEqual(['by2', 'by1']);
  });

  it('gives the time with the day: «i dag», «i går», then the date', () => {
    expect(longTimeText(new Date(2026, 10, 15, 8, 23).toISOString(), NOW)).toBe('i dag 08:23');
    expect(longTimeText(new Date(2026, 10, 14, 22, 10).toISOString(), NOW)).toBe('i går 22:10');
    expect(longTimeText(new Date(2026, 9, 24, 23, 50).toISOString(), NOW)).toBe('24. okt. 23:50');
  });

  it('sums up the matches and says which incidents are left out', () => {
    const annet = { radius_m: 1000, categories: [...TEMPLATES.annet.categories] };
    const three = [ev('a', 1), ev('b', 2, { severity: 'normal' }), ev('c', 3)];
    expect(summaryText(annet, three)).toBe(
      '3 hendelser innenfor 1 km, 2 alvorlige. Trafikk og planlagte kontroller er skjult.',
    );
    expect(summaryText(annet, [ev('a', 1), ev('b', 2, { severity: 'normal' })])).toBe(
      '2 hendelser innenfor 1 km, 1 alvorlig. Trafikk og planlagte kontroller er skjult.',
    );
    expect(summaryText({ radius_m: 500, categories: [...TEMPLATES.jobb.categories] }, [ev('a', 1, { severity: 'normal' })])).toBe(
      '1 hendelse innenfor 500 m, ingen alvorlige. Viser bare kategoriene du følger: Vold, Brann.',
    );
    expect(summaryText({ radius_m: 1500, categories: [...APP_CATEGORIES] }, [])).toBe(
      'Ingen hendelser innenfor 1,5 km. Planlagte trafikkontroller vises ikke.',
    );
  });

  it('counts the municipality-only incidents in the note', () => {
    expect(municipalityText(0)).toBeNull();
    expect(municipalityText(1)).toBe('1 hendelse er bare oppgitt med kommune og vises ikke her.');
    expect(municipalityText(4)).toBe('4 hendelser er bare oppgitt med kommune og vises ikke her.');
  });
});
