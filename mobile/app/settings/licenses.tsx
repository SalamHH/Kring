/**
 * «Kilder og lisenser» (D7, §8.2): the data sources and their licences, the fonts, and the
 * open-source licences of what ships in the app. The package list is assets/licenses.json,
 * written by scripts/licenses.mjs from the production bundle and the native libraries.
 */
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import licenses from '@/assets/licenses.json';
import { CC_BY_URL, NLOD_URL, ODBL_URL } from '@/lib/config';
import { openWebPage } from '@/lib/links';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

interface Entry {
  name: string;
  version: string;
  license: string;
  text: string | null;
}

const texts = licenses.texts as Record<string, string>;
const ENTRIES: Entry[] = [...licenses.native, ...licenses.packages];
const FONT_TEXT = licenses.packages.find((p) => p.name === '@expo-google-fonts/inter')?.text ?? null;

function Source({ text, url, testID }: { text: string; url: string; testID: string }) {
  return (
    <View style={styles.row}>
      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.body}>{text}</Text>
      <Pressable
        onPress={() => openWebPage(url)}
        accessibilityRole="link"
        accessibilityLabel={t('licenses.licenseLink')}
        style={({ pressed }) => [styles.link, pressed && styles.pressed]}
        testID={testID}
      >
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.linkText}>{t('licenses.licenseLink')}</Text>
        <Feather name="external-link" size={16} color={color.accentStrong} />
      </Pressable>
    </View>
  );
}

function Package({ entry, first }: { entry: Entry; first: boolean }) {
  const [open, setOpen] = useState(false);
  const text = entry.text ? texts[entry.text] : null;
  return (
    <View style={!first && styles.divider}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        disabled={!text}
        accessibilityRole="button"
        accessibilityLabel={`${entry.name}, ${entry.version}, ${entry.license}`}
        accessibilityState={{ expanded: open }}
        accessibilityHint={open ? t('licenses.hideText') : t('licenses.showText')}
        style={({ pressed }) => [styles.packageRow, pressed && styles.pressed]}
      >
        <View style={styles.grow}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.packageName}>{entry.name}</Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail}>
            {entry.version} · {entry.license}
          </Text>
        </View>
        {text ? <Feather name={open ? 'chevron-up' : 'chevron-down'} size={18} color={color.muted} /> : null}
      </Pressable>
      {open && text ? (
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.licenseText} selectable>
          {text}
        </Text>
      ) : null}
    </View>
  );
}

export default function Licenses() {
  const router = useRouter();
  const [fontsOpen, setFontsOpen] = useState(false);
  const back = useCallback(() => (router.canGoBack() ? router.back() : router.replace('/settings')), [router]);

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'left', 'right']}>
      <Pressable
        onPress={back}
        accessibilityRole="button"
        accessibilityLabel={t('licenses.back')}
        style={({ pressed }) => [styles.back, pressed && styles.pressed]}
        testID="licenses-back"
      >
        <Ionicons name="chevron-back" size={20} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.backText}>{t('licenses.back')}</Text>
      </Pressable>

      <ScrollView contentContainerStyle={styles.content} testID="licenses-scroll">
        <Text maxFontSizeMultiplier={MAX_SCALE.display} style={styles.title} accessibilityRole="header">
          {t('licenses.title')}
        </Text>

        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionLabel} accessibilityRole="header">
          {t('licenses.data')}
        </Text>
        <View style={styles.card}>
          <Source text={t('licenses.politiloggen')} url={NLOD_URL} testID="license-nlod" />
          <View style={styles.divider}>
            <Source text={t('licenses.osm')} url={ODBL_URL} testID="license-odbl" />
          </View>
          <View style={styles.divider}>
            <Source text={t('licenses.kartverket')} url={CC_BY_URL} testID="license-ccby" />
          </View>
        </View>

        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionLabel} accessibilityRole="header">
          {t('licenses.fonts')}
        </Text>
        <View style={styles.card}>
          <Pressable
            onPress={() => setFontsOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityLabel={t('licenses.fontsText')}
            accessibilityState={{ expanded: fontsOpen }}
            accessibilityHint={fontsOpen ? t('licenses.hideText') : t('licenses.showText')}
            style={({ pressed }) => [styles.packageRow, pressed && styles.pressed]}
          >
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.body, styles.grow]}>{t('licenses.fontsText')}</Text>
            <Feather name={fontsOpen ? 'chevron-up' : 'chevron-down'} size={18} color={color.muted} />
          </Pressable>
          {fontsOpen && FONT_TEXT ? (
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.licenseText} selectable>
              {texts[FONT_TEXT]}
            </Text>
          ) : null}
        </View>

        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.sectionLabel} accessibilityRole="header">
          {t('licenses.software')}
        </Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.detail}>{t('licenses.softwareText')}</Text>
        <View style={styles.card} testID="license-packages">
          {ENTRIES.map((e, i) => (
            <Package key={`${e.name}@${e.version}`} entry={e} first={i === 0} />
          ))}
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
  row: { paddingVertical: 14, gap: 6 },
  divider: { borderTopWidth: 1, borderTopColor: color.border },
  body: { fontFamily: font.body[400], fontSize: 15, lineHeight: 21, color: color.ink },
  detail: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  link: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 44, alignSelf: 'flex-start' },
  linkText: { fontFamily: font.body[600], fontSize: 15, color: color.accentStrong },
  packageRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingVertical: 10 },
  packageName: { fontFamily: font.body[500], fontSize: 15, color: color.ink },
  licenseText: { fontFamily: font.body[400], fontSize: 12, lineHeight: 17, color: color.ink2, paddingBottom: 14 },
});
