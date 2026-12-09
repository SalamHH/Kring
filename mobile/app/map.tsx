/**
 * The full-screen map (M2 step 12, D16), opened by tapping the small map on Nytt sted or Hendelse.
 * It can be dragged and zoomed (not rotated or tilted); «Tilbake til stedet» moves it back to the
 * place and the incident, and the credit stays on the map. The scene comes in the route's params
 * (`lib/mapLink.ts`), so the screen needs no API call.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { PlaceMap } from '@/components/PlaceMap';
import { parseMapParams } from '@/lib/mapLink';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius } from '@/theme/tokens';

/** Text on the map grows a little with the text size, but not over the circles (§7.5). */
const ON_MAP_SCALE = 1.5;

export default function FullMap() {
  const router = useRouter();
  const params = useLocalSearchParams();
  const insets = useSafeAreaInsets();
  const [recenterKey, setRecenterKey] = useState(0);

  // The params object is new on each render; the scene only changes with its values.
  const { lat, lon, r, ilat, ilon, iu, dashed, label } = params;
  const scene = useMemo(
    () => parseMapParams({ lat, lon, r, ilat, ilon, iu, dashed, label }),
    [lat, lon, r, ilat, ilon, iu, dashed, label],
  );

  const close = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), [router]);

  const padding = useMemo(
    () => ({ top: insets.top + 72, right: 32, bottom: insets.bottom + 104, left: 32 }),
    [insets.top, insets.bottom],
  );

  const recenterText = scene.place ? t('map.recenterPlace') : t('map.recenterIncident');
  const hasScene = !!(scene.place || scene.incident);

  return (
    <View style={styles.screen}>
      {hasScene ? (
        <PlaceMap
          place={scene.place}
          incident={scene.incident}
          dashed={scene.dashed}
          interactive
          fill
          padding={padding}
          recenterKey={recenterKey}
          attributionBottom={insets.bottom + 8}
          accessibilityLabel={t('map.fullLabel')}
          testID="full-map"
        />
      ) : null}

      <View style={[styles.top, { top: insets.top + 8 }]} pointerEvents="box-none">
        <Pressable
          onPress={close}
          accessibilityRole="button"
          accessibilityLabel={t('map.close')}
          hitSlop={8}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}
          testID="map-close"
        >
          <Ionicons name="close" size={22} color={color.ink} />
        </Pressable>
        {scene.label ? (
          <View style={styles.title}>
            <Text maxFontSizeMultiplier={ON_MAP_SCALE} numberOfLines={1} style={styles.titleText} testID="map-title">
              {scene.label}
            </Text>
          </View>
        ) : null}
      </View>

      {hasScene ? (
        <View style={[styles.bottom, { bottom: insets.bottom + 44 }]} pointerEvents="box-none">
          <Pressable
            onPress={() => setRecenterKey((k) => k + 1)}
            accessibilityRole="button"
            accessibilityLabel={recenterText}
            style={({ pressed }) => [styles.recenter, pressed && styles.pressed]}
            testID="map-recenter"
          >
            <Ionicons name="locate" size={18} color={color.accentStrong} />
            <Text maxFontSizeMultiplier={Math.min(MAX_SCALE.body, ON_MAP_SCALE)} style={styles.recenterText}>
              {recenterText}
            </Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const shadow = {
  shadowColor: '#000',
  shadowOpacity: 0.12,
  shadowRadius: 6,
  shadowOffset: { width: 0, height: 2 },
} as const;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.calmTint },
  pressed: { opacity: 0.7 },
  top: {
    position: 'absolute',
    left: 12,
    right: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  round: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.border,
    ...shadow,
  },
  title: {
    flexShrink: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.chip,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderWidth: 1,
    borderColor: color.border,
  },
  titleText: { fontFamily: font.body[600], fontSize: 15, color: color.ink },
  bottom: {
    position: 'absolute',
    left: 12,
    right: 12,
    alignItems: 'center',
  },
  recenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radius.chip,
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.border,
    ...shadow,
  },
  recenterText: { fontFamily: font.body[600], fontSize: 15, color: color.accentStrong },
});
