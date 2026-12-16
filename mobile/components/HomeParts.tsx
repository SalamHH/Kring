/**
 * The parts of Hjem (§7.2): PrecisionBadge, the swipe row of incidents, PlaceCard, the district
 * notice row, and the row of the 30-day list.
 * Precision and severity are shown by shape and text, not by colour alone (§7.5).
 */
import Feather from '@expo/vector-icons/Feather';
import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentProps, useRef, useState } from 'react';
import {
  type AccessibilityActionEvent,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  type ScrollViewInstance,
  Pressable,
  type PressableProps,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

import { type Digest, digestCardText, weekNumber } from '@/lib/digest';
import {
  type EventSummary,
  impreciseText,
  incidentMeta,
  type Notice,
  placeMeta,
  type Status,
  type Tier,
  timeText,
} from '@/lib/home';
import type { Place, Template } from '@/lib/places';
import { t } from '@/lib/strings';
import { MAX_SCALE, useLargeText } from '@/lib/textScale';
import { color, font, radius, spacing } from '@/theme/tokens';

type IconName = ComponentProps<typeof Ionicons>['name'];

export const PLACE_ICON: Record<Template, IconName> = {
  skole: 'school-outline',
  hjem: 'home-outline',
  hytte: 'bonfire-outline',
  jobb: 'briefcase-outline',
  annet: 'location-outline',
};

const CATEGORY_ICON: Record<string, IconName> = {
  Vold: 'hand-left-outline',
  Brann: 'flame-outline',
  Savnet: 'search-outline',
  'Ro og orden': 'megaphone-outline',
  Innbrudd: 'lock-open-outline',
  Tyveri: 'bag-handle-outline',
  Trafikk: 'car-outline',
};

export function categoryIcon(category: string): IconName {
  return CATEGORY_ICON[category] ?? 'ellipsis-horizontal-circle-outline';
}

// --- PrecisionBadge --------------------------------------------------------------------------

/** The tier by fill and outline (§7.2). `text` replaces the tier name, as in «Gatenivå · ±150 m». */
export function PrecisionBadge({ tier, text, large }: { tier: Tier; text?: string; large?: boolean }) {
  return (
    <View style={[styles.badge, large && styles.badgeLarge, badgeStyles[tier]]} testID={`badge-${tier}`}>
      <Text
        maxFontSizeMultiplier={MAX_SCALE.body}
        style={[styles.badgeText, large && styles.badgeTextLarge, badgeTextStyles[tier]]}
      >
        {text ?? t(`tier.${tier}`)}
      </Text>
    </View>
  );
}

// --- The incident in a slide or a list row ---------------------------------------------------

/** The title with «Ny», and the precision badge with the meta text. */
function IncidentBody({ event, meta, isNew, quiet }: { event: EventSummary; meta: string; isNew: boolean; quiet?: boolean }) {
  const severe = event.severity === 'severe';
  return (
    <View style={styles.statusBody}>
      <View style={styles.titleRow}>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.incidentTitle, quiet && styles.quietTitle]}>
          {event.title}
        </Text>
        {isNew ? (
          <View style={[styles.ny, severe && styles.nyOnSevere]}>
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.nyText}>{t('swipe.new')}</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.incidentMetaRow}>
        <PrecisionBadge tier={event.precision_tier} />
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.incidentMeta}>{meta}</Text>
      </View>
    </View>
  );
}

function incidentIcon(event: EventSummary, quiet?: boolean) {
  const severe = event.severity === 'severe' && !quiet;
  return <Ionicons name={categoryIcon(event.category)} size={20} color={severe ? color.severe : quiet ? color.muted : color.ink2} />;
}

/** «Brann · Hølandsgata, Gatenivå, ca. 150 m unna, 08:23, ny» */
function incidentLabel(event: EventSummary, meta: string, isNew: boolean): string {
  return [event.title, t(`tier.${event.precision_tier}`), meta.replace(' · ', ', '), isNew ? 'ny' : null]
    .filter(Boolean)
    .join(', ');
}

