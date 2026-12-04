/**
 * mission.js
 * "Run a shift": a timed pick-and-drop game in the warehouse.
 *
 * The player can drive by hand or plan a route with Dijkstra, A* or greedy
 * best-first search and let the autopilot follow it. The search is replayed
 * on the floor (costmap, explored cells, final path), people walking through
 * the robot's safety field stop it, and each delivery buys more time.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { buildCostmap, plan, smooth, ALGORITHMS } from './planner.js';

const START_TIME = 90;
const BONUS_TIME = 15;
const PICK_RADIUS = 1.5;
const REVEAL_SECONDS = 1.1;

const COLORS = {
    costmap: [96, 104, 120, 46],
    explored: [56, 189, 248, 58],
    frontier: [124, 58, 237, 150],
};

export function createMission({ scene, amrGroup, collisionBoxes, movingWorkers }) {
    const $ = (sel) => document.querySelector(sel);
    const ui = {
        step: $('[data-g-step]'), timer: $('[data-g-timer]'), score: $('[data-g-score]'), best: $('[data-g-best]'),
        blurb: $('[data-g-blurb]'), plan: $('[data-g-plan]'), auto: $('[data-g-auto]'), cam: $('[data-g-cam]'),
        expanded: $('[data-g-expanded]'), len: $('[data-g-len]'), ms: $('[data-g-ms]'), alert: $('[data-g-alert]'),
        brief: $('[data-g-brief]'), over: $('[data-g-over]'), overScore: $('[data-g-over-score]'), overNote: $('[data-g-over-note]'),
        algos: [...document.querySelectorAll('[data-algo]')],
    };

    const map = buildCostmap(collisionBoxes);
    const { cols, rows, res, minX, minZ } = map;

    // ── floor overlay: costmap + search replay, one texel per cell ────────────
    const pixels = new Uint8Array(cols * rows * 4);
    const tex = new THREE.DataTexture(pixels, cols, rows, THREE.RGBAFormat);
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    const overlay = new THREE.Mesh(
        new THREE.PlaneGeometry(cols * res, rows * res),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }),
    );
    overlay.rotation.x = -Math.PI / 2;
    overlay.position.set(minX + (cols * res) / 2, 0.03, minZ + (rows * res) / 2);
    overlay.renderOrder = 2;
    overlay.visible = false;
    scene.add(overlay);

    const setCell = (i, [r, g, b, a]) => {
        const c = i % cols, row = rows - 1 - Math.floor(i / cols);
        const p = (row * cols + c) * 4;
        pixels[p] = r; pixels[p + 1] = g; pixels[p + 2] = b; pixels[p + 3] = a;
    };
    function paintCostmap() {
        pixels.fill(0);
        for (let i = 0; i < cols * rows; i++) if (map.blocked[i] && !map.occ[i]) setCell(i, COLORS.costmap);
        tex.needsUpdate = true;
    }

    // ── route line ────────────────────────────────────────────────────────────
    const routeMat = new THREE.MeshBasicMaterial({ color: 0xf5b301, toneMapped: false });
    let routeMesh = null;
    function drawRoute(points) {
        if (routeMesh) { scene.remove(routeMesh); routeMesh.geometry.dispose(); routeMesh = null; }
        if (points.length < 2) return;
        const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, 0.08, p.z)), false, 'centripetal', 0.2);
        routeMesh = new THREE.Mesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), 0.09, 6, false), routeMat);
        routeMesh.renderOrder = 3;
        scene.add(routeMesh);
    }

    // ── markers ───────────────────────────────────────────────────────────────
    function makeMarker(color, text) {
        const g = new THREE.Group();
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.3, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide, toneMapped: false }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
        const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 48), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.16, toneMapped: false }));
        disc.rotation.x = -Math.PI / 2; disc.position.y = 0.04; g.add(disc);
        const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 9, 24, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.12, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
        beam.position.y = 4.5; g.add(beam);
        const el = document.createElement('div');
        el.className = 'g-tag';
        el.style.setProperty('--c', `#${new THREE.Color(color).getHexString()}`);
        el.textContent = text;
        const label = new CSS2DObject(el);
        label.position.set(0, 2.6, 0);
        g.add(label);
        g.userData = { ring, beam, label };
        g.visible = false;
        scene.add(g);
        return g;
    }
    const pickMarker = makeMarker(0x22d3ee, 'Pick up');
    const dropMarker = makeMarker(0xf5b301, 'Drop off');

    const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.75), new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.85 }));
    crate.castShadow = true;
    const tape = new THREE.Mesh(new THREE.BoxGeometry(0.77, 0.56, 0.12), new THREE.MeshStandardMaterial({ color: 0xe9dcc4, roughness: 0.6 }));
    crate.add(tape);
    crate.visible = false;
    scene.add(crate);

    // ── safety field around the robot ─────────────────────────────────────────
    const fieldWarn = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.52, 64, 1, -Math.PI / 2 - Math.PI * 0.3, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: 0xf5b301, transparent: true, opacity: 0.5, side: THREE.DoubleSide, toneMapped: false }));
    const fieldStop = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48, -Math.PI / 2 - Math.PI * 0.18, Math.PI * 0.36), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }));
    [fieldWarn, fieldStop].forEach((m) => { m.rotation.x = -Math.PI / 2; m.position.y = 0.06; m.visible = false; amrGroup.add(m); });

    // ── candidate stations: free cells with clearance ─────────────────────────
    const stations = [];
    for (let r = 4; r < rows - 4; r += 2) for (let c = 4; c < cols - 4; c += 2) {
        let ok = true;
        for (let dr = -3; dr <= 3 && ok; dr++) for (let dc = -3; dc <= 3; dc++) if (map.blocked[(r + dr) * cols + c + dc]) { ok = false; break; }
        if (ok) stations.push(map.toWorld(r * cols + c));
    }
    const pickStation = (from, minD, maxD) => {
        for (let k = 0; k < 400; k++) {
            const s = stations[(Math.random() * stations.length) | 0];
            const d = Math.hypot(s.x - from.x, s.z - from.z);
            if (d >= minD && d <= maxD && s.z > -80 && s.z < 100) return s;
        }
        return stations[(Math.random() * stations.length) | 0];
    };

    // ── state ─────────────────────────────────────────────────────────────────
    const S = {
        state: 'idle', // idle | briefing | playing | over
        algo: 'astar', camera: 'overview', autopilot: false,
        leg: 'pick', pick: null, drop: null, carrying: false,
        time: START_TIME, score: 0, distance: 0,
        route: [], routeIdx: 0, reveal: null, safety: 'clear',
    };
    let best = 0;
    try { best = Number(localStorage.getItem('shift-best') || 0); } catch {}

    function setAlgo(a) {
        S.algo = a;
        ui.algos.forEach((b) => b.setAttribute('aria-checked', String(b.dataset.algo === a)));
        if (ui.blurb) ui.blurb.textContent = ALGORITHMS[a].blurb;
    }
    ui.algos.forEach((b) => b.addEventListener('click', () => { setAlgo(b.dataset.algo); if (S.state === 'playing') planRoute(); }));
    setAlgo('astar');

    function setAuto(on) {
        S.autopilot = on;
        ui.auto?.setAttribute('aria-pressed', String(on));
        if (on && !S.route.length && S.state === 'playing') planRoute();
    }

    const target = () => (S.leg === 'pick' ? S.pick : S.drop);

    function newMission() {
        const here = { x: amrGroup.position.x, z: amrGroup.position.z };
        S.pick = pickStation(here, 14, 45);
        S.drop = pickStation(S.pick, 18, 55);
        S.leg = 'pick';
        S.carrying = false;
        pickMarker.position.set(S.pick.x, 0, S.pick.z);
        dropMarker.position.set(S.drop.x, 0, S.drop.z);
        pickMarker.visible = dropMarker.visible = true;
        crate.visible = true;
        scene.attach(crate);
        crate.position.set(S.pick.x, 0.3, S.pick.z);
        crate.rotation.set(0, Math.random() * Math.PI, 0);
        clearRoute();
        updateStep();
        if (S.autopilot) planRoute();
    }

    function clearRoute() {
        S.route = []; S.routeIdx = 0; S.reveal = null;
        drawRoute([]);
        paintCostmap();
        if (ui.expanded) ui.expanded.textContent = '–';
        if (ui.len) ui.len.textContent = '–';
        if (ui.ms) ui.ms.textContent = '–';
    }

    function planRoute() {
        const t = target();
        if (!t) return;
        const start = map.nearestFree(amrGroup.position.x, amrGroup.position.z);
        const goal = map.nearestFree(t.x, t.z);
        const result = plan(map, start, goal, S.algo);
        paintCostmap();
        S.route = [];
        drawRoute([]);
        if (!result.found) { if (ui.len) ui.len.textContent = 'no route'; return; }
        const pts = smooth(map, result.path).map(map.toWorld);
        pts[pts.length - 1] = { x: t.x, z: t.z };
        S.reveal = { order: result.order, shown: 0, t: 0, pts, result };
        if (ui.expanded) ui.expanded.textContent = result.expanded.toLocaleString();
        if (ui.len) ui.len.textContent = `${result.cost.toFixed(1)} m`;
        if (ui.ms) ui.ms.textContent = `${result.ms.toFixed(1)} ms`;
    }

    function stepReveal(dt) {
        const R = S.reveal;
        if (!R) return;
        R.t += dt;
        const target = Math.min(R.order.length, Math.ceil((R.t / REVEAL_SECONDS) * R.order.length));
        for (let k = R.shown; k < target; k++) setCell(R.order[k], COLORS.explored);
        // the last few hundred expansions glow as the frontier
        const f0 = Math.max(0, target - 300);
        for (let k = f0; k < target; k++) setCell(R.order[k], COLORS.frontier);
        if (R.shown > 300) for (let k = Math.max(0, R.shown - 300); k < f0; k++) setCell(R.order[k], COLORS.explored);
        R.shown = target;
        tex.needsUpdate = true;
        if (target >= R.order.length) {
            for (let k = Math.max(0, R.order.length - 300); k < R.order.length; k++) setCell(R.order[k], COLORS.explored);
            tex.needsUpdate = true;
            S.route = R.pts;
            S.routeIdx = 0;
            drawRoute([{ x: amrGroup.position.x, z: amrGroup.position.z }, ...R.pts]);
            S.reveal = null;
        }
    }

    function updateStep() {
        if (!ui.step) return;
        ui.step.textContent = S.leg === 'pick' ? 'Head to the pick-up' : 'Deliver to the drop-off';
        ui.step.dataset.leg = S.leg;
    }

    function fmt(t) {
        const s = Math.max(0, Math.ceil(t));
        return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    }

    // ── safety field: people ahead stop or slow the robot ─────────────────────
    const _wp = new THREE.Vector3();
    function safetyCheck() {
        const fx = Math.sin(amrGroup.rotation.y), fz = Math.cos(amrGroup.rotation.y);
        let level = 0; // 0 clear, 1 slow, 2 stop
        for (const w of movingWorkers) {
            if (!w.mesh.visible) continue;
            w.mesh.getWorldPosition(_wp);
            const dx = _wp.x - amrGroup.position.x, dz = _wp.z - amrGroup.position.z;
            const ahead = dx * fx + dz * fz;
            const lateral = Math.abs(dx * fz - dz * fx);
            if (ahead > 0 && ahead < 3.2 && lateral < 1.1) { level = 2; break; }
            if (ahead > 0 && ahead < 5.5 && lateral < 1.8) level = Math.max(level, 1);
        }
        const state = ['clear', 'slow', 'stop'][level];
        if (state !== S.safety) {
            S.safety = state;
            if (ui.alert) {
                ui.alert.hidden = state === 'clear';
                ui.alert.dataset.level = state;
                ui.alert.textContent = state === 'stop' ? 'Person in the safety field · stopped' : 'Person ahead · slowing down';
            }
        }
        fieldStop.material.opacity = level === 2 ? 0.35 : level === 1 ? 0.12 : 0.0;
        fieldWarn.material.color.setHex(level ? 0xef4444 : 0xf5b301);
        return [1, 0.45, 0][level];
    }

    // ── autopilot: pure pursuit on the smoothed route ─────────────────────────
    function autopilot() {
        if (!S.route.length) return { throttle: 0, turn: 0 };
        const px = amrGroup.position.x, pz = amrGroup.position.z;
        // advance past waypoints we've reached
        while (S.routeIdx < S.route.length - 1) {
            const w = S.route[S.routeIdx];
            if (Math.hypot(w.x - px, w.z - pz) < 1.4) S.routeIdx++; else break;
        }
        const goal = S.route[S.route.length - 1];
        const dGoal = Math.hypot(goal.x - px, goal.z - pz);
        const look = S.route[S.routeIdx];
        const want = Math.atan2(look.x - px, look.z - pz);
        let err = want - amrGroup.rotation.y;
        err = Math.atan2(Math.sin(err), Math.cos(err));
        const turn = THREE.MathUtils.clamp(err * 2.4, -1, 1);
        let throttle = THREE.MathUtils.clamp(1 - Math.abs(err) / 1.1, 0.12, 1);
        throttle *= THREE.MathUtils.clamp(dGoal / 4, 0.25, 1);
        if (dGoal < 0.6) throttle = 0;
        return { throttle, turn };
    }

    function arrive() {
        if (S.leg === 'pick') {
            S.leg = 'drop';
            S.carrying = true;
            pickMarker.visible = false;
            amrGroup.attach(crate);
            crate.position.set(0, 1.62, 0);
            crate.rotation.set(0, 0, 0);
            clearRoute();
            updateStep();
            if (S.autopilot) planRoute();
        } else {
            S.score += 1;
            S.time += BONUS_TIME;
            if (ui.score) ui.score.textContent = String(S.score);
            flash();
            newMission();
        }
    }

    function flash() {
        if (!ui.timer) return;
        ui.timer.dataset.bonus = '';
        setTimeout(() => ui.timer && delete ui.timer.dataset.bonus, 900);
    }

    function show(el, on) { if (el) el.hidden = !on; }

    // ── lifecycle ─────────────────────────────────────────────────────────────
    function open() {
        S.state = 'briefing';
        overlay.visible = true;
        paintCostmap();
        show(ui.brief, true);
        show(ui.over, false);
        if (ui.best) ui.best.textContent = String(best);
        if (ui.timer) ui.timer.textContent = fmt(START_TIME);
        fieldWarn.visible = fieldStop.visible = true;
    }

    function start() {
        S.state = 'playing';
        S.time = START_TIME;
        S.score = 0;
        S.distance = 0;
        if (ui.score) ui.score.textContent = '0';
        show(ui.brief, false);
        show(ui.over, false);
        newMission();
    }

    function finish() {
        S.state = 'over';
        S.autopilot = false;
        ui.auto?.setAttribute('aria-pressed', 'false');
        const record = S.score > best;
        if (record) { best = S.score; try { localStorage.setItem('shift-best', String(best)); } catch {} }
        if (ui.overScore) ui.overScore.textContent = String(S.score);
        if (ui.overNote) ui.overNote.textContent = record && S.score > 0
            ? 'A new personal best.'
            : `${(S.distance).toFixed(0)} m driven. Best: ${best}.`;
        show(ui.over, true);
    }

    function close() {
        S.state = 'idle';
        overlay.visible = false;
        pickMarker.visible = dropMarker.visible = false;
        crate.visible = false;
        scene.attach(crate);
        fieldWarn.visible = fieldStop.visible = false;
        clearRoute();
        show(ui.brief, false);
        show(ui.over, false);
        show(ui.alert, false);
        S.safety = 'clear';
        setAuto(false);
    }

    document.querySelectorAll('[data-g-start]').forEach((b) => b.addEventListener('click', start));
    ui.plan?.addEventListener('click', () => S.state === 'playing' && planRoute());
    ui.auto?.addEventListener('click', () => S.state === 'playing' && setAuto(!S.autopilot));

    /**
     * Called every frame by the simulation before physics.
     * manual: { throttle, turn } from the keyboard / touch pad.
     * Returns the command to apply and a speed limit factor.
     */
    function command(manual, dt) {
        if (S.state !== 'playing') return { throttle: 0, turn: 0, limit: 1, active: false };
        S.time -= dt;
        if (ui.timer) ui.timer.textContent = fmt(S.time);
        if (S.time <= 0) { finish(); return { throttle: 0, turn: 0, limit: 1, active: false }; }
        stepReveal(dt);
        const touched = manual.throttle !== 0 || manual.turn !== 0;
        if (touched && S.autopilot) setAuto(false); // taking the wheel cancels autopilot
        const cmd = S.autopilot ? autopilot() : manual;
        const limit = safetyCheck();
        return { ...cmd, limit, active: true };
    }

    /** Called after physics with the distance moved this frame. */
    function afterMove(moved, t) {
        if (S.state !== 'playing') return;
        S.distance += moved;
        const tg = target();
        if (tg && Math.hypot(tg.x - amrGroup.position.x, tg.z - amrGroup.position.z) < PICK_RADIUS) arrive();
        // gentle marker animation
        const k = 1 + Math.sin(t * 3) * 0.06;
        pickMarker.userData.ring.scale.setScalar(k);
        dropMarker.userData.ring.scale.setScalar(k);
        if (!S.carrying && crate.visible) crate.position.y = 0.3 + Math.abs(Math.sin(t * 2)) * 0.08;
    }

    window.addEventListener('keydown', (e) => {
        if (S.state !== 'playing') {
            if (S.state !== 'idle' && e.key === 'Enter') start();
            return;
        }
        if (e.key === 'p' || e.key === 'P') planRoute();
        if (e.key === ' ') { e.preventDefault(); setAuto(!S.autopilot); }
        const pick = { 1: 'dijkstra', 2: 'astar', 3: 'greedy' }[e.key];
        if (pick) { setAlgo(pick); planRoute(); }
    });

    return {
        open, close, command, afterMove,
        get state() { return S.state; },
        get camera() { return S.camera; },
        set camera(v) { S.camera = v; },
    };
}
