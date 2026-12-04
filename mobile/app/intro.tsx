/**
 * The intro screen (D5, §7.3, §8.8), shown once at first launch, before Hjem. «Kom i gang» is the
 * consent: the device registers only after it, when Hjem opens. The root layout shows this route
 * until the intro is passed.
 */
import Feather from '@expo/vector-icons/Feather';
import * as WebBrowser from 'expo-web-browser';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { PRIVACY_URL } from '@/lib/config';
import { introStore } from '@/lib/introFile';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

function openPolicy() {
  WebBrowser.openBrowserAsync(PRIVACY_URL).catch((e) => console.warn('intro: could not open the policy', e));
}

export default function Intro() {
  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <ScrollView contentContainerStyle={styles.content} testID="intro-scroll">
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.logo}>
          Kring
        </Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header" testID="intro-title">
          {t('intro.title')}
        </Text>

        <View style={styles.section}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionTitle} accessibilityRole="header">
            {t('intro.storedTitle')}
          </Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{t('intro.stored')}</Text>
        </View>

        <View style={styles.section}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionTitle} accessibilityRole="header">
            {t('intro.sourceTitle')}
          </Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{t('intro.source')}</Text>
        </View>

        <Pressable
          onPress={openPolicy}
          accessibilityRole="link"
          accessibilityHint={t('intro.policyHint')}
          style={({ pressed }) => [styles.link, pressed && styles.pressed]}
          testID="intro-policy"
        >
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.linkText}>{t('intro.policy')}</Text>
          <Feather name="external-link" size={16} color={color.accentStrong} />
        </Pressable>
      </ScrollView>

      <SafeAreaView edges={['bottom']} style={styles.bottomBar}>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.consent}>{t('intro.consent')}</Text>
        <Pressable
          onPress={() => introStore.pass()}
          accessibilityRole="button"
          style={({ pressed }) => [styles.primary, pressed && styles.primaryPressed]}
          testID="intro-start"
        >
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.primaryText}>{t('intro.start')}</Text>
        </Pressable>
      </SafeAreaView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: color.bg },
  content: { padding: spacing.screen, gap: 20 },
  logo: { fontFamily: font.display[700], fontSize: 17, color: color.accentStrong },
  title: { fontFamily: font.display[700], fontSize: 30, lineHeight: 36, color: color.ink, marginBottom: 4 },
  section: { gap: 6 },
  sectionTitle: { fontFamily: font.body[600], fontSize: 15, color: color.ink2 },
  body: { fontFamily: font.body[400], fontSize: 16, lineHeight: 23, color: color.ink },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  linkText: { fontFamily: font.body[600], fontSize: 16, color: color.accentStrong, textDecorationLine: 'underline', flexShrink: 1 },
  pressed: { opacity: 0.7 },
  bottomBar: {
    paddingHorizontal: spacing.screen,
    paddingTop: 12,
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: color.border,
    backgroundColor: color.bg,
  },
  consent: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  primary: {
    minHeight: 52,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: radius.button,
    backgroundColor: color.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  primaryPressed: { backgroundColor: color.accentStrong },
  primaryText: { fontFamily: font.body[600], fontSize: 16, color: color.surface, textAlign: 'center' },
});
