/**
 * operator.js
 * The "site simulation" scene: a cluster of floating screens (site model with
 * a simulated fleet, throughput, scenario results, battery, evaluation steps)
 * drawn into canvas textures and redrawn at a low frame rate. The numbers are
 * illustrative: it depicts the kind of tool, not real customer data. The whole cluster turns to face
 * the orbiting camera, so it always reads as a dashboard.
 *
 * Exports: buildOperator(scene, camera) → { operatorGroup, tick(t) }
 */

import * as THREE from 'three';

const PX = 170;               // canvas pixels per world unit
const REDRAW_HZ = 15;

const C = {
    bg: '#0a0f17', panel: '#0e1520', grid: '#18222f', line: '#243142',
    text: '#e6edf3', dim: '#7d8999', amber: '#f5b301', cyan: '#22d3ee',
    green: '#4ade80', red: '#f87171', violet: '#a78bfa', sky: '#38bdf8',
};
const MONO = '"JetBrains Mono Variable", "JetBrains Mono", ui-monospace, monospace';

// ── helpers ───────────────────────────────────────────────────────────────────
function header(ctx, w, title, accent, right = '') {
    ctx.fillStyle = C.panel;
    ctx.fillRect(0, 0, w, 44);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, 4, 44);
    ctx.font = `600 17px ${MONO}`;
    ctx.fillStyle = C.text;
    ctx.textBaseline = 'middle';
    ctx.fillText(title, 18, 23);
    if (right) {
        ctx.fillStyle = C.dim;
        ctx.textAlign = 'right';
        ctx.fillText(right, w - 16, 23);
        ctx.textAlign = 'left';
    }
    ctx.fillStyle = C.line;
    ctx.fillRect(0, 44, w, 1);
}

function grid(ctx, x, y, w, h, step) {
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let gx = x; gx <= x + w; gx += step) { ctx.moveTo(gx + 0.5, y); ctx.lineTo(gx + 0.5, y + h); }
    for (let gy = y; gy <= y + h; gy += step) { ctx.moveTo(x, gy + 0.5); ctx.lineTo(x + w, gy + 0.5); }
    ctx.stroke();
}

function pointOnPath(pts, u) {
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
        const d = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
        segs.push(d); total += d;
    }
    let s = u * total;
    for (let i = 0; i < segs.length; i++) {
        if (s <= segs[i]) {
            const k = s / segs[i];
            const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
            return { x: ax + (bx - ax) * k, y: ay + (by - ay) * k, a: Math.atan2(by - ay, bx - ax), seg: i };
        }
        s -= segs[i];
    }
    const n = pts.length - 1;
    return { x: pts[n][0], y: pts[n][1], a: 0, seg: n - 1 };
}

