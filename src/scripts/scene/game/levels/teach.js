/**
 * Level 8 · AI · "Teach it"
 * Behaviour cloning in the browser. You drive the robot round a track; it
 * records what its range sensors see and how you steer. A small neural
 * network (9 inputs → 12 tanh → 1) is trained on those demonstrations with
 * mini-batch gradient descent, live, and then drives the track on its own.
 */

import * as THREE from 'three';
import { pbrMaterial } from '../../assets.js';

const R = 8, L = 10, HALF = 2.6;            // stadium track: radius, half straight length, half width
const RAYS = 9, FOV = Math.PI * 0.9, RANGE = 9;
const SPEED = 4.6, TURN = 1.9;
const NEED = 360;                           // samples before training
const DEPLOY_TIME = 45;
const H = 12;

/** Signed distance of (x, z) from the track centreline (+ = outside). */
function offset(x, z) {
    if (Math.abs(z) <= L) return Math.abs(x) - R;
    return Math.hypot(x, z - Math.sign(z) * L) - R;
}
/** Progress 0..1 around the loop (arc length), starting on the right-hand straight. */
function progress(x, z) {
    const P = 4 * L + 2 * Math.PI * R;
    let d;
    if (Math.abs(z) <= L) d = x > 0 ? z + L : 2 * L + Math.PI * R + (L - z);
    else if (z > L) d = 2 * L + Math.atan2(z - L, x) * R;
    else d = 4 * L + Math.PI * R + (Math.atan2(z + L, x) + Math.PI) * R;
    return d / P;
}

// ── a tiny MLP with Adam ────────────────────────────────────────────────────
function createNet() {
    const rnd = () => (Math.random() * 2 - 1);
    const W1 = Array.from({ length: H }, () => Array.from({ length: RAYS + 1 }, () => rnd() * Math.sqrt(1 / RAYS)));
    const W2 = Array.from({ length: H + 1 }, () => rnd() * Math.sqrt(1 / H));
    const params = [...W1.flat(), ...W2];
    const m = new Float64Array(params.length), v = new Float64Array(params.length);
    let step = 0;
    const net = {
        W1, W2, hidden: new Float64Array(H),
        forward(x) {
            for (let j = 0; j < H; j++) {
                let s = W1[j][RAYS];
                for (let i = 0; i < RAYS; i++) s += W1[j][i] * x[i];
                this.hidden[j] = Math.tanh(s);
            }
            let o = W2[H];
            for (let j = 0; j < H; j++) o += W2[j] * this.hidden[j];
            return o;
        },
        /** One Adam step on a mini-batch. Returns mean squared error. */
        train(batch, lr = 0.01) {
            const g1 = W1.map((r) => r.map(() => 0)), g2 = new Array(H + 1).fill(0);
            let loss = 0;
            for (const [x, y] of batch) {
                const o = this.forward(x);
                const d = (o - y) / batch.length;
                loss += (o - y) ** 2;
                for (let j = 0; j < H; j++) {
                    g2[j] += d * this.hidden[j];
                    const dh = d * W2[j] * (1 - this.hidden[j] ** 2);
                    for (let i = 0; i < RAYS; i++) g1[j][i] += dh * x[i];
                    g1[j][RAYS] += dh;
                }
                g2[H] += d;
            }
            step++;
            const grads = [...g1.flat(), ...g2];
            let k = 0;
            const upd = (g) => {
                m[k] = 0.9 * m[k] + 0.1 * g; v[k] = 0.999 * v[k] + 0.001 * g * g;
                const mh = m[k] / (1 - 0.9 ** step), vh = v[k] / (1 - 0.999 ** step);
                const u = lr * mh / (Math.sqrt(vh) + 1e-8); k++; return u;
            };
            for (let j = 0; j < H; j++) for (let i = 0; i <= RAYS; i++) W1[j][i] -= upd(grads[k]);
            for (let j = 0; j <= H; j++) W2[j] -= upd(grads[k]);
            return loss / batch.length;
        },
    };
    return net;
}

