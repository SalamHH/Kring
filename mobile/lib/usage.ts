/**
 * Anonymous usage counts (§13, M2 D6): POST /v1/usage adds 1 to today's counter for a name, with
 * no device id stored. A failed ping is dropped: never retried, queued or shown.
 */
import { session } from './session';

export type UsageName = 'digest_view' | 'digest_push_open' | 'incident_open';

export function ping(name: UsageName): void {
  // Inside a promise, so even an error thrown before the request starts is dropped.
  Promise.resolve()
    .then(() => session.call((api) => api.usage(name)))
    .catch(() => {});
}
