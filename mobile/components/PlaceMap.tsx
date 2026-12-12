/**
 * The shared map (§7.3): a place circle, solid in Nytt sted and dashed in Hendelse, and
 * optionally an incident point with its uncertainty ring. The tiles and the credit come from
 * `lib/tiles.ts`.
 */
import { Camera, type CameraRef, GeoJSONSource, Layer, Map } from '@maplibre/maplibre-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';

import { boundsOfCircles, circlePolygon, type LatLon } from '@/lib/geo';
import { t } from '@/lib/strings';
import { map } from '@/lib/tiles';
import { color, font, radius } from '@/theme/tokens';

export interface PlaceMapProps {
  /** The place circle. Left out when there is no place, such as an incident opened on its own. */
  place?: { center: LatLon; radiusM: number };
  /** Dashed outline, as on Hendelse. Solid by default. */
  dashed?: boolean;
  incident?: { point: LatLon; uncertaintyM: number };
  /**
   * The radius the camera fits, if not the drawn one. Nytt sted passes the radius at the last
   * slider release, so the circle grows and shrinks over a still map while dragging.
   */
  fitRadiusM?: number;
  /** Milliseconds the camera takes to a new place or radius. 0 (the default) jumps. */
  animationMs?: number;
  height?: number;
  /** Pan and zoom. Off by default: the map shows the area, it is not for browsing. */
  interactive?: boolean;
  /** What the map shows, for screen readers, such as «Kart: Hjemme, 1 km». */
  accessibilityLabel?: string;
  testID?: string;
  /**
   * Opens the full-screen map (M2 step 12, D16). The whole small map becomes one button; the
   * credit stays its own link.
   */
  onOpen?: () => void;
  /** Fills its parent with no frame, for the full-screen map. */
  fill?: boolean;
  /** Changing this number moves the camera back to the place (and the incident). */
  recenterKey?: number;
  /** Room kept free around the circles, and under the credit, for controls drawn over the map. */
  padding?: { top: number; right: number; bottom: number; left: number };
  attributionBottom?: number;
}

const PADDING = { top: 24, right: 24, bottom: 24, left: 24 };
const RECENTER_MS = 400;

function feature(geometry: GeoJSON.Geometry): GeoJSON.Feature {
  return { type: 'Feature', properties: {}, geometry };
}

