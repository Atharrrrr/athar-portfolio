/**
 * kit.js
 * Shared pieces for the bring-up campaign levels: vehicle physics with
 * collisions, pure-pursuit path following, floor markers and route lines.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

export const MAX_SPEED = 8.5;
export const MAX_TURN = 2.4;
const ACCEL = 7, BRAKE = 14;

const _p = new THREE.Vector3();
const OFFSETS = [new THREE.Vector3(0, 0, 0.9), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.9)];

/** Does a robot group overlap any static box or any of the extra circles? */
export function collides(group, boxes, circles = [], radius = 0.65) {
    group.updateMatrixWorld(true);
    for (const off of OFFSETS) {
        _p.copy(off).applyMatrix4(group.matrixWorld);
        for (const box of boxes) {
            if (box.min.y > 2.0) continue;
            const cx = Math.max(box.min.x, Math.min(_p.x, box.max.x));
            const cz = Math.max(box.min.z, Math.min(_p.z, box.max.z));
            if ((_p.x - cx) ** 2 + (_p.z - cz) ** 2 < radius * radius) return true;
        }
    }
    for (const c of circles) {
        const dx = group.position.x - c.x, dz = group.position.z - c.z;
        if (dx * dx + dz * dz < (c.r + 0.55) ** 2) return true;
    }
    return false;
}

/**
 * One physics step for a differential-drive robot.
 * state: { speed }  cmd: { throttle -1..1, turn -1..1, limit 0..1 }
 * Returns the distance moved.
 */
export function stepVehicle(group, state, cmd, dt, { boxes = [], circles = [], maxSpeed = MAX_SPEED } = {}) {
    const target = cmd.throttle * maxSpeed * (cmd.throttle > 0 ? (cmd.limit ?? 1) : 0.5);
    const rate = Math.abs(target) > Math.abs(state.speed) ? ACCEL : BRAKE;
    state.speed += THREE.MathUtils.clamp(target - state.speed, -rate * dt, rate * dt);
    const oldX = group.position.x, oldZ = group.position.z, oldR = group.rotation.y;
    group.rotation.y += cmd.turn * MAX_TURN * dt * (0.45 + 0.55 * Math.min(1, Math.abs(state.speed) / 3 + 0.4));
    group.translateZ(state.speed * dt);
    if (collides(group, boxes, circles)) {
        group.position.x = oldX; group.position.z = oldZ; group.rotation.y = oldR;
        state.speed = 0;
        state.bumped = true;
    } else state.bumped = false;
    group.position.x = THREE.MathUtils.clamp(group.position.x, -31, 31);
    group.position.z = THREE.MathUtils.clamp(group.position.z, -89, 109);
    return Math.hypot(group.position.x - oldX, group.position.z - oldZ);
}

/** Pure pursuit on a list of {x,z} waypoints. Mutates follower.idx. */
export function pursue(group, follower) {
    const route = follower.route;
    if (!route || !route.length) return { throttle: 0, turn: 0, done: true };
    const px = group.position.x, pz = group.position.z;
    while (follower.idx < route.length - 1 && Math.hypot(route[follower.idx].x - px, route[follower.idx].z - pz) < 1.4) follower.idx++;
    const goal = route[route.length - 1];
    const dGoal = Math.hypot(goal.x - px, goal.z - pz);
    const look = route[follower.idx];
    let err = Math.atan2(look.x - px, look.z - pz) - group.rotation.y;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    const turn = THREE.MathUtils.clamp(err * 2.4, -1, 1);
    let throttle = THREE.MathUtils.clamp(1 - Math.abs(err) / 1.1, 0.12, 1) * THREE.MathUtils.clamp(dGoal / 4, 0.25, 1);
    if (dGoal < 0.6) throttle = 0;
    return { throttle, turn, done: dGoal < 0.6, dGoal };
}

/** Flat ring marker with a light beam and a floating tag. */
export function makeMarker(scene, color, text) {
    const g = new THREE.Group();
    const mat = (o) => new THREE.MeshBasicMaterial({ color, transparent: true, toneMapped: false, side: THREE.DoubleSide, ...o });
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.05, 1.3, 48), mat({ opacity: 0.9 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(1.05, 48), mat({ opacity: 0.16 }));
    disc.rotation.x = -Math.PI / 2; disc.position.y = 0.04; g.add(disc);
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.9, 9, 24, 1, true), mat({ opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }));
    beam.position.y = 4.5; g.add(beam);
    const el = document.createElement('div');
    el.className = 'g-tag';
    el.style.setProperty('--c', `#${new THREE.Color(color).getHexString()}`);
    el.textContent = text;
    const label = new CSS2DObject(el);
    label.position.set(0, 2.6, 0);
    g.add(label);
    g.userData = { ring, label, el };
    g.visible = false;
    scene.add(g);
    return g;
}

export function disposeMarker(scene, m) {
    m.userData.label.element.remove();
    m.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } });
    scene.remove(m);
}

/** Thick route line along waypoints. Returns a mesh (or null). */
export function routeMesh(points, color = 0xf5b301, y = 0.08, radius = 0.09) {
    if (!points || points.length < 2) return null;
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p.x, y, p.z)), false, 'centripetal', 0.2);
    const m = new THREE.Mesh(
        new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), radius, 6, false),
        new THREE.MeshBasicMaterial({ color, toneMapped: false }),
    );
    m.renderOrder = 3;
    return m;
}

export function disposeMesh(scene, m) {
    if (!m) return;
    scene.remove(m);
    m.geometry.dispose();
    m.material.dispose?.();
}

/** Pick a random free station with clearance, between minD and maxD from `from`. */
export function stationPicker(map) {
    const { cols, rows, blocked } = map;
    const list = [];
    for (let r = 4; r < rows - 4; r += 2) for (let c = 4; c < cols - 4; c += 2) {
        let ok = true;
        for (let dr = -3; dr <= 3 && ok; dr++) for (let dc = -3; dc <= 3; dc++) if (blocked[(r + dr) * cols + c + dc]) { ok = false; break; }
        if (ok) list.push(map.toWorld(r * cols + c));
    }
    return (from, minD, maxD, zMin = -80, zMax = 100) => {
        for (let k = 0; k < 500; k++) {
            const s = list[(Math.random() * list.length) | 0];
            const d = Math.hypot(s.x - from.x, s.z - from.z);
            if (d >= minD && d <= maxD && s.z > zMin && s.z < zMax) return s;
        }
        return list[(Math.random() * list.length) | 0];
    };
}

export const fmtTime = (t) => {
    const s = Math.max(0, Math.ceil(t));
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

/** Escape text for innerHTML templates built from our own data. */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