// ── panel painters ────────────────────────────────────────────────────────────
function drawMap(ctx, w, h, t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    header(ctx, w, 'SITE MODEL · SCENARIO B', C.amber, 'SIM ×20');
    const top = 56, pad = 18;
    grid(ctx, pad, top, w - pad * 2, h - top - pad, 32);

    // Racks
    ctx.fillStyle = '#1e2938';
    for (let i = 0; i < 5; i++) {
        ctx.fillRect(110 + i * 120, top + 40, 26, 150);
        ctx.fillRect(110 + i * 120, top + 250, 26, 120);
    }
    // Keep-out zone
    const zx = w - 230, zy = top + 40, zw = 180, zh = 130;
    ctx.save();
    ctx.beginPath(); ctx.rect(zx, zy, zw, zh); ctx.clip();
    ctx.strokeStyle = 'rgba(248,113,113,0.35)'; ctx.lineWidth = 2;
    for (let k = -zh; k < zw; k += 14) { ctx.beginPath(); ctx.moveTo(zx + k, zy + zh); ctx.lineTo(zx + k + zh, zy); ctx.stroke(); }
    ctx.restore();
    ctx.strokeStyle = C.red; ctx.lineWidth = 2; ctx.strokeRect(zx, zy, zw, zh);
    ctx.font = `600 13px ${MONO}`; ctx.fillStyle = C.red; ctx.fillText('KEEP-OUT', zx + 10, zy + 18);
    // Speed zone
    ctx.fillStyle = 'rgba(56,189,248,0.10)'; ctx.fillRect(60, top + 200, 420, 44);
    ctx.fillStyle = C.sky; ctx.fillText('≤ 0.8 m/s', 68, top + 222);

    // Path
    const path = [[60, h - 50], [60, top + 222], [520, top + 222], [w - 260, top + 222], [w - 260, h - 60], [w - 60, h - 60]];
    ctx.strokeStyle = 'rgba(245,179,1,0.55)'; ctx.lineWidth = 3; ctx.setLineDash([10, 8]);
    ctx.beginPath(); path.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y))); ctx.stroke();
    ctx.setLineDash([]);
    // Simulated fleet: several robots spread along the same route
    for (let k = 0; k < 4; k++) {
        const p = pointOnPath(path, (t * 0.04 + k / 4) % 1);
        if (k === 0) {
            const ring = (t * 1.4) % 1;
            ctx.strokeStyle = `rgba(34,211,238,${(1 - ring) * 0.6})`; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.arc(p.x, p.y, 12 + ring * 50, 0, 7); ctx.stroke();
        }
        ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a);
        ctx.fillStyle = k === 0 ? C.amber : '#c9d3df'; ctx.fillRect(-13, -9, 26, 18);
        ctx.fillStyle = C.bg; ctx.fillRect(5, -5, 4, 10);
        ctx.restore();
    }
    // Waypoints
    path.forEach(([x, y]) => { ctx.fillStyle = C.bg; ctx.beginPath(); ctx.arc(x, y, 6, 0, 7); ctx.fill(); ctx.strokeStyle = C.amber; ctx.lineWidth = 2; ctx.stroke(); });
}

function drawTelemetry(ctx, w, h, t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    header(ctx, w, 'THROUGHPUT', C.cyan, 'LIVE RUN');
    const series = [
        { label: 'JOBS / HOUR', unit: '', dp: 0, color: C.cyan, f: (x) => 176 + 9 * Math.sin(x * 0.9) + 4 * Math.sin(x * 3.1) },
        { label: 'FLEET UTILISATION', unit: '%', dp: 0, color: C.green, f: (x) => 78 + 6 * Math.sin(x * 0.6) + 2 * Math.sin(x * 2.7) },
    ];
    const rowH = (h - 60) / series.length;
    series.forEach((s, i) => {
        const y0 = 56 + i * rowH, gh = rowH - 46;
        const v = s.f(t);
        ctx.font = `500 14px ${MONO}`; ctx.fillStyle = C.dim; ctx.fillText(s.label, 18, y0 + 14);
        ctx.font = `700 24px ${MONO}`; ctx.fillStyle = C.text; ctx.textAlign = 'right';
        ctx.fillText(`${v.toFixed(s.dp)}${s.unit ? ' ' + s.unit : ''}`, w - 18, y0 + 16); ctx.textAlign = 'left';
        let lo = Infinity, hi = -Infinity;
        const N = 90, vals = [];
        for (let k = 0; k < N; k++) { const x = s.f(t - (N - k) * 0.06); vals.push(x); lo = Math.min(lo, x); hi = Math.max(hi, x); }
        const pad = (hi - lo) * 0.2 || 1;
        const sy = (x) => y0 + 34 + gh - ((x - lo + pad) / (hi - lo + pad * 2)) * gh;
        const sx = (k) => 18 + (k / (N - 1)) * (w - 36);
        const grad = ctx.createLinearGradient(0, y0 + 34, 0, y0 + 34 + gh);
        grad.addColorStop(0, s.color + '55'); grad.addColorStop(1, s.color + '00');
        ctx.beginPath(); ctx.moveTo(sx(0), y0 + 34 + gh);
        vals.forEach((x, k) => ctx.lineTo(sx(k), sy(x)));
        ctx.lineTo(sx(N - 1), y0 + 34 + gh); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        ctx.beginPath(); vals.forEach((x, k) => (k ? ctx.lineTo(sx(k), sy(x)) : ctx.moveTo(sx(k), sy(x))));
        ctx.strokeStyle = s.color; ctx.lineWidth = 2.5; ctx.stroke();
    });
}

