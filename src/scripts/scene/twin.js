/**
 * twin.js
 * The finale: a digital twin of the site. A small fleet of robots runs jobs
 * across the hall on A*-planned routes, each route drawn in its own colour,
 * seen from above with the roof off.
 */

import * as THREE from 'three';
import { plan, smooth } from './planner.js';
import { routeMesh, disposeMesh, stationPicker } from './game/kit.js';

const COLORS = [0xf5b301, 0x22d3ee, 0xf472b6, 0x34d399, 0xa78bfa, 0xfb923c];

export function createTwin(scene, amrGroup, map) {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    const pick = stationPicker(map);
    const robots = COLORS.map((color, i) => {
        const g = amrGroup.clone(true);
        g.scale.multiplyScalar(2.1);
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.3, 1.65, 40), new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide }));
        ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; ring.scale.setScalar(1 / g.scale.x);
        g.add(ring);
        const start = pick({ x: 0, z: -60 + i * 26 }, 0, 30, -80, 100);
        g.position.set(start.x, 0, start.z);
        group.add(g);
        return { g, ring, color, route: [], idx: 0, line: null, speed: 7 + i * 0.6, wait: Math.random() * 1.5, paused: false };
    });

    function newJob(r) {
        const from = { x: r.g.position.x, z: r.g.position.z };
        const to = pick(from, 25, 90, -82, 104);
        const res = plan(map, map.nearestFree(from.x, from.z), map.nearestFree(to.x, to.z), 'astar');
        disposeMesh(group, r.line); r.line = null;
        if (!res.found) { r.route = []; return; }
        r.route = smooth(map, res.path).map(map.toWorld);
        r.idx = 0;
        r.line = routeMesh([from, ...r.route], r.color, 0.1, 0.32);
        group.add(r.line);
    }

    function update(dt) {
        if (!group.visible) return;
        for (const r of robots) {
            if (r.paused) continue;
            if (r.wait > 0) { r.wait -= dt; if (r.wait <= 0) newJob(r); continue; }
            if (!r.route.length) { r.wait = 0.5; continue; }
            const p = r.g.position, w = r.route[r.idx];
            const dx = w.x - p.x, dz = w.z - p.z, d = Math.hypot(dx, dz);
            const step = r.speed * dt;
            if (d <= step) {
                p.x = w.x; p.z = w.z;
                if (++r.idx >= r.route.length) { r.route = []; r.wait = 1.2; }
            } else {
                p.x += (dx / d) * step; p.z += (dz / d) * step;
                const want = Math.atan2(dx, dz);
                let e = want - r.g.rotation.y; e = Math.atan2(Math.sin(e), Math.cos(e));
                r.g.rotation.y += e * Math.min(1, dt * 8);
            }
        }
    }

    return { group, update, robots };
}
