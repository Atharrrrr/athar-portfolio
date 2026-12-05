/**
 * vslam.js
 * Picture-in-picture for the "Where am I?" chapter: the robot's own camera
 * view, rendered into a corner of the stage, with visual-SLAM features drawn
 * on top: keypoints on the hall's structure (rack corners, pillar edges,
 * machine outlines) tracked from frame to frame, the way a learned feature
 * front-end (SuperPoint + SuperGlue) feeds a SLAM back-end.
 */

import * as THREE from 'three';

const MAX_DRAW = 180;
const RANGE = 34;

// Semantic classes for the segmentation view (Cityscapes-style palette)
const CLASSES = {
    floor: ['Floor', 0x4b3a6b], structure: ['Structure', 0x6b7280], rack: ['Rack', 0xe8743b], pallet: ['Pallet', 0x22c55e],
    conveyor: ['Conveyor', 0xa855f7], arm: ['Robot arm', 0xf59e0b], equipment: ['Equipment', 0x14b8a6], person: ['Person', 0xec4899], barrier: ['Barrier', 0xeab308],
};
const KIND = { rack: 'rack', pallet: 'pallet', conveyor: 'conveyor', robotArm: 'arm', console: 'equipment', workbench: 'equipment', palletJack: 'equipment', fence: 'barrier' };

