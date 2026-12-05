/**
 * Level 5 · Planning · "Deliver it"
 * Timed pick-and-drop with a real planning stack (costmap, Dijkstra / A* /
 * greedy search replayed on the floor, line-of-sight smoothing, pure-pursuit
 * autopilot) plus the things that make real sites hard: spills that block
 * aisles mid-route and force a replan, people in the safety field, and a
 * battery that needs a charger.
 */

import * as THREE from 'three';
import { planAny, PLANNERS, PLANNER_KEYS } from '../../planners.js';
import { pursue, makeMarker, disposeMarker, routeMesh, disposeMesh, stationPicker } from '../kit.js';

const BONUS = 15;
const REVEAL = 1.0;
const STARS = [3, 5, 7];
const C = { cost: [96, 104, 120, 46], seen: [56, 189, 248, 58], front: [124, 58, 237, 150], spill: [234, 88, 12, 140] };

export default {
    id: 'deliver', layer: 'Planning', title: 'Deliver it',
    pad: 'drive',
    tagline: '11 planners, spills, people, battery',
    time: 90, scoreLabel: 'Delivered',
    brief: {
        title: 'From <em>a path</em> to a plan.',
        text: 'Move crates from pick-up to drop-off before the shift ends. Choose from eleven planners (grid search, any-angle and sampling-based), watch each one search, then hand over to the autopilot. The site won’t sit still.',
        how: [
            'Pick a planner (<kbd>1</kbd>–<kbd>0</kbd>), <b>Plan</b> (<kbd>P</kbd>) and watch it search: grid planners flood the costmap, sampling planners grow trees. Then <b>Autopilot</b> (<kbd>Space</kbd>), or just drive.',
            '<b>Compare all</b> (<kbd>C</kbd>) races every planner on the same start and goal and draws all eleven routes.',
            '<b>Spills</b> block aisles mid-route. The costmap updates and you must replan (the autopilot does it for you).',
            'Watch the <b>battery</b>: park on a green charger to top up. People in the <b>safety field</b> stop the robot.',
        ],
    },

    setup(ctx) {
        ctx.show('factory', { workers: true });
        const map = ctx.map;
        const s = this.s = {
            algo: 'astar', auto: false, leg: 'pick', score: 0, battery: 100, spillIn: 14, spills: [], route: [], idx: 0,
            reveal: null, safety: 0, dist: 0, saved: map.blocked.slice(),
        };
        s.pickStation = stationPicker(map);

        // floor overlay: costmap + search replay
        const px = s.px = new Uint8Array(map.cols * map.rows * 4);
        s.tex = new THREE.DataTexture(px, map.cols, map.rows, THREE.RGBAFormat);
        s.tex.magFilter = s.tex.minFilter = THREE.NearestFilter;
        s.overlay = new THREE.Mesh(new THREE.PlaneGeometry(map.cols * map.res, map.rows * map.res), new THREE.MeshBasicMaterial({ map: s.tex, transparent: true, depthWrite: false, toneMapped: false }));
        s.overlay.rotation.x = -Math.PI / 2;
        s.overlay.position.set(map.minX + (map.cols * map.res) / 2, 0.03, map.minZ + (map.rows * map.res) / 2);
        s.overlay.renderOrder = 2;
        ctx.scene.add(s.overlay);
        this.paintCostmap(ctx);

        s.pickM = makeMarker(ctx.scene, 0x22d3ee, 'Pick up');
        s.dropM = makeMarker(ctx.scene, 0xf5b301, 'Drop off');
        s.chargers = [[-10, -12], [12, 30]].map(([x, z]) => {
            const c = map.toWorld(map.nearestFree(x, z));
            const m = makeMarker(ctx.scene, 0x10b981, 'Charger');
            m.position.set(c.x, 0, c.z); m.visible = true;
            return { m, x: c.x, z: c.z };
        });
        s.crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.75), new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.85 }));
        s.crate.castShadow = true;
        ctx.scene.add(s.crate);

        // safety field (child of the robot)
        const g = ctx.deps.amrGroup;
        s.field = new THREE.Mesh(new THREE.CircleGeometry(3.2, 48, -Math.PI / 2 - Math.PI * 0.18, Math.PI * 0.36), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
        s.fieldEdge = new THREE.Mesh(new THREE.RingGeometry(2.4, 2.52, 64, 1, -Math.PI / 2 - Math.PI * 0.3, Math.PI * 0.6), new THREE.MeshBasicMaterial({ color: 0xf5b301, transparent: true, opacity: 0.55, side: THREE.DoubleSide, toneMapped: false }));
        [s.field, s.fieldEdge].forEach((m) => { m.rotation.x = -Math.PI / 2; m.position.y = 0.06; g.add(m); });

        const panel = ctx.hud.panel(`
            <p class="g-label">Planning lab · 11 planners</p>
            <div class="g-algos" role="radiogroup" aria-label="Planning algorithm">
                ${['Grid search', 'Any-angle', 'Sampling'].map((fam) => `
                <div class="g-algos__fam"><span>${fam}</span><div>
                    ${PLANNER_KEYS.filter((k) => PLANNERS[k].family === fam).map((k) => `<button type="button" role="radio" data-algo="${k}" aria-checked="${k === s.algo}">${PLANNERS[k].label}</button>`).join('')}
                </div></div>`).join('')}
            </div>
            <p class="g-blurb" data-blurb>${PLANNERS[s.algo].blurb}</p>
            <div class="g-buttons g-buttons--3">
                <button class="g-btn g-btn--ink" type="button" data-plan>Plan <kbd>P</kbd></button>
                <button class="g-btn g-toggle" type="button" data-auto aria-pressed="false">Autopilot <kbd>␣</kbd></button>
                <button class="g-btn" type="button" data-compare>Compare <kbd>C</kbd></button>
            </div>
            <div class="g-battery"><span>Battery</span><div class="g-meter"><span data-batt></span></div><b data-batt-v>100%</b></div>
            <dl class="g-stats">
                <div><dt>Explored</dt><dd data-exp>–</dd></div>
                <div><dt>Route</dt><dd data-len>–</dd></div>
                <div><dt>Plan time</dt><dd data-ms>–</dd></div>
                <div><dt>Spills</dt><dd data-spills>0</dd></div>
            </dl>`);
        s.ui = Object.fromEntries(['blurb', 'plan', 'auto', 'compare', 'batt', 'batt-v', 'exp', 'len', 'ms', 'spills'].map((k) => [k, panel.querySelector(`[data-${k}]`)]));
        panel.querySelectorAll('[data-algo]').forEach((b) => b.addEventListener('click', () => { this.setAlgo(b.dataset.algo); this.plan(ctx); }));
        s.ui.plan.addEventListener('click', () => this.plan(ctx));
        s.ui.auto.addEventListener('click', () => this.setAuto(ctx, !s.auto));
        s.ui.compare.addEventListener('click', () => this.compare(ctx));
        // results card for "Compare all"
        s.card = document.createElement('div');
        s.card.className = 'g-card g-compare';
        s.card.hidden = true;
        document.getElementById('sim-ui').appendChild(s.card);
        s.card.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) this.clearCompare(ctx); });
        this.newMission(ctx);
    },

    setAlgo(a) {
        const s = this.s;
        s.algo = a;
        document.querySelectorAll('[data-algo]').forEach((b) => b.setAttribute('aria-checked', String(b.dataset.algo === a)));
        s.ui.blurb.textContent = PLANNERS[a].blurb;
    },

    setAuto(ctx, on) {
        const s = this.s;
        s.auto = on;
        s.ui.auto.setAttribute('aria-pressed', String(on));
        if (on && !s.route.length && !s.reveal) this.plan(ctx);
    },

    cell(i, c) {
        const map = this.ctxMap, s = this.s;
        const p = ((map.rows - 1 - Math.floor(i / map.cols)) * map.cols + (i % map.cols)) * 4;
        s.px[p] = c[0]; s.px[p + 1] = c[1]; s.px[p + 2] = c[2]; s.px[p + 3] = c[3];
    },

    paintCostmap(ctx) {
        const map = this.ctxMap = ctx.map, s = this.s;
        s.px.fill(0);
        for (let i = 0; i < map.cols * map.rows; i++) {
            if (map.blocked[i] && !map.occ[i]) this.cell(i, s.saved[i] ? C.cost : C.spill);
        }
        s.tex.needsUpdate = true;
    },

    target() { const s = this.s; return s.leg === 'pick' ? s.pick : s.leg === 'drop' ? s.drop : s.charger; },

    newMission(ctx) {
        const s = this.s, g = ctx.deps.amrGroup;
        s.pick = s.pickStation({ x: g.position.x, z: g.position.z }, 14, 40);
        s.drop = s.pickStation(s.pick, 16, 45);
        s.leg = 'pick';
        s.pickM.position.set(s.pick.x, 0, s.pick.z); s.pickM.visible = true;
        s.dropM.position.set(s.drop.x, 0, s.drop.z); s.dropM.visible = true;
        ctx.scene.attach(s.crate);
        s.crate.position.set(s.pick.x, 0.3, s.pick.z);
        this.clearRoute(ctx);
        ctx.hud.objective('Head to the pick-up');
        if (s.auto) this.plan(ctx);
    },

    clearRoute(ctx) {
        const s = this.s;
        s.route = []; s.idx = 0; s.reveal = null;
        disposeMesh(ctx.scene, s.routeM); s.routeM = null;
        disposeMesh(ctx.scene, s.treeM); s.treeM = null;
        this.paintCostmap(ctx);
    },

    clearCompare(ctx) {
        const s = this.s;
        (s.cmpMeshes || []).forEach((m) => disposeMesh(ctx.scene, m));
        s.cmpMeshes = [];
        if (s.card) s.card.hidden = true;
    },

    /** Race every planner on the same start and goal; draw all routes; show a table. */
    async compare(ctx) {
        const s = this.s, map = ctx.map, g = ctx.deps.amrGroup, t = this.target();
        if (!t || s.comparing) return;
        s.comparing = true;
        this.clearCompare(ctx);
        this.clearRoute(ctx);
        const start = map.toWorld(map.nearestFree(g.position.x, g.position.z));
        s.card.hidden = false;
        s.card.innerHTML = '<p class="g-label">Comparing 11 planners…</p>';
        const rows = [];
        const COL = { 'Grid search': 0x2563eb, 'Any-angle': 0x10b981, Sampling: 0xd946ef };
        for (const k of PLANNER_KEYS) {
            await new Promise((r) => setTimeout(r, 0));
            if (this.s !== s) return;
            const r = planAny(map, start, t, k);
            rows.push({ k, ...r });
            if (r.found) {
                const m = routeMesh([start, ...r.pts], COL[PLANNERS[k].family], 0.1 + rows.length * 0.004, 0.06);
                if (m) { m.material.transparent = true; m.material.opacity = 0.75; ctx.scene.add(m); s.cmpMeshes.push(m); }
            }
        }
        const ok = rows.filter((r) => r.found);
        const best = Math.min(...ok.map((r) => r.cost)), fastest = Math.min(...ok.map((r) => r.ms));
        s.card.innerHTML = `
            <div class="g-compare__head"><p class="g-label">Same start, same goal, 11 planners</p><button class="g-btn" type="button" data-close>Close</button></div>
            <table class="g-compare__t">
                <thead><tr><th>Planner</th><th>Path</th><th>vs best</th><th>Explored</th><th>Time</th></tr></thead>
                <tbody>${rows.map((r) => `
                    <tr data-fam="${PLANNERS[r.k].family}">
                        <td><i></i>${PLANNERS[r.k].label}</td>
                        <td>${r.found ? r.cost.toFixed(1) + ' m' : '—'}</td>
                        <td class="${r.found && r.cost <= best + 0.05 ? 'is-best' : ''}">${r.found ? (r.cost <= best + 0.05 ? 'shortest' : '+' + ((r.cost / best - 1) * 100).toFixed(0) + '%') : 'failed'}</td>
                        <td>${r.expanded.toLocaleString()} ${r.kind === 'tree' ? 'nodes' : 'cells'}</td>
                        <td class="${r.ms <= fastest + 0.05 ? 'is-best' : ''}">${r.ms.toFixed(1)} ms</td>
                    </tr>`).join('')}</tbody>
            </table>
            <p class="g-compare__note"><span class="k k--grid"></span>grid <span class="k k--any"></span>any-angle <span class="k k--samp"></span>sampling · Path = the planner’s raw output; sampling planners are random, so run it twice (the robot drives a shortcut-smoothed version).</p>`;
        s.comparing = false;
    },

    plan(ctx) {
        const s = this.s, map = ctx.map, g = ctx.deps.amrGroup, t = this.target();
        if (!t) return;
        this.clearCompare(ctx);
        const start = map.toWorld(map.nearestFree(g.position.x, g.position.z));
        const res = planAny(map, start, t, s.algo);
        this.clearRoute(ctx);
        if (!res.found) { s.ui.len.textContent = 'no route'; ctx.hud.toast(`${PLANNERS[s.algo].label} found no route`, 'bad'); return; }
        const pts = res.pts.slice();
        pts[pts.length - 1] = { x: t.x, z: t.z };
        s.reveal = { kind: res.kind, order: res.order || [], edges: res.edges || [], shown: 0, t: 0, pts };
        if (res.kind === 'tree') {
            const e = res.edges, pos = new Float32Array((e.length / 4) * 6);
            for (let i = 0, j = 0; i < e.length; i += 4, j += 6) pos.set([e[i], 0.07, e[i + 1], e[i + 2], 0.07, e[i + 3]], j);
            const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setDrawRange(0, 0);
            s.treeM = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: s.algo === 'prm' ? 0x0ea5e9 : 0x7c3aed, transparent: true, opacity: 0.75, toneMapped: false }));
            s.treeM.frustumCulled = false;
            ctx.scene.add(s.treeM);
        }
        s.ui.exp.textContent = `${res.expanded.toLocaleString()}${res.kind === 'tree' ? ' n' : ''}`;
        s.ui.len.textContent = `${res.cost.toFixed(1)} m`;
        s.ui.ms.textContent = `${res.ms.toFixed(1)} ms`;
    },

    stepReveal(ctx, dt) {
        const s = this.s, R = s.reveal;
        if (!R) return;
        R.t += dt;
        if (R.kind === 'tree') {
            const n = R.edges.length / 4, upto = Math.min(n, Math.ceil((R.t / REVEAL) * n));
            s.treeM.geometry.setDrawRange(0, upto * 2);
            if (upto < n) return;
            const g = ctx.deps.amrGroup;
            s.route = R.pts; s.idx = 0;
            s.routeM = routeMesh([{ x: g.position.x, z: g.position.z }, ...R.pts]);
            if (s.routeM) ctx.scene.add(s.routeM);
            s.reveal = null;
            return;
        }
        const upto = Math.min(R.order.length, Math.ceil((R.t / REVEAL) * R.order.length));
        for (let k = R.shown; k < upto; k++) this.cell(R.order[k], C.front);
        for (let k = Math.max(0, R.shown - 300); k < Math.max(0, upto - 300); k++) this.cell(R.order[k], C.seen);
        R.shown = upto;
        s.tex.needsUpdate = true;
        if (upto >= R.order.length) {
            for (let k = Math.max(0, upto - 300); k < upto; k++) this.cell(R.order[k], C.seen);
            const g = ctx.deps.amrGroup;
            s.route = R.pts; s.idx = 0;
            s.routeM = routeMesh([{ x: g.position.x, z: g.position.z }, ...R.pts]);
            if (s.routeM) ctx.scene.add(s.routeM);
            s.reveal = null;
        }
    },

    /** Drop a spill on the route ahead and block it in the costmap. */
    spill(ctx) {
        const s = this.s, map = ctx.map, g = ctx.deps.amrGroup;
        let spot = null;
        if (s.route.length) {
            for (let i = s.idx; i < s.route.length; i++) {
                const p = s.route[i];
                const d = Math.hypot(p.x - g.position.x, p.z - g.position.z);
                if (d > 7 && d < 20) { spot = p; break; }
            }
        }
        if (!spot) {
            const a = g.rotation.y, d = 10;
            spot = { x: g.position.x + Math.sin(a) * d, z: g.position.z + Math.cos(a) * d };
            const c = map.toWorld(map.nearestFree(spot.x, spot.z)); spot = c;
        }
        const t = this.target();
        if (t && Math.hypot(spot.x - t.x, spot.z - t.z) < 4) return;
        const r = 1.6;
        const decal = new THREE.Mesh(new THREE.CircleGeometry(r, 40), new THREE.MeshStandardMaterial({ color: 0xd97706, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.85 }));
        decal.rotation.x = -Math.PI / 2; decal.position.set(spot.x, 0.04, spot.z); decal.scale.set(1, 0.75, 1);
        const cones = new THREE.Group();
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.4;
            const cone = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.5, 16), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
            cone.position.set(spot.x + Math.sin(a) * (r + 0.3), 0.25, spot.z + Math.cos(a) * (r + 0.3));
            cone.castShadow = true; cones.add(cone);
        }
        ctx.scene.add(decal, cones);
        const cells = [];
        const rc = Math.ceil((r + 0.9) / map.res);
        const centre = map.toCell(spot.x, spot.z), cc = centre % map.cols, cr = Math.floor(centre / map.cols);
        for (let dr = -rc; dr <= rc; dr++) for (let dc = -rc; dc <= rc; dc++) {
            if (dr * dr + dc * dc > rc * rc) continue;
            const k = (cr + dr) * map.cols + cc + dc;
            if (k >= 0 && k < map.blocked.length && !map.blocked[k]) { map.blocked[k] = 1; cells.push(k); }
        }
        s.spills.push({ decal, cones, cells, x: spot.x, z: spot.z, r });
        s.ui.spills.textContent = String(s.spills.length);
        this.paintCostmap(ctx);
        ctx.hud.toast('Spill in the aisle · costmap updated', 'bad');
        // if the route crosses it, the plan is stale
        if (s.route.some((p, i) => i >= s.idx && Math.hypot(p.x - spot.x, p.z - spot.z) < r + 1)) {
            if (s.auto) { this.plan(ctx); ctx.hud.toast('Route blocked · replanning'); }
            else { this.clearRoute(ctx); ctx.hud.alert('Route blocked by a spill · replan (P)', 'warn'); }
        }
    },

    safety(ctx) {
        const g = ctx.deps.amrGroup, w = new THREE.Vector3();
        const fx = Math.sin(g.rotation.y), fz = Math.cos(g.rotation.y);
        let lvl = 0;
        for (const p of ctx.deps.movingWorkers) {
            if (!p.mesh.visible) continue;
            p.mesh.getWorldPosition(w);
            const dx = w.x - g.position.x, dz = w.z - g.position.z;
            const ahead = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
            if (ahead > 0 && ahead < 3.2 && lat < 1.1) { lvl = 2; break; }
            if (ahead > 0 && ahead < 5.5 && lat < 1.8) lvl = 1;
        }
        return lvl;
    },

    tick(ctx, dt, t) {
        const s = this.s, g = ctx.deps.amrGroup;
        this.stepReveal(ctx, dt);
        if ((s.spillIn -= dt) <= 0) { this.spill(ctx); s.spillIn = 16 + Math.random() * 8; }

        const man = ctx.manual();
        if ((man.throttle || man.turn) && s.auto) this.setAuto(ctx, false);
        let cmd = s.auto ? pursue(g, s) : man;
        const lvl = this.safety(ctx);
        s.field.material.opacity = [0, 0.12, 0.35][lvl];
        s.fieldEdge.material.color.setHex(lvl ? 0xef4444 : 0xf5b301);
        if (s.battery <= 0) cmd = { throttle: 0, turn: 0 };
        const moved = ctx.drive({ ...cmd, limit: [1, 0.45, 0][lvl] }, dt, { circles: s.spills.map((p) => ({ x: p.x, z: p.z, r: p.r * 0.8 })) });
        s.dist += moved;

        // battery
        s.battery = Math.max(0, s.battery - moved * 0.55 - dt * 0.12);
        const charger = s.chargers.find((c) => Math.hypot(c.x - g.position.x, c.z - g.position.z) < 1.6);
        if (charger && Math.abs(ctx.robot.speed) < 0.5) s.battery = Math.min(100, s.battery + dt * 22);
        s.ui.batt.style.transform = `scaleX(${s.battery / 100})`;
        s.ui.batt.dataset.level = s.battery < 15 ? 'bad' : s.battery < 35 ? 'warn' : 'ok';
        s.ui['batt-v'].textContent = `${Math.round(s.battery)}%`;
        if (s.battery <= 0) ctx.hud.alert('Battery flat · the robot has stopped', 'stop');
        else if (lvl === 2) ctx.hud.alert('Person in the safety field · stopped', 'stop');
        else if (lvl === 1) ctx.hud.alert('Person ahead · slowing down', 'warn');
        else if (s.battery < 15) ctx.hud.alert(charger ? 'Charging…' : 'Battery low · head to a charger', 'warn');
        else ctx.hud.alert(null);
        if (s.battery <= 0 && !s.flatAt) s.flatAt = t;
        if (s.flatAt && t - s.flatAt > 2.5) { ctx.finish(this.result('Battery flat. The best routes plan a charge in.')); return; }

        // arrivals
        const tg = this.target();
        if (tg && Math.hypot(tg.x - g.position.x, tg.z - g.position.z) < 1.5) {
            if (s.leg === 'pick') {
                s.leg = 'drop';
                s.pickM.visible = false;
                g.attach(s.crate); s.crate.position.set(0, 1.62, 0); s.crate.rotation.set(0, 0, 0);
                ctx.hud.objective('Deliver to the drop-off');
                this.clearRoute(ctx);
                if (s.auto) this.plan(ctx);
            } else if (s.leg === 'drop') {
                s.score++;
                ctx.hud.score(String(s.score));
                ctx.hud.addTime(BONUS);
                ctx.hud.toast(`Delivered · +${BONUS} s`);
                this.newMission(ctx);
            }
        }
        const k = 1 + Math.sin(t * 3) * 0.06;
        s.pickM.userData.ring.scale.setScalar(k); s.dropM.userData.ring.scale.setScalar(k);
        if (s.leg === 'pick') s.crate.position.y = 0.3 + Math.abs(Math.sin(t * 2)) * 0.08;

        const p = g.position;
        ctx.camTo(new THREE.Vector3(p.x, 24, p.z - 15), new THREE.Vector3(p.x, 0, p.z + 3), 4);
    },

    key(ctx, e) {
        const n = '1234567890'.indexOf(e.key);
        if (n >= 0 && PLANNER_KEYS[n]) { this.setAlgo(PLANNER_KEYS[n]); this.plan(ctx); }
        if (e.key === 'p' || e.key === 'P') this.plan(ctx);
        if (e.key === 'c' || e.key === 'C') this.compare(ctx);
        if (e.key === ' ') { e.preventDefault(); this.setAuto(ctx, !this.s.auto); }
    },

    result(note) {
        const s = this.s;
        const stars = STARS.filter((n) => s.score >= n).length;
        return { stars, score: `${s.score} deliver${s.score === 1 ? 'y' : 'ies'}`, note: note || `${s.dist.toFixed(0)} m driven, ${s.spills.length} spill${s.spills.length === 1 ? '' : 's'} handled.` };
    },

    timeUp() { return this.result(); },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        const map = ctx.map;
        map.blocked.set(s.saved);
        disposeMesh(ctx.scene, s.overlay);
        s.tex.dispose();
        disposeMesh(ctx.scene, s.routeM);
        disposeMesh(ctx.scene, s.treeM);
        this.clearCompare(ctx);
        s.card?.remove();
        [s.pickM, s.dropM, ...s.chargers.map((c) => c.m)].forEach((m) => disposeMarker(ctx.scene, m));
        s.crate.parent?.remove(s.crate);
        s.spills.forEach((p) => { ctx.scene.remove(p.decal, p.cones); });
        [s.field, s.fieldEdge].forEach((m) => { m.parent?.remove(m); m.geometry.dispose(); m.material.dispose(); });
        ctx.hud.alert(null);
        this.s = null;
    },
};
