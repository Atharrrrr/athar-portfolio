/**
 * outdoor.js
 * Builds the outdoor GPS / RTK scene: urban road, buildings, street lamps,
 * trees, an orbiting satellite with a dashed signal line, and the ROS-style
 * planning overlay (costmap, corridor, waypoints, constraint zones).
 *
 * The outdoor and planning groups are initially hidden; the animation loop
 * reveals them at the right scroll progress.
 */

import * as THREE from 'three';
import { CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';

// ── TEXTURE BUILDERS ──────────────────────────────────────────────────────────

function makeRoadTex() {
    const c = document.createElement('canvas'); c.width = 512; c.height = 512;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#cbd5e1'; ctx.fillRect(0, 0, 512, 512);
    ctx.fillStyle = '#334155'; ctx.fillRect(128, 0, 256, 512);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 5; ctx.setLineDash([30, 30]);
    ctx.beginPath(); ctx.moveTo(256, 0); ctx.lineTo(256, 512); ctx.stroke();
    ctx.setLineDash([]); ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 512); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(384, 0); ctx.lineTo(384, 512); ctx.stroke();
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(1, 14);
    return tex;
}

function makeCostmapTex() {
    const cw = 256, ch = 256;
    const cv = document.createElement('canvas'); cv.width = cw; cv.height = ch;
    const ctx = cv.getContext('2d');
    const cellSize = 16;
    for (let y = 0; y < ch; y += cellSize) {
        for (let x = 0; x < cw; x += cellSize) {
            const dist = Math.abs((x + cellSize/2) / cw - 0.5) * 2;
            let cost = Math.pow(dist, 1.5) + (Math.random() * 0.1);
            cost = Math.min(1, cost);
            let r = 0, g = 0, b = 0;
            if      (cost < 0.2) { r = 10; g = 15;  b = 20;  }
            else if (cost < 0.6) { r = 0;  g = 150*cost; b = 200*cost; }
            else                 { r = 250*cost; g = 50; b = 100; }
            ctx.fillStyle = `rgb(${r},${g},${b})`;
            ctx.fillRect(x, y, cellSize, cellSize);
            ctx.strokeStyle = 'rgba(255,255,255,0.05)';
            ctx.strokeRect(x, y, cellSize, cellSize);
        }
    }
    const t = new THREE.CanvasTexture(cv);
    t.magFilter = THREE.NearestFilter;
    return t;
}

// ── ENVIRONMENT BUILDERS ──────────────────────────────────────────────────────

function makeBuilding(x, z, w, h, d, color) {
    const grp = new THREE.Group(); grp.position.set(x, h/2, z);
    const bMesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d),
        new THREE.MeshStandardMaterial({ color, roughness: 0.7 }));
    bMesh.castShadow = bMesh.receiveShadow = true; grp.add(bMesh);
    const gMat = new THREE.MeshPhysicalMaterial({ color: 0x88ccff, metalness: 0.9, roughness: 0.1, transparent: true, opacity: 0.5 });
    const wGeo = new THREE.PlaneGeometry(1.3, 1.7);
    for (let ty = -h/2+2; ty < h/2-2; ty += 3.5) {
        for (let tx = -w/2+1.5; tx < w/2-1; tx += 3) {
            const win = new THREE.Mesh(wGeo, gMat);
            const side = x > 0 ? -1 : 1;
            win.position.set(side*(w/2+0.05), ty, tx);
            win.rotation.y = side * Math.PI/2;
            grp.add(win);
        }
    }
    return grp;
}

function makeLamp(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const met = new THREE.MeshStandardMaterial({ color: 0x1e293b, metalness: 0.8 });
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.15, 8), met); post.position.y = 4; g.add(post);
    const arm  = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.1, 0.15), met); arm.position.set(0.7, 8, 0);  g.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 0.4),  met); head.position.set(1.4, 8, 0); g.add(head);
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.3), new THREE.MeshBasicMaterial({ color: 0xfffde7 }));
    glow.rotation.x = Math.PI/2; glow.position.set(1.4, 7.94, 0); g.add(glow);
    return g;
}

function makeTree(x, z) {
    const g = new THREE.Group(); g.position.set(x, 0, z);
    const pl = new THREE.Mesh(new THREE.BoxGeometry(2, 0.6, 2),  new THREE.MeshStandardMaterial({ color: 0x475569 })); pl.position.y = 0.3; g.add(pl);
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.2, 3), new THREE.MeshStandardMaterial({ color: 0x451a03 })); tr.position.y = 1.5; g.add(tr);
    const cn = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 8), new THREE.MeshStandardMaterial({ color: 0x166534, roughness: 0.8 }));
    cn.position.y = 4; cn.scale.set(1, 1.4, 1); cn.castShadow = true; g.add(cn);
    return g;
}

// ── PUBLIC BUILDER ────────────────────────────────────────────────────────────

