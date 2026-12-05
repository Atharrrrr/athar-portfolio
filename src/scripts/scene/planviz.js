/**
 * planviz.js
 * "Where do I go?": the planner's view of a street, in the visual language
 * autonomy teams use for their own tools:
 *  - the planned path as a carpet ahead of the robot, coloured by planned
 *    speed (green cruise → amber slow → red stop), as in AV planner UIs;
 *  - decision fences: translucent walls where the planner decided to stop or
 *    slow, labelled with the reason (cf. Apollo Dreamview);
 *  - a nudge zone (orange) the path keeps clear of;
 *  - every other road user as a box with its predicted trajectory in the same
 *    colour; the pedestrian gets multi-modal predictions with probabilities;
 *  - a speed-vs-distance plot of the plan in the stage corner.
 * Everything fades with one weight from the director.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { loadModel, instance, toneObject, fitInto } from './assets.js';
import { OUT_Z } from './route.js';

const LANE_X = 4;
const SLOW = { z0: 222, z1: 248, v: 0.45 };      // speed-limited stretch
const NUDGE = { x0: 7.3, x1: 11.5, z0: 236, z1: 247 };
const CROSS = { z: 276.5, stop: 272.2 };
const AHEAD = 42;                                  // metres of plan drawn
const V_MAX = 1, DECEL = 0.035;                    // normalised speed, per metre

const C_FAST = new THREE.Color(0x22c55e), C_SLOW = new THREE.Color(0xf59e0b), C_STOP = new THREE.Color(0xef4444);
const PED = 0xd946ef, CAR = 0x38bdf8;

/** Planned speed (0..1) at world z on the street, with a smooth stop at the line. */
export function plannedSpeed(z) {
    let v = V_MAX;
    if (z > SLOW.z0 - 4 && z < SLOW.z1) v = Math.min(v, z < SLOW.z0 ? V_MAX - (V_MAX - SLOW.v) * (z - (SLOW.z0 - 4)) / 4 : SLOW.v);
    if (z >= SLOW.z1 && z < SLOW.z1 + 4) v = Math.min(v, SLOW.v + (V_MAX - SLOW.v) * (z - SLOW.z1) / 4);
    const toStop = CROSS.stop - 0.6 - z;
    v = Math.min(v, toStop <= 0 ? 0 : Math.sqrt(2 * DECEL * toStop));
    return Math.max(0, v);
}

const speedColor = (v, out) => (v > SLOW.v + 0.05 ? out.copy(C_SLOW).lerp(C_FAST, (v - SLOW.v) / (V_MAX - SLOW.v)) : out.copy(C_STOP).lerp(C_SLOW, v / (SLOW.v + 0.05)));

function chip(html, color) {
    const el = document.createElement('div');
    el.className = 'plan-chip';
    el.style.setProperty('--c', color);
    el.innerHTML = html; // static, authored strings only
    return new CSS2DObject(el);
}

function signTex() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.beginPath(); g.arc(128, 128, 124, 0, 7); g.fill();
    g.strokeStyle = '#dc2626'; g.lineWidth = 30; g.beginPath(); g.arc(128, 128, 104, 0, 7); g.stroke();
    g.fillStyle = '#111'; g.font = '700 110px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('10', 128, 136);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

