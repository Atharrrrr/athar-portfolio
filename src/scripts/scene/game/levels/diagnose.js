/**
 * Level 7 · AI & reliability · "Diagnose it"
 * Predictive maintenance on the fleet. Six robots stream telemetry (motor
 * current, vibration, temperature). An unsupervised anomaly model learns each
 * robot's normal behaviour during a warm-up, then scores every reading as a
 * smoothed deviation from that baseline. A trend fit on the score estimates
 * remaining useful life (RUL). Faults develop over time; harmless transients
 * also happen. You pick the alert threshold (the precision/recall trade-off)
 * and decide who goes to maintenance, or let the model dispatch on its own.
 */

import * as THREE from 'three';
import { fmtTime } from '../kit.js';

const WARMUP = 6;
const FAIL_SCORE = 9;
const HISTORY = 240;           // samples kept per robot (~12 s at 20 Hz)
const STARS = [8, 16, 24];
const NAMES = ['R1', 'R2', 'R3', 'R4', 'R5', 'R6'];
const FAULTS = {
    bearing: { label: 'Bearing wear', ch: 1 },
    thermal: { label: 'Motor overheating', ch: 2 },
    encoder: { label: 'Encoder fault', ch: 0 },
};
const CH = [{ name: 'Current', unit: 'A', base: 3.2, sd: 0.18 }, { name: 'Vibration', unit: 'mm/s', base: 2.0, sd: 0.15 }, { name: 'Temp', unit: '°C', base: 41, sd: 0.6 }];

