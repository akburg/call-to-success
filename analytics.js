// analytics.js (site): hands the iOS app's usage statistics to Google Analytics.
//
// Why this page exists: Google's tag (gtag.js) drops every event from a page whose address does not begin
// http: or https:, and the iOS app's page is capacitor://localhost (Apple's WebView cannot serve an app's own
// files from https). Found 14 December 2026: the Android app (https://localhost) was counted, the iOS app
// never. So the iOS app opens this page, served from https, in a hidden frame and posts to it the same gtag
// commands Android gives the tag directly (web/src/platform/analytics.js); this page gives them to the tag.
//
// It passes on only the four commands the app uses, only for the app's own property, and only from the page
// that framed it. It keeps nothing: Google's tag is told to store nothing on the device (the app's config
// says so), and this page has no storage of its own. Kept with the app in `site/`; its tests are in
// tests/analytics.test.mjs.

export const MEASUREMENT_ID = 'G-CSNYBN6DJR';
const TAG = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
const NAME = /^[a-z][a-z0-9_]{0,39}$/;
// the tag settings the app gives with `set` (web/src/platform/analytics.js setup)
const SETTINGS = new Set(['client_storage', 'client_id', 'allow_google_signals', 'allow_ad_personalization_signals', 'page_location']);
const plain = (o) => !!o && typeof o === 'object' && !Array.isArray(o) && Object.getPrototypeOf(o) === Object.prototype;

/** The gtag arguments in a message from the app, or null when it is not one to pass on. */
export function accept(data) {
  if (!plain(data) || data.cts !== 'gtag' || !Array.isArray(data.args)) return null;
  const [command, a, b] = data.args;
  if (data.args.length > 3) return null;
  if (command === 'js') return a instanceof Date || typeof a === 'string' ? ['js', new Date(a)] : null;
  if (command === 'config') return a === MEASUREMENT_ID && plain(b) ? ['config', a, b] : null;
  if (command === 'set' && a === 'user_properties') return plain(b) ? ['set', a, b] : null;
  if (command === 'set') return plain(a) && b === undefined && Object.keys(a).every((k) => SETTINGS.has(k)) ? ['set', a] : null;
  if (command === 'event') return typeof a === 'string' && NAME.test(a) && (b === undefined || plain(b)) ? ['event', a, b ?? {}] : null;
  return null;
}

/** The member's switch, when the message is one: true for on, false for off; otherwise null. */
export function switched(data) {
  return plain(data) && data.cts === 'switch' && typeof data.on === 'boolean' ? data.on : null;
}

function start() {
  const w = globalThis;
  w.dataLayer = w.dataLayer || [];
  // Google's own queue: the tag reads it once it has arrived, so nothing posted before then is lost.
  function gtag() { w.dataLayer.push(arguments); }   // eslint-disable-line prefer-rest-params (the tag wants the arguments object)

  w.addEventListener('message', (e) => {
    if (e.source !== w.parent || e.source === w) return;   // only the page that framed this one
    const on = switched(e.data);
    if (on !== null) { w[`ga-disable-${MEASUREMENT_ID}`] = !on; return; }
    const args = accept(e.data);
    if (args) gtag(...args);
  });

  // The tag, again later if the network was not there (a device just switched on, or no signal).
  let wait = 30_000;
  const load = () => {
    const s = document.createElement('script');
    s.async = true;
    s.src = TAG;
    s.onerror = () => { s.remove(); setTimeout(load, wait); wait = Math.min(wait * 2, 600_000); };
    document.head.append(s);
  };
  load();
  // Tell the app this page is listening. Nothing private is in it, so any framing page may hear it.
  if (w.parent !== w) w.parent.postMessage({ cts: 'relay-ready' }, '*');
}

if (typeof document !== 'undefined' && typeof window !== 'undefined') start();
