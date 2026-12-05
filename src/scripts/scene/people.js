/**
 * people.js
 * The site's people: simple, readable figures (a work suit, a hard hat, a
 * head), in the same flat-shaded style as the rest of the scene and easy to
 * spot against the light floor.
 *
 * Cheap to draw: the torso, head and hat are one vertex-coloured mesh; only
 * the four limbs are separate (they swing). Geometry and materials are shared
 * between all people of the same outfit.
 */

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const SKIN = 0xf1c7a5;
export const OUTFITS = [
    { suit: 0x3b82f6, hat: 0xf59e0b },  // blue overalls, amber hat
    { suit: 0xf97316, hat: 0xfacc15 },  // hi-vis orange, yellow hat
    { suit: 0x475569, hat: 0xf8fafc },  // slate overalls, white hat
];

const tint = (geo, hex) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = new THREE.Color(hex);
    const col = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < col.length; i += 3) { col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
};

const cache = new Map();
function kit(outfit) {
    if (cache.has(outfit)) return cache.get(outfit);
    const body = mergeGeometries([
        tint(new THREE.BoxGeometry(0.3, 0.6, 0.2).translate(0, 0.9, 0), outfit.suit),
        tint(new THREE.SphereGeometry(0.12, 14, 10).translate(0, 1.3, 0), SKIN),
        tint(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 14).translate(0, 1.38, 0), outfit.hat),
    ]);
    const k = {
        body,
        bodyMat: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 }),
        limbMat: new THREE.MeshStandardMaterial({ color: outfit.suit, roughness: 0.8 }),
        arm: new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8).translate(0, -0.25, 0),
        leg: new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8).translate(0, -0.3, 0),
    };
    cache.set(outfit, k);
    return k;
}

/**
 * A person standing at the origin, facing +z, 1.45 m tall.
 * Returns { group, la, ra, ll, rl } (the limbs, for walk()).
 */
export function buildPerson(outfit = OUTFITS[0]) {
    const k = kit(outfit);
    const group = new THREE.Group();
    const body = new THREE.Mesh(k.body, k.bodyMat);
    const la = new THREE.Mesh(k.arm, k.limbMat); la.position.set(0.18, 1.15, 0);
    const ra = new THREE.Mesh(k.arm, k.limbMat); ra.position.set(-0.18, 1.15, 0);
    const ll = new THREE.Mesh(k.leg, k.limbMat); ll.position.set(0.08, 0.6, 0);
    const rl = new THREE.Mesh(k.leg, k.limbMat); rl.position.set(-0.08, 0.6, 0);
    group.add(body, la, ra, ll, rl);
    group.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    return { group, la, ra, ll, rl };
}

/** Swing the limbs for a walking gait. phase in radians. */
export function walk(p, phase, amount = 0.5) {
    const s = Math.sin(phase) * amount;
    p.la.rotation.x = s; p.ra.rotation.x = -s;
    p.ll.rotation.x = -s; p.rl.rotation.x = s;
}
