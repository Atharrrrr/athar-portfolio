/**
 * Level 4 · Manipulation · "Pick it"
 * Beyond mobile robots: a 4-axis arm sorts boxes off a moving conveyor.
 * Click a box: the arm predicts where the box will be, solves inverse
 * kinematics for that point and intercepts it. Then send it to Pass or
 * Reject. Defective boxes must not ship.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { pbrMaterial } from '../../assets.js';

const L1 = 2.0, L2 = 1.8, H0 = 1.0, G = 0.55;   // link lengths, shoulder height, gripper length
const BELT_Z = 2.4, BELT_Y = 0.78, BOX = 0.46;
const PASS = new THREE.Vector3(2.7, 0, -1.4), REJECT = new THREE.Vector3(-2.7, 0, -1.4);
const STARS = [60, 120, 180];

const smooth = (t) => t * t * (3 - 2 * t);

/** Analytic IK: world point for the gripper tip → joint angles. */
function ik(p) {
    const yaw = Math.atan2(p.x, p.z);
    const r = Math.hypot(p.x, p.z);
    const dy = p.y + G - H0;
    const reach = Math.hypot(r, dy);
    const D = (r * r + dy * dy - L1 * L1 - L2 * L2) / (2 * L1 * L2);
    const ok = reach <= L1 + L2 - 0.05 && reach >= Math.abs(L1 - L2) + 0.05;
    const e = Math.acos(Math.max(-1, Math.min(1, D)));
    const s = Math.atan2(dy, r) + Math.atan2(L2 * Math.sin(e), L1 + L2 * Math.cos(e));
    return { yaw, s, e, ok };
}