function drawStatus(ctx, w, h, t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    const up = Math.floor(t + 3600 * 4 + 1260);
    const hh = String(Math.floor(up / 3600)).padStart(2, '0');
    const mm = String(Math.floor(up / 60) % 60).padStart(2, '0');
    const ss = String(up % 60).padStart(2, '0');
    header(ctx, w, 'SCENARIO', C.green, `T+${hh}:${mm}:${ss}`);
    const rows = [
        ['ROUTE FEASIBILITY', 'PASS', C.green],
        ['FLEET SIZE', '12 AMRs', C.green],
        ['CYCLE TIME', '6m 40s', C.green],
        ['THROUGHPUT', 'TARGET MET', C.amber],
        ['BATTERY MARGIN', '24 %', C.green],
        ['CHARGERS', '3 DOCKS', C.sky],
    ];
    const rh = (h - 64) / rows.length;
    rows.forEach(([k, v, c], i) => {
        const y = 62 + i * rh + rh / 2;
        const pulse = i === 3 ? 0.5 + 0.5 * Math.sin(t * 6) : 1;
        ctx.fillStyle = c; ctx.globalAlpha = pulse;
        ctx.beginPath(); ctx.arc(26, y, 6, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
        ctx.font = `600 16px ${MONO}`; ctx.fillStyle = C.text; ctx.fillText(k, 44, y + 1);
        ctx.fillStyle = C.dim; ctx.textAlign = 'right'; ctx.fillText(v, w - 18, y + 1); ctx.textAlign = 'left';
        if (i < rows.length - 1) { ctx.fillStyle = C.grid; ctx.fillRect(18, y + rh / 2, w - 36, 1); }
    });
}

function drawBattery(ctx, w, h, t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    header(ctx, w, 'BATTERY · SOC', C.violet, '8 h SHIFT');
    const x0 = 18, y0 = 60, gw = w - 36, gh = h - 80;
    grid(ctx, x0, y0, gw, gh, 28);
    ctx.fillStyle = 'rgba(248,113,113,0.12)'; ctx.fillRect(x0, y0 + gh * 0.8, gw, gh * 0.2);
    const cols = [C.violet, C.cyan, C.amber];
    cols.forEach((col, k) => {
        ctx.beginPath();
        for (let i = 0; i <= 120; i++) {
            const x = i / 120;
            const ph = (x * 2.6 + k * 0.33 + t * 0.02) % 1;
            const soc = ph < 0.8 ? 1 - ph * 0.95 : 0.24 + (ph - 0.8) / 0.2 * 0.76;
            const px = x0 + x * gw, py = y0 + gh * (1 - soc) * 0.92 + 4;
            i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
        }
        ctx.strokeStyle = col; ctx.lineWidth = 2.2; ctx.stroke();
    });
}

function drawMission(ctx, w, h, t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, w, h);
    header(ctx, w, 'EVALUATION', C.sky, 'SCENARIO B');
    const steps = ['Route feasibility', 'Fleet sizing', 'Cycle time', 'Throughput', 'Battery'];
    const prog = ((t * 0.05) % 1) * steps.length;
    const rh = (h - 110) / steps.length;
    steps.forEach((s, i) => {
        const y = 62 + i * rh + rh / 2;
        const done = prog > i + 1, active = !done && prog > i;
        ctx.strokeStyle = done ? C.green : active ? C.amber : C.line; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(28, y, 9, 0, 7); ctx.stroke();
        if (done) { ctx.fillStyle = C.green; ctx.beginPath(); ctx.arc(28, y, 4.5, 0, 7); ctx.fill(); }
        if (active) { ctx.fillStyle = C.amber; ctx.globalAlpha = 0.5 + 0.5 * Math.sin(t * 6); ctx.beginPath(); ctx.arc(28, y, 4.5, 0, 7); ctx.fill(); ctx.globalAlpha = 1; }
        ctx.font = `500 16px ${MONO}`; ctx.fillStyle = done ? C.dim : C.text; ctx.fillText(s, 50, y + 1);
    });
    const bw = w - 36, by = h - 34;
    ctx.fillStyle = C.grid; ctx.fillRect(18, by, bw, 10);
    ctx.fillStyle = C.sky; ctx.fillRect(18, by, bw * (prog / steps.length), 10);
}

