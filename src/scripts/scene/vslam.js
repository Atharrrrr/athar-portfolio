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

export function createVslam({ scene, renderer, amrGroup, factoryMats, pointCloud, collisionBoxes, view }) {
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

    /** Render the inset after the main frame. weight 0..1 */
    function render(weight) {
        const on = weight > 0.5;
        box.hidden = !on;
        if (!on) { prev.clear(); return; }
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

        renderer.setScissorTest(true);
        renderer.setScissor(R.x, R.y, R.w, R.h);
        renderer.setViewport(R.x, R.y, R.w, R.h);
        renderer.render(scene, cam);
        renderer.setScissorTest(false);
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

    return { render };
}
