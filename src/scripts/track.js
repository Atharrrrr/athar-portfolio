/**
 * track.js
 * A thin, safe wrapper around Umami (https://umami.is), the cookieless
 * analytics script loaded in layouts/Base.astro when site.analytics.umamiId
 * is set. Without it, or with a blocker, every call here is a no-op.
 *
 * Also wires the events every page shares:
 *  - "visit-from": the ?ref= (or utm_source=) tag on a link you sent someone
 *  - "contact": email / phone / LinkedIn / GitHub clicks
 *  - "outbound": any other link leaving the site
 */

const queue = [];
let timer = 0;

function flush() {
    const u = window.umami;
    if (u && typeof u.track === 'function') {
        while (queue.length) {
            const [name, data] = queue.shift();
            try { u.track(name, data); } catch { /* never break the page */ }
        }
        return;
    }
    // the script is deferred and may not have arrived yet: retry for ~20 s
    if (queue.length && timer < 40) { timer++; setTimeout(flush, 500); }
}

/** Record a named event with optional data ({ key: string | number }). */
export function track(name, data) {
    if (!document.querySelector('script[data-website-id]')) return;
    queue.push([name, data]);
    flush();
}

const sent = new Set();
/** Like track(), but at most once per page load for the same name + key. */
export function trackOnce(name, data, key = JSON.stringify(data ?? '')) {
    const id = `${name}|${key}`;
    if (sent.has(id)) return;
    sent.add(id);
    track(name, data);
}

// ── shared, page-level events ────────────────────────────────────────────────

const params = new URLSearchParams(location.search);
const ref = (params.get('ref') || params.get('utm_source') || '').trim().slice(0, 60);
if (ref && !sessionStorage.getItem('ref-sent')) {
    sessionStorage.setItem('ref-sent', '1');
    track('visit-from', { ref: ref.toLowerCase() });
}

document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a[href]') : null;
    if (!a) return;
    const href = a.getAttribute('href') || '';
    if (href.startsWith('mailto:')) return track('contact', { via: 'email' });
    if (href.startsWith('tel:')) return track('contact', { via: 'phone' });
    let u;
    try { u = new URL(a.href, location.href); } catch { return; }
    if (u.origin === location.origin) return;
    if (/linkedin\.com$/.test(u.hostname)) return track('contact', { via: 'linkedin' });
    if (u.hostname === 'github.com') return track('contact', { via: 'github' });
    track('outbound', { to: (u.hostname + u.pathname).slice(0, 120) });
}, { capture: true });
