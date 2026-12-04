/**
 * story.js
 * Maps page scroll to the 3D story.
 *
 *   scroll position ─► r  (0→1 across the #story element)
 *   r               ─► chapter i + local progress f (from chapter weights)
 *   (i, f)          ─► sp (0→1 scene timeline, from each chapter's sp range)
 *
 * It also owns everything DOM-side of the story: chapter card fades, the
 * progress rail, the top progress bar, and whether the story is on screen.
 */

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ramp = (v, a, b) => clamp((v - a) / (b - a), 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;

/**
 * @param {Array<{id:string, weight:number, sp:[number,number], accent:string}>} chapters
 */
export function createStory(chapters) {
    const storyEl = document.getElementById('story');
    const cards = chapters.map((c) => document.querySelector(`[data-chapter="${c.id}"]`));
    const railLinks = [...document.querySelectorAll('[data-rail] a')];
    const rail = document.querySelector('[data-rail]');
    const bar = document.querySelector('[data-story-progress]');
    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Chapter boundaries in r-space
    const total = chapters.reduce((s, c) => s + c.weight, 0);
    const bounds = [];
    let acc = 0;
    for (const c of chapters) {
        bounds.push([acc / total, (acc + c.weight) / total]);
        acc += c.weight;
    }

    let storyTop = 0;
    let scrollRange = 1;
    function measure() {
        const rect = storyEl.getBoundingClientRect();
        storyTop = rect.top + scrollY;
        scrollRange = Math.max(storyEl.offsetHeight - innerHeight, 1);
    }
    measure();
    addEventListener('resize', measure);
    // Fonts / late layout can shift things
    addEventListener('load', measure);

    /** Raw story progress straight from the scroll position. */
    function targetR() {
        return clamp((scrollY - storyTop) / scrollRange, 0, 1);
    }

    /** True while any part of the story is still behind the content. */
    function isOnScreen() {
        return scrollY < storyTop + storyEl.offsetHeight;
    }

    function locate(r) {
        let i = bounds.findIndex(([a, b]) => r >= a && r < b);
        if (i === -1) i = r <= 0 ? 0 : chapters.length - 1;
        const [a, b] = bounds[i];
        return { i, f: clamp((r - a) / (b - a), 0, 1) };
    }

    function toSp(r) {
        const { i, f } = locate(r);
        const [s0, s1] = chapters[i].sp;
        return lerp(s0, s1, f);
    }

    let lastActive = -1;
    let lastInStory = null;
    let lastTone = null;

    /**
     * Update all DOM-side story state for a (smoothed) progress value.
     * Returns the scene timeline value `sp`.
     */
    function render(r) {
        const last = chapters.length - 1;
        const inStory = scrollY < storyTop + scrollRange + innerHeight * 0.35;

        cards.forEach((el, i) => {
            if (!el) return;
            const [a, b] = bounds[i];
            const f = (r - a) / (b - a);
            const fadeIn = i === 0 ? 1 : ramp(f, 0.02, 0.18);
            const fadeOut = i === last ? 1 : 1 - ramp(f, 0.82, 0.98);
            const o = inStory ? fadeIn * fadeOut : 0;
            el.style.opacity = o.toFixed(3);
            el.style.visibility = o > 0.01 ? 'visible' : 'hidden';
            if (!reduceMotion) {
                const dir = f < 0.5 ? 1 : -1;
                el.style.setProperty('--shift', `${((1 - o) * 22 * dir).toFixed(1)}px`);
            }
            el.toggleAttribute('data-active', o > 0.6);
        });

        const { i } = locate(r);
        if (i !== lastActive) {
            railLinks.forEach((a, j) => {
                if (j === i) a.setAttribute('aria-current', 'step');
                else a.removeAttribute('aria-current');
            });
            lastActive = i;
        }

        if (inStory !== lastInStory) {
            if (rail) rail.style.opacity = inStory ? '1' : '0';
            if (rail) rail.style.pointerEvents = inStory ? '' : 'none';
            if (bar) bar.style.opacity = inStory ? '1' : '0';
            if (inStory) document.body.dataset.storyActive = '';
            else delete document.body.dataset.storyActive;
            dispatchEvent(new Event('story:change'));
            lastInStory = inStory;
        }
        if (bar) bar.style.transform = `scaleX(${r.toFixed(4)})`;

        const sp = toSp(r);
        // Light backdrop in the warehouse and the hardware/console scenes
        const tone = sp < 0.24 || sp > 0.855 ? 'light' : 'dark';
        if (tone !== lastTone) {
            document.body.dataset.sceneTone = tone;
            lastTone = tone;
        }
        return sp;
    }

    // Rail navigation: jump to the middle of a chapter
    railLinks.forEach((a, i) => {
        a.addEventListener('click', (e) => {
            e.preventDefault();
            const [s, eB] = bounds[i];
            const r = i === 0 ? 0 : (s + eB) / 2;
            scrollTo({ top: storyTop + r * scrollRange, behavior: reduceMotion ? 'auto' : 'smooth' });
        });
    });

    return { targetR, render, toSp, isOnScreen, measure };
}
