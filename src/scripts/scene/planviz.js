/**
 * planviz.js
 * "Where do I go?": how a robot turns a path into a plan on a real street.
 *  - Global path: a soft ribbon from the robot to its goal.
 *  - Site rules painted where they apply: a speed zone, a keep-out zone on
 *    the shoulder, and a crossing with a mandatory stop line.
 *  - Prediction: a pedestrian at the crossing with the model's forecast of
 *    where they'll be over the next two seconds.
 *  - Local planner: a fan of candidate arcs from the robot. Arcs that would
 *    enter the keep-out zone are rejected (red), the chosen one is yellow.
 * Everything fades with one weight from the director.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { loadModel, instance, toneObject, fitInto } from './assets.js';

const LANE_X = 4;
const SPEED = { z0: 212, z1: 232 };
const KEEP = { x0: 7.2, x1: 12, z0: 236, z1: 247 };
const CROSS = { z: 276.5, stop: 272.2 };
const GOAL = { x: LANE_X, z: 302 };
const N_ARCS = 9, ARC_LEN = 8;

function textTex(lines, { w = 512, h = 256, color = '#ffffff', size = 120 } = {}) {
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d');
    g.fillStyle = color; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `700 ${size}px Inter, system-ui, sans-serif`;
    lines.forEach((t, i) => g.fillText(t, w / 2, h / 2 + (i - (lines.length - 1) / 2) * size * 1.05));
    const tex = new THREE.CanvasTexture(cv); tex.anisotropy = 4;
    return tex;
}

function chip(text, color) {
    const el = document.createElement('div');
    el.className = 'plan-chip';
    el.style.setProperty('--c', color);
    el.innerHTML = text; // static, authored strings only
    return new CSS2DObject(el);
}

export function createPlanViz(scene, route, amrGroup) {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    const mats = [];
    const fade = (m, base) => { m.transparent = true; m.userData.base = base; m.opacity = 0; m.depthWrite = false; mats.push(m); return m; };
    const flat = (w, d, mat, x, z, y = 0.02) => {
        const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
        m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 2;
        group.add(m);
        return m;
    };

    // Global path ribbon, from the street to the goal
    const s0 = route.sAt(LANE_X, 196), s1 = route.length;
    const pts = [];
    for (let s = s0; s <= s1; s += 1) { const p = route.at(s); pts.push(new THREE.Vector3(p.x, 0.03, p.z)); }
    const pathMat = fade(new THREE.MeshBasicMaterial({ color: 0xf5b301, toneMapped: false }), 0.55);
    const path = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length, 0.12, 6), pathMat);
    path.scale.y = 0.2;
    group.add(path);
    const goal = new THREE.Mesh(new THREE.RingGeometry(1.0, 1.25, 48), fade(new THREE.MeshBasicMaterial({ color: 0xf5b301, side: THREE.DoubleSide, toneMapped: false }), 1));
    goal.rotation.x = -Math.PI / 2; goal.position.set(GOAL.x, 0.04, GOAL.z); group.add(goal);
    const goalChip = chip('Goal', '#f5b301'); goalChip.position.set(GOAL.x, 2, GOAL.z); group.add(goalChip);

    // Speed zone: amber wash on the lane with a painted limit
    flat(6.4, SPEED.z1 - SPEED.z0, fade(new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false }), 0.16), LANE_X, (SPEED.z0 + SPEED.z1) / 2);
    [SPEED.z0, SPEED.z1].forEach((z) => flat(6.4, 0.25, fade(new THREE.MeshBasicMaterial({ color: 0xf59e0b, toneMapped: false }), 0.9), LANE_X, z, 0.025));
    const limit = flat(4.4, 2.2, fade(new THREE.MeshBasicMaterial({ map: textTex(['10'], { size: 190, color: '#fbbf24' }), toneMapped: false }), 0.95), LANE_X, SPEED.z0 + 4, 0.026);
    limit.rotation.z = Math.PI;
    const speedChip = chip('Speed limit · <b>10 km/h</b>', '#f59e0b'); speedChip.position.set(LANE_X + 4.5, 1.8, (SPEED.z0 + SPEED.z1) / 2); group.add(speedChip);

    // Keep-out zone on the shoulder: hatched red with an outline
    const hc = document.createElement('canvas'); hc.width = hc.height = 128;
    const hg = hc.getContext('2d'); hg.strokeStyle = '#ef4444'; hg.lineWidth = 10;
    for (let i = -128; i < 256; i += 26) { hg.beginPath(); hg.moveTo(i, 0); hg.lineTo(i + 128, 128); hg.stroke(); }
    const hatch = new THREE.CanvasTexture(hc); hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping; hatch.repeat.set(2, 4);
    const kw = KEEP.x1 - KEEP.x0, kd = KEEP.z1 - KEEP.z0, kx = (KEEP.x0 + KEEP.x1) / 2, kz = (KEEP.z0 + KEEP.z1) / 2;
    flat(kw, kd, fade(new THREE.MeshBasicMaterial({ map: hatch, toneMapped: false }), 0.55), kx, kz);
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(kw, 1.6, kd)), fade(new THREE.LineBasicMaterial({ color: 0xef4444, toneMapped: false }), 0.8));
    edge.position.set(kx, 0.8, kz); group.add(edge);
    const keepChip = chip('Keep-out zone', '#ef4444'); keepChip.position.set(kx, 2.4, kz); group.add(keepChip);

    // Crossing: zebra, stop line, painted STOP
    for (let x = -9; x <= 9; x += 1.5) flat(0.8, 3.6, fade(new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }), 0.9), x, CROSS.z, 0.022);
    flat(7.2, 0.45, fade(new THREE.MeshBasicMaterial({ color: 0xef4444, toneMapped: false }), 0.95), LANE_X, CROSS.stop, 0.025);
    const stopTxt = flat(4.6, 1.6, fade(new THREE.MeshBasicMaterial({ map: textTex(['STOP'], { size: 150 }), toneMapped: false }), 0.95), LANE_X, CROSS.stop - 2.2, 0.026);
    stopTxt.rotation.z = Math.PI;
    const stopChip = chip('Mandatory stop', '#ef4444'); stopChip.position.set(LANE_X - 4.6, 1.8, CROSS.stop); group.add(stopChip);

    // Pedestrian with predicted trajectory
    const ped = new THREE.Group(); group.add(ped);
    const predPts = new Float32Array(2 * 3 * 12);
    const predGeo = new THREE.BufferGeometry(); predGeo.setAttribute('position', new THREE.BufferAttribute(predPts, 3));
    const pred = new THREE.LineSegments(predGeo, fade(new THREE.LineBasicMaterial({ color: 0x22d3ee, toneMapped: false }), 0.95));
    group.add(pred);
    const predEnd = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.5, 32), fade(new THREE.MeshBasicMaterial({ color: 0x22d3ee, side: THREE.DoubleSide, toneMapped: false }), 0.9));
    predEnd.rotation.x = -Math.PI / 2; group.add(predEnd);
    const predChip = chip('Predicted path · <b>2.0 s</b>', '#22d3ee'); group.add(predChip);
    let pedMixer = null;
    loadModel('characters/character-female-a.glb').then((gltf) => {
        const p = toneObject(instance(gltf), 0.3, 0.05);
        fitInto(p, new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 1.72, 0.3)), { uniform: true, turn: -Math.PI / 2 });
        ped.add(p);
        pedMixer = new THREE.AnimationMixer(p);
        const clip = THREE.AnimationClip.findByName(gltf.animations, 'walk');
        if (clip) pedMixer.clipAction(clip).play();
    }).catch(() => {});

    // Construction props on the keep-out zone
    Promise.all(['city/construction-cone.glb', 'city/construction-barrier.glb'].map(loadModel)).then(([cone, barrier]) => {
        [[KEEP.x0, KEEP.z0], [KEEP.x0, kz], [KEEP.x0, KEEP.z1], [KEEP.x1 - 0.5, KEEP.z0]].forEach(([x, z]) => {
            const c = toneObject(instance(cone), 0.25, 0.05);
            fitInto(c, new THREE.Box3(new THREE.Vector3(x - 0.25, 0, z - 0.25), new THREE.Vector3(x + 0.25, 0.75, z + 0.25)), { uniform: true });
            group.add(c);
        });
        const b = toneObject(instance(barrier), 0.25, 0.05);
        fitInto(b, new THREE.Box3(new THREE.Vector3(kx - 1.5, 0, KEEP.z0 - 0.4), new THREE.Vector3(kx + 1.5, 1.1, KEEP.z0 + 0.4)), { uniform: true, by: 'footprint' });
        group.add(b);
    }).catch(() => {});

    // Local planner fan (in the robot's frame)
    const fan = new THREE.Group();
    amrGroup.add(fan);
    fan.visible = false;
    const arcs = [];
    for (let i = 0; i < N_ARCS; i++) {
        const k = ((i - (N_ARCS - 1) / 2) / ((N_ARCS - 1) / 2)) * 0.22; // curvature 1/m
        const p = [];
        for (let j = 0; j <= 16; j++) {
            const s = (j / 16) * ARC_LEN;
            const x = Math.abs(k) < 1e-4 ? 0 : (1 - Math.cos(k * s)) / k;
            const z = Math.abs(k) < 1e-4 ? s : Math.sin(k * s) / k;
            p.push(new THREE.Vector3(x, 0.08, z).multiplyScalar(1 / amrGroup.scale.x));
        }
        const m = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false, depthWrite: false });
        const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(p), m);
        fan.add(line);
        // world-space end point for the keep-out test is computed per frame
        arcs.push({ line, k, endLocal: p[p.length - 1].clone().multiplyScalar(amrGroup.scale.x) });
    }

    const chips = [goalChip, speedChip, keepChip, stopChip, predChip];
    let pedX = 11, lastW = -1;

    function update(t, dt, w) {
        const on = w > 0.01;
        group.visible = on;
        fan.visible = w > 0.5;
        chips.forEach((c) => { c.visible = on; c.element.style.opacity = w.toFixed(3); });
        if (!on) return;
        if (Math.abs(w - lastW) > 0.005) { mats.forEach((m) => { m.opacity = m.userData.base * w; }); lastW = w; }

        // pedestrian crosses, the forecast runs 2 s ahead of them
        pedX -= dt * 1.25;
        if (pedX < -11) pedX = 11;
        ped.position.set(pedX, 0, CROSS.z);
        pedMixer?.update(dt);
        for (let i = 0; i < 12; i++) {
            const a = pedX - (i / 12) * 2.5, b = pedX - ((i + 0.55) / 12) * 2.5;
            predPts.set([a, 0.06, CROSS.z, b, 0.06, CROSS.z], i * 6);
        }
        predGeo.attributes.position.needsUpdate = true;
        predEnd.position.set(pedX - 2.5, 0.05, CROSS.z);
        predChip.position.set(pedX - 1.2, 2.3, CROSS.z);

        // local planner: score arcs, reject ones that end in the keep-out zone
        const h = amrGroup.rotation.y, c = Math.cos(h), sn = Math.sin(h);
        let best = -1, bestScore = Infinity;
        arcs.forEach((a, i) => {
            const ex = amrGroup.position.x + a.endLocal.x * c + a.endLocal.z * sn;
            const ez = amrGroup.position.z - a.endLocal.x * sn + a.endLocal.z * c;
            a.bad = ex > KEEP.x0 - 0.6 && ex < KEEP.x1 && ez > KEEP.z0 - 2 && ez < KEEP.z1 + 2;
            const score = Math.abs(ex - LANE_X) + Math.abs(a.k) * 4 + (a.bad ? 99 : 0);
            if (score < bestScore) { bestScore = score; best = i; }
        });
        arcs.forEach((a, i) => {
            a.line.material.color.setHex(i === best ? 0xf5b301 : a.bad ? 0xef4444 : 0xffffff);
            a.line.material.opacity = (i === best ? 1 : a.bad ? 0.75 : 0.35) * w;
        });
    }

    return { update };
}
