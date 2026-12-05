/**
 * Level 2 · Control · "Tune it"
 * Tune a PID steering controller so the robot tracks a slalom. The plant
 * (pid.js) has steering lag, a slew limit, sensor noise and a weak wheel,
 * so every term matters. A live plot shows cross-track error; the score is
 * the run's RMS error.
 */

import * as THREE from 'three';
import { createRun, step, rms, track, LENGTH } from './pid.js';
import { disposeMesh } from '../kit.js';

const DT = 1 / 60;
const SIM_SPEED = 2; // simulated seconds per real second, so a run takes ~12 s
const STARS = [0.5, 0.3, 0.2]; // RMS thresholds for 1, 2, 3 stars

export default {
    id: 'tune', layer: 'Control', title: 'Tune it',
    tagline: 'PID steering on a slalom',
    time: 150, scoreLabel: 'Best RMS',
    brief: {
        title: 'Make it follow the line, <em>exactly.</em>',
        text: 'The robot drives a slalom at constant speed. You set the steering controller. The steering lags, the sensor is noisy and one wheel is a little weak, so tune all three terms.',
        how: [
            '<b>Kp</b> pushes back toward the line. Too little drifts, too much oscillates.',
            '<b>Kd</b> damps the overshoot. <b>Ki</b> cancels the weak wheel’s steady offset.',
            'Press <b>Run</b> as often as you like. Your best run counts: under <b>0.20 m</b> RMS earns three stars.',
        ],
    },

    setup(ctx) {
        ctx.show('factory', { workers: false });
        const s = this.s = { gains: { kp: 1.0, ki: 0, kd: 0 }, run: null, best: Infinity, runs: 0, acc: 0, trace: [] };

        // Track line and start/finish gates on the floor
        const pts = [];
        for (let z = 0; z <= LENGTH; z += 0.5) pts.push(new THREE.Vector3(track(z).x, 0.05, z));
        s.line = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.07, 6), new THREE.MeshBasicMaterial({ color: 0x0d0e10, toneMapped: false }));
        const band = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 400, 0.5, 6), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.12, depthWrite: false, toneMapped: false }));
        band.scale.y = 0.05;
        s.band = band;
        ctx.scene.add(s.line, band);
        s.trail = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0xf5b301, toneMapped: false }));
        ctx.scene.add(s.trail);

        const panel = ctx.hud.panel(`
            <p class="g-label">Steering controller · PID on cross-track error</p>
            <div class="g-sliders">
                ${slider('kp', 'Kp', 0, 6, 0.1, s.gains.kp)}
                ${slider('ki', 'Ki', 0, 2, 0.05, s.gains.ki)}
                ${slider('kd', 'Kd', 0, 3, 0.05, s.gains.kd)}
            </div>
            <canvas class="g-plot" width="640" height="200" data-plot aria-label="Cross-track error over time"></canvas>
            <div class="g-buttons">
                <button class="g-btn g-btn--ink" type="button" data-run>Run <kbd>R</kbd></button>
                <button class="g-btn" type="button" data-finish disabled>Finish level</button>
            </div>
            <p class="g-readout" data-readout>Set the gains, then run.</p>`);
        panel.querySelectorAll('input[type=range]').forEach((inp) => {
            inp.addEventListener('input', () => {
                s.gains[inp.name] = +inp.value;
                panel.querySelector(`[data-v="${inp.name}"]`).textContent = (+inp.value).toFixed(2);
            });
        });
        panel.querySelector('[data-run]').addEventListener('click', () => this.start(ctx));
        panel.querySelector('[data-finish]').addEventListener('click', () => ctx.finish(this.result()));
        s.plot = panel.querySelector('[data-plot]');
        s.readout = panel.querySelector('[data-readout]');
        s.finishBtn = panel.querySelector('[data-finish]');
        ctx.hud.objective('Track the slalom with under 0.20 m RMS error');
        ctx.hud.score('–', 'Best RMS');
        this.place(ctx, 0, 0, 0);
        this.drawPlot();
    },

    start(ctx) {
        const s = this.s;
        s.run = createRun({ ...s.gains });
        s.trace = [];
        s.trailPts = [];
        s.runs++;
        s.readout.textContent = `Run ${s.runs} · Kp ${s.gains.kp.toFixed(2)} · Ki ${s.gains.ki.toFixed(2)} · Kd ${s.gains.kd.toFixed(2)}`;
    },

    place(ctx, x, z, th) {
        const g = ctx.deps.amrGroup;
        g.position.set(x, 0, z);
        g.rotation.y = th;
    },

    tick(ctx, dt) {
        const s = this.s;
        if (s.run && !s.run.done) {
            s.acc += dt * SIM_SPEED;
            while (s.acc >= DT && !s.run.done) {
                s.acc -= DT;
                const e = step(s.run, DT);
                s.trace.push(e);
                if (s.trace.length % 3 === 0) s.trailPts.push(new THREE.Vector3(s.run.x, 0.09, s.run.z));
            }
            ctx.robot.speed = 3.2 * SIM_SPEED;
            this.place(ctx, s.run.x, s.run.z, s.run.th);
            s.trail.geometry.dispose();
            s.trail.geometry = new THREE.BufferGeometry().setFromPoints(s.trailPts);
            this.drawPlot();
            if (s.run.done) this.complete(ctx);
        } else {
            ctx.robot.speed = 0;
        }
        const p = ctx.deps.amrGroup.position;
        ctx.camTo(new THREE.Vector3(p.x + 1, 11, p.z - 9), new THREE.Vector3(p.x + 4.5, 0, p.z + 6), 3);
    },

    complete(ctx) {
        const s = this.s;
        const r = rms(s.run);
        if (s.run.off) {
            s.readout.textContent = `Off the track after ${s.run.t.toFixed(1)} s. Try more Kd to damp it, or less Kp.`;
            ctx.hud.toast('Off track', 'bad');
        } else {
            const stars = STARS.filter((t) => r <= t).length;
            s.readout.textContent = `RMS ${r.toFixed(3)} m · max ${s.run.max.toFixed(2)} m · ${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}`;
            if (r < s.best) { s.best = r; ctx.hud.score(`${r.toFixed(3)} m`); ctx.hud.toast('New best run'); }
            s.finishBtn.disabled = false;
            if (stars === 3) ctx.hud.toast('Three-star tuning ★★★');
        }
    },

    drawPlot() {
        const s = this.s, c = s.plot, g = c.getContext('2d');
        const W = c.width, H = c.height, mid = H / 2, scale = H / 2 / 1.2;
        g.clearRect(0, 0, W, H);
        g.fillStyle = 'rgba(34,211,238,0.12)';
        g.fillRect(0, mid - 0.2 * scale, W, 0.4 * scale);
        g.strokeStyle = '#d7d6d0'; g.lineWidth = 1;
        g.beginPath(); g.moveTo(0, mid); g.lineTo(W, mid); g.stroke();
        g.fillStyle = '#7b7d82'; g.font = '20px ui-monospace, monospace';
        g.fillText('+0.2 m', 8, mid - 0.2 * scale - 6);
        if (!s.trace.length) return;
        const n = LENGTH / 3.2 / DT;
        g.strokeStyle = '#0d0e10'; g.lineWidth = 3; g.beginPath();
        s.trace.forEach((e, i) => {
            const x = (i / n) * W, y = mid - Math.max(-1.2, Math.min(1.2, e)) * scale;
            i ? g.lineTo(x, y) : g.moveTo(x, y);
        });
        g.stroke();
    },

    key(ctx, e) { if (e.key === 'r' || e.key === 'R') this.start(ctx); },

    result() {
        const b = this.s.best;
        const stars = Number.isFinite(b) ? STARS.filter((t) => b <= t).length : 0;
        return {
            stars,
            score: Number.isFinite(b) ? `${b.toFixed(3)} m RMS` : 'No clean run',
            note: stars === 3 ? 'Tight tracking. That’s a controller you could ship.' : 'Hint: a little Ki cancels the weak wheel, and Kd lets you push Kp higher.',
        };
    },

    timeUp() { return this.result(); },

    teardown(ctx) {
        const s = this.s;
        [s.line, s.band, s.trail].forEach((m) => disposeMesh(ctx.scene, m));
    },
};

function slider(name, label, min, max, stepv, val) {
    return `<label class="g-slider"><span>${label}</span>
        <input type="range" name="${name}" min="${min}" max="${max}" step="${stepv}" value="${val}" />
        <output data-v="${name}">${val.toFixed(2)}</output></label>`;
}
