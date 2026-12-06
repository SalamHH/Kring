/**
 * «Slett alle data» (M2 step 8, §8.8, D5): what is deleted, and «Slett alt», which asks once more.
 * The device is deleted on the server first; if that fails, nothing is removed on the phone and
 * the screen says so. Afterwards the root layout shows the intro, and nothing is registered
 * until «Kom i gang».
 */
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { deleteAllData } from '@/lib/deleteAll';
import { errorText } from '@/lib/errors';
import { introStore } from '@/lib/introFile';
import { openedStore } from '@/lib/openedFile';
import { session } from '@/lib/session';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

const ITEMS = ['delete.places', 'delete.push', 'delete.device', 'delete.phone'] as const;

export default function DeleteAll() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/settings')), [router]);

  const run = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      // On success the intro replaces this screen, so there is no state to set after it.
      await deleteAllData({ session, intro: introStore, opened: openedStore });
    } catch (e) {
      setError(t('delete.failed', { reason: errorText(e) }));
      setBusy(false);
    }
  }, []);

  const confirm = () =>
    Alert.alert(t('delete.confirmTitle'), t('delete.confirmBody'), [
      { text: t('delete.confirmCancel'), style: 'cancel' },
      { text: t('delete.confirmDelete'), style: 'destructive', onPress: () => void run() },
    ]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <Pressable
        onPress={back}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={t('delete.back')}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        testID="delete-back"
      >
        <Ionicons name="chevron-back" size={20} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('delete.back')}</Text>
      </Pressable>

      <ScrollView contentContainerStyle={styles.content} testID="delete-scroll">
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header">
          {t('delete.title')}
        </Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{t('delete.intro')}</Text>
        <View style={styles.card}>
          {ITEMS.map((key, i) => (
            <View key={key} style={[styles.item, i > 0 && styles.divider]}>
              <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{t(key)}</Text>
            </View>
          ))}
        </View>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail}>{t('delete.after')}</Text>

        {error ? (
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.problem} accessibilityLiveRegion="polite" testID="delete-error">
            {error}
          </Text>
        ) : null}

        <Pressable
          onPress={confirm}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ busy, disabled: busy }}
          style={({ pressed }) => [styles.danger, (pressed || busy) && styles.dangerPressed]}
          testID="delete-all"
        >
          {busy ? <ActivityIndicator color={color.surface} /> : null}
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.dangerText}>
            {busy ? t('delete.deleting') : t('delete.button')}
          </Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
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
  backText: { fontFamily: font.body[500], fontSize: 17, color: color.accentStrong },
  content: { paddingHorizontal: spacing.screen, paddingTop: 4, paddingBottom: 32, gap: spacing.stackGapTight },
  title: { fontFamily: font.display[700], fontSize: 32, color: color.ink, marginBottom: 8 },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border,
    paddingHorizontal: spacing.cardPadding,
  },
  item: { paddingVertical: 12 },
  divider: { borderTopWidth: 1, borderTopColor: color.border },
  body: { fontFamily: font.body[400], fontSize: 15, lineHeight: 21, color: color.ink },
  detail: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  problem: { fontFamily: font.body[500], fontSize: 14, lineHeight: 20, color: color.severe },
  danger: {
    minHeight: 52,
    marginTop: 12,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.button,
    backgroundColor: color.severe,
    flexDirection: 'row',
    gap: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dangerPressed: { opacity: 0.8 },
  dangerText: { fontFamily: font.body[600], fontSize: 16, color: color.surface, textAlign: 'center', flexShrink: 1 },
});