export function PlaceMap({
  place,
  dashed = false,
  incident,
  fitRadiusM,
  animationMs = 0,
  height = 220,
  interactive = false,
  accessibilityLabel,
  testID,
  onOpen,
  fill = false,
  recenterKey = 0,
  padding = PADDING,
  attributionBottom = 8,
}: PlaceMapProps) {
  const center = place?.center;
  const radiusM = place?.radiusM;
  const circle = useMemo(
    () => (center && radiusM ? feature(circlePolygon(center, radiusM)) : null),
    [center, radiusM],
  );
  const centerPoint = useMemo(
    () => (center ? feature({ type: 'Point', coordinates: [center.lon, center.lat] }) : null),
    [center],
  );
  const ring = useMemo(
    () => (incident ? feature(circlePolygon(incident.point, incident.uncertaintyM)) : null),
    [incident],
  );
  const incidentPoint = useMemo(
    () => (incident ? feature({ type: 'Point', coordinates: [incident.point.lon, incident.point.lat] }) : null),
    [incident],
  );
  const fitRadius = fitRadiusM ?? radiusM;
  const bounds = useMemo(
    () =>
      boundsOfCircles([
        ...(center && fitRadius ? [{ center, radiusM: fitRadius }] : []),
        ...(incident ? [{ center: incident.point, radiusM: incident.uncertaintyM }] : []),
      ]),
    [center, fitRadius, incident],
  );
  // The first frame starts at the first bounds, so an animated camera doesn't fly in from afar.
  const [initialBounds] = useState(bounds);
  const camera = useRef<CameraRef>(null);
  const latest = useRef({ bounds, padding });
  useEffect(() => {
    latest.current = { bounds, padding };
  });
  useEffect(() => {
    if (recenterKey === 0) return;
    const { bounds: b, padding: p } = latest.current;
    camera.current?.fitBounds(b, { padding: p, duration: RECENTER_MS });
  }, [recenterKey]);

  return (
    <View style={fill ? styles.fill : [styles.frame, { height }]} testID={testID}>
      <View
        style={StyleSheet.absoluteFill}
        accessible={!onOpen}
        accessibilityRole="image"
        accessibilityLabel={accessibilityLabel}
        accessibilityElementsHidden={!!onOpen}
        importantForAccessibility={onOpen ? 'no-hide-descendants' : 'auto'}
      >
        <Map
          style={StyleSheet.absoluteFill}
          mapStyle={map.style}
          attribution={false}
          logo={false}
          compass={false}
          scaleBar={false}
          dragPan={interactive}
          touchZoom={interactive}
          doubleTapZoom={interactive}
          doubleTapHoldZoom={interactive}
          touchRotate={false}
          touchPitch={false}
        >
          <Camera
            ref={camera}
            initialViewState={{ bounds: initialBounds, padding }}
            bounds={bounds}
            padding={padding}
            duration={animationMs}
            easing={animationMs ? 'ease' : undefined}
            maxZoom={map.maxZoom}
          />

          {circle && centerPoint ? (
            <>
              <GeoJSONSource id="place-area" data={circle}>
                <Layer id="place-fill" type="fill" paint={{ 'fill-color': color.accent, 'fill-opacity': 0.12 }} />
                <Layer
                  id="place-line"
                  type="line"
                  paint={{
                    'line-color': color.accent,
                    'line-width': 2,
                    ...(dashed ? { 'line-dasharray': [2, 2] } : {}),
                  }}
                />
              </GeoJSONSource>
              <GeoJSONSource id="place-center" data={centerPoint}>
                <Layer
                  id="place-dot"
                  type="circle"
                  paint={{
                    'circle-radius': 6,
                    'circle-color': color.accent,
                    'circle-stroke-color': color.surface,
                    'circle-stroke-width': 2,
                  }}
                />
              </GeoJSONSource>
            </>
          ) : null}

          {ring && incidentPoint ? (
            <>
              <GeoJSONSource id="incident-ring" data={ring}>
                <Layer id="incident-fill" type="fill" paint={{ 'fill-color': color.severe, 'fill-opacity': 0.18 }} />
                <Layer id="incident-line" type="line" paint={{ 'line-color': color.severe, 'line-width': 1.5 }} />
              </GeoJSONSource>
              <GeoJSONSource id="incident-point" data={incidentPoint}>
                <Layer
                  id="incident-dot"
                  type="circle"
                  paint={{
                    'circle-radius': 6,
                    'circle-color': color.severe,
                    'circle-stroke-color': color.surface,
                    'circle-stroke-width': 2,
                  }}
                />
              </GeoJSONSource>
            </>
          ) : null}
        </Map>
      </View>

      {onOpen ? (
        // The map doesn't take touches here (it isn't interactive), so one tap anywhere opens it.
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={onOpen}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          accessibilityHint={t('map.openHint')}
          testID={testID ? `${testID}-open` : undefined}
        />
      ) : null}

      <Pressable
        style={[styles.attribution, { bottom: attributionBottom }]}
        hitSlop={12}
        accessibilityRole="link"
        accessibilityLabel={t(map.attributionLabel)}
        onPress={() => Linking.openURL(map.attributionUrl)}
      >
        {/* A label on the map: it may grow a little, but never over the circles (§7.5). */}
        <Text maxFontSizeMultiplier={1.3} style={styles.attributionText}>
          {t(map.attribution)}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    backgroundColor: color.calmTint,
  },
  frame: {
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border,
    overflow: 'hidden',
    backgroundColor: color.calmTint,
  },
  attribution: {
    position: 'absolute',
    right: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radius.badge,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  attributionText: {
    fontFamily: font.body[500],
    fontSize: 11,
    color: color.ink2,
  },
});