export function createPlanViz(scene, route, amrGroup, view) {
    const group = new THREE.Group();
    group.visible = false;
    scene.add(group);
    const fades = [];
    const fade = (m, base) => { m.transparent = true; m.depthWrite = false; m.userData.base = base; m.opacity = 0; fades.push(m); return m; };
    const basic = (color, base, extra = {}) => fade(new THREE.MeshBasicMaterial({ color, toneMapped: false, side: THREE.DoubleSide, ...extra }), base);

    // ── plan carpet (rebuilt each frame from the robot forward) ──────────────
    const N = 120;
    const cPos = new Float32Array((N + 1) * 2 * 3), cCol = new Float32Array((N + 1) * 2 * 4);
    const cIdx = [];
    for (let i = 0; i < N; i++) { const k = i * 2; cIdx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2); }
    const cGeo = new THREE.BufferGeometry();
    cGeo.setAttribute('position', new THREE.BufferAttribute(cPos, 3));
    cGeo.setAttribute('color', new THREE.BufferAttribute(cCol, 4));
    cGeo.setIndex(cIdx);
    const carpetMat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const carpet = new THREE.Mesh(cGeo, carpetMat);
    carpet.renderOrder = 3; carpet.frustumCulled = false;
    group.add(carpet);
    const edgeMat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, toneMapped: false });
    const mkEdge = () => {
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + 1) * 3), 3));
        const l = new THREE.Line(g, edgeMat); l.frustumCulled = false; group.add(l); return l;
    };
    const edgeL = mkEdge(), edgeR = mkEdge();

    // ── stop fence at the crossing ────────────────────────────────────────────
    const fence = new THREE.Group(); fence.position.set(LANE_X, 0, CROSS.stop); group.add(fence);
    const fw = 3.8, fh = 2.2;
    const wallMat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uColor: { value: new THREE.Color(0xef4444) }, uOpacity: { value: 0 } },
        vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: 'uniform vec3 uColor; uniform float uOpacity; varying vec2 vUv; void main(){ float a = (1.0 - vUv.y) * 0.55 + step(0.96, vUv.y) * 0.9; a *= 0.75 + 0.25 * step(0.5, fract(vUv.x * 9.0)); gl_FragColor = vec4(uColor, a * uOpacity); }',
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(fw, fh), wallMat); wall.position.y = fh / 2; fence.add(wall);
    const base = new THREE.Mesh(new THREE.PlaneGeometry(fw, 0.35), basic(0xef4444, 0.95)); base.rotation.x = -Math.PI / 2; base.position.y = 0.03; fence.add(base);
    const stopChip = chip('<b>STOP</b> · yielding to pedestrian', '#ef4444'); stopChip.position.set(0, fh + 0.7, 0); fence.add(stopChip);

    // ── slow-down fence + speed sign ─────────────────────────────────────────
    const slow = new THREE.Group(); slow.position.set(LANE_X, 0, SLOW.z0); group.add(slow);
    const slowWallMat = wallMat.clone(); slowWallMat.uniforms.uColor.value = new THREE.Color(0xf59e0b);
    const sw = new THREE.Mesh(new THREE.PlaneGeometry(fw, 1.2), slowWallMat); sw.position.y = 0.6; slow.add(sw);
    const slowChip = chip('<b>SLOW</b> · speed limit 10 km/h', '#f59e0b'); slowChip.position.set(0, 2.0, 0); slow.add(slowChip);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.6, 10), new THREE.MeshStandardMaterial({ color: 0x9aa0a6, metalness: 0.5, roughness: 0.4 }));
    pole.position.set(LANE_X + 3.4, 1.3, SLOW.z0 - 1); group.add(pole);
    const sign = new THREE.Mesh(new THREE.CircleGeometry(0.55, 40), new THREE.MeshBasicMaterial({ map: signTex(), toneMapped: false }));
    sign.position.set(LANE_X + 3.4, 2.7, SLOW.z0 - 1.06); sign.rotation.y = Math.PI; group.add(sign);

    // ── nudge zone on the shoulder ───────────────────────────────────────────
    const nw = NUDGE.x1 - NUDGE.x0, nd = NUDGE.z1 - NUDGE.z0, nx = (NUDGE.x0 + NUDGE.x1) / 2, nz = (NUDGE.z0 + NUDGE.z1) / 2;
    const zone = new THREE.Mesh(new THREE.PlaneGeometry(nw, nd), basic(0xfb923c, 0.22)); zone.rotation.x = -Math.PI / 2; zone.position.set(nx, 0.03, nz); group.add(zone);
    const zoneEdge = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.PlaneGeometry(nw, nd)), fade(new THREE.LineBasicMaterial({ color: 0xfb923c, toneMapped: false }), 0.9));
    zoneEdge.rotation.x = -Math.PI / 2; zoneEdge.position.set(nx, 0.04, nz); group.add(zoneEdge);
    const nudgeChip = chip('Nudge · roadworks', '#fb923c'); nudgeChip.position.set(nx, 1.6, nz); group.add(nudgeChip);
    Promise.all(['city/construction-cone.glb', 'city/construction-barrier.glb'].map(loadModel)).then(([cone, barrier]) => {
        [[NUDGE.x0 + 0.3, NUDGE.z0 + 0.3], [NUDGE.x0 + 0.3, nz], [NUDGE.x0 + 0.3, NUDGE.z1 - 0.3]].forEach(([x, z]) => {
            const c = toneObject(instance(cone), 0.25, 0.05);
            fitInto(c, new THREE.Box3(new THREE.Vector3(x - 0.25, 0, z - 0.25), new THREE.Vector3(x + 0.25, 0.75, z + 0.25)), { uniform: true });
            group.add(c);
        });
        const b = toneObject(instance(barrier), 0.25, 0.05);
        fitInto(b, new THREE.Box3(new THREE.Vector3(nx - 1.4, 0, NUDGE.z0 - 0.35), new THREE.Vector3(nx + 1.4, 1.1, NUDGE.z0 + 0.35)), { uniform: true, by: 'footprint' });
        group.add(b);
    }).catch(() => {});

    // subtle crossing
    for (let x = -9; x <= 9; x += 1.5) {
        const st = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 3.4), basic(0xffffff, 0.7));
        st.rotation.x = -Math.PI / 2; st.position.set(x, 0.022, CROSS.z); group.add(st);
    }

    // ── pedestrian: box + multi-modal prediction ─────────────────────────────
    const ped = new THREE.Group(); group.add(ped);
    const pedBox = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(0.8, 1.9, 0.8)), fade(new THREE.LineBasicMaterial({ color: PED, toneMapped: false }), 1));
    pedBox.position.y = 0.95; ped.add(pedBox);
    let pedMixer = null;
    loadModel('characters/character-female-a.glb').then((gltf) => {
        const p = toneObject(instance(gltf), 0.3, 0.05);
        fitInto(p, new THREE.Box3(new THREE.Vector3(-0.3, 0, -0.3), new THREE.Vector3(0.3, 1.72, 0.3)), { uniform: true, turn: -Math.PI / 2 });
        ped.add(p);
        pedMixer = new THREE.AnimationMixer(p);
        const clip = THREE.AnimationClip.findByName(gltf.animations, 'walk');
        if (clip) pedMixer.clipAction(clip).play();
    }).catch(() => {});
    const MODES = [{ p: 0.74, turn: 0 }, { p: 0.19, turn: 0.55 }, { p: 0.07, turn: -0.9 }];
    const modes = MODES.map((m) => {
        const pos = new Float32Array(24 * 3);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const line = new THREE.LineSegments(g, fade(new THREE.LineBasicMaterial({ color: PED, toneMapped: false }), 0.25 + m.p));
        line.frustumCulled = false;
        group.add(line);
        const c = chip(`${m.p.toFixed(2)}`, '#d946ef'); c.element.classList.add('plan-chip--sm'); group.add(c);
        return { ...m, pos, g, line, chip: c };
    });
    const pedChip = chip('Pedestrian · <b>3 s forecast</b>', '#d946ef'); group.add(pedChip);

    // ── cars: boxes + straight-line predictions, created when traffic exists ─
    const carViz = new Map();
    function carFor(t) {
        if (carViz.has(t)) return carViz.get(t);
        const b = new THREE.Box3().setFromObject(t.car);
        const size = b.getSize(new THREE.Vector3());
        const box = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(size.x + 0.3, size.y + 0.2, size.z + 0.3)), fade(new THREE.LineBasicMaterial({ color: CAR, toneMapped: false }), 0.9));
        const pos = new Float32Array(16 * 3);
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        const pred = new THREE.LineSegments(g, fade(new THREE.LineBasicMaterial({ color: CAR, toneMapped: false }), 0.8));
        pred.frustumCulled = false;
        group.add(box, pred);
        const v = { box, pred, pos, g, h: size.y };
        carViz.set(t, v);
        return v;
    }

    // ── speed-plan plot in the stage corner ───────────────────────────────────
    const plot = document.createElement('figure');
    plot.className = 'stage__plot';
    plot.hidden = true;
    plot.innerHTML = '<figcaption>Speed plan · v(s)</figcaption><canvas></canvas><p><span class="k k--fast"></span>cruise <span class="k k--slow"></span>limit <span class="k k--stop"></span>stop</p>';
    view.appendChild(plot);
    const pc = plot.querySelector('canvas'), pg = pc.getContext('2d');
    const Z0 = 196, Z1 = 280;
    function drawPlot(robotZ) {
        const dpr = Math.min(devicePixelRatio, 2), W = pc.clientWidth, H = pc.clientHeight;
        if (pc.width !== Math.round(W * dpr)) { pc.width = Math.round(W * dpr); pc.height = Math.round(H * dpr); }
        pg.setTransform(dpr, 0, 0, dpr, 0, 0);
        pg.clearRect(0, 0, W, H);
        const X = (z) => 6 + ((z - Z0) / (Z1 - Z0)) * (W - 12), Y = (v) => H - 8 - v * (H - 18);
        pg.strokeStyle = 'rgba(255,255,255,0.12)'; pg.lineWidth = 1;
        [0, 0.5, 1].forEach((v) => { pg.beginPath(); pg.moveTo(6, Y(v)); pg.lineTo(W - 6, Y(v)); pg.stroke(); });
        pg.setLineDash([4, 4]); pg.strokeStyle = 'rgba(245,158,11,0.8)';
        pg.beginPath(); pg.moveTo(X(SLOW.z0), Y(SLOW.v)); pg.lineTo(X(SLOW.z1), Y(SLOW.v)); pg.stroke();
        pg.strokeStyle = 'rgba(239,68,68,0.9)'; pg.beginPath(); pg.moveTo(X(CROSS.stop), Y(0)); pg.lineTo(X(CROSS.stop), Y(1)); pg.stroke();
        pg.setLineDash([]);
        const col = new THREE.Color();
        pg.lineWidth = 3;
        for (let z = Z0; z < Z1 - 0.5; z += 0.5) {
            const v0 = plannedSpeed(z), v1 = plannedSpeed(z + 0.5);
            speedColor(v0, col);
            pg.strokeStyle = `#${col.getHexString()}`;
            pg.beginPath(); pg.moveTo(X(z), Y(v0)); pg.lineTo(X(z + 0.5), Y(v1)); pg.stroke();
        }
        const rz = Math.max(Z0, Math.min(Z1, robotZ));
        pg.fillStyle = '#fff'; pg.beginPath(); pg.arc(X(rz), Y(plannedSpeed(rz)), 4.5, 0, 7); pg.fill();
        pg.strokeStyle = '#0d0e10'; pg.lineWidth = 1.5; pg.stroke();
    }

    const chips = [stopChip, slowChip, nudgeChip, pedChip, ...modes.map((m) => m.chip)];
    const _c = new THREE.Color(), _w = new THREE.Vector3();
    let pedX = 11, lastW = -1;

    function update(t, dt, w, traffic = []) {
        const on = w > 0.01;
        group.visible = on;
        plot.hidden = w < 0.5;
        chips.forEach((c) => { c.visible = on; c.element.style.opacity = w.toFixed(3); });
        carViz.forEach((v) => { v.box.visible = v.pred.visible = on; });
        if (!on) return;
        if (Math.abs(w - lastW) > 0.004) {
            fades.forEach((m) => { m.opacity = m.userData.base * w; });
            wallMat.uniforms.uOpacity.value = w; slowWallMat.uniforms.uOpacity.value = w;
            edgeMat.opacity = 0.5 * w;
            lastW = w;
        }

        // carpet from the robot forward, coloured by planned speed
        const s0 = route.sAt(amrGroup.position.x, amrGroup.position.z);
        const eL = edgeL.geometry.attributes.position, eR = edgeR.geometry.attributes.position;
        let ne = 0;
        for (let i = 0; i <= N; i++) {
            const s = s0 + 0.6 + (i / N) * AHEAD;
            const p = route.at(s);
            const nx = Math.cos(p.heading), nz = -Math.sin(p.heading);
            const v = plannedSpeed(p.z);
            const half = 0.85;
            cPos.set([p.x - nx * half, 0.05, p.z - nz * half, p.x + nx * half, 0.05, p.z + nz * half], i * 6);
            speedColor(v, _c);
            const a = (1 - i / N) ** 0.7 * 0.62 * w * (p.z > CROSS.stop - 0.4 ? 0 : 1);
            cCol.set([_c.r, _c.g, _c.b, a, _c.r, _c.g, _c.b, a], i * 8);
            if (p.z < CROSS.stop - 0.4) { eL.setXYZ(ne, p.x - nx * half, 0.06, p.z - nz * half); eR.setXYZ(ne, p.x + nx * half, 0.06, p.z + nz * half); ne++; }
        }
        cGeo.attributes.position.needsUpdate = true;
        cGeo.attributes.color.needsUpdate = true;
        eL.needsUpdate = eR.needsUpdate = true;
        edgeL.geometry.setDrawRange(0, ne); edgeR.geometry.setDrawRange(0, ne);

        // pedestrian and their predicted futures
        pedX -= dt * 1.2;
        if (pedX < -11) pedX = 11;
        ped.position.set(pedX, 0, CROSS.z);
        pedMixer?.update(dt);
        pedChip.position.set(pedX - 1.5, 3.4, CROSS.z + 1.5);
        modes.forEach((m) => {
            let x = pedX, z = CROSS.z, h = -Math.PI / 2;
            for (let i = 0; i < 12; i++) {
                const step = 0.32;
                h += (m.turn / 12) * (i < 6 ? 0.3 : 1.4);
                const nx = x + Math.sin(h) * step, nz = z + Math.cos(h) * step;
                if (i % 2 === 0) m.pos.set([x, 0.06, z, nx, 0.06, nz], (i / 2) * 6);
                x = nx; z = nz;
            }
            m.g.setDrawRange(0, 12);
            m.g.attributes.position.needsUpdate = true;
            m.chip.position.set(x, 0.5, z);
        });

        // cars on the street: box + 2 s straight-line prediction
        for (const tr of traffic) {
            const v = carFor(tr);
            tr.car.getWorldPosition(_w);
            v.box.position.set(_w.x, v.h / 2 + 0.05, _w.z);
            for (let i = 0; i < 8; i++) {
                const a = _w.z - 3 - i * 1.6, b = a - 0.9;
                v.pos.set([_w.x, 0.06, a, _w.x, 0.06, b], i * 6);
            }
            v.g.attributes.position.needsUpdate = true;
        }

        drawPlot(amrGroup.position.z);
    }

    return { update, OUT_Z };
}
