/**
 * photoreal.js
 * The photoreal layer (Poly Haven, CC0; credits in public/models/CREDITS.md):
 * PBR surfaces for the hall floor, walls, yard and road, and scanned/modelled
 * props (steel shelving stocked with boxes and crates, tool carts, fluorescent
 * fittings, an overhead crane, a roller-shutter door, street lamps, hydrants,
 * utility boxes, a security camera). Placeholders keep their collision boxes;
 * models are fitted inside them, so planners, games and the LiDAR scan are
 * unaffected.
 */

import * as THREE from 'three';
import { loadModel, instance, fitInto, localBox, pbrMaterial, clayMaterial, tone } from './assets.js';
import { DOOR } from './route.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const PH = (n) => `ph/${n}/${n}.gltf`;
const SHELF_LEVELS = [0.052, 0.29, 0.528, 0.762];

function fadeIn(obj, mats) {
    obj.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = o.receiveShadow = true;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.transparent = true; mats?.add(m); });
    });
}

/**
 * Merge every static mesh under `root` whose material is in `mats` into one
 * mesh per material (draw calls drop from thousands to a handful).
 */
function mergeStatic(root, mats, kindOf = () => undefined) {
    root.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
    const groups = new Map();
    root.traverse((o) => {
        if (!o.isMesh || !mats.has(o.material) || o.isSkinnedMesh) return;
        for (let q = o; q && q !== root; q = q.parent) if (!q.visible) return;
        const g = o.geometry.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
        // chunk by 30 m along the hall so off-screen chunks are still culled
        const key = `${o.material.uuid}:${Math.floor(new THREE.Vector3().setFromMatrixPosition(o.matrixWorld).z / 30)}`;
        if (!groups.has(key)) groups.set(key, { geos: [], meshes: [], mat: o.material });
        const e = groups.get(key); e.geos.push(g.index ? g : g); e.meshes.push(o);
    });
    groups.forEach(({ geos, meshes, mat }) => {
        const merged = mergeGeometries(geos.map((g) => (g.index ? g.toNonIndexed() : g)), false);
        if (!merged) return;
        meshes.forEach((m) => m.removeFromParent());
        const big = new THREE.Mesh(merged, mat);
        big.receiveShadow = true;
        // stock on the shelves sits in the shelving's own shadow: skip it in the shadow pass
        big.castShadow = !/cardboard|box|crate/i.test(mat.name);
        big.userData.kind = kindOf(mat);
        big.userData.src = 'merged:' + (meshes[0].userData.src || '?');
        root.add(big);
    });
}

/** Seeded random so the dressing is the same on every visit. */
function rng(seed = 7) { return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; }