// ── scene ─────────────────────────────────────────────────────────────────────
export function buildOperator(scene, camera) {
    const operatorGroup = new THREE.Group();
    operatorGroup.visible = false;
    scene.add(operatorGroup);

    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(400, 400),
        new THREE.MeshStandardMaterial({ color: 0xdfe5ec, roughness: 0.9, metalness: 0.05 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = -2.4;
    floor.receiveShadow = true;
    operatorGroup.add(floor);

    const floorGrid = new THREE.GridHelper(400, 200, 0xc3ccd6, 0xd3dae2);
    floorGrid.position.y = -2.39;
    operatorGroup.add(floorGrid);
    operatorGroup.add(new THREE.AmbientLight(0xffffff, 1.0));

    // Pivot sits on the camera target; it yaws to face the camera.
    const TARGET = new THREE.Vector3(0, 1, -10);
    const pivot = new THREE.Group();
    pivot.position.copy(TARGET);
    operatorGroup.add(pivot);
    const cluster = new THREE.Group();
    pivot.add(cluster);

    const bezelMat = new THREE.MeshStandardMaterial({ color: 0x1b2230, roughness: 0.4, metalness: 0.6 });
    const screens = [];
    function addScreen(draw, w, h, x, y, phase) {
        const cv = document.createElement('canvas');
        cv.width = Math.round(w * PX); cv.height = Math.round(h * PX);
        const ctx = cv.getContext('2d');
        const tex = new THREE.CanvasTexture(cv);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = 4;
        const holder = new THREE.Group();
        const face = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
        face.position.z = 0.051;
        const bezel = new THREE.Mesh(new THREE.BoxGeometry(w + 0.14, h + 0.14, 0.1), bezelMat);
        bezel.castShadow = true;
        holder.add(bezel, face);
        holder.position.set(x, y, 0);
        holder.userData = { baseY: y, phase };
        cluster.add(holder);
        screens.push({ draw, ctx, tex, w: cv.width, h: cv.height, holder });
    }

    //            painter        w    h     x     y    phase
    addScreen(drawMap,       5.4, 3.3,  2.9,  2.0, 0.0);
    addScreen(drawStatus,    3.0, 2.3,  7.4,  2.5, 1.3);
    addScreen(drawTelemetry, 3.0, 2.3,  7.4, -0.2, 2.1);
    addScreen(drawBattery,   2.6, 1.75, 1.2, -1.0, 0.7);
    addScreen(drawMission,   2.6, 1.75, 4.0, -1.0, 2.8);

    let lastDraw = -1;
    const camOffset = new THREE.Vector3();

    function tick(t) {
        // Fit the cluster (x ∈ [-0.1, 8.9], y ∈ [-1.9, 3.7]) into the stage, centred.
        const visH = 2 * 15 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
        const visW = visH * camera.aspect;
        const s = Math.min(1, (visW - 1.2) / 9.2, (visH - 1.4) / 5.8);
        cluster.scale.setScalar(s);
        cluster.position.set(-4.4 * s, -0.9 * s, 0);

        camOffset.copy(camera.position).sub(TARGET);
        pivot.rotation.y = Math.atan2(camOffset.x, camOffset.z);

        cluster.children.forEach((h) => {
            h.position.y = h.userData.baseY + Math.sin(t * 0.8 + h.userData.phase) * 0.08;
            h.rotation.y = Math.sin(t * 0.3 + h.userData.phase) * 0.04;
        });

        if (t - lastDraw >= 1 / REDRAW_HZ) {
            lastDraw = t;
            for (const sc of screens) {
                sc.draw(sc.ctx, sc.w, sc.h, t);
                sc.tex.needsUpdate = true;
            }
        }
    }

    return { operatorGroup, tick };
}
