/**
 * The map (M2 step 12, #55, D16): the style and providers in lib/tiles.ts, the full-screen map's
 * params (lib/mapLink.ts), the small map opening it (components/PlaceMap.tsx), and the full-screen
 * screen (app/map.tsx). MapLibre is a stand-in: the native map can't run in jest.
 */
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { Linking } from 'react-native';

import FullMap from '@/app/map';
import { PlaceMap } from '@/components/PlaceMap';
import { mapLink, parseMapParams } from '@/lib/mapLink';
import { strings } from '@/lib/strings';
import {
  KARTVERKET_URL,
  MAP,
  type MapId,
  OSM_COPYRIGHT_URL,
  kartverketTileUrl,
  kringStyle,
  map,
  mapColor,
  providers,
} from '@/lib/tiles';
import { color } from '@/theme/tokens';

const mockFitBounds = jest.fn();
jest.mock('@maplibre/maplibre-react-native', () => {
  const React = jest.requireActual('react');
  const { View } = jest.requireActual('react-native');
  const Pass = ({ children }: { children?: React.ReactNode }) => React.createElement(View, null, children);
  return {
    Map: Pass,
    GeoJSONSource: Pass,
    Layer: () => null,
    Camera: React.forwardRef(function Camera(_props: unknown, ref: React.Ref<unknown>) {
      React.useImperativeHandle(ref, () => ({ fitBounds: mockFitBounds }));
      return null;
    }),
  };
});
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 47, bottom: 34, left: 0, right: 0 }),
}));
const mockRouter = { push: jest.fn(), back: jest.fn(), replace: jest.fn(), canGoBack: jest.fn(() => true) };
const mockParams = { current: {} as Record<string, string> };
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams.current,
}));

const TOYEN = { lat: 59.91483, lon: 10.77318 };
const RING = { point: { lat: 59.91801, lon: 10.77953 }, uncertaintyM: 200 };

beforeEach(() => {
  jest.clearAllMocks();
});