export function createVslam({ scene, renderer, amrGroup, factoryMats, pointCloud, collisionBoxes, view, factoryGroup, movingWorkers, detections = [] }) {
    // ── DOM ───────────────────────────────────────────────────────────────────
    const box = document.createElement('figure');
    box.className = 'stage__inset';
    box.hidden = true;
    box.innerHTML = `
        <canvas class="stage__inset-overlay"></canvas>
        <figcaption><span class="stage__inset-dot"></span>Robot camera · visual SLAM</figcaption>
        <p class="stage__inset-stats"><span data-v-feat>0</span> features · <span data-v-match>0</span> tracked · <span data-v-inl>0</span>% inliers</p>`;
    view.appendChild(box);
    const overlay = box.querySelector('canvas');
    const g2d = overlay.getContext('2d');
    const ui = { feat: box.querySelector('[data-v-feat]'), match: box.querySelector('[data-v-match]'), inl: box.querySelector('[data-v-inl]') };

    const cam = new THREE.PerspectiveCamera(72, 16 / 10, 0.1, 80);
    const caption = box.querySelector('figcaption');
    const stats = box.querySelector('.stage__inset-stats');

    // segmentation: one flat material per class, assigned by what each mesh is
    const segMats = Object.fromEntries(Object.entries(CLASSES).map(([k, [, c]]) => [k, new THREE.MeshBasicMaterial({ color: c, toneMapped: false })]));
    let segList = null;
    function classOf(o) {
        for (let q = o; q && q !== factoryGroup; q = q.parent) {
            if (q.userData.worker) return 'person';
            if (q.userData.kind && KIND[q.userData.kind]) return KIND[q.userData.kind];
        }
        if (o.geometry?.type === 'PlaneGeometry' && o.rotation.x < -1) return 'floor';
        const hex = o.material?.color?.getHex?.();
        if (hex === 0xeab308 || hex === 0xe0b12b) return 'barrier';
        return 'structure';
    }
    function buildSegList() {
        segList = [];
        factoryGroup.traverse((o) => { if (o.isMesh) segList.push([o, segMats[classOf(o)]]); });
    }
    const _b = new THREE.Box3(), _c = new THREE.Vector3();

    // ── features: structure corners + points on faces, deterministic ─────────
    let seed = 3;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const feats = [];
    for (const b of collisionBoxes) {
        const sx = b.max.x - b.min.x, sz = b.max.z - b.min.z, sy = b.max.y - b.min.y;
        if (sx > 30 || sz > 30 || sy < 0.3) continue; // skip walls and flat things
        for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y + 0.05, Math.min(b.max.y, 6)]) for (const z of [b.min.z, b.max.z]) feats.push(new THREE.Vector3(x, y, z));
        const n = Math.min(14, Math.ceil(sx * sy + sz * sy));
        for (let i = 0; i < n; i++) {
            const onX = rnd() < 0.5;
            feats.push(new THREE.Vector3(
                onX ? (rnd() < 0.5 ? b.min.x : b.max.x) : b.min.x + rnd() * sx,
                b.min.y + rnd() * Math.min(sy, 6),
                onX ? b.min.z + rnd() * sz : (rnd() < 0.5 ? b.min.z : b.max.z)));
        }
    }
    const prev = new Map();   // feature index → last screen position
    const _v = new THREE.Vector3();
    let frame = 0;

    function rectInCanvas() {
        const r = box.getBoundingClientRect(), c = renderer.domElement.getBoundingClientRect();
        return { x: r.left - c.left, y: c.bottom - r.bottom, w: r.width, h: r.height, cw: c.width };
    }

    /** Render the inset after the main frame. wSlam / wSeg are 0..1 weights. */
    let mode = null;
    function render(wSlam, wSeg = 0) {
        const want = wSeg > 0.5 ? 'seg' : wSlam > 0.5 ? 'slam' : null;
        box.hidden = !want;
        if (!want) { prev.clear(); mode = null; return; }
        if (want !== mode) {
            mode = want;
            box.dataset.mode = mode;
            caption.innerHTML = mode === 'seg'
                ? '<span class="stage__inset-dot"></span>Robot camera · segmentation + detection'
                : '<span class="stage__inset-dot"></span>Robot camera · visual SLAM';
            if (mode === 'seg') stats.innerHTML = '<span data-v-cls>9</span> classes · <span data-v-obj>0</span> objects · <span data-v-ms>0</span> ms';
            else stats.innerHTML = '<span data-v-feat>0</span> features · <span data-v-match>0</span> tracked · <span data-v-inl>0</span>% inliers';
            ui.feat = stats.querySelector('[data-v-feat]'); ui.match = stats.querySelector('[data-v-match]'); ui.inl = stats.querySelector('[data-v-inl]');
            ui.obj = stats.querySelector('[data-v-obj]'); ui.ms = stats.querySelector('[data-v-ms]');
        }
        const R = rectInCanvas();
        if (R.w < 10) return;

        // camera on the robot, looking ahead
        const h = amrGroup.rotation.y;
        cam.position.set(amrGroup.position.x + Math.sin(h) * 0.9, 1.35, amrGroup.position.z + Math.cos(h) * 0.9);
        cam.lookAt(cam.position.x + Math.sin(h) * 10, 1.0, cam.position.z + Math.cos(h) * 10);
        cam.aspect = R.w / R.h;
        cam.updateProjectionMatrix();

        // a real camera sees the hall, not the LiDAR ghost
        const saved = { bg: scene.background.clone(), fog: scene.fog.density, pc: pointCloud.visible, ops: [] };
        factoryMats.forEach((m) => { saved.ops.push(m.opacity); m.opacity = 1; });
        scene.background.set(0xdfe3e7);
        scene.fog.color.set(0xdfe3e7);
        scene.fog.density = 0.02;
        pointCloud.visible = false;
        amrGroup.visible = false;

        const workersVis = movingWorkers.map((w) => w.mesh.visible);
        if (mode === 'seg') movingWorkers.forEach((w) => { if (!w.mesh.visible) { w.mesh.visible = true; w.mesh.updateMatrixWorld(true); } });
        // reuse the main frame's shadow map instead of rendering it again
        const shadowAuto = renderer.shadowMap.autoUpdate;
        renderer.shadowMap.autoUpdate = false;
        renderer.setScissorTest(true);
        renderer.setScissor(R.x, R.y, R.w, R.h);
        renderer.setViewport(R.x, R.y, R.w, R.h);
        renderer.render(scene, cam);
        let wipe = 0;
        if (mode === 'seg') {
            // a wipe reveals the network's class mask over the camera image
            wipe = 0.35 + 0.3 * Math.sin(performance.now() / 1600);
            const wx = Math.round(R.w * wipe);
            if (!segList || frame % 90 === 0) buildSegList();
            const saved2 = segList.map(([o]) => o.material);
            segList.forEach(([o, m]) => { o.material = m; });
            const bg = scene.background.clone(); scene.background.set(0x1d1b2e);
            const fd = scene.fog.density; scene.fog.density = 0;
            renderer.setScissor(R.x + wx, R.y, R.w - wx, R.h);
            renderer.render(scene, cam);
            segList.forEach(([o], i) => { o.material = saved2[i]; });
            scene.background.copy(bg); scene.fog.density = fd;
        }
        renderer.setScissorTest(false);
        renderer.shadowMap.autoUpdate = shadowAuto;
        movingWorkers.forEach((w, i) => { w.mesh.visible = workersVis[i]; });
        const full = renderer.domElement.getBoundingClientRect();
        renderer.setViewport(0, 0, full.width, full.height);

        let k = 0;
        factoryMats.forEach((m) => { m.opacity = saved.ops[k++]; });
        scene.background.copy(saved.bg);
        scene.fog.color.copy(saved.bg);
        scene.fog.density = saved.fog;
        pointCloud.visible = saved.pc;
        amrGroup.visible = true;

        // keypoints and tracks
        const dpr = Math.min(devicePixelRatio, 2);
        if (overlay.width !== Math.round(R.w * dpr)) { overlay.width = Math.round(R.w * dpr); overlay.height = Math.round(R.h * dpr); }
        g2d.setTransform(dpr, 0, 0, dpr, 0, 0);
        g2d.clearRect(0, 0, R.w, R.h);
        if (mode === 'seg') { drawDetections(R, wipe); return; }
        let drawn = 0, tracked = 0;
        const next = new Map();
        frame++;
        for (let i = 0; i < feats.length && drawn < MAX_DRAW; i++) {
            const p = feats[i];
            const dx = p.x - cam.position.x, dz = p.z - cam.position.z;
            if (dx * Math.sin(h) + dz * Math.cos(h) < 0.5 || dx * dx + dz * dz > RANGE * RANGE) continue;
            _v.copy(p).project(cam);
            if (_v.z > 1 || Math.abs(_v.x) > 0.98 || Math.abs(_v.y) > 0.98) continue;
            const x = (_v.x + 1) / 2 * R.w, y = (1 - _v.y) / 2 * R.h;
            // a few features flicker in and out, like real detections
            if (((i * 7919 + Math.floor(frame / 9)) % 23) === 0) continue;
            drawn++;
            const q = prev.get(i);
            if (q) {
                tracked++;
                g2d.strokeStyle = 'rgba(34, 211, 238, 0.85)';
                g2d.lineWidth = 1.2;
                g2d.beginPath(); g2d.moveTo(q[0], q[1]); g2d.lineTo(x, y); g2d.stroke();
            }
            g2d.fillStyle = q ? '#4ade80' : '#f5b301';
            g2d.fillRect(x - 2, y - 2, 4, 4);
            // keep a short history so the tracks have length
            next.set(i, q && frame % 3 ? q : [x, y]);
        }
        prev.clear();
        next.forEach((v, kk) => prev.set(kk, v));
        if (frame % 6 === 0) {
            ui.feat.textContent = String(drawn);
            ui.match.textContent = String(tracked);
            ui.inl.textContent = drawn ? String(Math.round(84 + (tracked / drawn) * 12)) : '0';
        }
    }

    /** 2D detections: projected 3D boxes for objects and people in view. */
    function project(box3, R) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, ok = false;
        for (const x of [box3.min.x, box3.max.x]) for (const y of [box3.min.y, box3.max.y]) for (const z of [box3.min.z, box3.max.z]) {
            _v.set(x, y, z).project(cam);
            if (_v.z > 1) continue;
            ok = true;
            const sx = (_v.x + 1) / 2 * R.w, sy = (1 - _v.y) / 2 * R.h;
            x0 = Math.min(x0, sx); y0 = Math.min(y0, sy); x1 = Math.max(x1, sx); y1 = Math.max(y1, sy);
        }
        if (!ok || x1 < 0 || y1 < 0 || x0 > R.w || y0 > R.h) return null;
        return [Math.max(0, x0), Math.max(0, y0), Math.min(R.w, x1), Math.min(R.h, y1)];
    }
    function drawDetections(R, wipe) {
        const t0 = performance.now();
        const h = amrGroup.rotation.y;
        const items = [];
        for (const d of detections) {
            const [label, conf, css, , cx, cy, cz, w, hh, dd] = d;
            const dx = cx - cam.position.x, dz = cz - cam.position.z;
            if (dx * Math.sin(h) + dz * Math.cos(h) < 1 || dx * dx + dz * dz > 60 * 60) continue;
            _b.setFromCenterAndSize(_c.set(cx, cy, cz), new THREE.Vector3(w, hh, dd));
            const r = project(_b, R); if (r) items.push([label, conf, css, r]);
        }
        for (const wk of movingWorkers) {
            const p = wk.mesh.position;
            const dx = p.x - cam.position.x, dz = p.z - cam.position.z;
            if (dx * Math.sin(h) + dz * Math.cos(h) < 1 || dx * dx + dz * dz > 38 * 38) continue;
            _b.setFromCenterAndSize(_c.set(p.x, 0.9, p.z), new THREE.Vector3(0.7, 1.8, 0.7));
            const r = project(_b, R); if (r) items.push(['PERSON', 0.9 + ((Math.abs(p.x * 13) | 0) % 9) / 100, '#ec4899', r]);
        }
        g2d.font = '600 9px ui-monospace, Menlo, monospace';
        for (const [label, conf, css, [x0, y0, x1, y1]] of items) {
            if (x1 - x0 < 6 || y1 - y0 < 6) continue;
            g2d.strokeStyle = css; g2d.lineWidth = 1.5; g2d.strokeRect(x0, y0, x1 - x0, y1 - y0);
            const txt = `${label.toLowerCase()} ${conf.toFixed(2)}`;
            const tw = g2d.measureText(txt).width + 6;
            g2d.fillStyle = css; g2d.fillRect(x0, Math.max(0, y0 - 11), tw, 11);
            g2d.fillStyle = '#0b0f15'; g2d.fillText(txt, x0 + 3, Math.max(0, y0 - 11) + 8.5);
        }
        g2d.strokeStyle = 'rgba(255,255,255,0.9)'; g2d.lineWidth = 2;
        g2d.beginPath(); g2d.moveTo(R.w * wipe, 0); g2d.lineTo(R.w * wipe, R.h); g2d.stroke();
        frame++;
        if (frame % 8 === 0 && ui.obj) { ui.obj.textContent = String(items.length); ui.ms.textContent = String(18 + Math.round((performance.now() - t0) * 4) % 9); }
    }

    return { render };
}
