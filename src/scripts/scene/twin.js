/**
 * twin.js
 * The finale: a digital twin of the site. A small fleet of robots runs jobs
 * across the hall on A*-planned routes, each route drawn in its own colour,
 * seen from above with the roof off.
 */

import * as THREE from 'three';
import { plan, smooth } from './planner.js';
import { routeMesh, disposeMesh, stationPicker } from './game/kit.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const COLORS = [0xf5b301, 0x22d3ee, 0xf472b6, 0x34d399, 0xa78bfa, 0xfb923c];

/**
 * The finale is seen from ~135 m up, where the full robot (~140 parts,
 * ~100k triangles) is a few pixels across. Each twin is a stand-in with the
 * same footprint and colours: two merged meshes, a few hundred triangles.
 */
function proxyRobot(amrGroup) {
    const box = new THREE.Box3().setFromObject(amrGroup);
    const size = box.getSize(new THREE.Vector3());
    // the robot's main body material: the largest mesh's
    let body = null, best = 0;
    amrGroup.traverse((o) => {
        if (!o.isMesh || !o.material?.color) return;
        const b = new THREE.Box3().setFromObject(o).getSize(new THREE.Vector3());
        const v = b.x * b.y * b.z;
        if (v > best) { best = v; body = o.material; }
    });
    const bodyMat = body ?? new THREE.MeshStandardMaterial({ color: 0xf5c518, roughness: 0.5 });
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x24272c, roughness: 0.7 });
    const at = (g, x, y, z) => g.translate(x, y, z);
    const W = size.x, H = size.y, L = size.z, cy = box.min.y;
    const shell = [
        at(new THREE.BoxGeometry(W * 0.86, H * 0.42, L * 0.94), 0, cy + H * 0.36, 0),
        at(new THREE.BoxGeometry(W * 0.6, H * 0.18, L * 0.5), 0, cy + H * 0.66, -L * 0.1),
    ];
    const r = Math.min(H * 0.22, L * 0.16);
    const wheel = (x, z) => at(new THREE.CylinderGeometry(r, r, W * 0.12, 14).rotateZ(Math.PI / 2), x, cy + r, z);
    const dark = [
        wheel(-W * 0.45, L * 0.3), wheel(W * 0.45, L * 0.3), wheel(-W * 0.45, -L * 0.3), wheel(W * 0.45, -L * 0.3),
        at(new THREE.CylinderGeometry(W * 0.1, W * 0.1, H * 0.12, 16), 0, cy + H * 0.81, L * 0.22),
    ];
    const g = new THREE.Group();
    [[shell, bodyMat], [dark, darkMat]].forEach(([geos, mat]) => {
        const m = new THREE.Mesh(mergeGeometries(geos.map((x) => x.toNonIndexed())), mat);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
    });
    return g;
}

export function createTwin(scene, amrGroup, map) {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    const pick = stationPicker(map);
    const proto = proxyRobot(amrGroup);
    const robots = COLORS.map((color, i) => {
        const g = proto.clone(true);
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
