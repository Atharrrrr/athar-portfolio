/**
 * journey.js
 * Reads the journey's step blocks ([data-step]) on every frame and reports
 * which scene the stage should show and how far through that step the
 * reader is. Also keeps the DOM side in sync: the active step, the stage's
 * corner labels and the timeline progress line.
 */

import { trackOnce } from '../track.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export function createJourney() {
    const steps = [...document.querySelectorAll('[data-step]')];
    const stage = document.querySelector('[data-stage]');
    const labelEl = document.querySelector('[data-stage-label]');
    const indexEl = document.querySelector('[data-stage-index]');
    const whenEl = document.querySelector('[data-stage-when]');
    const progressEl = document.querySelector('[data-journey-progress]');
    const track = document.querySelector('[data-journey]');

    let visible = true;
    if (stage && 'IntersectionObserver' in window) {
        new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '100px' }).observe(stage);
    }

    let active = -1;
    // phones held upright stack the stage above the text; sideways they split
    const narrow = matchMedia('(max-width: 900px)');
    const sideways = matchMedia('(max-height: 520px) and (orientation: landscape)');

    function update() {
        const line = innerHeight * (narrow.matches && !sideways.matches ? 0.74 : 0.5);
        let i = 0;
        for (let k = 0; k < steps.length; k++) {
            if (steps[k].getBoundingClientRect().top <= line) i = k;
        }
        const rect = steps[i].getBoundingClientRect();
        const f = clamp((line - rect.top) / Math.max(rect.height, 1), 0, 1);

        if (i !== active) {
            steps.forEach((el, k) => el.toggleAttribute('data-active', k === i));
            steps[i].setAttribute('data-seen', '');
            const s = steps[i].dataset;
            if (labelEl) labelEl.textContent = s.sceneLabel || '';
            if (indexEl) indexEl.textContent = `${String(i).padStart(2, '0')} / ${String(steps.length - 1).padStart(2, '0')}`;
            if (whenEl) whenEl.textContent = s.when || '';
            active = i;
            trackOnce('journey', { step: `${String(i).padStart(2, '0')} ${s.sceneLabel || ''}`.trim() });
        }

        if (progressEl && track) {
            const r = track.getBoundingClientRect();
            const p = clamp((line - r.top) / Math.max(r.height, 1), 0, 1);
            progressEl.style.transform = `scaleY(${p.toFixed(4)})`;
        }

        return { scene: steps[i].dataset.scene, f, index: i, visible };
    }

    return { update };
}
