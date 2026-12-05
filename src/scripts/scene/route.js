/**
 * route.js
 * The robot's journey through the site, as one smooth curve:
 * off the assembly stand, through the hall on an A*-planned route around the
 * real obstacles, out of the loading door, across the yard and down the street.
 */

import * as THREE from 'three';
import { buildCostmap, plan, smooth } from './planner.js';

export const STAND = { x: 0, z: -24 };      // assembly test stand
export const DOOR = { x: 12, z: 110 };      // loading door in the front wall
export const OUT_Z = 255;                   // street group offset (road starts ~z 135)

// Scenic stops inside the hall: weave from the centre aisle into the side aisle
const HALL_WAYPOINTS = [STAND, { x: 0, z: -6 }, { x: 11.6, z: 16 }, { x: 11.6, z: 60 }, { x: 12, z: 104 }];
const OUTSIDE = [
    { x: 12, z: 110 }, { x: 12, z: 117 }, { x: 9.5, z: 124 }, { x: 4, z: 131 }, { x: 0.5, z: 140 },
    { x: 0, z: 150 }, { x: 0, z: 240 }, { x: 0, z: 330 },
];

export function buildRoute(collisionBoxes) {
    const map = buildCostmap(collisionBoxes, { inflate: 1.25 });
    const pts = [];
    for (let i = 0; i < HALL_WAYPOINTS.length - 1; i++) {
        const a = HALL_WAYPOINTS[i], b = HALL_WAYPOINTS[i + 1];
        const res = plan(map, map.nearestFree(a.x, a.z), map.nearestFree(b.x, b.z), 'astar');
        const leg = res.found ? smooth(map, res.path).map(map.toWorld) : [a, b];
        leg[0] = i === 0 ? a : leg[0];
        pts.push(...(i === 0 ? leg : leg.slice(1)));
    }
    pts.push(...OUTSIDE);

    // drop points that are too close together, then fit a smooth curve
    const clean = [pts[0]];
    for (const p of pts.slice(1)) {
        const q = clean[clean.length - 1];
        if (Math.hypot(p.x - q.x, p.z - q.z) > 2.5) clean.push(p);
    }
    const curve = new THREE.CatmullRomCurve3(clean.map((p) => new THREE.Vector3(p.x, 0, p.z)), false, 'centripetal', 0.5);
    curve.arcLengthDivisions = 2000;
    const length = curve.getLength();

    const _p = new THREE.Vector3(), _t = new THREE.Vector3();
    /** Pose at arc distance s (metres from the stand). */
    function at(s) {
        const u = THREE.MathUtils.clamp(s / length, 0, 1);
        curve.getPointAt(u, _p);
        curve.getTangentAt(u, _t);
        return { x: _p.x, z: _p.z, heading: Math.atan2(_t.x, _t.z) };
    }
    /** Arc distance of the curve point nearest to (x, z). */
    function sAt(x, z) {
        let best = 0, bd = Infinity;
        for (let i = 0; i <= 1000; i++) {
            curve.getPointAt(i / 1000, _p);
            const d = (_p.x - x) ** 2 + (_p.z - z) ** 2;
            if (d < bd) { bd = d; best = i / 1000; }
        }
        return best * length;
    }
    return { curve, length, at, sAt, map };
}

/** A painted AGV lane following the route, as a dashed ribbon on the floor. */
export function laneMesh(route, { from = 0, to = route.length, width = 0.16, y = 0.012, color = 0xf2b705 } = {}) {
    const steps = Math.ceil((to - from) / 0.25);
    const pos = [], uv = [], idx = [];
    for (let i = 0; i <= steps; i++) {
        const s = from + ((to - from) * i) / steps;
        const p = route.at(s);
        const nx = Math.cos(p.heading), nz = -Math.sin(p.heading);
        for (const side of [-1, 1]) {
            pos.push(p.x + nx * side * width, y, p.z + nz * side * width);
            uv.push(side < 0 ? 0 : 1, s / 1.2);
        }
        if (i < steps) { const k = i * 2; idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const cv = document.createElement('canvas'); cv.width = 4; cv.height = 64;
    const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, 4, 38);
    const tex = new THREE.CanvasTexture(cv); tex.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, alphaMap: tex, transparent: true, roughness: 0.6, depthWrite: false }));
    m.renderOrder = 1;
    m.receiveShadow = true;
    return m;
}