export async function photorealFactory(factory) {
    const { factoryGroup, factoryMats, floor, wallMat } = factory;
    const rnd = rng(11);

    // ── surfaces ──────────────────────────────────────────────────────────────
    floor.material = pbrMaterial('floor', [10, 32], { roughness: 0.9 });
    floor.material.transparent = true; factoryMats.add(floor.material);
    const wall = pbrMaterial('wall', [40, 4], { metalness: 0.25 });
    ['map', 'normalMap', 'roughnessMap', 'color', 'metalness', 'roughness'].forEach((k) => { wallMat[k] = wall[k]; });
    wallMat.needsUpdate = true;

    const [shelf, box, barrel, cart, crane, sign] = await Promise.all(
        ['steel_frame_shelves_01', 'cardboard_box_01', 'Barrel_01', 'tool_cart', 'overhead_crane', 'WetFloorSign_01'].map((n) => loadModel(PH(n))),
    );
    const put = (gltf, parent, b, opts) => { const m = instance(gltf); fitInto(m, b, opts); parent.add(m); fadeIn(m, factoryMats); return m; };

    // ── racks → stocked steel shelving, workbenches → tool carts ─────────────
    factoryGroup.children.forEach((g) => {
        const kind = g.userData.kind;
        if (kind !== 'rack' && kind !== 'workbench' && kind !== 'pallet') return;
        const b = localBox(g);
        const size = b.getSize(new THREE.Vector3());
        const long = size.x >= size.z ? 'x' : 'z';
        if (kind === 'rack') {
            g.children.forEach((c) => { if (!c.userData.dressed) c.visible = false; });
            const n = 2, h = Math.min(size.y, 4.3);
            for (let k = 0; k < n; k++) {
                const cell = b.clone();
                cell.min[long] = b.min[long] + (size[long] / n) * k;
                cell.max[long] = cell.min[long] + size[long] / n;
                cell.max.y = b.min.y + h;
                const unit = put(shelf, g, cell, { uniform: true, by: 'footprint' });
                unit.userData.dressed = true;
                const ub = new THREE.Box3().setFromObject(unit);
                const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
                ub.applyMatrix4(inv);
                const uh = ub.max.y - ub.min.y;
                // stock the lower two or three shelves (the top one is above the camera's eye line)
                SHELF_LEVELS.slice(0, 2 + (rnd() > 0.4 ? 1 : 0)).forEach((f) => {
                    const y = ub.min.y + uh * f + 0.03;
                    const along = ub.max[long] - ub.min[long];
                    let t = 0.06;
                    while (t < 0.9) {
                        if (rnd() < 0.3) { t += 0.18; continue; }
                        const src = box;
                        const w = src === box ? 0.42 : 0.5;
                        const depth = (long === 'x' ? ub.max.z - ub.min.z : ub.max.x - ub.min.x) * 0.7;
                        const c0 = ub.min[long] + along * t;
                        const bb = new THREE.Box3();
                        bb.min.y = y; bb.max.y = y + Math.min(uh * 0.2, 0.9);
                        bb.min[long] = c0; bb.max[long] = c0 + w * (uh / 2.14) * 0.55;
                        const other = long === 'x' ? 'z' : 'x';
                        const mid = (ub.min[other] + ub.max[other]) / 2;
                        bb.min[other] = mid - depth / 2; bb.max[other] = mid + depth / 2;
                        const it = put(src, g, bb, { uniform: true, by: 'footprint' });
                        it.userData.dressed = true;
                        t += (bb.max[long] - bb.min[long]) / along + 0.03;
                    }
                });
            }
        } else if (kind === 'workbench') {
            g.children.forEach((c) => { if (!c.userData.dressed) c.visible = false; });
            const m = put(cart, g, b, { uniform: true, by: 'footprint' });
            m.userData.dressed = true;
        } else if (kind === 'pallet') {
            // keep the timber pallet, stack boxes and crates on it
            const top = b.max.y, cx = (b.min.x + b.max.x) / 2, cz = (b.min.z + b.max.z) / 2;
            const layers = 2 + (rnd() > 0.5 ? 1 : 0);
            for (let L = 0; L < layers; L++) for (const [dx, dz] of [[-0.33, -0.33], [0.33, -0.33], [-0.33, 0.33], [0.33, 0.33]]) {
                if (L === layers - 1 && rnd() < 0.35) continue;
                const s = 0.6;
                const it = put(box, g, new THREE.Box3(new THREE.Vector3(cx + dx - s / 2, top + L * 0.55, cz + dz - s / 2), new THREE.Vector3(cx + dx + s / 2, top + L * 0.55 + 0.6, cz + dz + s / 2)), { uniform: true, by: 'footprint' });
                it.userData.dressed = true;
            }
            if (rnd() < 0.5) {
                const bx = b.max.x + 0.45;
                put(barrel, g, new THREE.Box3(new THREE.Vector3(bx - 0.3, 0, cz - 0.3), new THREE.Vector3(bx + 0.3, 0.9, cz + 0.3)), { uniform: true }).userData.dressed = true;
            }
        }
    });

    // ── fluorescent fittings in rows under the roof ───────────────────────────
    // 138 fittings, 12 m up: two instanced meshes (a housing and a glowing
    // diffuser) instead of a scanned model each, ~3k triangles in 2 draw calls
    const spots = [];
    for (let z = -75; z <= 90; z += 7.5) for (const x of [-20, -12, -4, 4, 12, 20]) spots.push([x, z]);
    // a slim batten with two glowing tubes under it (merged, then instanced)
    const rail = new THREE.BoxGeometry(2.5, 0.05, 0.16);
    const tubes = mergeGeometries([-0.055, 0.055].map((dz) => new THREE.CylinderGeometry(0.03, 0.03, 2.4, 8).rotateZ(Math.PI / 2).translate(0, -0.05, dz).toNonIndexed()));
    const housing = new THREE.InstancedMesh(rail, new THREE.MeshStandardMaterial({ color: 0xdfe2e5, metalness: 0.3, roughness: 0.5, transparent: true }), spots.length);
    const tube = new THREE.InstancedMesh(tubes, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xfffaf0, emissiveIntensity: 2.2, transparent: true }), spots.length);
    const mtx = new THREE.Matrix4();
    spots.forEach(([x, z], i) => {
        housing.setMatrixAt(i, mtx.makeTranslation(x, 12.8, z));
        tube.setMatrixAt(i, mtx.makeTranslation(x, 12.8, z));
    });
    [housing, tube].forEach((m) => { m.castShadow = m.receiveShadow = false; factoryMats.add(m.material); factoryGroup.add(m); });

    // ── an overhead crane over the loading bay, by the exit door, toned to the
    //    hall's light palette (kept clear of the assembly stand and hero shot)
    const cr = put(crane, factoryGroup, new THREE.Box3(new THREE.Vector3(-8.6, 10.4, 84), new THREE.Vector3(8.6, 13.4, 91)), { uniform: true, by: 'footprint' });
    cr.traverse((o) => { if (o.isMesh) { o.castShadow = false; tone(o.material, 0.7, 0.22); } });

    // merge all the static photoreal props into a few draw calls
    const kinds = { cardboard_box_01: 'rack', steel_frame_shelves_01: 'rack', plastic_crate_03: 'rack', tool_cart: 'workbench', Barrel_01: 'pallet' };
    const mats = new Set();
    factoryGroup.traverse((o) => { if (o.isMesh && (kinds[o.material.name] || /fluorescent/.test(o.material.name))) mats.add(o.material); });
    mergeStatic(factoryGroup, mats, (m) => kinds[m.name]);

    // a wet-floor sign near the loading door
    put(sign, factoryGroup, new THREE.Box3(new THREE.Vector3(DOOR.x - 6.4, 0, 101), new THREE.Vector3(DOOR.x - 5.8, 0.65, 101.6)), { uniform: true });
}