/** A row in the 30-day list: white with a border, severe in its tint, imprecise ones quiet. */
export function EventListRow({
  event,
  meta,
  isNew,
  onPress,
}: {
  event: EventSummary;
  meta: string;
  isNew: boolean;
  onPress: () => void;
}) {
  const quiet = event.relation === 'imprecise_nearby';
  const severe = event.severity === 'severe' && !quiet;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={incidentLabel(event, meta, isNew)}
      accessibilityHint={t('home.openHint')}
      style={({ pressed }) => [styles.listRow, severe && styles.listRowSevere, quiet && styles.listRowQuiet, pressed && styles.pressed]}
      testID={`row-${event.id}`}
    >
      {incidentIcon(event, quiet)}
      <IncidentBody event={event} meta={meta} isNew={isNew} quiet={quiet} />
      <Ionicons name="chevron-forward" size={16} color={color.muted} style={styles.chevron} />
    </Pressable>
  );
}

// --- The swipe row (M2 step 9, #44, D1) ------------------------------------------------------

/** The next slide peeks in by this much. */
const PEEK = 28;
const SLIDE_GAP = 8;

export interface SwipeRowProps {
  placeId: string;
  placeLabel: string;
  events: EventSummary[];
  isOpened: (id: string) => boolean;
  now: Date;
  onOpenIncident: (e: EventSummary) => void;
  onOpenAll: () => void;
}

/**
 * The place's matched incidents of the last 7 days, newest first, then «Se alle hendelser».
 * Slides are PEEK narrower than the row and snap. All slides take the height of the tallest,
 * since the row stretches them. VoiceOver reads each as «1 av 3. …», with actions to move on.
 */
