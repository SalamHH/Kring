/**
 * Innstillinger (F9, D4, D7, D15), opened by the gear on Hjem: the two device-wide push switches
 * (or, when iOS doesn't allow Kring to notify, a note and a link to the iOS settings), the privacy
 * policy, sources and licences, «Slett alle data», and the version with where feedback goes.
 */
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import * as Application from 'expo-application';
import { useRouter } from 'expo-router';
import { useCallback } from 'react';
import {
  ActivityIndicator,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { openPrivacyPolicy } from '@/lib/links';
import { type PushSwitch, usePushPermission, useSettings } from '@/lib/settings';
import { t } from '@/lib/strings';
import { MAX_SCALE, useLargeText } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

const SWITCHES: { field: PushSwitch; label: 'settings.alertPush' | 'settings.digestPush'; detail: 'settings.alertPushDetail' | 'settings.digestPushDetail' }[] = [
  { field: 'alert_push', label: 'settings.alertPush', detail: 'settings.alertPushDetail' },
  { field: 'digest_push', label: 'settings.digestPush', detail: 'settings.digestPushDetail' },
];

export default function Settings() {
  const router = useRouter();
  const permission = usePushPermission();
  // Above LARGE_TEXT the switch goes under its text, so long words keep their line (§7.5).
  const large = useLargeText();
  const { state, saving, errors, set, retry } = useSettings();
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/')), [router]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <Pressable
        onPress={back}
        accessibilityRole="button"
        accessibilityLabel={t('settings.back')}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        testID="settings-back"
      >
        <Ionicons name="chevron-back" size={20} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('settings.back')}</Text>
      </Pressable>

      <ScrollView contentContainerStyle={styles.content} testID="settings-scroll">
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header">
          {t('settings.title')}
        </Text>

        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionLabel} accessibilityRole="header">
          {t('settings.notifications')}
        </Text>
        <View style={styles.card}>
          {permission === 'denied' ? (
            <View style={styles.row} testID="push-off">
              <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{t('settings.pushOff')}</Text>
              <Pressable
                onPress={() => Linking.openSettings()}
                accessibilityRole="link"
                accessibilityLabel={t('settings.openIosSettings')}
                accessibilityHint={t('settings.openIosSettingsHint')}
                style={({ pressed }) => [styles.link, pressed && styles.pressed]}
                testID="open-ios-settings"
              >
                <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.linkText}>{t('settings.openIosSettings')}</Text>
                <Feather name="external-link" size={16} color={color.accentStrong} />
              </Pressable>
            </View>
          ) : state.status === 'loading' ? (
            <ActivityIndicator color={color.muted} style={styles.loading} />
          ) : state.status === 'error' ? (
            <View style={styles.row}>
              <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>
                {t('settings.loadFailed')} {state.message}
              </Text>
              <Pressable
                onPress={retry}
                accessibilityRole="button"
                style={({ pressed }) => [styles.link, pressed && styles.pressed]}
                testID="settings-retry"
              >
                <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.linkText}>{t('settings.retry')}</Text>
              </Pressable>
            </View>
          ) : (
            SWITCHES.map(({ field, label, detail }, i) => (
              <View key={field} style={[styles.row, i > 0 && styles.divider]}>
                <View style={[styles.switchRow, large && styles.stacked]}>
                  <View style={large ? undefined : styles.grow}>
                    <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.rowTitle}>{t(label)}</Text>
                    <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail}>{t(detail)}</Text>
                  </View>
                  <Switch
                    value={state.switches[field]}
                    onValueChange={(v) => void set(field, v)}
                    disabled={!!saving[field]}
                    trackColor={{ true: color.accent, false: color.borderStrong }}
                    accessibilityLabel={t(label)}
                    testID={`switch-${field}`}
                  />
                </View>
                {errors[field] ? (
                  <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.problem} testID={`error-${field}`}>
                    {t('settings.saveFailed', { reason: errors[field] })}
                  </Text>
                ) : null}
              </View>
            ))
          )}
        </View>

        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionLabel} accessibilityRole="header">
          {t('settings.about')}
        </Text>
        <View style={styles.card}>
          <Pressable
            onPress={openPrivacyPolicy}
            accessibilityRole="link"
            accessibilityLabel={t('settings.privacy')}
            accessibilityHint={t('settings.privacyHint')}
            style={({ pressed }) => [styles.navRow, pressed && styles.pressed]}
            testID="open-privacy"
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.rowTitle, styles.grow]}>{t('settings.privacy')}</Text>
            <Feather name="external-link" size={18} color={color.muted} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/settings/licenses')}
            accessibilityRole="button"
            accessibilityLabel={t('settings.licenses')}
            style={({ pressed }) => [styles.navRow, styles.divider, pressed && styles.pressed]}
            testID="open-licenses"
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.rowTitle, styles.grow]}>{t('settings.licenses')}</Text>
            <Feather name="chevron-right" size={20} color={color.muted} />
          </Pressable>
        </View>

        <View style={styles.card}>
          <Pressable
            onPress={() => router.push('/settings/delete')}
            accessibilityRole="button"
            accessibilityLabel={t('settings.deleteAll')}
            style={({ pressed }) => [styles.navRow, pressed && styles.pressed]}
            testID="open-delete"
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.rowTitle, styles.danger, styles.grow]}>
              {t('settings.deleteAll')}
            </Text>
            <Feather name="chevron-right" size={20} color={color.muted} />
          </Pressable>
        </View>

        <View style={styles.footer}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail} testID="version">
            {t('settings.version', {
              version: Application.nativeApplicationVersion ?? '?',
              build: Application.nativeBuildVersion ?? '?',
            })}
          </Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail}>{t('settings.feedback')}</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  pressed: { opacity: 0.7 },
  grow: { flex: 1, flexShrink: 1 },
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
  sectionLabel: { fontFamily: font.body[600], fontSize: 14, color: color.ink2, marginTop: 8 },
  card: {
    backgroundColor: color.surface,
    borderRadius: radius.card,
    borderWidth: 1,
    borderColor: color.border,
    paddingHorizontal: spacing.cardPadding,
  },
  row: { paddingVertical: 14, gap: 8 },
  divider: { borderTopWidth: 1, borderTopColor: color.border },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stacked: { flexDirection: 'column', alignItems: 'flex-start' },
  navRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 12 },
  rowTitle: { fontFamily: font.body[600], fontSize: 16, color: color.ink },
  danger: { color: color.severe },
  detail: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  body: { fontFamily: font.body[400], fontSize: 15, lineHeight: 21, color: color.ink },
  problem: { fontFamily: font.body[500], fontSize: 13, lineHeight: 18, color: color.ink2 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  linkText: { fontFamily: font.body[600], fontSize: 16, color: color.accentStrong, flexShrink: 1 },
  loading: { marginVertical: 20 },
  footer: { gap: 6, marginTop: 12 },
});
