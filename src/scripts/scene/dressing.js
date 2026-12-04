/**
 * dressing.js
 * Swaps the procedural placeholders for CC0 Kenney models once they load,
 * and gives every environment a consistent, muted material palette.
 *
 * Collision volumes, the LiDAR point cloud and the detection boxes were all
 * computed from the procedural layout at build time, so dressing never moves
 * anything the simulation or planners depend on: models are fitted into the
 * placeholders' own bounding boxes.
 */

import * as THREE from 'three';
import { loadModel, instance, toneObject, fitInto, localBox } from './assets.js';

// Procedural colours → quieter "architectural model" palette
const PALETTE = new Map([
    [0xd1d5db, 0xe4e2dc], // pillars
    [0xe2e8f0, 0xefede8], // walls, workstations
    [0x475569, 0x34373c], // racks
    [0x94a3b8, 0xcac4b9], // crates
    [0xf59e0b, 0xd8a441], // crate accents
    [0x0284c7, 0x5f7f92], // barrels
    [0x8b5a2b, 0xa88b68], // pallets
    [0xeab308, 0xe0b12b], // bollards
    [0xef4444, 0xc86a50], // equipment
    [0xf97316, 0xd9783f], // robot arm
    [0x334155, 0x3d4148], // conveyor frames
]);

function repaint(root, map = PALETTE) {
    const seen = new Set();
    root.traverse((o) => {
        if (!o.isMesh) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => {
            if (seen.has(m) || !m.color) return;
            seen.add(m);
            const to = map.get(m.color.getHex());
            if (to !== undefined) m.color.setHex(to);
        });
    });
}

function hideOwnMeshes(group) {
    group.children.forEach((c) => { if (!c.userData.dressed) c.visible = false; });
}

function addToFade(obj, mats) {
    obj.traverse((o) => {
        if (!o.isMesh) return;
        (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { m.transparent = true; mats.add(m); });
    });
}

/**
 * Dress the warehouse. Returns { update(dt) } for the character animations.
 */
export async function dressFactory(factory) {
    const { factoryGroup, factoryMats, movingWorkers } = factory;
    repaint(factoryGroup);

    const [armA, armB, conveyor, scanner, machine, cone, warning, boxL, boxS, worker, male, female] = await Promise.all([
        'factory/robot-arm-a.glb', 'factory/robot-arm-b.glb', 'factory/conveyor-long-sides.glb', 'factory/scanner-high.glb',
        'factory/screen-panel-wide.glb', 'factory/cone.glb', 'factory/warning-traffic.glb', 'factory/box-large.glb', 'factory/box-small.glb',
        'characters/character-worker.glb', 'characters/character-male-b.glb', 'characters/character-female-a.glb',
    ].map(loadModel));

    const prep = (gltf, amount = 0.45) => toneObject(instance(gltf), amount, 0.06);
    let armIndex = 0;

    factoryGroup.children.forEach((g) => {
        const kind = g.userData.kind;
        if (!kind) return;
        const box = localBox(g);
        let model = null;

        if (kind === 'robotArm') {
            model = prep(armIndex++ % 2 ? armB : armA);
            fitInto(model, box, { uniform: true });
        } else if (kind === 'conveyor') {
            model = prep(conveyor);
            fitInto(model, box);
            // a scanner arch over the middle of each belt
            const arch = prep(scanner);
            const archBox = box.clone();
            const mid = (box.min.z + box.max.z) / 2;
            archBox.min.z = mid - 0.9; archBox.max.z = mid + 0.9;
            archBox.min.x -= 0.25; archBox.max.x += 0.25; archBox.max.y = box.min.y + 2.4;
            fitInto(arch, archBox);
            arch.userData.dressed = true;
            g.add(arch);
            addToFade(arch, factoryMats);
        } else if (kind === 'console') {
            model = prep(machine);
            fitInto(model, box);
        } else if (kind === 'pallet') {
            // keep the pallet, put a neat stack of boxes on it
            const stack = new THREE.Group();
            const top = box.max.y;
            [[-0.35, -0.35, boxL], [0.35, -0.35, boxL], [-0.35, 0.35, boxS], [0.35, 0.35, boxL]].forEach(([x, z, src], i) => {
                const b = prep(src, 0.35);
                const s = src === boxL ? 0.62 : 0.5;
                fitInto(b, new THREE.Box3(new THREE.Vector3(x - s / 2, top, z - s / 2), new THREE.Vector3(x + s / 2, top + s, z + s / 2)), { uniform: true, by: 'footprint' });
                stack.add(b);
            });
            stack.userData.dressed = true;
            g.add(stack);
            addToFade(stack, factoryMats);
            return;
        } else if (kind === 'fence') {
            // a cone and a warning post at one end of each fence run
            const c = prep(cone, 0.3);
            fitInto(c, new THREE.Box3(new THREE.Vector3(box.max.x + 0.2, 0, box.min.z), new THREE.Vector3(box.max.x + 0.55, 0.5, box.min.z + 0.35)), { uniform: true });
            c.userData.dressed = true;
            g.add(c);
            addToFade(c, factoryMats);
            return;
        } else {
            return;
        }

        hideOwnMeshes(g);
        model.userData.dressed = true;
        g.add(model);
        addToFade(model, factoryMats);
    });

    // A few warning posts at the zone boundaries along the main aisle
    [-30, 30].forEach((z) => [-5.5, 5.5].forEach((x) => {
        const w = prep(warning, 0.3);
        fitInto(w, new THREE.Box3(new THREE.Vector3(x - 0.2, 0, z - 0.2), new THREE.Vector3(x + 0.2, 1.1, z + 0.2)), { uniform: true });
        factoryGroup.add(w);
        addToFade(w, factoryMats);
    }));

    // ── people ────────────────────────────────────────────────────────────────
    const sources = [worker, worker, male, female];
    const mixers = [];
    movingWorkers.forEach((w, i) => {
        const src = sources[i % sources.length];
        const person = prep(src, 0.35);
        const target = new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 1.72, 0.3));
        fitInto(person, target, { uniform: true, turn: w.speed > 0 ? 0 : Math.PI });
        person.userData.dressed = true;
        w.mesh.children.forEach((c) => { if (!c.userData.dressed) c.visible = false; });
        w.mesh.add(person);
        addToFade(person, factoryMats);
        const mixer = new THREE.AnimationMixer(person);
        const clip = THREE.AnimationClip.findByName(src.animations, 'walk');
        if (clip) {
            const action = mixer.clipAction(clip);
            action.timeScale = Math.abs(w.speed) * 0.85;
            action.time = Math.random() * clip.duration;
            action.play();
        }
        mixers.push({ mixer, mesh: w.mesh });
        w.dressed = true;
    });

    return {
        update(dt) {
            for (const m of mixers) if (m.mesh.visible) m.mixer.update(dt);
        },
    };
}

