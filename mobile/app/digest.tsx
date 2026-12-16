/**
 * The week screen (M2 step 10, D3): the latest weekly digest, with per place the matched, severe
 * and district-only counts. Each place opens its 30-day list. Opened from «Se hele uken» on Hjem
 * and from the digest push (`from=push`).
 *
 * Usage pings (D6): `digest_view` each time the screen opens, and `digest_push_open` as well when
 * the push opened it. A failed ping is dropped.
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { type Digest, placeLine, weekDates, weekNumber, weekSummaryText } from '@/lib/digest';
import { errorText } from '@/lib/errors';
import { session } from '@/lib/session';
import { t } from '@/lib/strings';
import { ping } from '@/lib/usage';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

type Load = { status: 'loading' } | { status: 'ok'; digest: Digest } | { status: 'error'; message: string };

export default function WeekScreen() {
  const { from } = useLocalSearchParams<{ from?: string }>();
  const router = useRouter();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const pinged = useRef(false);

  useEffect(() => {
    // Once per opening, also when React runs the effect twice in development.
    if (pinged.current) return;
    pinged.current = true;
    ping('digest_view');
    if (from === 'push') ping('digest_push_open');
  }, [from]);

  const fetchDigest = useCallback(() => {
    session.call((api) => api.digest()).then(
      (digest) => setLoad({ status: 'ok', digest }),
      (e) => setLoad({ status: 'error', message: errorText(e) }),
    );
  }, []);

  useEffect(fetchDigest, [fetchDigest]);

  const back = () => (router.canGoBack() ? router.back() : router.replace('/'));

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <Pressable
        onPress={back}
        accessibilityRole="button"
        accessibilityLabel={t('week.back')}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        testID="week-back"
      >
        <Ionicons name="chevron-back" size={20} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('week.back')}</Text>
      </Pressable>

      {load.status === 'loading' ? <ActivityIndicator color={color.muted} style={styles.loading} /> : null}
      {load.status === 'error' ? (
        <View style={styles.center}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.centerText}>{t('week.loadFailed')}</Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.centerText}>{load.message}</Text>
          <Pressable
            onPress={() => {
              setLoad({ status: 'loading' });
              fetchDigest();
            }}
            accessibilityRole="button"
            style={styles.retry}
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('week.retry')}</Text>
          </Pressable>
        </View>
      ) : null}
      {load.status === 'ok' ? (
        <Week
          digest={load.digest}
          onOpenPlace={(id) =>
            router.push({
              pathname: '/place/[id]/events',
              // The list's back goes here, so it says «Uke 46», not «Dine steder» (#61).
              params: { id, back: t('week.title', { n: weekNumber(load.digest.week) }) },
            })
          }
        />
      ) : null}
    </SafeAreaView>
  );
}

function Week({ digest, onOpenPlace }: { digest: Digest; onOpenPlace: (id: string) => void }) {
  return (
    <ScrollView contentContainerStyle={styles.content} testID="week-scroll">
      <View style={styles.head}>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.over}>{t('week.over')}</Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header">
          {t('week.title', { n: weekNumber(digest.week) })}
        </Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.meta} testID="week-dates">
          {t('week.dates', { dates: weekDates(digest) })}
        </Text>
      </View>

      <View style={styles.summary} accessible testID="week-summary">
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.summaryText}>{weekSummaryText(digest)}</Text>
      </View>

      {digest.places.length > 0 ? (
        <View style={styles.group}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.groupTitle} accessibilityRole="header">
            {t('week.places')}
          </Text>
          {digest.places.map((p) => {
            const line = placeLine(p);
            const severe = p.severe > 0;
            return (
              <Pressable
                key={p.place_id}
                onPress={() => onOpenPlace(p.place_id)}
                accessibilityRole="button"
                accessibilityLabel={`${p.label}, ${line}`}
                accessibilityHint={t('digest.placeHint')}
                style={({ pressed }) => [
                  styles.row,
                  severe && styles.rowSevere,
                  p.matched === 0 && styles.rowCalm,
                  pressed && styles.pressed,
                ]}
                testID={`week-place-${p.place_id}`}
              >
                <View style={styles.rowBody}>
                  <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.rowTitle}>{p.label}</Text>
                  <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.rowLine}>{line}</Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={color.muted} />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.note}>{t('week.note')}</Text>
      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.source}>{t('source')}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  pressed: { opacity: 0.7 },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 44,
    alignSelf: 'flex-start',
    paddingHorizontal: spacing.screen - 4,
  },
  backText: { fontFamily: font.body[500], fontSize: 16, color: color.accentStrong },
  loading: { marginVertical: 24 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: spacing.screen },
  centerText: { fontFamily: font.body[400], fontSize: 15, color: color.ink2, textAlign: 'center' },
  retry: { minHeight: 44, justifyContent: 'center' },
  content: { paddingHorizontal: spacing.screen, paddingTop: 12, paddingBottom: 28, gap: spacing.stackGap },
  head: { gap: 2 },
  over: {
    fontFamily: font.body[600],
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.accentStrong,
  },
  title: { fontFamily: font.display[700], fontSize: 30, letterSpacing: -0.6, color: color.ink },
  meta: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  summary: { backgroundColor: color.accentTint, borderRadius: radius.card, padding: spacing.cardPadding },
  summaryText: { fontFamily: font.body[400], fontSize: 15, lineHeight: 22, color: color.ink },
  group: { gap: 8 },
  groupTitle: { fontFamily: font.body[600], fontSize: 13, letterSpacing: 0.2, color: color.muted, marginTop: 4 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    padding: 14,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    minHeight: 44,
  },
  rowSevere: { backgroundColor: color.severeTint, borderColor: color.severeTint },
  rowCalm: { backgroundColor: color.calmTint, borderColor: color.calmTint },
  rowBody: { flex: 1, gap: 2 },
  rowTitle: { fontFamily: font.body[600], fontSize: 16, color: color.ink },
  rowLine: { fontFamily: font.body[400], fontSize: 14, lineHeight: 20, color: color.ink2 },
  note: { fontFamily: font.body[400], fontSize: 13, lineHeight: 19, color: color.muted },
  source: { fontFamily: font.body[400], fontSize: 12, lineHeight: 18, color: color.muted },
});