export async function photorealSite(site) {
    const { ground, apron, shutter, site: group } = site;
    ground.material = pbrMaterial('yard', [160, 180]);
    apron.material = pbrMaterial('yard', [12, 5], { color: 0xe6e3dd });
    const [door, cam, barrier, util] = await Promise.all(['rollershutter_door', 'security_camera_01', 'concrete_road_barrier', 'utility_box_01'].map((n) => loadModel(PH(n))));
    const put = (gltf, b, opts) => { const m = instance(gltf); fitInto(m, b, opts); group.add(m); m.traverse((o) => { if (o.isMesh) o.castShadow = o.receiveShadow = true; }); return m; };
    // half-raised roller shutter in the loading door (keep only the plain panel)
    if (shutter) shutter.visible = false;
    const sh = instance(door);
    sh.children.filter((c) => /graffiti/i.test(c.name)).forEach((c) => c.removeFromParent());
    fitInto(sh, new THREE.Box3(new THREE.Vector3(DOOR.x - 4, 5.7, 110.1), new THREE.Vector3(DOOR.x + 4, 7.05, 110.45)));
    group.add(sh);
    put(cam, new THREE.Box3(new THREE.Vector3(DOOR.x + 4.6, 7.4, 110.5), new THREE.Vector3(DOOR.x + 5.1, 8.0, 111.1)), { uniform: true });
    // barriers along the yard edge and a utility cabinet by the door
    [-30, -24, 24, 30].forEach((x) => put(barrier, new THREE.Box3(new THREE.Vector3(x - 1.6, 0, 135.6), new THREE.Vector3(x + 1.6, 0.85, 136.4)), { uniform: true, by: 'footprint' }));
    put(util, new THREE.Box3(new THREE.Vector3(DOOR.x + 6.2, 0, 111), new THREE.Vector3(DOOR.x + 7.0, 1.7, 111.6)), { uniform: true });
}

export async function photorealOutdoor(outdoor) {
    const { outdoorGroup, roadGround } = outdoor;
    // asphalt under the painted markings: keep the canvas markings as a decal layer
    const marks = roadGround.material.map;
    const asphalt = pbrMaterial('road', [6, 40]);
    roadGround.material = asphalt;
    if (marks) {
        const cv = marks.image, g = cv.getContext('2d');
        const d = g.getImageData(0, 0, cv.width, cv.height);
        for (let i = 0; i < d.data.length; i += 4) { const lum = d.data[i] + d.data[i + 1] + d.data[i + 2]; d.data[i + 3] = lum > 700 ? 255 : 0; }
        g.putImageData(d, 0, 0); marks.needsUpdate = true;
        const overlay = new THREE.Mesh(roadGround.geometry, new THREE.MeshStandardMaterial({ map: marks, transparent: true, roughness: 0.7, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1 }));
        overlay.rotation.copy(roadGround.rotation); overlay.position.copy(roadGround.position); overlay.position.y += 0.005;
        overlay.receiveShadow = true;
        outdoorGroup.add(overlay);
    }
    // trees as clay
    const clay = clayMaterial();
    outdoorGroup.children.filter((o) => o.name === 'tree').forEach((t) => t.traverse((o) => { if (o.isMesh) o.material = clay; }));
    const [lampM, hydrant] = await Promise.all(['street_lamp_01', 'fire_hydrant'].map((n) => loadModel(PH(n))));
    // replace procedural lamps with real ones
    outdoorGroup.children.filter((o) => o.name === 'lamp').forEach((l) => {
        l.visible = false;
        const p = l.position;
        const m = instance(lampM);
        fitInto(m, new THREE.Box3(new THREE.Vector3(p.x - 0.6, 0, p.z - 0.6), new THREE.Vector3(p.x + 0.6, 6.2, p.z + 0.6)), { uniform: true, turn: p.x < 0 ? Math.PI / 2 : -Math.PI / 2 });
        m.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (/bulb|glass/i.test(o.material.name)) { o.material.emissive = new THREE.Color(0xfff2d6); o.material.emissiveIntensity = 0.6; } } });
        outdoorGroup.add(m);
    });
    [[-11.4, -30], [11.4, 6], [-11.4, 40], [11.4, 70]].forEach(([x, z]) => {
        const m = instance(hydrant);
        fitInto(m, new THREE.Box3(new THREE.Vector3(x - 0.3, 0, z - 0.3), new THREE.Vector3(x + 0.3, 0.8, z + 0.3)), { uniform: true });
        m.traverse((o) => { if (o.isMesh) o.castShadow = true; });
        outdoorGroup.add(m);
    });
}
