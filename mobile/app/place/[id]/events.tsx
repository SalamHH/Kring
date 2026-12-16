/**
 * The 30-day list for one place (M2 step 9, #44; prototype docs/screens/html/06-sted-hendelser.html):
 * the place, a summary, the matched incidents of the last 7 days and of 8–30 days ago, the
 * incidents nearby given only as a district, and how many were given only as a municipality.
 * Opened from the «Se alle hendelser» slide and from «Se siste 30 dager». Each row opens Hendelse.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventListRow, PLACE_ICON } from '@/components/HomeParts';
import { InfoNote } from '@/components/InfoNote';
import { ApiError } from '@/lib/api';
import { errorText } from '@/lib/errors';
import {
  distanceText,
  type EventSummary,
  eventGroups,
  LIST_DAYS,
  longTimeText,
  municipalityText,
  placeMeta,
  type PlaceEvents,
  summaryText,
} from '@/lib/home';
import { useOpened } from '@/lib/opened';
import { openedStore } from '@/lib/openedFile';
import type { Place } from '@/lib/places';
import { session } from '@/lib/session';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

type Load =
  | { status: 'loading' }
  | { status: 'ok'; place: Place; pe: PlaceEvents }
  | { status: 'error'; message: string };

export default function PlaceEventList() {
  // `back`: the label of the screen that opened the list, when it isn't Hjem (#61).
  const { id, back: backParam } = useLocalSearchParams<{ id: string; back?: string }>();
  const backLabel = backParam || t('list.back');
  const router = useRouter();
  const isOpened = useOpened(openedStore);
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const shown = useRef(false);

  const fetchAll = useCallback(async () => {
    try {
      // There is no GET /v1/places/{id}; a device has at most 10 places.
      const [places, pe] = await Promise.all([
        session.call((api) => api.listPlaces()),
        session.call((api) => api.placeEvents(id, LIST_DAYS)),
      ]);
      const place = places.find((p) => p.id === id);
      if (!place) throw new ApiError(404, 'not_found', 'No such place');
      setLoad({ status: 'ok', place, pe });
      shown.current = true;
    } catch (e) {
      // A failed reload keeps what is shown.
      if (!shown.current) setLoad({ status: 'error', message: errorText(e) });
    }
  }, [id]);

  // Again when the list is shown again, such as after «Endre» or Hendelse.
  useFocusEffect(
    useCallback(() => {
      void fetchAll();
    }, [fetchAll]),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const openEvent = (e: EventSummary) =>
    router.push({
      pathname: '/event/[id]',
      // Hendelse's back returns to this list, so it says the place's name (#61).
      params: load.status === 'ok' ? { id: e.id, place: id, back: load.place.label } : { id: e.id, place: id },
    });

  const now = new Date();

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <View style={styles.topbar}>
        <Pressable
          onPress={back}
          accessibilityRole="button"
          accessibilityLabel={backLabel}
          style={({ pressed }) => [styles.back, pressed && styles.pressed]}
          testID="list-back"
        >
          <Ionicons name="chevron-back" size={20} color={color.accentStrong} />
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{backLabel}</Text>
        </Pressable>
        {load.status === 'ok' ? (
          <Pressable
            onPress={() => router.push({ pathname: '/place/[id]', params: { id } })}
            accessibilityRole="button"
            accessibilityLabel={t('list.editLabel', { label: load.place.label })}
            style={({ pressed }) => [styles.edit, pressed && styles.pressed]}
            testID="list-edit"
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.editText}>{t('list.edit')}</Text>
          </Pressable>
        ) : null}
      </View>

      {load.status === 'loading' ? <ActivityIndicator color={color.muted} style={styles.loading} /> : null}
      {load.status === 'error' ? (
        <View style={styles.center}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.centerText}>{t('list.loadFailed')}</Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.centerText}>{load.message}</Text>
          <Pressable
            onPress={() => {
              setLoad({ status: 'loading' });
              void fetchAll();
            }}
            accessibilityRole="button"
            style={styles.retry}
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('list.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {load.status === 'ok' ? (
        <List place={load.place} pe={load.pe} now={now} isOpened={isOpened} onOpen={openEvent} />
      ) : null}
    </SafeAreaView>
  );
}

function List({
  place,
  pe,
  now,
  isOpened,
  onOpen,
}: {
  place: Place;
  pe: PlaceEvents;
  now: Date;
  isOpened: (id: string) => boolean;
  onOpen: (e: EventSummary) => void;
}) {
  const { recent, older, nearby } = eventGroups(pe, now);
  const municipality = municipalityText(pe.municipality_only);
  const row = (e: EventSummary, withNew: boolean) => (
    <EventListRow
      key={e.id}
      event={e}
      meta={
        e.relation === 'match'
          ? `${distanceText(e.distance_m)} · ${longTimeText(e.first_message_at, now)}`
          : longTimeText(e.first_message_at, now)
      }
      isNew={withNew && !isOpened(e.id)}
      onPress={() => onOpen(e)}
    />
  );

  return (
    <ScrollView contentContainerStyle={styles.content} testID="list-scroll">
      <View style={styles.head}>
        <View style={styles.tile}>
          <Ionicons name={PLACE_ICON[place.template]} size={22} color={color.accent} />
        </View>
        <View style={styles.headText}>
          <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header">
            {place.label}
          </Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.meta}>{placeMeta(place)}</Text>
        </View>
      </View>

      <View style={styles.summary} accessible testID="list-summary">
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.over}>{t('list.over')}</Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.summaryText}>
          {summaryText(place, [...recent, ...older])}
        </Text>
      </View>

      {recent.length > 0 ? (
        <View style={styles.group} testID="group-recent">
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.groupTitle} accessibilityRole="header">
            {t('list.recent')}
          </Text>
          {recent.map((e) => row(e, true))}
        </View>
      ) : null}

      {older.length > 0 ? (
        <View style={styles.group} testID="group-older">
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.groupTitle} accessibilityRole="header">
            {t('list.older')}
          </Text>
          {older.map((e) => row(e, false))}
        </View>
      ) : null}

      {nearby.length > 0 ? (
        <View style={styles.group} testID="group-nearby">
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.groupTitle} accessibilityRole="header">
            {t('list.nearby')}
          </Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.explain}>{t('list.nearbyExplain')}</Text>
          {nearby.map((e) => row(e, false))}
        </View>
      ) : null}

      {municipality ? <InfoNote text={municipality} testID="list-municipality" /> : null}

      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.source}>{t('source')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  pressed: { opacity: 0.7 },
  topbar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.screen,
    minHeight: 44,
  },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, marginLeft: -4 },
  backText: { fontFamily: font.body[500], fontSize: 16, color: color.accentStrong },
  edit: {
    minHeight: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.chip,
    backgroundColor: color.surface,
  },
  editText: { fontFamily: font.body[600], fontSize: 15, color: color.accentStrong },
  loading: { marginVertical: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: spacing.screen },
  centerText: { fontFamily: font.body[400], fontSize: 15, color: color.ink2, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  content: { paddingHorizontal: spacing.screen, paddingTop: 12, paddingBottom: 28, gap: spacing.stackGap },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  tile: {
    width: 44,
    height: 44,
    borderRadius: radius.inner,
    backgroundColor: color.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headText: { flex: 1, gap: 2 },
  title: { fontFamily: font.display[700], fontSize: 30, letterSpacing: -0.6, color: color.ink },
  meta: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  summary: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.card,
    padding: spacing.cardPadding,
    gap: 4,
  },
  over: {
    fontFamily: font.body[600],
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.accentStrong,
  },
  summaryText: { fontFamily: font.body[400], fontSize: 15, lineHeight: 22, color: color.ink },
  group: { gap: 8 },
  groupTitle: { fontFamily: font.body[600], fontSize: 13, letterSpacing: 0.2, color: color.muted, marginTop: 4 },
  explain: { fontFamily: font.body[400], fontSize: 13, lineHeight: 19, color: color.ink2 },
  source: { fontFamily: font.body[400], fontSize: 12, lineHeight: 18, color: color.muted, marginTop: 4 },
});