/** Dress the street: parked and passing vehicles, signals, works zone. */
export async function dressOutdoor(outdoor) {
    const { outdoorGroup } = outdoor;
    const [van, sedan, suv, truck, light, signal, barrier, cone] = await Promise.all([
        'cars/delivery.glb', 'cars/sedan.glb', 'cars/suv.glb', 'cars/truck-flat.glb',
        'city/light-curved.glb', 'city/traffic-light.glb', 'city/construction-barrier.glb', 'city/construction-cone.glb',
    ].map(loadModel));
    const prep = (gltf, amount = 0.45) => toneObject(instance(gltf), amount, 0.05);
    const place = (src, x, z, len, rotY = 0, amount) => {
        const m = prep(src, amount);
        fitInto(m, new THREE.Box3(new THREE.Vector3(x - 1, 0, z - len / 2), new THREE.Vector3(x + 1, 3, z + len / 2)), { uniform: true, by: 'footprint', turn: rotY });
        outdoorGroup.add(m);
        return m;
    };

    // Parked along the kerb
    place(van, 8.5, -6, 5.2);
    place(sedan, 8.5, 14, 4.4);
    place(truck, -8.5, 48, 6.5, Math.PI);
    place(suv, 8.5, 62, 4.6);

    // Passing traffic in the far lane, looping
    const traffic = [sedan, suv, van, sedan].map((src, i) => {
        const car = place(src, -4.5, -40 + i * 30, src === van ? 5.2 : 4.4, Math.PI);
        return { car, speed: 6 + i * 1.3 };
    });

    // Signals and a works zone near the planning section
    [[-10.5, 4], [10.5, 36]].forEach(([x, z], i) => {
        const s = prep(signal, 0.35);
        fitInto(s, new THREE.Box3(new THREE.Vector3(x - 0.4, 0, z - 0.4), new THREE.Vector3(x + 0.4, 4.2, z + 0.4)), { uniform: true, turn: i ? Math.PI : 0 });
        outdoorGroup.add(s);
    });
    [[-3.2, 24], [-3.2, 27], [3.2, 30]].forEach(([x, z]) => {
        const c = prep(cone, 0.25);
        fitInto(c, new THREE.Box3(new THREE.Vector3(x - 0.25, 0, z - 0.25), new THREE.Vector3(x + 0.25, 0.75, z + 0.25)), { uniform: true });
        outdoorGroup.add(c);
    });
    const bar = prep(barrier, 0.25);
    fitInto(bar, new THREE.Box3(new THREE.Vector3(-5, 0, 28.5), new THREE.Vector3(-2.6, 1.1, 29.2)), { uniform: true, by: 'footprint' });
    outdoorGroup.add(bar);

    return {
        update(dt) {
            for (const t of traffic) {
                t.car.position.z -= t.speed * dt;
                if (t.car.position.z < -60) t.car.position.z += 140;
            }
        },
    };
}