/**
 * buildOutdoor(scene)
 * Returns the outdoor group, planning group, satellite group, and the mutable
 * signal-line position buffer so the animation loop can update the GPS line
 * each frame without rebuilding geometry.
 */
export function buildOutdoor(scene) {
    const outdoorGroup = new THREE.Group();
    outdoorGroup.visible = false;

    // Road + cityscape
    const roadGround = new THREE.Mesh(
        new THREE.PlaneGeometry(36, 240),
        new THREE.MeshStandardMaterial({ map: makeRoadTex(), roughness: 0.85 })
    );
    roadGround.rotation.x = -Math.PI/2; roadGround.receiveShadow = true; outdoorGroup.add(roadGround);

    [[-22,-30,16,24,18,0xf8fafc],[-22,5,16,30,18,0xe2e8f0],[-22,40,16,20,18,0xf1f5f9],
     [ 22,-20,16,28,18,0xe8edf2],[ 22,15,16,22,18,0xdde6f0],[ 22,50,16,34,18,0xf0f4f8]
    ].forEach(a => outdoorGroup.add(makeBuilding(...a)));

    for (let z = -50; z <= 70; z += 16) {
        outdoorGroup.add(makeLamp(-10, z));
        outdoorGroup.add(makeLamp( 10, z + 8));
    }
    for (let z = -40; z <= 60; z += 14) {
        outdoorGroup.add(makeTree(-13, z));
        outdoorGroup.add(makeTree( 13, z + 7));
    }

    // GPS satellite — orbits above the vehicle and draws a dashed signal line
    const satGroup = new THREE.Group(); satGroup.scale.setScalar(4.5);
    satGroup.add(new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.25, 0.25),
        new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.7, roughness: 0.3 })));
    [-1, 1].forEach(side => {
        const panel = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.35),
            new THREE.MeshStandardMaterial({ color: 0x1a4a9a, metalness: 0.4, roughness: 0.5 }));
        panel.position.x = side * 0.78; satGroup.add(panel);
    });
    const dish = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.06, 0.06, 10, 1, false),
        new THREE.MeshStandardMaterial({ color: 0xeeeeee, metalness: 0.5, roughness: 0.4 }));
    dish.position.set(0, 0.16, 0); satGroup.add(dish);
    outdoorGroup.add(satGroup);

    // Two-point line reused every frame — just update the buffer positions
    const sigPositions = new Float32Array(6);
    const sigGeo = new THREE.BufferGeometry();
    sigGeo.setAttribute('position', new THREE.BufferAttribute(sigPositions, 3));
    const signalLine = new THREE.Line(sigGeo,
        new THREE.LineDashedMaterial({ color: 0xffd500, dashSize: 1.0, gapSize: 0.6, linewidth: 2, transparent: true, opacity: 0.8 }));
    signalLine.computeLineDistances();
    outdoorGroup.add(signalLine);

    scene.add(outdoorGroup);

    // ── PLANNING OVERLAY ──────────────────────────────────────────────────────
    const planningGroup    = new THREE.Group();
    const planningMats     = [];
    const planningVolMats  = [];
    const planningLabels   = [];
    const planningLabelObjs= [];

    function pMat(m)    { m.transparent = true; m.opacity = 0; planningMats.push(m); return m; }
    function pVolMat(m) { m.transparent = true; m.opacity = 0; planningVolMats.push(m); return m; }

    // Costmap floor plane
    const costmapMat = pMat(new THREE.MeshBasicMaterial({ map: makeCostmapTex(), side: THREE.DoubleSide, depthWrite: false }));
    const costmap = new THREE.Mesh(new THREE.PlaneGeometry(18, 24), costmapMat);
    costmap.rotation.x = -Math.PI/2; costmap.position.set(0, 0.01, 20); costmap.renderOrder = 0;
    planningGroup.add(costmap);

    // Free-space corridor highlight
    const corridorMat = pMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide, depthWrite: false }));
    const corridor = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 24), corridorMat);
    corridor.rotation.x = -Math.PI/2; corridor.position.set(0, 0.015, 20); corridor.renderOrder = 1;
    planningGroup.add(corridor);

    // Global path as dashed line through waypoints
    const wpZs = [12, 16, 20, 24, 28];
    const pathPts = [new THREE.Vector3(0, 0.05, 0), ...wpZs.map(z => new THREE.Vector3(0, 0.05, z))];
    const pathMat = pMat(new THREE.LineDashedMaterial({ color: 0xffffff, dashSize: 0.5, gapSize: 0.28 }));
    const pathLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pathPts), pathMat);
    pathLine.computeLineDistances();
    planningGroup.add(pathLine);

    // RViz-style pose arrows at each waypoint
    function makeRVizPose(lz) {
        const g = new THREE.Group(); g.position.set(0, 0.05, lz);
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.32, 32),
            pMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff, side: THREE.DoubleSide, depthWrite: false })));
        ring.rotation.x = -Math.PI/2; ring.renderOrder = 3; g.add(ring);
        const arrMat = pMat(new THREE.MeshBasicMaterial({ color: 0xff3333 }));
        const arr  = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.5), arrMat);
        arr.rotation.x = Math.PI/2; arr.position.set(0, 0, 0.25); g.add(arr);
        const head = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.25), arrMat);
        head.rotation.x = Math.PI/2; head.position.set(0, 0, 0.6); g.add(head);
        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.8),
            pMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff })));
        stem.position.set(0, 0.4, 0); g.add(stem);
        const dot = new THREE.Mesh(new THREE.SphereGeometry(0.08, 16, 16),
            pMat(new THREE.MeshBasicMaterial({ color: 0x00e5ff })));
        dot.position.set(0, 0.8, 0); g.add(dot);
        return g;
    }
    wpZs.forEach(wz => planningGroup.add(makeRVizPose(wz)));

    // Named constraint zones with CSS2D labels
    function makeConstraintZone(x, z, w, d, colorHex, labelStr, valStr) {
        const g = new THREE.Group(); g.position.set(x, 0, z);
        const vol = new THREE.Mesh(new THREE.BoxGeometry(w, 2.5, d),
            pVolMat(new THREE.MeshBasicMaterial({ color: colorHex, side: THREE.DoubleSide, depthWrite: false })));
        vol.position.y = 1.25; g.add(vol);
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, 2.5, d));
        const edgeLines = new THREE.LineSegments(edges, pMat(new THREE.LineBasicMaterial({ color: colorHex })));
        edgeLines.position.y = 1.25; g.add(edgeLines);
        const div = document.createElement('div');
        div.className = 'plan-label';
        div.style.color = '#' + colorHex.toString(16).padStart(6, '0');
        div.innerHTML = `[CONSTRAINT] ${labelStr} <span class="val">${valStr}</span>`;
        const obj = new CSS2DObject(div); obj.position.set(0, 2.8, 0); g.add(obj);
        planningLabels.push(div);
        planningLabelObjs.push(obj);
        return g;
    }
    planningGroup.add(makeConstraintZone(-2.5, 13, 3, 3, 0xfacc15, 'MAX_VEL',  '1.5 m/s'));
    planningGroup.add(makeConstraintZone( 2.5, 19, 3, 4, 0xa855f7, 'KEEP_OUT', 'OBSTACLE'));
    planningGroup.add(makeConstraintZone(   0, 26, 8, 1.5, 0xef4444, 'BEHAVIOR', 'MANDATORY_STOP'));

    // Obstacle props inside the KEEP_OUT zone
    const pCrateMat  = pMat(new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 }));
    const pBarrelMat = pMat(new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.4, roughness: 0.6 }));
    const obstacleProps = new THREE.Group(); obstacleProps.position.set(2.5, 0, 19);
    const obsCrate1 = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.0, 1.0), pCrateMat);
    obsCrate1.position.set(-0.2, 0.5, 0.2); obsCrate1.rotation.y = 0.25; obstacleProps.add(obsCrate1);
    const obsCrate2 = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.8, 0.8), pCrateMat);
    obsCrate2.position.set(0.4, 0.4, -0.4); obsCrate2.rotation.y = -0.15; obstacleProps.add(obsCrate2);
    const obsBarrel = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 16), pBarrelMat);
    obsBarrel.position.set(-0.3, 0.3, -0.6); obsBarrel.rotation.z = Math.PI/2; obsBarrel.rotation.y = 0.5; obstacleProps.add(obsBarrel);
    planningGroup.add(obstacleProps);

    // Stop-line markings at the mandatory-stop zone
    const stopLineMat = pMat(new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, depthWrite: false }));
    [25.0, 25.3].forEach(lz => {
        const bar = new THREE.Mesh(new THREE.PlaneGeometry(18, 0.24), stopLineMat);
        bar.rotation.x = -Math.PI/2; bar.position.set(0, 0.04, lz); bar.renderOrder = 5; planningGroup.add(bar);
    });

    // Footprint outline that tracks the vehicle's live position
    const fp = new THREE.Group();
    const fpLine = new THREE.LineSegments(
        new THREE.EdgesGeometry(new THREE.BoxGeometry(1.15, 0.02, 1.75)),
        pMat(new THREE.LineBasicMaterial({ color: 0x00e5ff }))
    );
    fp.add(fpLine); planningGroup.add(fp);

    outdoorGroup.add(planningGroup);
    planningGroup.visible = false;

    return {
        outdoorGroup,
        satGroup,
        sigPositions,
        sigGeo,
        signalLine,
        planningGroup,
        planningMats,
        planningVolMats,
        planningLabels,
        planningLabelObjs,
        fp,
    };
}
