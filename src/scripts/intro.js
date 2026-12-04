/**
 * intro.js
 * A short counter while the 3D stage builds, then the curtain lifts.
 * Shown once per browser session; skipped with reduced motion.
 */
const root = document.documentElement;
const intro = document.querySelector('[data-intro]');
const countEl = document.querySelector('[data-intro-count]');
const barEl = document.querySelector('[data-intro-bar]');

let seen = false;
try { seen = sessionStorage.getItem('intro-seen') === '1'; } catch {}
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

function done() {
    root.classList.add('is-ready');
    try { sessionStorage.setItem('intro-seen', '1'); } catch {}
    setTimeout(() => intro?.remove(), 1200);
}

if (!intro || seen || reduce) {
    intro?.remove();
    root.classList.add('is-ready', 'no-intro');
} else {
    let ready = false;
    addEventListener('stage:ready', () => { ready = true; }, { once: true });
    const start = performance.now();
    const MIN = 1100, MAX = 2600;
    const step = (now) => {
        const el = now - start;
        // Count to 90 on a timer; the last stretch waits for the stage.
        let p = Math.min(el / MIN, 1) * 0.9;
        if (ready || el > MAX) p = Math.min(1, 0.9 + (el - MIN) / 400);
        const n = Math.round(p * 100);
        countEl.textContent = String(n).padStart(3, '0');
        barEl.style.transform = `scaleX(${p})`;
        if (p >= 1) done();
        else requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
}