export default {
    id: 'teach', layer: 'AI · learning', title: 'Teach it',
    pad: 'steer',
    tagline: 'Behaviour cloning: train a neural net to drive',
    time: null, scoreLabel: 'Laps',
    brief: {
        title: 'Show it how. <em>Let it learn.</em>',
        text: 'Drive a few laps and the robot records what its nine range sensors see and how you steer. A small neural network trains on your demonstrations, right here in the browser, then takes the wheel.',
        how: [
            '<b>1 · Demonstrate.</b> Steer with <kbd>A</kbd> <kbd>D</kbd> (it drives itself forward). Smooth, centred driving makes better data.',
            '<b>2 · Train.</b> Watch the loss fall as the network fits your steering. Mirrored copies of each sample double the data.',
            '<b>3 · Deploy.</b> The network drives for 45 s. Laps count; crashes cost. Bad teacher, bad student.',
        ],
    },

    setup(ctx) {
        ctx.show('none', { robotVisible: true });
        const s = this.s = { phase: 'demo', data: [], steer: 0, pTrack: 0, laps: 0, crashes: 0, t: 0, net: null, losses: [], epoch: 0, rec: 0, lastProg: null };
        const root = s.root = new THREE.Group();
        ctx.scene.add(root);

        // ground and track
        const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120), pbrMaterial('yard', [24, 24]));
        ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);
        const ring = (rad, y, color, w) => {
            const pts = [];
            const n = 160, P = 4 * L + 2 * Math.PI * rad;
            for (let i = 0; i <= n; i++) {
                const d = (i / n) * P;
                if (d < 2 * L) pts.push(new THREE.Vector3(rad, y, -L + d));
                else if (d < 2 * L + Math.PI * rad) { const a = (d - 2 * L) / rad; pts.push(new THREE.Vector3(rad * Math.cos(a), y, L + rad * Math.sin(a))); }
                else if (d < 4 * L + Math.PI * rad) pts.push(new THREE.Vector3(-rad, y, L - (d - 2 * L - Math.PI * rad)));
                else { const a = Math.PI + (d - 4 * L - Math.PI * rad) / rad; pts.push(new THREE.Vector3(rad * Math.cos(a), y, -L + rad * Math.sin(a))); }
            }
            return pts;
        };
        // asphalt band
        const outer = ring(R + HALF, 0.01), inner = ring(R - HALF, 0.01);
        const pos = [], idx = [], uvs = [];
        outer.forEach((p, i) => { pos.push(p.x, p.y, p.z, inner[i].x, inner[i].y, inner[i].z); uvs.push(0, i * 0.02, 1, i * 0.02); if (i < outer.length - 1) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); } });
        const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); bg.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); bg.setIndex(idx); bg.computeVertexNormals();
        const band = new THREE.Mesh(bg, pbrMaterial('road', [1, 40], { side: THREE.DoubleSide }));
        band.receiveShadow = true; root.add(band);
        // kerbs
        const kerbGeo = new THREE.BoxGeometry(0.5, 0.35, 0.9);
        const red = new THREE.MeshStandardMaterial({ color: 0xd9483b }), white = new THREE.MeshStandardMaterial({ color: 0xf5f4f0 });
        [outer, inner].forEach((line) => line.forEach((p, i) => {
            if (i % 2) return;
            const q = line[Math.min(i + 1, line.length - 1)];
            const k = new THREE.Mesh(kerbGeo, (i / 2) % 2 ? red : white);
            k.position.set(p.x, 0.17, p.z); k.lookAt(q.x, 0.17, q.z); k.castShadow = true;
            root.add(k);
        }));
        // centre dashes and start line
        ring(R, 0.02).forEach((p, i, a) => {
            if (i % 4) return;
            const d = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.8), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
            d.rotation.x = -Math.PI / 2; d.position.copy(p);
            const q = a[Math.min(i + 1, a.length - 1)]; d.rotation.z = -Math.atan2(q.x - p.x, q.z - p.z);
            root.add(d);
        });
        const start = new THREE.Mesh(new THREE.PlaneGeometry(HALF * 2, 0.6), new THREE.MeshBasicMaterial({ color: 0xf5b301, toneMapped: false }));
        start.rotation.x = -Math.PI / 2; start.position.set(R, 0.025, 0); root.add(start);

        // wall segments for ray casting
        s.walls = [];
        [outer, inner].forEach((line) => { for (let i = 0; i < line.length - 1; i++) s.walls.push([line[i].x, line[i].z, line[i + 1].x, line[i + 1].z]); });

        // live sensor rays
        s.rayPos = new Float32Array(RAYS * 6);
        const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(s.rayPos, 3));
        s.rays = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x22d3ee, toneMapped: false }));
        s.rays.frustumCulled = false;
        root.add(s.rays);

        const panel = ctx.hud.panel(`
            <ol class="g-steps">
                <li data-step="demo" class="is-on"><b>1</b> Demonstrate</li>
                <li data-step="train"><b>2</b> Train</li>
                <li data-step="deploy"><b>3</b> Deploy</li>
            </ol>
            <div class="g-teach">
                <canvas class="g-nn" width="560" height="300" data-nn aria-label="Neural network with live activations"></canvas>
                <canvas class="g-plot" width="560" height="140" data-loss aria-label="Training loss"></canvas>
            </div>
            <div class="g-meter"><span data-bar style="transform:scaleX(0)"></span></div>
            <p class="g-readout" data-msg>Drive a clean lap or two. Samples: 0 / ${NEED}</p>
            <div class="g-buttons">
                <button class="g-btn g-btn--ink" type="button" data-train disabled>Train network</button>
                <button class="g-btn" type="button" data-deploy disabled>Deploy</button>
            </div>`);
        panel.classList.add('g-panel--teach');
        s.ui = Object.fromEntries(['nn', 'loss', 'bar', 'msg', 'train', 'deploy'].map((k) => [k, panel.querySelector(`[data-${k}]`)]));
        s.steps = [...panel.querySelectorAll('[data-step]')];
        s.ui.train.addEventListener('click', () => this.startTraining(ctx));
        s.ui.deploy.addEventListener('click', () => this.startDeploy(ctx));
        ctx.hud.objective('Teach the robot to drive the loop');
        ctx.hud.score('0', 'Laps');
        s.net = createNet();
        this.respawn(ctx, 0);
        this.drawLoss();
    },

    setPhase(p) {
        this.s.phase = p;
        this.s.steps.forEach((li) => li.classList.toggle('is-on', li.dataset.step === p));
    },

    respawn(ctx, prog) {
        const g = ctx.deps.amrGroup;
        // put the robot back on the centreline, facing along the track
        const P = 4 * L + 2 * Math.PI * R, d = (prog % 1) * P;
        let x, z, h;
        if (d < 2 * L) { x = R; z = -L + d; h = 0; }
        else if (d < 2 * L + Math.PI * R) { const a = (d - 2 * L) / R; x = R * Math.cos(a); z = L + R * Math.sin(a); h = Math.atan2(-Math.sin(a), Math.cos(a)); }
        else if (d < 4 * L + Math.PI * R) { x = -R; z = L - (d - 2 * L - Math.PI * R); h = Math.PI; }
        else { const a = Math.PI + (d - 4 * L - Math.PI * R) / R; x = R * Math.cos(a); z = -L + R * Math.sin(a); h = Math.atan2(-Math.sin(a), Math.cos(a)); }
        g.position.set(x, 0, z);
        g.rotation.set(0, h, 0);
        this.s.steer = 0;
    },

    sense(g) {
        const s = this.s, out = new Array(RAYS);
        for (let i = 0; i < RAYS; i++) {
            const a = g.rotation.y + (i / (RAYS - 1) - 0.5) * FOV;
            const dx = Math.sin(a), dz = Math.cos(a);
            let best = RANGE;
            for (const [x1, z1, x2, z2] of s.walls) {
                const ex = x2 - x1, ez = z2 - z1;
                const den = dx * ez - dz * ex;
                if (Math.abs(den) < 1e-9) continue;
                const t = ((x1 - g.position.x) * ez - (z1 - g.position.z) * ex) / den;
                const u = ((x1 - g.position.x) * dz - (z1 - g.position.z) * dx) / den;
                if (t > 0 && t < best && u >= 0 && u <= 1) best = t;
            }
            out[i] = best;
            s.rayPos.set([g.position.x, 0.6, g.position.z, g.position.x + dx * best, 0.3, g.position.z + dz * best], i * 6);
        }
        s.rays.geometry.attributes.position.needsUpdate = true;
        return out.map((d) => d / RANGE);
    },

    startTraining(ctx) {
        const s = this.s;
        if (s.data.length < NEED) return;
        this.setPhase('train');
        s.ui.train.disabled = true;
        // mirror augmentation: flip the sensor fan, negate steering
        s.set = [...s.data, ...s.data.map(([x, y]) => [[...x].reverse(), -y])];
        s.epoch = 0; s.losses = [];
        s.ui.msg.textContent = `Training on ${s.set.length} samples (incl. mirrored)…`;
    },

    startDeploy(ctx) {
        const s = this.s;
        this.setPhase('deploy');
        s.ui.deploy.disabled = true;
        s.t = 0; s.laps = 0; s.crashes = 0; s.lastProg = null;
        this.respawn(ctx, 0);
        ctx.hud.score('0', 'Laps');
        ctx.hud.toast('The network has the wheel');
    },

    tick(ctx, dt) {
        const s = this.s, g = ctx.deps.amrGroup;
        const x = this.sense(g);

        if (s.phase === 'train') {
            // a few epochs per frame so the loss curve animates
            for (let k = 0; k < 3 && s.epoch < 160; k++, s.epoch++) {
                const shuffled = s.set.slice().sort(() => Math.random() - 0.5);
                let tot = 0, nb = 0;
                for (let i = 0; i < shuffled.length; i += 32) { tot += s.net.train(shuffled.slice(i, i + 32), 0.006); nb++; }
                s.losses.push(tot / nb);
            }
            this.drawLoss();
            s.ui.msg.textContent = `Epoch ${s.epoch} / 160 · loss ${s.losses[s.losses.length - 1].toFixed(4)}`;
            if (s.epoch >= 160) {
                s.phase = 'trained';
                s.ui.deploy.disabled = false;
                s.ui.msg.textContent = `Trained. Final loss ${s.losses[s.losses.length - 1].toFixed(4)}. Deploy it.`;
                ctx.hud.toast('Network trained');
            }
            this.drawNet(x, s.net.forward(x));
            ctx.robot.speed = 0;
            this.cam(ctx);
            return;
        }
        if (s.phase === 'trained') { this.drawNet(x, s.net.forward(x)); ctx.robot.speed = 0; this.cam(ctx); return; }

        let steer;
        if (s.phase === 'deploy') {
            steer = Math.max(-1, Math.min(1, s.net.forward(x)));
        } else {
            const want = (ctx.input.left ? 1 : 0) - (ctx.input.right ? 1 : 0);
            s.steer += (want - s.steer) * Math.min(1, dt * 5);
            steer = s.steer;
        }
        g.rotation.y += steer * TURN * dt;
        g.position.x += Math.sin(g.rotation.y) * SPEED * dt;
        g.position.z += Math.cos(g.rotation.y) * SPEED * dt;
        ctx.robot.speed = SPEED;
        const p = progress(g.position.x, g.position.z);

        if (s.phase === 'demo') {
            s.rec += dt;
            if (s.rec >= 0.05) { s.rec = 0; s.data.push([x, steer]); }
        }

        // crash: off the tarmac
        if (Math.abs(offset(g.position.x, g.position.z)) > HALF - 0.55) {
            if (s.phase === 'demo') { s.data.splice(Math.max(0, s.data.length - 20)); ctx.hud.toast('Off track · last second of data dropped', 'bad'); }
            else { s.crashes++; ctx.hud.toast('Crash · respawned', 'bad'); }
            this.respawn(ctx, p);
            s.lastProg = null;
        }

        // laps (deploy)
        if (s.phase === 'deploy') {
            if (s.lastProg !== null && s.lastProg > 0.9 && p < 0.1) { s.laps++; ctx.hud.score(String(s.laps)); ctx.hud.toast(`Lap ${s.laps}`); }
            s.lastProg = p;
            s.t += dt;
            s.ui.msg.textContent = `Autonomous · ${Math.ceil(DEPLOY_TIME - s.t)} s left · ${s.laps} lap${s.laps === 1 ? '' : 's'} · ${s.crashes} crash${s.crashes === 1 ? '' : 'es'}`;
            if (s.t >= DEPLOY_TIME) { ctx.finish(this.result()); return; }
        } else {
            const n = s.data.length;
            s.ui.bar.style.transform = `scaleX(${Math.min(1, n / NEED)})`;
            s.ui.msg.textContent = n < NEED ? `Drive a clean lap or two. Samples: ${n} / ${NEED}` : `Enough data (${n}). Keep driving for more, or train.`;
            s.ui.train.disabled = n < NEED;
        }
        this.drawNet(x, steer);
        this.cam(ctx);
    },

    cam(ctx) {
        const g = ctx.deps.amrGroup.position;
        // frame the track to the right of the panel (+x is screen-left from here)
        const ox = innerWidth > 760 ? 7.5 : 0;
        ctx.camTo(new THREE.Vector3(ox + g.x * 0.12, 36, g.z * 0.15 - 24), new THREE.Vector3(ox + g.x * 0.12, 0, g.z * 0.15 + 1), 2.5);
    },

    drawNet(x, out) {
        const s = this.s, c = s.ui.nn, gx = c.getContext('2d'), W = c.width, Hh = c.height;
        gx.clearRect(0, 0, W, Hh);
        const net = s.net;
        net.forward(x);
        const col = (v) => (v >= 0 ? `rgba(245,179,1,${Math.min(1, Math.abs(v))})` : `rgba(34,211,238,${Math.min(1, Math.abs(v))})`);
        const X0 = 70, X1 = W / 2, X2 = W - 70;
        const yi = (i) => 22 + i * ((Hh - 44) / (RAYS - 1));
        const yh = (j) => 16 + j * ((Hh - 32) / (H - 1));
        for (let j = 0; j < H; j++) for (let i = 0; i < RAYS; i++) {
            const w = net.W1[j][i];
            gx.strokeStyle = w >= 0 ? `rgba(245,179,1,${Math.min(0.6, Math.abs(w) * 0.35)})` : `rgba(34,211,238,${Math.min(0.6, Math.abs(w) * 0.35)})`;
            gx.lineWidth = 1.2; gx.beginPath(); gx.moveTo(X0, yi(i)); gx.lineTo(X1, yh(j)); gx.stroke();
        }
        for (let j = 0; j < H; j++) {
            const w = net.W2[j];
            gx.strokeStyle = w >= 0 ? `rgba(245,179,1,${Math.min(0.8, Math.abs(w) * 0.5)})` : `rgba(34,211,238,${Math.min(0.8, Math.abs(w) * 0.5)})`;
            gx.lineWidth = 2; gx.beginPath(); gx.moveTo(X1, yh(j)); gx.lineTo(X2, Hh / 2); gx.stroke();
        }
        gx.font = '600 16px ui-monospace, Menlo, monospace'; gx.fillStyle = '#7b7d82';
        gx.fillText('sensors', 4, 14); gx.fillText('hidden', X1 - 26, Hh - 2); gx.fillText('steer', X2 - 18, Hh / 2 - 24);
        for (let i = 0; i < RAYS; i++) {
            gx.fillStyle = '#e8e8e4'; gx.fillRect(8, yi(i) - 6, 50, 12);
            gx.fillStyle = '#22d3ee'; gx.fillRect(8, yi(i) - 6, 50 * x[i], 12);
            gx.beginPath(); gx.arc(X0, yi(i), 7, 0, 7); gx.fillStyle = '#0d0e10'; gx.fill();
        }
        for (let j = 0; j < H; j++) { gx.beginPath(); gx.arc(X1, yh(j), 8, 0, 7); gx.fillStyle = col(net.hidden[j]); gx.fill(); gx.strokeStyle = '#0d0e10'; gx.lineWidth = 1.5; gx.stroke(); }
        gx.beginPath(); gx.arc(X2, Hh / 2, 13, 0, 7); gx.fillStyle = col(out); gx.fill(); gx.strokeStyle = '#0d0e10'; gx.lineWidth = 2; gx.stroke();
        gx.fillStyle = '#0d0e10'; gx.fillText(out >= 0 ? `← ${out.toFixed(2)}` : `${(-out).toFixed(2)} →`, X2 - 30, Hh / 2 + 34);
    },

    drawLoss() {
        const s = this.s, c = s.ui.loss, g = c.getContext('2d'), W = c.width, Hh = c.height;
        g.clearRect(0, 0, W, Hh);
        if (!s.losses.length) { g.fillStyle = '#9a9ca0'; g.font = '500 20px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText('Training loss appears here once you train', W / 2, Hh / 2 + 6); g.textAlign = 'left'; return; }
        const max = Math.max(...s.losses) || 1;
        g.strokeStyle = '#d7d6d0'; g.beginPath(); g.moveTo(0, Hh - 1); g.lineTo(W, Hh - 1); g.stroke();
        g.strokeStyle = '#0d0e10'; g.lineWidth = 3; g.beginPath();
        s.losses.forEach((l, i) => { const x = (i / 159) * W, y = Hh - 6 - (l / max) * (Hh - 24); i ? g.lineTo(x, y) : g.moveTo(x, y); });
        g.stroke();
        g.fillStyle = '#7b7d82'; g.font = '600 18px ui-monospace, Menlo, monospace'; g.fillText('training loss (MSE)', 8, 18);
    },

    result() {
        const s = this.s;
        const stars = s.laps >= 2 && s.crashes === 0 ? 3 : s.laps >= 2 ? 2 : s.laps >= 1 ? 1 : 0;
        return { stars, score: `${s.laps} lap${s.laps === 1 ? '' : 's'}`, note: `${s.crashes} crash${s.crashes === 1 ? '' : 'es'} in 45 s of autonomous driving, after training on ${s.data.length * 2} samples. ${stars < 3 ? 'Smoother, centred demonstrations make a better driver.' : 'A well-taught student.'}` };
    },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        ctx.scene.remove(s.root);
        s.root.traverse((o) => { if (o.isMesh || o.isLineSegments) { o.geometry.dispose(); } });
        this.s = null;
    },
};
export { createNet, offset, progress };