export default {
    id: 'diagnose', layer: 'AI & reliability', title: 'Diagnose it',
    tagline: 'Anomaly detection and predictive maintenance',
    time: 90, scoreLabel: 'Score',
    brief: {
        title: 'Catch the failure <em>before it happens.</em>',
        text: 'Six robots stream motor current, vibration and temperature. An anomaly model learns what normal looks like for each one, then flags deviations and estimates how long until failure. Faults develop slowly. Glitches come and go.',
        how: [
            'Set the <b>alert threshold</b>. Too low and every glitch is an alarm; too high and you’ll miss real faults.',
            'Press <b>Service</b> to send a robot to maintenance, or turn on <b>Auto</b> and let the model dispatch.',
            'A real fault caught: <b>+3</b> (+2 if caught early). A false alarm: <b>−2</b>. A breakdown: <b>−5</b>.',
        ],
    },

    setup(ctx) {
        const { deps } = ctx;
        ctx.show('factory', { workers: false });
        deps.amrGroup.visible = false;
        deps.twin.group.visible = true;
        ctx.scene.fog.density = 0.0018;
        const s = this.s = {
            t: 0, score: 0, caught: 0, early: 0, falseAlarms: 0, breakdowns: 0, thr: 3, auto: false, nextFault: WARMUP + 3,
            robots: deps.twin.robots.map((tr, i) => ({
                i, tr, name: NAMES[i], color: `#${new THREE.Color(tr.color).getHexString()}`,
                ch: CH.map(() => ({ mean: 0, m2: 0, n: 0, ew: 0 })), vals: [0, 0, 0],
                score: 0, hist: new Float32Array(HISTORY), hp: 0, fault: null, deg: 0, glitch: 0,
                state: 'run', away: 0, phase: Math.random() * 6,
            })),
        };

        const panel = ctx.hud.panel(`
            <div class="g-diag__head">
                <p class="g-label" data-model>Anomaly model · learning normal behaviour…</p>
                <label class="g-slider g-slider--thr"><span>Alert</span><input type="range" min="1.5" max="7" step="0.1" value="${s.thr}" data-thr /><output data-thr-v>${s.thr.toFixed(1)}σ</output></label>
                <button class="g-btn g-toggle" type="button" data-auto aria-pressed="false">Auto-dispatch</button>
            </div>
            <ol class="g-diag">
                ${s.robots.map((r) => `
                <li class="g-diag__row" data-r="${r.i}">
                    <span class="g-diag__name"><i style="background:${r.color}"></i>${r.name}</span>
                    <canvas width="300" height="56" data-plot></canvas>
                    <span class="g-diag__num"><b data-score>0.0</b><small data-rul>RUL —</small></span>
                    <span class="g-diag__tele" data-tele></span>
                    <button class="g-btn g-diag__btn" type="button" data-service>Service</button>
                </li>`).join('')}
            </ol>`);
        panel.classList.add('g-panel--diag');
        s.ui = {
            model: panel.querySelector('[data-model]'), thrV: panel.querySelector('[data-thr-v]'), auto: panel.querySelector('[data-auto]'),
            rows: [...panel.querySelectorAll('[data-r]')].map((row) => ({
                row, plot: row.querySelector('[data-plot]'), score: row.querySelector('[data-score]'), rul: row.querySelector('[data-rul]'),
                tele: row.querySelector('[data-tele]'), btn: row.querySelector('[data-service]'),
            })),
        };
        panel.querySelector('[data-thr]').addEventListener('input', (e) => { s.thr = +e.target.value; s.ui.thrV.textContent = `${s.thr.toFixed(1)}σ`; });
        s.ui.auto.addEventListener('click', () => { s.auto = !s.auto; s.ui.auto.setAttribute('aria-pressed', String(s.auto)); });
        s.ui.rows.forEach((u, i) => u.btn.addEventListener('click', () => this.service(ctx, s.robots[i])));
        ctx.hud.objective('Service failing robots before they break down');
        ctx.hud.score('0');
    },

    /** One telemetry sample for a robot: normal behaviour + fault + glitches. */
    sample(r, t) {
        const load = Math.sin(t * 0.9 + r.phase) * 0.5 + 0.5;
        const n = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
        const v = CH.map((c, k) => c.base + c.sd * n() + (k === 0 ? load * 0.25 : k === 2 ? load * 0.4 : 0));
        if (r.fault) {
            const d = r.deg;
            if (r.fault === 'bearing') v[1] += 2.6 * d * d + d * 0.3 * Math.abs(n());
            if (r.fault === 'thermal') v[2] += 6.5 * d * d + 1.5 * d;
            if (r.fault === 'encoder' && Math.random() < 0.08 + d * 0.6) v[0] += 1.2 + 2.5 * d;
        }
        if (r.glitch > 0) { const k = r.i % 3; v[k] += CH[k].sd * r.gmag; }
        return v;
    },

    tick(ctx, dt, t) {
        const s = this.s;
        s.t += dt;
        ctx.deps.twin.update(dt);
        const learning = s.t < WARMUP;
        if (!learning && !s.learnedShown) { s.learnedShown = true; s.ui.model.textContent = 'Anomaly model · baseline learned · scoring live'; ctx.hud.toast('Model trained on normal behaviour'); }

        // schedule faults once the model is live
        if (!learning && s.t >= s.nextFault) {
            const pool = s.robots.filter((r) => r.state === 'run' && !r.fault);
            if (pool.length) {
                const r = pool[Math.floor(Math.random() * pool.length)];
                r.fault = Object.keys(FAULTS)[Math.floor(Math.random() * 3)];
                r.deg = 0;
                r.rate = 1 / (18 + Math.random() * 10);
            }
            s.nextFault = s.t + 8 + Math.random() * 6;
        }

        // ~20 Hz telemetry
        s.acc = (s.acc || 0) + dt;
        while (s.acc >= 0.05) {
            s.acc -= 0.05;
            for (const r of s.robots) {
                if (r.state !== 'run') continue;
                if (r.fault) r.deg = Math.min(1.05, r.deg + r.rate * 0.05);
                if (!learning && r.glitch <= 0 && Math.random() < 0.003) { r.glitch = 0.2 + Math.random() * 0.3; r.gmag = 4 + Math.random() * 3; }
                r.glitch = Math.max(0, r.glitch - 0.05);
                const v = this.sample(r, s.t);
                r.vals = v;
                let z = 0;
                v.forEach((x, k) => {
                    const c = r.ch[k];
                    if (learning) { // Welford's online mean / variance
                        c.n++; const d = x - c.mean; c.mean += d / c.n; c.m2 += d * (x - c.mean);
                    } else {
                        const sd = Math.sqrt(c.m2 / Math.max(1, c.n - 1)) || 1;
                        c.ew += (Math.abs(x - c.mean) / sd - c.ew) * 0.08; // EWMA of |z|
                        z = Math.max(z, c.ew);
                    }
                });
                r.score = learning ? 0 : Math.max(0, z - 0.8);
                r.hist[r.hp++ % HISTORY] = r.score;
                if (r.fault && r.deg >= 1) this.breakdown(ctx, r);
            }
        }

        for (const r of s.robots) {
            if (r.state !== 'run') {
                r.away -= dt;
                if (r.away <= 0) { r.state = 'run'; r.tr.paused = false; r.ch.forEach((c) => { c.ew = 0; }); }
            } else if (s.auto && !learning && r.score > s.thr) {
                this.service(ctx, r);
            }
        }
        if (!s.frame || ++s.frame % 3 === 0) this.draw(ctx, t);
        s.frame = s.frame || 1;

        ctx.camTo(new THREE.Vector3(18, 120, -62), new THREE.Vector3(0, 0, 8), 2);
    },

    rul(r) {
        // least-squares slope of the last ~6 s of score
        const n = 120; let sx = 0, sy = 0, sxx = 0, sxy = 0, k = 0;
        for (let i = 0; i < n; i++) {
            const idx = (r.hp - n + i + HISTORY * 4) % HISTORY;
            const x = i * 0.05, y = r.hist[idx];
            sx += x; sy += y; sxx += x * x; sxy += x * y; k++;
        }
        const slope = (k * sxy - sx * sy) / (k * sxx - sx * sx);
        if (!(slope > 0.03) || r.score < 1.2) return null;
        return Math.max(0, (FAIL_SCORE - r.score) / slope);
    },

    service(ctx, r) {
        const s = this.s;
        if (r.state !== 'run' || s.t < WARMUP) return;
        const rul = this.rul(r);
        if (r.fault) {
            const early = r.deg < 0.6;
            s.caught++; if (early) s.early++;
            s.score += early ? 5 : 3;
            ctx.hud.toast(`${r.name}: ${FAULTS[r.fault].label} caught${early ? ' early · +5' : ' · +3'}`);
        } else {
            s.falseAlarms++;
            s.score -= 2;
            ctx.hud.toast(`${r.name}: nothing wrong · false alarm −2`, 'bad');
        }
        r.fault = null; r.deg = 0; r.glitch = 0;
        r.state = 'service'; r.away = 6; r.tr.paused = true;
        void rul;
        ctx.hud.score(String(s.score));
    },

    breakdown(ctx, r) {
        const s = this.s;
        s.breakdowns++;
        s.score -= 5;
        ctx.hud.toast(`${r.name} broke down · ${FAULTS[r.fault].label} · −5`, 'bad');
        r.fault = null; r.deg = 0;
        r.state = 'broken'; r.away = 9; r.tr.paused = true;
        ctx.hud.score(String(s.score));
    },

    draw(ctx, t) {
        const s = this.s;
        s.robots.forEach((r, i) => {
            const u = s.ui.rows[i];
            const flagged = r.state === 'run' && r.score > s.thr;
            u.row.dataset.state = r.state === 'run' ? (flagged ? 'alert' : 'ok') : r.state;
            u.score.textContent = r.state === 'run' ? `${r.score.toFixed(1)}σ` : r.state === 'broken' ? 'down' : 'svc';
            const rul = r.state === 'run' ? this.rul(r) : null;
            u.rul.textContent = r.state !== 'run' ? `back in ${fmtTime(r.away)}` : rul === null ? 'RUL —' : `RUL ~${Math.round(rul)} s`;
            u.tele.textContent = `${r.vals[0].toFixed(1)} A · ${r.vals[1].toFixed(1)} mm/s · ${r.vals[2].toFixed(0)}°C`;
            u.btn.disabled = r.state !== 'run' || s.t < WARMUP;
            // 3D ring colour
            const ring = r.tr.ring.material.color;
            if (r.state === 'broken') ring.setHex(0x111111);
            else if (r.state === 'service') ring.setHex(0x9ca3af);
            else if (flagged) ring.setHex(Math.sin(t * 10) > 0 ? 0xef4444 : 0xffffff);
            else ring.setHex(r.tr.color);
            // score plot with threshold
            const c = u.plot, g = c.getContext('2d'), W = c.width, H = c.height, top = 10;
            g.clearRect(0, 0, W, H);
            const y = (v) => H - 4 - Math.min(v, top) / top * (H - 8);
            g.fillStyle = 'rgba(239,68,68,0.08)'; g.fillRect(0, 0, W, y(s.thr));
            g.strokeStyle = '#ef4444'; g.setLineDash([6, 5]); g.lineWidth = 2;
            g.beginPath(); g.moveTo(0, y(s.thr)); g.lineTo(W, y(s.thr)); g.stroke(); g.setLineDash([]);
            g.strokeStyle = r.color; g.lineWidth = 3; g.beginPath();
            for (let k = 0; k < HISTORY; k++) {
                const v = r.hist[(r.hp + k) % HISTORY];
                const x = (k / (HISTORY - 1)) * W;
                k ? g.lineTo(x, y(v)) : g.moveTo(x, y(v));
            }
            g.stroke();
        });
    },

    timeUp() {
        const s = this.s;
        const stars = STARS.filter((n) => s.score >= n).length;
        return {
            stars, score: `${s.score} pts`,
            note: `${s.caught} faults caught (${s.early} early), ${s.falseAlarms} false alarm${s.falseAlarms === 1 ? '' : 's'}, ${s.breakdowns} breakdown${s.breakdowns === 1 ? '' : 's'}. ${s.falseAlarms > s.caught ? 'Raise the threshold: glitches are not faults.' : s.breakdowns ? 'Watch the RUL: a rising trend is the tell.' : 'A well-tuned model.'}`,
        };
    },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        s.robots.forEach((r) => { r.tr.paused = false; r.tr.ring.material.color.setHex(r.tr.color); });
        ctx.deps.twin.group.visible = false;
        ctx.deps.amrGroup.visible = true;
        this.s = null;
    },
};