export function SwipeRow({ placeId, placeLabel, events, isOpened, now, onOpenIncident, onOpenAll }: SwipeRowProps) {
  const window = useWindowDimensions();
  // Until the row is measured: the screen less the screen and card padding and the border.
  const [width, setWidth] = useState(window.width - 2 * spacing.screen - 2 * spacing.cardPadding - 2);
  const [index, setIndex] = useState(0);
  const scroller = useRef<ScrollViewInstance>(null);
  const count = events.length + 1;
  const slideWidth = Math.max(0, width - PEEK);
  const step = slideWidth + SLIDE_GAP;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const onScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    // The last slide can't reach the left edge, so scrolled to the end counts as the last one.
    const atEnd = contentOffset.x + layoutMeasurement.width >= contentSize.width - 2;
    const i = atEnd ? count - 1 : Math.round(contentOffset.x / step);
    setIndex(Math.min(count - 1, Math.max(0, i)));
  };
  const goTo = (i: number) => {
    const to = Math.min(count - 1, Math.max(0, i));
    scroller.current?.scrollTo({ x: to * step, animated: true });
    setIndex(to);
  };
  const position = (i: number) => t('swipe.position', { i: i + 1, n: count });

  return (
    <View style={styles.swipe} onLayout={onLayout}>
      <ScrollView
        ref={scroller}
        horizontal
        showsHorizontalScrollIndicator={false}
        snapToInterval={step}
        snapToAlignment="start"
        decelerationRate="fast"
        disableIntervalMomentum
        onScroll={onScroll}
        scrollEventThrottle={32}
        contentContainerStyle={styles.slides}
        testID={`swipe-${placeId}`}
      >
        {events.map((e, i) => {
          const severe = e.severity === 'severe';
          const isNew = !isOpened(e.id);
          const meta = incidentMeta(e, now);
          return (
            <Slide
              key={e.id}
              index={i}
              count={count}
              onMove={goTo}
              onPress={() => onOpenIncident(e)}
              accessibilityLabel={`${position(i)}. ${incidentLabel(e, meta, isNew)}`}
              accessibilityHint={t('home.openHint')}
              style={({ pressed }) => [
                styles.slide,
                { width: slideWidth },
                severe ? styles.severeRow : styles.incidentRow,
                pressed && styles.pressed,
              ]}
              testID={`incident-${e.id}`}
            >
              {incidentIcon(e)}
              <IncidentBody event={e} meta={meta} isNew={isNew} />
            </Slide>
          );
        })}
        <Slide
          index={count - 1}
          count={count}
          onMove={goTo}
          onPress={onOpenAll}
          accessibilityLabel={`${position(count - 1)}. ${t('swipe.allLabel', { label: placeLabel })}`}
          accessibilityHint={t('swipe.allHint')}
          style={({ pressed }) => [styles.slide, styles.allSlide, { width: slideWidth }, pressed && styles.pressed]}
          testID={`all-${placeId}`}
        >
          <Feather name="list" size={20} color={color.accentStrong} />
          <View style={styles.statusBody}>
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.allTitle}>{t('swipe.all')}</Text>
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.incidentMeta}>{t('swipe.allDetail')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={color.accentStrong} />
        </Slide>
      </ScrollView>
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants" testID={`dots-${placeId}`}>
        {Array.from({ length: count }, (_, i) => (
          <Pressable key={i} onPress={() => goTo(i)} hitSlop={8} testID={`dot-${placeId}-${i}${i === index ? '-on' : ''}`}>
            <View style={[styles.dot, i === index && styles.dotOn]} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** A slide: a button, with VoiceOver actions to the next and the previous slide. */
function Slide({
  index,
  count,
  onMove,
  ...props
}: PressableProps & { index: number; count: number; onMove: (to: number) => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityActions={[
        ...(index < count - 1 ? [{ name: 'next', label: t('swipe.next') }] : []),
        ...(index > 0 ? [{ name: 'previous', label: t('swipe.previous') }] : []),
      ]}
      onAccessibilityAction={(e: AccessibilityActionEvent) =>
        onMove(e.nativeEvent.actionName === 'next' ? index + 1 : index - 1)
      }
      {...props}
    />
  );
}

/** «Se siste 30 dager» under a calm row or the small-radius note (D2). */
function ListLink({ placeId, placeLabel, onPress }: { placeId: string; placeLabel: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="link"
      accessibilityLabel={t('swipe.calmLinkLabel', { label: placeLabel })}
      style={({ pressed }) => [styles.listLink, pressed && styles.pressed]}
      testID={`calm-link-${placeId}`}
    >
      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.listLinkText}>{t('swipe.calmLink')}</Text>
      <Ionicons name="chevron-forward" size={14} color={color.accentStrong} />
    </Pressable>
  );
}

// --- PlaceCard -------------------------------------------------------------------------------

export interface PlaceCardProps {
  place: Place;
  /** null while the events load, or when they couldn't be loaded. */
  status: Status | null;
  newCount: number;
  failed: boolean;
  now: Date;
  isOpened: (id: string) => boolean;
  onOpenIncident: (e: EventSummary) => void;
  /** Opens the 30-day list: from the card's head, «Se alle hendelser» and «Se siste 30 dager» (D17). */
  onOpenList: () => void;
}

export function PlaceCard({ place, status, newCount, failed, now, isOpened, onOpenIncident, onOpenList }: PlaceCardProps) {
  const large = useLargeText();
  const meta = placeMeta(place);
  const badge = newCount > 0 ? t('place.new', { n: newCount }) : null;
  return (
    <View style={styles.card} testID={`place-${place.id}`}>
      <Pressable
        onPress={onOpenList}
        accessibilityRole="button"
        accessibilityLabel={[place.label, meta, badge].filter(Boolean).join(', ')}
        accessibilityHint={t('home.listHint')}
        style={({ pressed }) => [styles.cardHead, large && styles.cardHeadLarge, pressed && styles.pressed]}
        testID={`place-head-${place.id}`}
      >
        {/* With large text the icon and badge sit above the label, which gets the full width. */}
        <View style={large ? styles.cardTop : styles.contents}>
          <View style={styles.iconTile}>
            <Ionicons name={PLACE_ICON[place.template]} size={22} color={color.accent} />
          </View>
          {large && badge ? <NewBadge id={place.id} text={badge} /> : null}
        </View>
        <View style={[styles.cardText, large && styles.cardTextLarge]}>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.cardLabel}>{place.label}</Text>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.cardMeta}>{meta}</Text>
        </View>
        {!large && badge ? <NewBadge id={place.id} text={badge} /> : null}
      </Pressable>

      {status?.kind === 'incidents' ? (
        <SwipeRow
          placeId={place.id}
          placeLabel={place.label}
          events={status.events}
          isOpened={isOpened}
          now={now}
          onOpenIncident={onOpenIncident}
          onOpenAll={onOpenList}
        />
      ) : status?.kind === 'imprecise' ? (
        <View>
          <View style={[styles.statusRow, styles.calmRow]} accessible testID={`imprecise-${place.id}`}>
            <Ionicons name="radio-outline" size={20} color={color.muted} />
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.statusText, styles.statusBody]}>{impreciseText(status.count)}</Text>
          </View>
          <ListLink placeId={place.id} placeLabel={place.label} onPress={onOpenList} />
        </View>
      ) : status?.kind === 'calm' ? (
        <View>
          <View style={[styles.statusRow, styles.calmRow]} accessible testID={`calm-${place.id}`}>
            <Ionicons name="checkmark-circle-outline" size={20} color={color.accent} />
            <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.statusText, styles.statusBody]}>{t('place.calm')}</Text>
          </View>
          <ListLink placeId={place.id} placeLabel={place.label} onPress={onOpenList} />
        </View>
      ) : failed ? (
        <View style={[styles.statusRow, styles.calmRow]} accessible>
          <Text maxFontSizeMultiplier={MAX_SCALE.body} style={[styles.statusText, styles.statusBody]}>{t('home.eventsFailed')}</Text>
        </View>
      ) : null}
    </View>
  );
}

