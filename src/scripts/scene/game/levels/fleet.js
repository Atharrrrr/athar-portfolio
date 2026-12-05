/**
 * Level 6 · Systems · "Run the fleet"
 * Three robots, a live order board, and you as the dispatcher. Each robot
 * plans with A* and follows its route; robots yield to each other by
 * priority, and a deadlock (two robots waiting on each other) is broken by
 * replanning the lower-priority robot around the other one.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { plan, smooth } from '../../planner.js';
import { pursue, stepVehicle, makeMarker, disposeMarker, routeMesh, disposeMesh, stationPicker, fmtTime } from '../kit.js';

const COLORS = [0xf5b301, 0x22d3ee, 0xf472b6];
const NAMES = ['R1', 'R2', 'R3'];
const DEADLINE = 55;
const STARS = [4, 6, 8];

export default {
    id: 'fleet', layer: 'Systems', title: 'Run the fleet',
    tagline: 'Dispatch, traffic and deadlocks',
    time: 120, scoreLabel: 'Delivered',
    brief: {
        title: 'One robot is a project. <em>Ten is a system.</em>',
        text: 'Orders stream in. You have three robots. Assign each order to a robot; they plan their own routes with A*, yield to each other at crossings and sort out deadlocks.',
        how: [
            'Each order card shows its distance and deadline. Press <b>R1</b>, <b>R2</b> or <b>R3</b> to dispatch an idle robot.',
            'Nearer robots finish sooner, but bunching them up causes <b>traffic</b>. Watch for <b>deadlocks</b>.',
            'Late orders expire and cost a point. Deliver as many as you can in two minutes.',
        ],
    },

    setup(ctx) {
        ctx.show('factory', { workers: false });
        const map = ctx.map;
        const s = this.s = { orders: [], nextId: 1, spawnIn: 0, score: 0, expired: 0, deadlocks: 0, saved: map.blocked.slice(), frame: 0 };
        s.pickStation = stationPicker(map);

        const base = ctx.deps.amrGroup;
        const starts = [[0, 0], [-12, 6], [12, -6]];
        const bodies = starts.map((_, i) => (i === 0 ? base : base.clone(true)));
        s.robots = starts.map(([x, z], i) => {
            const g = bodies[i];
            if (i) ctx.scene.add(g);
            const c = map.toWorld(map.nearestFree(x, z));
            g.position.set(c.x, 0, c.z); g.rotation.set(0, 0, 0); g.visible = true;
            const ring = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.45, 40), new THREE.MeshBasicMaterial({ color: COLORS[i], toneMapped: false, side: THREE.DoubleSide, transparent: true }));
            ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05;
            ring.scale.setScalar(1 / g.scale.x);
            g.add(ring);
            const el = document.createElement('div'); el.className = 'g-tag'; el.style.setProperty('--c', `#${new THREE.Color(COLORS[i]).getHexString()}`); el.textContent = NAMES[i];
            const tag = new CSS2DObject(el); tag.position.set(0, 3.4, 0); g.add(tag);
            return { i, g, ring, tag, el, name: NAMES[i], color: COLORS[i], state: 'idle', order: null, route: [], idx: 0, phys: { speed: 0 }, wait: 0, routeM: null };
        });

        const panel = ctx.hud.panel(`
            <p class="g-label">Order board</p>
            <ol class="g-orders" data-orders></ol>
            <dl class="g-stats g-stats--3">
                <div><dt>Fleet</dt><dd data-fleet>3 idle</dd></div>
                <div><dt>Expired</dt><dd data-expired>0</dd></div>
                <div><dt>Deadlocks</dt><dd data-dead>0</dd></div>
            </dl>`);
        panel.classList.add('g-panel--orders');
        s.ui = { orders: panel.querySelector('[data-orders]'), fleet: panel.querySelector('[data-fleet]'), expired: panel.querySelector('[data-expired]'), dead: panel.querySelector('[data-dead]') };
        s.ui.orders.addEventListener('click', (e) => {
            const b = e.target.closest('[data-assign]');
            if (b) this.assign(ctx, +b.dataset.order, +b.dataset.assign);
        });
        for (let k = 0; k < 3; k++) this.spawnOrder(ctx);
        ctx.hud.objective('Dispatch robots to orders before they expire');
    },

    spawnOrder(ctx) {
        const s = this.s;
        const pick = s.pickStation({ x: (Math.random() - 0.5) * 30, z: (Math.random() - 0.5) * 60 }, 0, 999, -40, 50);
        const drop = s.pickStation(pick, 15, 35, -40, 50);
        const id = s.nextId++;
        const pm = makeMarker(ctx.scene, 0x9ca3af, `#${id} pick`);
        pm.position.set(pick.x, 0, pick.z); pm.visible = true;
        const dm = makeMarker(ctx.scene, 0x9ca3af, `#${id} drop`);
        dm.position.set(drop.x, 0, drop.z);
        const crate = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.55, 0.75), new THREE.MeshStandardMaterial({ color: 0xc9a77c, roughness: 0.85 }));
        crate.position.set(pick.x, 0.3, pick.z); crate.castShadow = true;
        ctx.scene.add(crate);
        s.orders.push({ id, pick, drop, left: DEADLINE, state: 'open', robot: null, pm, dm, crate });
        this.renderOrders();
    },

    renderOrders() {
        const s = this.s;
        const open = s.orders.filter((o) => o.state === 'open' || o.state === 'assigned' || o.state === 'picked');
        s.ui.orders.innerHTML = open.map((o) => {
            const len = Math.hypot(o.pick.x - o.drop.x, o.pick.z - o.drop.z);
            const who = o.robot !== null ? s.robots[o.robot] : null;
            const btns = o.state === 'open'
                ? s.robots.map((r) => `<button type="button" class="g-chip" data-order="${o.id}" data-assign="${r.i}" ${r.state !== 'idle' ? 'disabled' : ''} style="--c:#${new THREE.Color(r.color).getHexString()}">${r.name}</button>`).join('')
                : `<span class="g-chip is-on" style="--c:#${new THREE.Color(who.color).getHexString()}">${who.name} · ${o.state === 'picked' ? 'delivering' : 'en route'}</span>`;
            return `<li class="g-order${o.left < 12 ? ' is-late' : ''}"><span class="g-order__id">#${o.id}</span><span class="g-order__meta">${len.toFixed(0)} m · <b data-left="${o.id}">${fmtTime(o.left)}</b></span><span class="g-order__btns">${btns}</span></li>`;
        }).join('') || '<li class="g-order g-order--empty">No open orders. More are coming.</li>';
        const idle = s.robots.filter((r) => r.state === 'idle').length;
        s.ui.fleet.textContent = `${idle} idle`;
    },

    assign(ctx, orderId, ri) {
        const s = this.s, o = s.orders.find((x) => x.id === orderId), r = s.robots[ri];
        if (!o || o.state !== 'open' || r.state !== 'idle') return;
        o.state = 'assigned'; o.robot = ri;
        r.order = o; r.state = 'toPick';
        o.pm.userData.el.style.setProperty('--c', `#${new THREE.Color(r.color).getHexString()}`);
        o.pm.userData.ring.material.color.setHex(r.color);
        this.route(ctx, r, o.pick);
        this.renderOrders();
    },

    route(ctx, r, goal, avoid = []) {
        const map = ctx.map, s = this.s;
        const tmp = [];
        for (const a of avoid) {
            const c0 = map.toCell(a.x, a.z), cc = c0 % map.cols, cr = Math.floor(c0 / map.cols);
            for (let dr = -4; dr <= 4; dr++) for (let dc = -4; dc <= 4; dc++) {
                const k = (cr + dr) * map.cols + cc + dc;
                if (k >= 0 && k < map.blocked.length && !map.blocked[k] && dr * dr + dc * dc <= 16) { map.blocked[k] = 1; tmp.push(k); }
            }
        }
        const res = plan(map, map.nearestFree(r.g.position.x, r.g.position.z), map.nearestFree(goal.x, goal.z), 'astar');
        tmp.forEach((k) => { map.blocked[k] = 0; });
        disposeMesh(ctx.scene, r.routeM); r.routeM = null;
        if (!res.found) { r.route = []; return false; }
        r.route = smooth(map, res.path).map(map.toWorld);
        r.route[r.route.length - 1] = { x: goal.x, z: goal.z };
        r.idx = 0;
        r.routeM = routeMesh([{ x: r.g.position.x, z: r.g.position.z }, ...r.route], r.color, 0.07 + r.i * 0.01, 0.07);
        if (r.routeM) ctx.scene.add(r.routeM);
        return true;
    },

    /** Is another robot in my way? Returns the robot I should yield to. */
    blocker(r) {
        const s = this.s;
        const fx = Math.sin(r.g.rotation.y), fz = Math.cos(r.g.rotation.y);
        for (const o of s.robots) {
            if (o === r) continue;
            const dx = o.g.position.x - r.g.position.x, dz = o.g.position.z - r.g.position.z;
            const ahead = dx * fx + dz * fz, lat = Math.abs(dx * fz - dz * fx);
            if (ahead > 0 && ahead < 2.8 && lat < 1.4) return o;
        }
        return null;
    },

    tick(ctx, dt, t) {
        const s = this.s, map = ctx.map;
        s.frame++;
        if ((s.spawnIn -= dt) <= 0) {
            if (s.orders.filter((o) => o.state === 'open').length < 5) this.spawnOrder(ctx);
            s.spawnIn = 8 + Math.random() * 3;
        }

        // deadlines
        let dirty = false;
        for (const o of s.orders) {
            if (o.state === 'done' || o.state === 'expired') continue;
            o.left -= dt;
            if (o.left <= 0) {
                o.state = 'expired'; s.expired++; s.score = Math.max(0, s.score - 1);
                ctx.hud.score(String(s.score)); ctx.hud.toast(`Order #${o.id} expired · −1`, 'bad');
                if (o.robot !== null) {
                    const r = s.robots[o.robot];
                    if (r.order === o) { r.order = null; r.state = 'idle'; r.route = []; disposeMesh(ctx.scene, r.routeM); r.routeM = null; ctx.scene.attach(o.crate); }
                }
                this.cleanup(ctx, o);
                dirty = true;
            }
        }

        // robots
        for (const r of s.robots) {
            if (r.state === 'idle') { r.phys.speed = 0; r.ring.material.opacity = 0.5; continue; }
            let cmd = pursue(r.g, r);
            const b = this.blocker(r);
            const yieldTo = b && (b.i < r.i || this.blocker(b) !== r || b.state === 'idle');
            if (b && yieldTo) {
                cmd = { throttle: 0, turn: cmd.turn * 0.3 };
                r.wait += dt;
                r.ring.material.opacity = 0.4 + 0.4 * Math.abs(Math.sin(t * 6));
                // deadlock: we're waiting on each other, or stuck behind a parked robot
                if (r.wait > 1.6 && (this.blocker(b) === r || b.state === 'idle' || b.wait > 1.6)) {
                    r.wait = 0;
                    s.deadlocks++;
                    s.ui.dead.textContent = String(s.deadlocks);
                    const goal = r.state === 'toPick' ? r.order.pick : r.order.drop;
                    this.route(ctx, r, goal, [b.g.position]);
                    ctx.hud.toast(`Deadlock · ${r.name} rerouted around ${b.name}`, 'bad');
                }
            } else { r.wait = 0; r.ring.material.opacity = 0.9; }
            const others = s.robots.filter((o) => o !== r).map((o) => ({ x: o.g.position.x, z: o.g.position.z, r: 0.6 }));
            stepVehicle(r.g, r.phys, { ...cmd, limit: 0.85 }, dt, { boxes: ctx.deps.collisionBoxes, circles: others });

            const o = r.order;
            if (r.state === 'toPick' && Math.hypot(o.pick.x - r.g.position.x, o.pick.z - r.g.position.z) < 1.6) {
                r.state = 'toDrop'; o.state = 'picked';
                r.g.attach(o.crate); o.crate.position.set(0, 1.62 / r.g.scale.x, 0); o.crate.rotation.set(0, 0, 0);
                o.pm.visible = false;
                o.dm.visible = true; o.dm.userData.ring.material.color.setHex(r.color); o.dm.userData.el.style.setProperty('--c', `#${new THREE.Color(r.color).getHexString()}`);
                this.route(ctx, r, o.drop);
                dirty = true;
            } else if (r.state === 'toDrop' && Math.hypot(o.drop.x - r.g.position.x, o.drop.z - r.g.position.z) < 1.6) {
                o.state = 'done'; s.score++;
                ctx.hud.score(String(s.score)); ctx.hud.toast(`${r.name} delivered #${o.id}`);
                r.state = 'idle'; r.order = null; r.route = [];
                disposeMesh(ctx.scene, r.routeM); r.routeM = null;
                ctx.scene.attach(o.crate);
                this.cleanup(ctx, o);
                dirty = true;
            }
        }

        if (dirty) this.renderOrders();
        else if (s.frame % 10 === 0) {
            for (const o of s.orders) { const el = s.ui.orders.querySelector(`[data-left="${o.id}"]`); if (el) el.textContent = fmtTime(o.left); }
        }

        // camera frames the whole fleet
        const c = new THREE.Vector3();
        s.robots.forEach((r) => c.add(r.g.position));
        c.multiplyScalar(1 / 3);
        let spread = 0;
        s.robots.forEach((r) => { spread = Math.max(spread, r.g.position.distanceTo(c)); });
        const h = 26 + spread * 0.9;
        ctx.camTo(new THREE.Vector3(c.x, h, c.z - h * 0.55), new THREE.Vector3(c.x, 0, c.z + 2), 2.5);
    },

    cleanup(ctx, o) {
        disposeMarker(ctx.scene, o.pm);
        disposeMarker(ctx.scene, o.dm);
        o.crate.parent?.remove(o.crate);
        o.crate.geometry.dispose(); o.crate.material.dispose();
    },

    timeUp() {
        const s = this.s;
        const stars = STARS.filter((n) => s.score >= n).length;
        return { stars, score: `${s.score} delivered`, note: `${s.expired} expired, ${s.deadlocks} deadlock${s.deadlocks === 1 ? '' : 's'} resolved. Spreading robots across the site keeps traffic down.` };
    },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        ctx.map.blocked.set(s.saved);
        s.orders.forEach((o) => { if (o.state !== 'done' && o.state !== 'expired') this.cleanup(ctx, o); });
        s.robots.forEach((r) => {
            disposeMesh(ctx.scene, r.routeM);
            r.tag.element.remove();
            r.g.remove(r.tag, r.ring);
            r.ring.geometry.dispose(); r.ring.material.dispose();
            if (r.i) ctx.scene.remove(r.g);
        });
        this.s = null;
    },
};