describe('the providers (lib/tiles.ts)', () => {
  it('draws OpenFreeMap (D16), and each option has its credit, link and zoom', () => {
    expect(MAP).toBe('openfreemap');
    expect(map).toBe(providers[MAP]);
    for (const id of Object.keys(providers) as MapId[]) {
      const p = providers[id];
      expect(p.id).toBe(id);
      expect(strings[p.attribution]).toBeTruthy();
      expect(strings[p.attributionLabel]).toBeTruthy();
      expect(p.attributionUrl).toMatch(/^https:\/\//);
      expect(p.maxZoom).toBeLessThanOrEqual(18);
    }
  });

  it('keeps Kartverket in {y}/{x} order, grey and colour', () => {
    expect(kartverketTileUrl('topograatone')).toBe(
      'https://cache.kartverket.no/v1/wmts/1.0.0/topograatone/default/webmercator/{z}/{y}/{x}.png',
    );
    expect(kartverketTileUrl('topo')).toContain('/topo/default/webmercator/{z}/{y}/{x}.png');
    expect(providers['kartverket-topo'].attributionUrl).toBe(KARTVERKET_URL);
    expect(strings['map.attribution']).toBe('© Kartverket');
  });

  it('credits OpenMapTiles and OpenStreetMap on the OpenFreeMap option', () => {
    const p = providers.openfreemap;
    expect(strings[p.attribution]).toBe('© OpenMapTiles © OpenStreetMap');
    expect(p.attributionUrl).toBe(OSM_COPYRIGHT_URL);
  });

  it('builds the Kring style from OpenFreeMap only, with OpenMapTiles layers', () => {
    const style = kringStyle as unknown as {
      glyphs: string;
      sources: Record<string, { type: string; url: string }>;
      layers: { id: string; source?: string; 'source-layer'?: string }[];
    };
    expect(style.sources).toEqual({
      openmaptiles: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
    });
    expect(style.glyphs).toMatch(/^https:\/\/tiles\.openfreemap\.org\/fonts\//);
    const known = ['landcover', 'landuse', 'park', 'water', 'waterway', 'building', 'transportation',
      'transportation_name', 'water_name', 'place'];
    const ids = new Set<string>();
    for (const layer of style.layers) {
      expect(ids.has(layer.id)).toBe(false);
      ids.add(layer.id);
      if (layer.id === 'background') continue;
      expect(layer.source).toBe('openmaptiles');
      expect(known).toContain(layer['source-layer']);
    }
  });

  it('keeps the map colours away from the place and incident colours', () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const distance = (a: string, b: string) => {
      const [x, y] = [rgb(a), rgb(b)];
      return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
    };
    // The areas and lines; label text is dark and small, and never drawn over the circles' fill.
    for (const [name, value] of Object.entries(mapColor)) {
      if (!value.startsWith('#') || /label/i.test(name)) continue;
      expect(distance(value, color.accent)).toBeGreaterThan(120);
      expect(distance(value, color.severe)).toBeGreaterThan(120);
    }
  });
});

describe('the full-screen map params (lib/mapLink.ts)', () => {
  it('carries the place, the incident, the dashes and the label there and back', () => {
    const scene = { place: { center: TOYEN, radiusM: 1000 }, incident: RING, dashed: true, label: 'Hjemme' };
    const link = mapLink(scene);
    expect(link.pathname).toBe('/map');
    expect(parseMapParams(link.params)).toEqual(scene);
  });

  it('carries an incident without a place', () => {
    expect(parseMapParams(mapLink({ incident: RING }).params)).toEqual({ incident: RING });
  });

  it('leaves out what is missing or out of range', () => {
    expect(parseMapParams({ lat: '59.9', lon: 'x', r: '1000' })).toEqual({});
    expect(parseMapParams({ lat: '95', lon: '10', r: '1000' })).toEqual({});
    expect(parseMapParams({ lat: '59.9', lon: '10.7', r: '0' })).toEqual({});
    expect(parseMapParams({ ilat: '59.9', ilon: '10.7', iu: '' })).toEqual({});
    expect(parseMapParams({ dashed: 'yes', label: '   ' })).toEqual({});
    expect(parseMapParams({ label: 'x'.repeat(100) }).label).toHaveLength(60);
  });
});

describe('the small map (PlaceMap)', () => {
  it('is one picture when it can not open', async () => {
    await render(<PlaceMap place={{ center: TOYEN, radiusM: 1000 }} accessibilityLabel="Kart: Hjemme" testID="m" />);
    expect(screen.queryByTestId('m-open')).toBeNull();
    expect(screen.getByLabelText('Kart: Hjemme')).toBeTruthy();
  });

  it('opens the full-screen map when tapped anywhere, as a button with a hint', async () => {
    const onOpen = jest.fn();
    await render(
      <PlaceMap place={{ center: TOYEN, radiusM: 1000 }} accessibilityLabel="Kart: Hjemme" testID="m" onOpen={onOpen} />,
    );
    const button = screen.getByTestId('m-open');
    expect(button.props.accessibilityRole).toBe('button');
    expect(button.props.accessibilityLabel).toBe('Kart: Hjemme');
    expect(button.props.accessibilityHint).toBe(strings['map.openHint']);
    await fireEvent.press(button);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it('keeps the credit its own link, to the provider', async () => {
    const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(undefined);
    await render(<PlaceMap place={{ center: TOYEN, radiusM: 1000 }} onOpen={jest.fn()} />);
    await fireEvent.press(screen.getByLabelText(strings[map.attributionLabel]));
    expect(open).toHaveBeenCalledWith(map.attributionUrl);
    expect(screen.getByText(strings[map.attribution])).toBeTruthy();
  });
});

describe('the full-screen map (app/map.tsx)', () => {
  const show = async (params: Record<string, string>) => {
    mockParams.current = params;
    await render(<FullMap />);
  };

  it('shows the place, its name, the credit and «Tilbake til stedet»', async () => {
    await show(mapLink({ place: { center: TOYEN, radiusM: 1000 }, incident: RING, dashed: true, label: 'Hjemme' }).params);
    expect(screen.getByTestId('full-map')).toBeTruthy();
    expect(screen.getByTestId('map-title')).toHaveTextContent('Hjemme');
    expect(screen.getByRole('button', { name: 'Tilbake til stedet' })).toBeTruthy();
    expect(screen.getByText(strings[map.attribution])).toBeTruthy();
    expect(screen.getByLabelText('Kart som kan flyttes og zoomes')).toBeTruthy();
  });

  it('re-centres on the place and the incident, above the controls', async () => {
    await show(mapLink({ place: { center: TOYEN, radiusM: 1000 }, incident: RING }).params);
    expect(mockFitBounds).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('map-recenter'));
    expect(mockFitBounds).toHaveBeenCalledTimes(1);
    const [bounds, options] = mockFitBounds.mock.calls[0];
    const [w, s, e, n] = bounds;
    expect(w).toBeLessThan(TOYEN.lon);
    expect(e).toBeGreaterThan(RING.point.lon);
    expect(s).toBeLessThan(TOYEN.lat);
    expect(n).toBeGreaterThan(RING.point.lat);
    // Room for the close button at the top and the button and credit at the bottom.
    expect(options.padding.top).toBeGreaterThanOrEqual(47 + 44);
    expect(options.padding.bottom).toBeGreaterThanOrEqual(34 + 44);
    expect(options.duration).toBeGreaterThan(0);
    await fireEvent.press(screen.getByTestId('map-recenter'));
    expect(mockFitBounds).toHaveBeenCalledTimes(2);
  });

  it('says «Tilbake til hendelsen» for an incident without a place', async () => {
    await show(mapLink({ incident: RING }).params);
    expect(screen.getByRole('button', { name: 'Tilbake til hendelsen' })).toBeTruthy();
    expect(screen.queryByTestId('map-title')).toBeNull();
  });

  it('closes back to where it came from', async () => {
    await show(mapLink({ place: { center: TOYEN, radiusM: 1000 } }).params);
    await fireEvent.press(screen.getByRole('button', { name: 'Lukk kartet' }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
  });

  it('shows no map and can still close when the params are broken', async () => {
    await show({ lat: 'x' });
    expect(screen.queryByTestId('full-map')).toBeNull();
    expect(screen.queryByTestId('map-recenter')).toBeNull();
    mockRouter.canGoBack.mockReturnValueOnce(false);
    await act(async () => {
      fireEvent.press(screen.getByTestId('map-close'));
    });
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });
});