function NewBadge({ id, text }: { id: string; text: string }) {
  return (
    <View style={styles.newBadge} testID={`new-${id}`}>
      <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.newBadgeText}>
        {text}
      </Text>
    </View>
  );
}

// --- The digest card (M2 step 10, D3) -------------------------------------------------------

/** «Ukesammendrag · uke 49», the week's totals and «Se hele uken», which opens the week screen. */
export function DigestCard({ digest, onOpen }: { digest: Digest; onOpen: () => void }) {
  const title = t('digest.title', { n: weekNumber(digest.week) });
  const text = digestCardText(digest);
  return (
    <View style={styles.digest} testID="digest-card">
      <View accessible accessibilityLabel={`${title}. ${text}`}>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.digestOver}>{title}</Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.digestText} testID="digest-text">{text}</Text>
      </View>
      <Pressable
        onPress={onOpen}
        accessibilityRole="link"
        accessibilityHint={t('digest.openHint')}
        style={({ pressed }) => [styles.digestLink, pressed && styles.pressed]}
        testID="digest-open"
      >
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.digestLinkText}>{t('digest.open')}</Text>
      </Pressable>
    </View>
  );
}

// --- «Fra politidistriktet» (D2) -------------------------------------------------------------

export function NoticeRow({ notice, now, onPress }: { notice: Notice; now: Date; onPress: () => void }) {
  const large = useLargeText();
  const when = timeText(notice.first_message_at, now);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${t('home.district')}: ${notice.title}, ${when}`}
      accessibilityHint={t('home.openHint')}
      style={({ pressed }) => [styles.notice, pressed && styles.pressed]}
      testID={`notice-${notice.id}`}
    >
      <Ionicons name={categoryIcon(notice.category)} size={18} color={color.muted} />
      <View style={styles.statusBody}>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.noticeLabel}>{t('home.district')}</Text>
        <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.noticeTitle}>{notice.title}</Text>
        {large ? <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.noticeTime}>{when}</Text> : null}
      </View>
      {large ? null : <Text maxFontSizeMultiplier={MAX_SCALE.body} style={styles.noticeTime}>{when}</Text>}
      <Ionicons name="chevron-forward" size={16} color={color.muted} />
    </Pressable>
  );
}

const badgeStyles = StyleSheet.create({
  gate: { backgroundColor: color.accent, borderColor: color.accent, borderStyle: 'solid' },
  nabolag: { backgroundColor: color.surface, borderColor: color.accent, borderStyle: 'solid' },
  bydel: { backgroundColor: color.surface, borderColor: color.borderStrong, borderStyle: 'dashed' },
});

const badgeTextStyles = StyleSheet.create({
  gate: { color: color.surface },
  nabolag: { color: color.accentStrong },
  bydel: { color: color.muted },
});

const styles = StyleSheet.create({
  pressed: { opacity: 0.7 },

  badge: { borderWidth: 1.5, borderRadius: radius.badge, paddingHorizontal: 6, paddingVertical: 1 },
  badgeText: { fontFamily: font.body[600], fontSize: 12 },
  badgeLarge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: radius.badge + 2 },
  badgeTextLarge: { fontSize: 14 },

  card: {
    backgroundColor: color.surface,
    borderWidth: 1,
    borderColor: color.border,
    borderRadius: radius.card,
    padding: spacing.cardPadding,
    gap: spacing.stackGapTight,
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  cardHeadLarge: { flexDirection: 'column', alignItems: 'stretch', gap: 8 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  contents: { display: 'contents' },
  cardTextLarge: { flex: 0 },
  iconTile: {
    width: 40,
    height: 40,
    borderRadius: radius.inner,
    backgroundColor: color.accentTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1, gap: 2 },
  cardLabel: { fontFamily: font.body[600], fontSize: 16, color: color.ink },
  cardMeta: { fontFamily: font.body[400], fontSize: 13, lineHeight: 18, color: color.muted },
  newBadge: {
    backgroundColor: color.severeTint,
    borderRadius: radius.badge,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  newBadgeText: { fontFamily: font.body[600], fontSize: 12, color: color.severe },

  statusRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    borderRadius: radius.inner,
    padding: 12,
    minHeight: 44,
  },
  statusBody: { flex: 1, gap: 4 },
  calmRow: { backgroundColor: color.calmTint },
  incidentRow: { backgroundColor: color.calmTint },
  severeRow: { backgroundColor: color.severeTint },
  statusText: { fontFamily: font.body[400], fontSize: 14, lineHeight: 20, color: color.ink2 },
  incidentTitle: { fontFamily: font.body[600], fontSize: 14, lineHeight: 20, color: color.ink },
  incidentMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  incidentMeta: { fontFamily: font.body[400], fontSize: 13, color: color.muted },
  quietTitle: { fontFamily: font.body[500], color: color.ink2 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8 },
  ny: { backgroundColor: color.severeTint, borderRadius: radius.badge, paddingHorizontal: 6, paddingVertical: 1, marginTop: 2 },
  nyOnSevere: { backgroundColor: color.surface },
  nyText: { fontFamily: font.body[700], fontSize: 11, color: color.severe },

  swipe: { gap: 10 },
  slides: { gap: SLIDE_GAP },
  slide: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: radius.inner, padding: 12, minHeight: 44 },
  allSlide: { backgroundColor: color.surface, borderWidth: 1, borderColor: color.border, alignItems: 'center' },
  allTitle: { fontFamily: font.body[600], fontSize: 14, lineHeight: 20, color: color.accentStrong },
  dots: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, height: 8 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: color.borderStrong },
  dotOn: { width: 16, backgroundColor: color.accent },
  listLink: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 44, alignSelf: 'flex-start', marginBottom: -12 },
  listLinkText: { fontFamily: font.body[500], fontSize: 14, color: color.accentStrong },

  listRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 12,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: color.border,
    backgroundColor: color.surface,
    minHeight: 44,
  },
  listRowSevere: { backgroundColor: color.severeTint, borderColor: color.severeTint },
  listRowQuiet: { backgroundColor: color.calmTint, borderColor: color.calmTint },
  chevron: { alignSelf: 'center' },

  digest: { backgroundColor: color.accentTint, borderRadius: radius.card, padding: spacing.cardPadding, gap: 6 },
  digestOver: {
    fontFamily: font.body[600],
    fontSize: 12,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: color.accentStrong,
    marginBottom: 6,
  },
  digestText: { fontFamily: font.body[400], fontSize: 15, lineHeight: 22, color: color.ink },
  digestLink: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start', marginBottom: -10, marginTop: -4 },
  digestLinkText: {
    fontFamily: font.body[600],
    fontSize: 14,
    color: color.accentStrong,
    textDecorationLine: 'underline',
  },

  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    minHeight: 52,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radius.inner,
    borderWidth: 1,
    borderColor: color.border,
  },
  noticeLabel: { fontFamily: font.body[500], fontSize: 12, color: color.muted },
  noticeTitle: { fontFamily: font.body[600], fontSize: 14, color: color.ink2 },
  noticeTime: { fontFamily: font.body[400], fontSize: 13, color: color.muted },
});