export default {
    id: 'arm', layer: 'Manipulation', title: 'Pick it',
    tagline: 'Inverse kinematics on a moving belt',
    time: 60, scoreLabel: 'Score',
    brief: {
        title: 'Robots don’t all <em>have wheels.</em>',
        text: 'A 4-axis arm sorts boxes coming down a conveyor. You choose which box to pick; the arm predicts where it will be, solves inverse kinematics and intercepts it.',
        how: [
            '<b>Click a box</b> inside the reach envelope to pick it.',
            'Then send it to <b>Pass</b> (<kbd>A</kbd>) or <b>Reject</b> (<kbd>D</kbd>), or click a bin. Red-striped boxes are defective.',
            '+10 for a correct sort, −10 for a wrong one, −5 for a good box missed, −15 if a defect ships.',
        ],
    },

    setup(ctx) {
        ctx.show('none', { robotVisible: false });
        const s = this.s = { boxes: [], t: 0, spawnIn: 0.5, score: 0, sorted: 0, wrong: 0, missed: 0, shipped: 0, phase: 'idle', held: null, joints: { yaw: 0, s: 1.1, e: 2.0, w: 0 }, belt: 0 };
        const root = s.root = new THREE.Group();
        ctx.scene.add(root);

        const mat = (c, o = {}) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, metalness: 0.15, ...o });
        const floor = new THREE.Mesh(new THREE.CircleGeometry(18, 64), pbrMaterial('floor', [6, 6], { roughness: 0.9 }));
        floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; root.add(floor);

        // reach envelope on the floor
        const maxR = Math.sqrt((L1 + L2 - 0.1) ** 2 - (BELT_Y + BOX + G - H0) ** 2);
        s.maxX = Math.sqrt(maxR * maxR - BELT_Z * BELT_Z);
        const env = new THREE.Mesh(new THREE.RingGeometry(maxR - 0.04, maxR, 96), new THREE.MeshBasicMaterial({ color: 0x0d0e10, transparent: true, opacity: 0.35, toneMapped: false }));
        env.rotation.x = -Math.PI / 2; env.position.y = 0.01; root.add(env);

        // conveyor with a scrolling belt texture
        const cv = document.createElement('canvas'); cv.width = 64; cv.height = 16;
        const g2 = cv.getContext('2d'); g2.fillStyle = '#2c2f34'; g2.fillRect(0, 0, 64, 16); g2.fillStyle = '#3a3e44'; for (let i = 0; i < 64; i += 16) g2.fillRect(i, 0, 6, 16);
        s.beltTex = new THREE.CanvasTexture(cv); s.beltTex.wrapS = THREE.RepeatWrapping; s.beltTex.repeat.set(18, 1);
        const belt = new THREE.Mesh(new THREE.BoxGeometry(19, 0.08, 1.3), [mat(0x2c2f34), mat(0x2c2f34), new THREE.MeshStandardMaterial({ map: s.beltTex, roughness: 0.8 }), mat(0x2c2f34), mat(0x2c2f34), mat(0x2c2f34)]);
        belt.position.set(0, BELT_Y - 0.04, BELT_Z); belt.receiveShadow = true; root.add(belt);
        const frame = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.7, 1.5), mat(0xd9d6cf));
        frame.position.set(0, (BELT_Y - 0.08) / 2, BELT_Z); frame.castShadow = true; root.add(frame);
        const zone = new THREE.Mesh(new THREE.PlaneGeometry(s.maxX * 2, 1.3), new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
        zone.rotation.x = -Math.PI / 2; zone.position.set(0, BELT_Y + 0.005, BELT_Z); root.add(zone);

        // bins
        s.bins = [[PASS, 0x0e9f6e, 'Pass', 'pass'], [REJECT, 0xd9483b, 'Reject', 'reject']].map(([p, c, name, kind]) => {
            const b = new THREE.Group();
            const wall = (w, d, x, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.7, d), mat(0xf5f4f0)); m.position.set(x, 0.35, z); m.castShadow = true; m.receiveShadow = true; b.add(m); };
            wall(1.6, 0.08, 0, -0.8); wall(1.6, 0.08, 0, 0.8); wall(0.08, 1.6, -0.8, 0); wall(0.08, 1.6, 0.8, 0);
            const rim = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.06, 1.7), mat(c)); rim.position.y = 0.72; b.add(rim);
            const hole = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.08, 1.5), mat(0xf5f4f0)); hole.position.y = 0.73; b.add(hole);
            const el = document.createElement('div'); el.className = 'g-tag'; el.style.setProperty('--c', `#${new THREE.Color(c).getHexString()}`); el.textContent = name;
            const lab = new CSS2DObject(el); lab.position.set(0, 1.3, 0); b.add(lab);
            b.position.copy(p); b.userData.kind = kind; root.add(b);
            return b;
        });

        // the arm
        const yellow = mat(0xf2c230, { roughness: 0.45 }), dark = mat(0x2a2d33);
        const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 32), dark); base.position.y = 0.25; base.castShadow = true; root.add(base);
        const turret = s.turret = new THREE.Group(); turret.position.y = 0.5; root.add(turret);
        const tcap = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.5, 0.5, 32), yellow); tcap.position.y = 0.25; tcap.castShadow = true; turret.add(tcap);
        const shoulder = s.shoulder = new THREE.Group(); shoulder.position.y = H0 - 0.5; turret.add(shoulder);
        const link = (len, r) => { const m = new THREE.Mesh(new THREE.BoxGeometry(r, r, len), yellow); m.position.z = len / 2; m.castShadow = true; return m; };
        const joint = (r) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, r * 1.6, 24), dark); m.rotation.z = Math.PI / 2; m.castShadow = true; return m; };
        shoulder.add(joint(0.26), link(L1, 0.28));
        const elbow = s.elbow = new THREE.Group(); elbow.position.z = L1; shoulder.add(elbow);
        elbow.add(joint(0.22), link(L2, 0.22));
        const wrist = s.wrist = new THREE.Group(); wrist.position.z = L2; elbow.add(wrist);
        wrist.add(joint(0.16));
        const palm = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.14, 0.2), dark); palm.position.z = 0.2; wrist.add(palm);
        s.fingers = [-1, 1].map((sgn) => { const f = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.14, 0.34), dark); f.position.set(sgn * 0.3, 0, 0.42); wrist.add(f); return f; });

        const panel = ctx.hud.panel(`
            <p class="g-label">Arm state · <span data-phase>idle</span></p>
            <dl class="g-stats">
                <div><dt>Base</dt><dd data-j0>0°</dd></div>
                <div><dt>Shoulder</dt><dd data-j1>0°</dd></div>
                <div><dt>Elbow</dt><dd data-j2>0°</dd></div>
                <div><dt>Sorted</dt><dd data-sorted>0</dd></div>
            </dl>
            <div class="g-buttons">
                <button class="g-btn" type="button" data-bin="pass">← Pass <kbd>A</kbd></button>
                <button class="g-btn" type="button" data-bin="reject">Reject → <kbd>D</kbd></button>
            </div>`);
        s.ui = { phase: panel.querySelector('[data-phase]'), j: [0, 1, 2].map((i) => panel.querySelector(`[data-j${i}]`)), sorted: panel.querySelector('[data-sorted]') };
        panel.querySelectorAll('[data-bin]').forEach((b) => b.addEventListener('click', () => this.place(ctx, b.dataset.bin)));
        ctx.hud.objective('Pick boxes off the belt and sort them');
        this.setJoints(s.joints);
    },

    setJoints(j) {
        const s = this.s;
        s.turret.rotation.y = j.yaw;
        s.shoulder.rotation.x = -j.s;
        s.elbow.rotation.x = j.e;
        s.wrist.rotation.x = j.s - j.e + Math.PI / 2;
    },

    moveTo(target, dur, next) {
        const s = this.s;
        s.move = { from: { ...s.joints }, to: target, t: 0, dur, next };
    },

    spawn(ctx) {
        const s = this.s;
        const bad = Math.random() < 0.28;
        const m = new THREE.Mesh(new THREE.BoxGeometry(BOX, BOX, BOX), new THREE.MeshStandardMaterial({ color: bad ? 0xe9e4da : 0xc9a77c, roughness: 0.8 }));
        if (bad) {
            const stripe = new THREE.Mesh(new THREE.BoxGeometry(BOX + 0.01, 0.1, BOX + 0.01), new THREE.MeshStandardMaterial({ color: 0xd9483b, roughness: 0.6 }));
            m.add(stripe);
        } else {
            const tape = new THREE.Mesh(new THREE.BoxGeometry(BOX + 0.01, BOX + 0.01, 0.09), new THREE.MeshStandardMaterial({ color: 0xe8dcc3 }));
            m.add(tape);
        }
        m.castShadow = true;
        m.position.set(-7.2, BELT_Y + BOX / 2, BELT_Z);
        m.rotation.y = (Math.random() - 0.5) * 0.3;
        m.userData = { bad, state: 'belt' };
        s.root.add(m);
        s.boxes.push(m);
    },

    speed() { return 0.9 + Math.min(1, this.s.t / 60) * 0.8; },

    pointer(ctx, ray) {
        const s = this.s;
        if (s.phase === 'hold') {
            const hit = ray.intersectObjects(s.bins, true)[0];
            if (hit) { let o = hit.object; while (o && !o.userData.kind) o = o.parent; if (o) this.place(ctx, o.userData.kind); }
            return;
        }
        const hit = ray.intersectObjects(s.boxes.filter((b) => b.userData.state === 'belt'), true)[0];
        if (!hit) return;
        let box = hit.object; while (box.parent && !box.userData.state) box = box.parent;
        if (s.phase !== 'idle') { ctx.hud.toast('Arm busy', 'bad'); return; }
        // intercept: where will the box be when the gripper arrives?
        const T = 0.75;
        const x = box.position.x + this.speed() * T;
        if (Math.abs(x) > s.maxX) { ctx.hud.toast(x < 0 ? 'Not in reach yet' : 'Out of reach', 'bad'); return; }
        const sol = ik(new THREE.Vector3(x, BELT_Y + BOX + 0.25, BELT_Z));
        if (!sol.ok) { ctx.hud.toast('Out of reach', 'bad'); return; }
        box.userData.state = 'target';
        s.target = box;
        s.phase = 'reach';
        this.moveTo({ ...sol }, T, () => { s.phase = 'descend'; s.descendT = 0; });
    },

    place(ctx, kind) {
        const s = this.s;
        if (s.phase !== 'hold' || !s.held) return;
        s.phase = 'place';
        s.dest = kind;
        const p = kind === 'pass' ? PASS : REJECT;
        const sol = ik(new THREE.Vector3(p.x, 1.15, p.z));
        this.moveTo({ ...sol }, 0.55, () => this.release(ctx));
    },

    release(ctx) {
        const s = this.s, box = s.held;
        s.held = null;
        const wp = new THREE.Vector3(); box.getWorldPosition(wp);
        s.root.attach(box);
        box.userData.state = 'drop';
        box.userData.dropTo = (s.dest === 'pass' ? PASS : REJECT).clone().setY(0.3);
        const correct = (s.dest === 'reject') === box.userData.bad;
        if (correct) { s.score += 10; s.sorted++; ctx.hud.toast(box.userData.bad ? 'Defect caught · +10' : 'Sorted · +10'); }
        else { s.score -= 10; s.wrong++; ctx.hud.toast(box.userData.bad ? 'Defect passed · −10' : 'Good box rejected · −10', 'bad'); }
        this.updateHud(ctx);
        s.fingers.forEach((f, i) => { f.position.x = (i ? 1 : -1) * 0.3; });
        s.phase = 'return';
        this.moveTo({ yaw: 0, s: 1.1, e: 2.0 }, 0.45, () => { s.phase = 'idle'; });
    },

    key(ctx, e) {
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft') this.place(ctx, 'pass');
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') this.place(ctx, 'reject');
    },

    tick(ctx, dt) {
        const s = this.s;
        s.t += dt;
        const v = this.speed();
        s.beltTex.offset.x -= v * dt / 19 * 18;
        if ((s.spawnIn -= dt) <= 0) { this.spawn(ctx); s.spawnIn = Math.max(1.15, 2.3 - s.t / 40) * (0.8 + Math.random() * 0.5); }

        for (const b of [...s.boxes]) {
            const st = b.userData.state;
            if (st === 'belt' || st === 'target') {
                b.position.x += v * dt;
                if (b.position.x > 9.4) {
                    if (st === 'target') { s.phase = 'return'; this.moveTo({ yaw: 0, s: 1.1, e: 2.0 }, 0.4, () => { s.phase = 'idle'; }); }
                    if (b.userData.bad) { s.score -= 15; s.shipped++; ctx.hud.toast('Defect shipped · −15', 'bad'); }
                    else { s.score -= 5; s.missed++; }
                    this.removeBox(b);
                    this.updateHud(ctx);
                }
            } else if (st === 'drop') {
                b.position.lerp(b.userData.dropTo, Math.min(1, dt * 8));
                if (b.position.distanceTo(b.userData.dropTo) < 0.05) { b.userData.state = 'done'; b.userData.life = 2; }
            } else if (st === 'done') {
                if ((b.userData.life -= dt) <= 0) this.removeBox(b);
            }
        }

        // arm motion
        if (s.move) {
            const m = s.move;
            m.t += dt;
            const k = smooth(Math.min(1, m.t / m.dur));
            for (const j of ['yaw', 's', 'e']) s.joints[j] = m.from[j] + (m.to[j] - m.from[j]) * k;
            if (m.t >= m.dur) { s.move = null; m.next?.(); }
        }
        if (s.phase === 'descend' && s.target) {
            // track the box exactly, then close the gripper
            s.descendT += dt;
            const b = s.target;
            const h = BELT_Y + BOX + 0.25 - Math.min(1, s.descendT / 0.2) * 0.27;
            const sol = ik(new THREE.Vector3(b.position.x, h, BELT_Z));
            Object.assign(s.joints, sol);
            if (s.descendT >= 0.2) {
                s.fingers.forEach((f, i) => { f.position.x = (i ? 1 : -1) * 0.27; });
                s.wrist.attach(b);
                b.userData.state = 'held';
                s.held = b; s.target = null;
                s.phase = 'lift';
                const up = ik(new THREE.Vector3(b.getWorldPosition(new THREE.Vector3()).x * 0.6, 1.7, 1.1));
                this.moveTo({ ...up }, 0.3, () => { s.phase = 'hold'; ctx.hud.alert(b.userData.bad ? 'Defective · send it to Reject (D)' : 'Good box · send it to Pass (A)', b.userData.bad ? 'stop' : 'ok'); });
            }
        }
        if (s.phase !== 'hold') ctx.hud.alert(null);
        this.setJoints(s.joints);

        const deg = (r) => `${Math.round(THREE.MathUtils.radToDeg(r))}°`;
        s.ui.phase.textContent = s.phase;
        s.ui.j[0].textContent = deg(s.joints.yaw);
        s.ui.j[1].textContent = deg(s.joints.s);
        s.ui.j[2].textContent = deg(s.joints.e);
        ctx.camTo(new THREE.Vector3(0, 9.5, -6.8), new THREE.Vector3(0, 0.4, 1.0), 3);
    },

    removeBox(b) {
        const s = this.s;
        b.parent?.remove(b);
        b.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
        s.boxes = s.boxes.filter((x) => x !== b);
    },

    updateHud(ctx) {
        const s = this.s;
        ctx.hud.score(String(s.score));
        s.ui.sorted.textContent = String(s.sorted);
    },

    timeUp() {
        const s = this.s;
        const stars = STARS.filter((t) => s.score >= t).length;
        return { stars, score: `${s.score} pts`, note: `${s.sorted} sorted, ${s.wrong} mis-sorted, ${s.missed} missed, ${s.shipped} defect${s.shipped === 1 ? '' : 's'} shipped.` };
    },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        ctx.hud.alert(null);
        s.root.traverse((o) => { if (o.isCSS2DObject) o.element.remove(); });
        ctx.scene.remove(s.root);
        this.s = null;
    },
};
