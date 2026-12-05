/**
 * Level 3 · Localisation · "Map it"
 * The warehouse is dark. Drive the robot and build an occupancy map from
 * its LiDAR. The map is drawn at the *estimated* pose, which drifts as
 * wheel odometry accumulates error, so walls smear. Coming back to a place
 * you've mapped triggers a loop closure: the error is spread back along the
 * trajectory (a crude pose-graph relaxation) and the map is rebuilt.
 * Fiducial markers give an absolute fix. Score = coverage × accuracy.
 */

import * as THREE from 'three';
import { disposeMesh } from '../kit.js';

const RAYS = 72;
const RANGE = 14;
const ZONE = [-50, 50];       // scored region along z
const STARS = [35, 50, 65];
const KF_DIST = 0.8, KF_TURN = 0.3;
const LOOP_GAP = 22, LOOP_RADIUS = 3;

export default {
    id: 'map', layer: 'Localisation', title: 'Map it',
    pad: 'drive',
    tagline: 'SLAM in the dark, with drift',
    time: 100, scoreLabel: 'Map score',
    brief: {
        title: 'Build the map <em>while you’re lost.</em>',
        text: 'The lights are off. Your robot only knows what its LiDAR sees and what its wheels say, and the wheels drift. Map as much of the warehouse as you can, and keep the map true.',
        how: [
            'Drive with <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd>. The minimap shows your map and your <b>estimated</b> pose.',
            'Drift grows as you drive and the map smears. <b>Return to a place you’ve mapped</b> to close a loop and pull it straight.',
            'Drive past a <b>fiducial marker</b> for a perfect position fix. Score is coverage × accuracy.',
        ],
    },

    setup(ctx) {
        const map = ctx.map;
        ctx.show('factory', { ghost: 0.06, workers: true });
        const est = new Uint8Array(map.cols * map.rows); // 0 unknown, 1 free, 2 occupied
        const s = this.s = {
            est, kfs: [], odo: 0, lastKf: null, drift: 0, loops: 0, fixes: 0, frame: 0,
            pose: { x: 0, z: 0, th: 0 },     // estimate
            prev: { x: 0, z: 0, th: 0 },     // last true pose
            rng: 11,
        };
        s.r0 = Math.floor((ZONE[0] - map.minZ) / map.res);
        s.r1 = Math.floor((ZONE[1] - map.minZ) / map.res);

        // live LiDAR rays (true pose → true hits)
        s.rayPos = new Float32Array(RAYS * 6);
        const rg = new THREE.BufferGeometry();
        rg.setAttribute('position', new THREE.BufferAttribute(s.rayPos, 3));
        s.rays = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, opacity: 0.5, toneMapped: false }));
        // mapped obstacles as points, drawn where the robot *thinks* they are
        s.ptBuf = new Float32Array(30000 * 3);
        const pg = new THREE.BufferGeometry();
        pg.setAttribute('position', new THREE.BufferAttribute(s.ptBuf, 3));
        pg.setDrawRange(0, 0);
        s.pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0x67e8f9, size: 0.42, toneMapped: false }));
        // estimated pose ghost
        // estimated pose: a pink arrow and ring on the floor
        const arrowShape = new THREE.Shape([new THREE.Vector2(0, 1.3), new THREE.Vector2(0.75, -0.7), new THREE.Vector2(0, -0.25), new THREE.Vector2(-0.75, -0.7)]);
        const pink = new THREE.MeshBasicMaterial({ color: 0xf472b6, transparent: true, opacity: 0.95, side: THREE.DoubleSide, toneMapped: false, depthWrite: false });
        s.ghost = new THREE.Mesh(new THREE.ShapeGeometry(arrowShape), pink);
        s.ghost.rotation.x = -Math.PI / 2;
        const ring = new THREE.Mesh(new THREE.RingGeometry(1.6, 1.72, 48), pink);
        ring.rotation.x = -Math.PI / 2;
        s.ghostG = new THREE.Group(); s.ghostG.add(s.ghost, ring);
        ctx.scene.add(s.rays, s.pts, s.ghostG);

        // fiducial markers (absolute fixes)
        s.tags = [[-14, -24], [13, 18], [-3, 40]].map(([x, z]) => {
            const c = map.toWorld(map.nearestFree(x, z));
            const g = new THREE.Group();
            const post = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.6, 0.12), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
            post.position.y = 0.8; g.add(post);
            const tex = tagTexture();
            const face = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, toneMapped: false }));
            face.position.y = 1.9; g.add(face);
            const ring = new THREE.Mesh(new THREE.RingGeometry(2.3, 2.42, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false }));
            ring.rotation.x = -Math.PI / 2; ring.position.y = 0.05; g.add(ring);
            g.position.set(c.x, 0, c.z);
            ctx.scene.add(g);
            return { g, face, x: c.x, z: c.z, cool: 0 };
        });

        s.canvas = ctx.hud.minimap(true);
        s.g2d = s.canvas.getContext('2d');
        s.img = s.g2d.createImageData(map.cols, 192);
        const panel = ctx.hud.panel(`
            <p class="g-label">Localisation</p>
            <dl class="g-stats g-stats--3">
                <div><dt>Drift</dt><dd data-drift>0.00 m</dd></div>
                <div><dt>Loops closed</dt><dd data-loops>0</dd></div>
                <div><dt>Coverage</dt><dd data-cov>0%</dd></div>
            </dl>
            <div class="g-meter"><span data-meter></span></div>
            <p class="g-readout">Pink is where the robot <i>thinks</i> it is. Close loops to pull it back.</p>`);
        s.ui = { drift: panel.querySelector('[data-drift]'), loops: panel.querySelector('[data-loops]'), cov: panel.querySelector('[data-cov]'), meter: panel.querySelector('[data-meter]') };
        ctx.hud.objective('Map the warehouse and keep drift down');
        this.keyframe(ctx, true);
    },

    rnd() { const s = this.s; s.rng = (s.rng * 16807) % 2147483647; return s.rng / 2147483647 - 0.5; },

    /** Cast RAYS rays from the true pose; return ranges (Infinity = no hit). */
    scan(ctx, x, z, th) {
        const map = ctx.map, occ = map.occ;
        const out = new Float32Array(RAYS);
        for (let i = 0; i < RAYS; i++) {
            const a = th + (i / RAYS) * Math.PI * 2;
            const sx = Math.sin(a), sz = Math.cos(a);
            let r = 0.4, hit = Infinity;
            for (; r < RANGE; r += 0.25) {
                const c = Math.floor((x + sx * r - map.minX) / map.res), w = Math.floor((z + sz * r - map.minZ) / map.res);
                if (c < 0 || w < 0 || c >= map.cols || w >= map.rows) break;
                if (occ[w * map.cols + c]) { hit = r; break; }
            }
            out[i] = hit;
        }
        return out;
    },

    paint(ctx, kf) {
        const map = ctx.map, est = this.s.est;
        for (let i = 0; i < RAYS; i++) {
            const a = kf.e.th + (i / RAYS) * Math.PI * 2;
            const sx = Math.sin(a), sz = Math.cos(a);
            const len = Number.isFinite(kf.ranges[i]) ? kf.ranges[i] : RANGE;
            for (let r = 0.4; r < len; r += 0.4) {
                const c = Math.floor((kf.e.x + sx * r - map.minX) / map.res), w = Math.floor((kf.e.z + sz * r - map.minZ) / map.res);
                if (c < 0 || w < 0 || c >= map.cols || w >= map.rows) break;
                const k = w * map.cols + c;
                if (est[k] === 0) est[k] = 1;
            }
            if (Number.isFinite(kf.ranges[i])) {
                const c = Math.floor((kf.e.x + sx * len - map.minX) / map.res), w = Math.floor((kf.e.z + sz * len - map.minZ) / map.res);
                if (c >= 0 && w >= 0 && c < map.cols && w < map.rows) est[w * map.cols + c] = 2;
            }
        }
    },

    rebuild(ctx) {
        const s = this.s;
        s.est.fill(0);
        for (const kf of s.kfs) this.paint(ctx, kf);
        this.refreshPoints(ctx);
    },

    refreshPoints(ctx) {
        const s = this.s, map = ctx.map;
        let n = 0;
        for (let k = 0; k < s.est.length && n < 30000; k++) {
            if (s.est[k] !== 2) continue;
            const p = map.toWorld(k);
            s.ptBuf[n * 3] = p.x; s.ptBuf[n * 3 + 1] = 0.35; s.ptBuf[n * 3 + 2] = p.z;
            n++;
        }
        s.pts.geometry.setDrawRange(0, n);
        s.pts.geometry.attributes.position.needsUpdate = true;
    },

    keyframe(ctx, force = false) {
        const s = this.s, g = ctx.deps.amrGroup;
        const t = { x: g.position.x, z: g.position.z, th: g.rotation.y };
        const last = s.lastKf;
        if (!force && last && Math.hypot(t.x - last.t.x, t.z - last.t.z) < KF_DIST && Math.abs(t.th - last.t.th) < KF_TURN) return;
        const kf = { t, e: { ...s.pose }, ranges: this.scan(ctx, t.x, t.z, t.th), odo: s.odo };
        s.kfs.push(kf);
        s.lastKf = kf;
        this.paint(ctx, kf);

        // loop closure: an old keyframe close to here (in reality)
        let match = -1, bestD = LOOP_RADIUS;
        for (let i = 0; i < s.kfs.length - 1; i++) {
            const o = s.kfs[i];
            if (s.odo - o.odo < LOOP_GAP) break;
            const d = Math.hypot(o.t.x - t.x, o.t.z - t.z);
            if (d < bestD) { bestD = d; match = i; }
        }
        if (match >= 0 && s.drift > 0.25) this.closeLoop(ctx, match);
    },

    closeLoop(ctx, j) {
        const s = this.s;
        const n = s.kfs.length - 1;
        const cur = s.kfs[n], old = s.kfs[j];
        // where we should be: the true motion since the old keyframe, applied to its estimate
        const target = { x: cur.t.x + (old.e.x - old.t.x), z: cur.t.z + (old.e.z - old.t.z), th: cur.t.th + (old.e.th - old.t.th) };
        const d = { x: target.x - cur.e.x, z: target.z - cur.e.z, th: target.th - cur.e.th };
        for (let i = j + 1; i <= n; i++) {
            const w = (i - j) / (n - j);
            s.kfs[i].e.x += d.x * w; s.kfs[i].e.z += d.z * w; s.kfs[i].e.th += d.th * w;
        }
        s.pose = { ...s.kfs[n].e };
        s.loops++;
        this.rebuild(ctx);
        this.flashLoop(ctx, old, cur);
        ctx.hud.toast(`Loop closed · ${Math.hypot(d.x, d.z).toFixed(2)} m of drift corrected`);
    },

    flashLoop(ctx, a, b) {
        const s = this.s;
        const pts = new THREE.QuadraticBezierCurve3(
            new THREE.Vector3(a.e.x, 0.4, a.e.z),
            new THREE.Vector3((a.e.x + b.e.x) / 2, 4, (a.e.z + b.e.z) / 2),
            new THREE.Vector3(b.e.x, 0.4, b.e.z)).getPoints(30);
        const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: 0xf472b6, transparent: true, toneMapped: false }));
        ctx.scene.add(l);
        s.flash = { l, t: 1.6 };
    },

    tick(ctx, dt) {
        const s = this.s, g = ctx.deps.amrGroup;
        s.frame++;
        const moved = ctx.drive(ctx.manual(), dt, { maxSpeed: 6.5 });

        // odometry: integrate the true motion with heading noise and bias
        const dth = g.rotation.y - s.prev.th;
        const d = moved * Math.sign(ctx.robot.speed || 1);
        s.pose.th += dth * 1.03 + this.rnd() * 0.01 * Math.sqrt(Math.abs(d)) + 0.0045 * Math.abs(d);
        s.pose.x += d * Math.sin(s.pose.th);
        s.pose.z += d * Math.cos(s.pose.th);
        s.prev = { x: g.position.x, z: g.position.z, th: g.rotation.y };
        s.odo += Math.abs(d);
        s.drift = Math.hypot(s.pose.x - g.position.x, s.pose.z - g.position.z);

        // fiducials: absolute fix
        for (const tag of s.tags) {
            tag.cool -= dt;
            tag.face.lookAt(ctx.camera.position.x, 1.9, ctx.camera.position.z);
            if (tag.cool <= 0 && Math.hypot(tag.x - g.position.x, tag.z - g.position.z) < 2.4) {
                tag.cool = 6;
                if (s.drift > 0.15) {
                    const fixed = s.drift;
                    s.pose = { x: g.position.x, z: g.position.z, th: g.rotation.y };
                    s.fixes++;
                    ctx.hud.toast(`Marker fix · ${fixed.toFixed(2)} m of drift removed`);
                }
            }
        }

        this.keyframe(ctx);

        // live rays
        if (s.frame % 2 === 0) {
            const r = this.scan(ctx, g.position.x, g.position.z, g.rotation.y);
            for (let i = 0; i < RAYS; i++) {
                const a = g.rotation.y + (i / RAYS) * Math.PI * 2, len = Number.isFinite(r[i]) ? r[i] : RANGE;
                s.rayPos.set([g.position.x, 0.9, g.position.z, g.position.x + Math.sin(a) * len, 0.35, g.position.z + Math.cos(a) * len], i * 6);
            }
            s.rays.geometry.attributes.position.needsUpdate = true;
        }
        s.ghostG.position.set(s.pose.x, 0.12, s.pose.z);
        s.ghostG.rotation.y = s.pose.th;
        if (s.flash) {
            s.flash.t -= dt;
            s.flash.l.material.opacity = Math.max(0, s.flash.t / 1.6);
            if (s.flash.t <= 0) { disposeMesh(ctx.scene, s.flash.l); s.flash = null; }
        }

        if (s.frame % 5 === 0) this.updateHud(ctx);
        if (s.frame % 12 === 0) this.refreshPoints(ctx);
        const p = g.position, q = new THREE.Vector3(0, 11, -10).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
        ctx.camTo(new THREE.Vector3(p.x + q.x, q.y, p.z + q.z), new THREE.Vector3(p.x, 0, p.z), 3);
    },

    metrics(ctx) {
        const s = this.s, map = ctx.map;
        let known = 0, occ = 0, good = 0;
        for (let r = s.r0; r <= s.r1; r++) for (let c = 0; c < map.cols; c++) {
            const k = r * map.cols + c;
            if (!s.est[k]) continue;
            known++;
            if (s.est[k] === 2) {
                occ++;
                let ok = false;
                for (let dr = -1; dr <= 1 && !ok; dr++) for (let dc = -1; dc <= 1; dc++) if (map.occ[(r + dr) * map.cols + c + dc]) { ok = true; break; }
                if (ok) good++;
            }
        }
        const zone = (s.r1 - s.r0 + 1) * map.cols * 0.8;
        const coverage = Math.min(1, known / zone);
        const accuracy = occ ? good / occ : 1;
        return { coverage, accuracy, score: Math.round(100 * coverage * accuracy) };
    },

    updateHud(ctx) {
        const s = this.s, m = this.metrics(ctx);
        s.ui.drift.textContent = `${s.drift.toFixed(2)} m`;
        s.ui.loops.textContent = String(s.loops + s.fixes);
        s.ui.cov.textContent = `${Math.round(m.coverage * 100)}%`;
        s.ui.meter.style.transform = `scaleX(${Math.min(1, s.drift / 3)})`;
        s.ui.meter.dataset.level = s.drift > 1.5 ? 'bad' : s.drift > 0.7 ? 'warn' : 'ok';
        ctx.hud.score(String(m.score));
        this.drawMinimap(ctx);
    },

    drawMinimap(ctx) {
        const s = this.s, map = ctx.map, g = ctx.deps.amrGroup;
        const rowsShown = 192;
        const centre = Math.floor((s.pose.z - map.minZ) / map.res);
        const top = Math.max(0, Math.min(map.rows - rowsShown, centre - rowsShown / 2));
        const d = s.img.data;
        for (let y = 0; y < rowsShown; y++) {
            const r = top + (rowsShown - 1 - y); // north up
            for (let c = 0; c < map.cols; c++) {
                const v = s.est[r * map.cols + c];
                const p = (y * map.cols + (map.cols - 1 - c)) * 4; // mirror x so it matches the camera view
                const col = v === 2 ? [14, 165, 233] : v === 1 ? [236, 234, 228] : [22, 26, 33];
                d[p] = col[0]; d[p + 1] = col[1]; d[p + 2] = col[2]; d[p + 3] = 255;
            }
        }
        const cv = s.canvas, c2 = s.g2d;
        const tmp = this._tmp || (this._tmp = document.createElement('canvas'));
        tmp.width = map.cols; tmp.height = rowsShown;
        tmp.getContext('2d').putImageData(s.img, 0, 0);
        c2.imageSmoothingEnabled = false;
        c2.clearRect(0, 0, cv.width, cv.height);
        c2.drawImage(tmp, 0, 0, cv.width, cv.height);
        const sx = cv.width / map.cols, sy = cv.height / rowsShown;
        const toPx = (x, z) => [(map.cols - 1 - (x - map.minX) / map.res) * sx, (rowsShown - 1 - ((z - map.minZ) / map.res - top)) * sy];
        // trajectory estimate
        c2.strokeStyle = 'rgba(244,114,182,0.8)'; c2.lineWidth = 2; c2.beginPath();
        s.kfs.forEach((k, i) => { const [x, y] = toPx(k.e.x, k.e.z); i ? c2.lineTo(x, y) : c2.moveTo(x, y); });
        c2.stroke();
        for (const tag of s.tags) { const [x, y] = toPx(tag.x, tag.z); c2.fillStyle = '#fff'; c2.fillRect(x - 4, y - 4, 8, 8); }
        const [ex, ey] = toPx(s.pose.x, s.pose.z);
        arrow(c2, ex, ey, s.pose.th, '#f472b6');
        const [tx, ty] = toPx(g.position.x, g.position.z);
        c2.fillStyle = 'rgba(245,179,1,0.9)'; c2.beginPath(); c2.arc(tx, ty, 3.5, 0, 7); c2.fill();
    },

    timeUp(ctx) {
        const m = this.metrics(ctx), s = this.s;
        const stars = STARS.filter((t) => m.score >= t).length;
        return {
            stars, score: `${m.score} / 100`,
            note: `${Math.round(m.coverage * 100)}% coverage, ${Math.round(m.accuracy * 100)}% of mapped walls where they really are. ${s.loops} loop closure${s.loops === 1 ? '' : 's'}, ${s.fixes} marker fix${s.fixes === 1 ? '' : 'es'}.`,
        };
    },

    teardown(ctx) {
        const s = this.s;
        if (!s) return;
        [s.rays, s.pts].forEach((m) => disposeMesh(ctx.scene, m));
        ctx.scene.remove(s.ghostG);
        s.tags.forEach((t) => ctx.scene.remove(t.g));
        if (s.flash) disposeMesh(ctx.scene, s.flash.l);
        this.s = null;
    },
};

function arrow(c, x, y, th, color) {
    // minimap is mirrored in x, so heading angle flips
    c.save(); c.translate(x, y); c.rotate(-th); c.fillStyle = color;
    c.beginPath(); c.moveTo(0, -9); c.lineTo(6, 7); c.lineTo(0, 3); c.lineTo(-6, 7); c.closePath(); c.fill(); c.restore();
}

function tagTexture() {
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64);
    g.fillStyle = '#000'; g.fillRect(6, 6, 52, 52);
    const bits = [1, 0, 1, 1, 0, 0, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0];
    g.fillStyle = '#fff';
    bits.forEach((b, i) => { if (b) g.fillRect(14 + (i % 4) * 9, 14 + Math.floor(i / 4) * 9, 9, 9); });
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter;
    return t;
}
