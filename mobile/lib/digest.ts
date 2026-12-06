/**
 * The weekly digest in the app (M2 step 10, D3, D9, D11): the card on Hjem and the week screen.
 * The numbers come from GET /v1/digest, which computes them again for the latest week that has
 * ended (Sunday 18:00 to Sunday 18:00 in the device's tz). No React here, so jest covers it.
 */
import { session } from './session';
import { t } from './strings';

/** One place in GET /v1/digest. Places outside the ingested area are left out by the server. */
export interface DigestPlace {
  place_id: string;
  label: string;
  radius_m: number;
  matched: number;
  severe: number;
  imprecise_nearby: number;
}

export interface Digest {
  /** ISO week of the Sunday the window ends, «2026-W49». */
  week: string;
  from: string;
  to: string;
  places: DigestPlace[];
  /** Distinct incidents: one matched at two places counts once. */
  totals: { matched: number; severe: number; imprecise_nearby: number };
  /** Trafikk incidents that would have matched a place that doesn't follow Trafikk. */
  hidden_traffic: number;
}

export type UsageName = 'digest_view' | 'digest_push_open' | 'incident_open';

/** «49» from «2026-W49». */
export function weekNumber(week: string): number {
  const m = /^\d{4}-W(\d{2})$/.exec(week);
  return m ? Number(m[1]) : NaN;
}

/** The card is shown only when the device has a covered place. */
export function showDigestCard(d: Digest | null): d is Digest {
  return !!d && d.places.length > 0;
}

function hendelser(n: number): string {
  return n === 1 ? t('digest.one') : t('digest.many', { n });
}

function severeText(n: number): string {
  if (n === 0) return t('digest.severeNone');
  return n === 1 ? t('digest.severeOne') : t('digest.severe', { n });
}

/** «4 hendelser rundt stedene dine, 1 alvorlig.», or «Rolig ved Skolen denne uken.» (D11: «ved» one place). */
function countSentence(d: Digest): string {
  const where = d.places.length === 1 ? t('digest.at', { label: d.places[0].label }) : t('digest.around');
  const { matched, severe } = d.totals;
  return matched === 0
    ? t('digest.calm', { where })
    : t('digest.count', { what: hendelser(matched), where, severe: severeText(severe) });
}

const hiddenSentence = (d: Digest) => (d.hidden_traffic > 0 ? t('digest.hiddenTraffic') : null);

/** The card: the counts, then «Trafikk og planlagte kontroller er skjult.» when Trafikk was left out. */
export function digestCardText(d: Digest): string {
  return [countSentence(d), hiddenSentence(d)].filter(Boolean).join(' ');
}

/** The week screen's summary: the card's text with the district-only count after the counts. */
export function weekSummaryText(d: Digest): string {
  const n = d.totals.imprecise_nearby;
  const nearby = n === 0 ? null : t(d.totals.matched === 0 ? 'digest.nearbyOnly' : 'digest.nearbyMore', { n });
  return [countSentence(d), nearby, hiddenSentence(d)].filter(Boolean).join(' ');
}

/** «2 hendelser · 1 alvorlig · 3 bare med bydel», or «Rolig» (with the bydel count, if any). */
export function placeLine(p: DigestPlace): string {
  const nearby = p.imprecise_nearby > 0 ? t('digest.placeNearby', { n: p.imprecise_nearby }) : null;
  if (p.matched === 0) return [t('digest.placeCalm'), nearby].filter(Boolean).join(' · ');
  return [hendelser(p.matched), p.severe > 0 ? severeText(p.severe) : null, nearby]
    .filter(Boolean)
    .join(' · ');
}

const MONTHS = ['jan.', 'feb.', 'mars', 'apr.', 'mai', 'juni', 'juli', 'aug.', 'sep.', 'okt.', 'nov.', 'des.'];

/** «29. nov.–6. des.», in the device's time zone. */
export function weekDates(d: Digest): string {
  const a = new Date(d.from);
  const b = new Date(d.to);
  return `${a.getDate()}. ${MONTHS[a.getMonth()]}–${b.getDate()}. ${MONTHS[b.getMonth()]}`;
}

/** Counts one use (§13, D6). A failed ping is dropped: never retried, queued or shown. */
export function ping(name: UsageName): void {
  session.call((api) => api.usage(name)).catch(() => {});
}
