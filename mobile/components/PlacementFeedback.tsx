/**
 * «Feil plassering?» (F10, M2 step 11): one tap tells Kring that an incident looks wrongly placed
 * for a place, through POST /v1/events/{id}/feedback, and the button becomes «Takk, vi ser på
 * det». It is sent once: a second tap does nothing, also when Hendelse is opened again in this
 * session (the server keeps one row per event and place anyway). A failed send can be tried again.
 */
import Feather from '@expo/vector-icons/Feather';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { errorText } from '@/lib/errors';
import { session } from '@/lib/session';
import { t } from '@/lib/strings';
import { MAX_SCALE } from '@/lib/textScale';
import { color, font } from '@/theme/tokens';

/** «event:place» pairs sent in this JS session. */
const sent = new Set<string>();

/** For tests. */
export function resetSentFeedback(): void {
  sent.clear();
}

type State = { kind: 'idle' } | { kind: 'sending' } | { kind: 'sent' } | { kind: 'failed'; reason: string };

export function PlacementFeedback({ eventId, placeId }: { eventId: string; placeId: string }) {
  const key = `${eventId}:${placeId}`;
  const [state, setState] = useState<State>(() => (sent.has(key) ? { kind: 'sent' } : { kind: 'idle' }));

  const send = () => {
    if (state.kind === 'sending' || state.kind === 'sent') return;
    setState({ kind: 'sending' });
    session
      .call((api) => api.placementFeedback(eventId, placeId))
      .then(
        () => {
          sent.add(key);
          setState({ kind: 'sent' });
        },
        (e) => setState({ kind: 'failed', reason: errorText(e) }),
      );
  };

  if (state.kind === 'sent') {
    return (
      <View
        style={styles.row}
        accessible
        accessibilityLabel={t('event.wrongPlaceThanks')}
        accessibilityLiveRegion="polite"
        testID="wrong-place-thanks"
      >
        <Feather name="check" size={16} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.thanks}>{t('event.wrongPlaceThanks')}</Text>
      </View>
    );
  }
  return (
    <View>
      <Pressable
        onPress={send}
        disabled={state.kind === 'sending'}
        accessibilityRole="button"
        accessibilityLabel={t('event.wrongPlace')}
        accessibilityHint={t('event.wrongPlaceHint')}
        accessibilityState={{ busy: state.kind === 'sending' }}
        style={({ pressed }) => [styles.row, pressed && styles.pressed]}
        testID="wrong-place"
      >
        <Feather name="flag" size={16} color={color.accentStrong} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.link}>{t('event.wrongPlace')}</Text>
      </Pressable>
      {state.kind === 'failed' ? (
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.error} accessibilityLiveRegion="polite" testID="wrong-place-error">
          {t('event.wrongPlaceFailed', { reason: state.reason })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, alignSelf: 'flex-start' },
  pressed: { opacity: 0.7 },
  link: { fontFamily: font.body[600], fontSize: 15, color: color.accentStrong },
  thanks: { fontFamily: font.body[500], fontSize: 15, color: color.ink2 },
  error: { fontFamily: font.body[400], fontSize: 13, lineHeight: 19, color: color.severe },
});
