/**
 * overlays.js
 * Algorithm visualisations layered onto the story scenes:
 *  - SLAM: a pose graph that grows behind the robot (keyframe nodes, odometry
 *    edges), loop-closure constraints arcing back to earlier keyframes, and a
 *    LiDAR scan pulse.
 *  - Safety: protective and warning fields around the robot, as configured on
 *    a safety-rated scanner.
 * Both fade with a 0→1 weight from the director.
 */

import * as THREE from 'three';

const MAX_NODES = 80;
const SPACING = 1.6;

export function createStoryOverlays(scene, amrGroup) {
    // ── pose graph ────────────────────────────────────────────────────────────
    const graph = new THREE.Group();
    scene.add(graph);

    const nodeMat = new THREE.MeshBasicMaterial({ color: 0x67e8f9, transparent: true, toneMapped: false });
    const nodes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 12, 8), nodeMat, MAX_NODES);
    nodes.count = 0;
    graph.add(nodes);

    const edgePos = new Float32Array(MAX_NODES * 6);
    const edgeGeo = new THREE.BufferGeometry();
    edgeGeo.setAttribute('position', new THREE.BufferAttribute(edgePos, 3));
    const edgeMat = new THREE.LineBasicMaterial({ color: 0x22d3ee, transparent: true, toneMapped: false });
    const edges = new THREE.LineSegments(edgeGeo, edgeMat);
    graph.add(edges);

    const loopMat = new THREE.LineDashedMaterial({ color: 0xf472b6, dashSize: 0.25, gapSize: 0.18, transparent: true, toneMapped: false });
    const loops = [];
    for (let i = 0; i < 4; i++) {
        const l = new THREE.Line(new THREE.BufferGeometry(), loopMat);
        l.visible = false;
        graph.add(l);
        loops.push(l);
    }

    const pulse = new THREE.Mesh(
        new THREE.RingGeometry(0.96, 1.0, 96),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee, transparent: true, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    pulse.rotation.x = -Math.PI / 2;
    graph.add(pulse);

    const m4 = new THREE.Matrix4();
    let lastCount = -1;
    // a gentle lateral wobble so the trajectory reads as an estimate, not a ruler
    const nodeX = (i) => Math.sin(i * 0.7) * 0.18 + Math.sin(i * 0.23) * 0.3;

    function layoutGraph(z) {
        const count = Math.min(MAX_NODES, Math.max(0, Math.floor(z / SPACING)));
        if (count === lastCount) return;
        lastCount = count;
        const first = Math.max(0, Math.floor(z / SPACING) - MAX_NODES);
        for (let i = 0; i < count; i++) {
            const k = first + i;
            m4.makeTranslation(nodeX(k), 0.16, k * SPACING);
            nodes.setMatrixAt(i, m4);
            if (i > 0) {
                const p = (i - 1) * 6;
                edgePos[p] = nodeX(k - 1); edgePos[p + 1] = 0.16; edgePos[p + 2] = (k - 1) * SPACING;
                edgePos[p + 3] = nodeX(k); edgePos[p + 4] = 0.16; edgePos[p + 5] = k * SPACING;
            }
        }
        nodes.count = count;
        nodes.instanceMatrix.needsUpdate = true;
        edgeGeo.setDrawRange(0, Math.max(0, count - 1) * 2);
        edgeGeo.attributes.position.needsUpdate = true;

        // loop closures from recent keyframes back to older ones
        loops.forEach((l, j) => {
            const a = count - 1 - j * 3;
            const b = a - (9 + j * 5);
            if (b < 0) { l.visible = false; return; }
            const ka = first + a, kb = first + b;
            const pa = new THREE.Vector3(nodeX(ka), 0.16, ka * SPACING);
            const pb = new THREE.Vector3(nodeX(kb), 0.16, kb * SPACING);
            const mid = pa.clone().lerp(pb, 0.5).add(new THREE.Vector3((j % 2 ? 1 : -1) * 1.6, 1.4 + j * 0.4, 0));
            const pts = new THREE.QuadraticBezierCurve3(pa, mid, pb).getPoints(24);
            l.geometry.dispose();
            l.geometry = new THREE.BufferGeometry().setFromPoints(pts);
            l.computeLineDistances();
            l.visible = true;
        });
    }

    // ── safety fields ─────────────────────────────────────────────────────────
    const safety = new THREE.Group();
    const protect = new THREE.Mesh(new THREE.CircleGeometry(1.9, 64), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, depthWrite: false, toneMapped: false }));
    const protectEdge = new THREE.Mesh(new THREE.RingGeometry(1.86, 1.92, 64), new THREE.MeshBasicMaterial({ color: 0xef4444, transparent: true, toneMapped: false }));
    const warn = new THREE.Mesh(new THREE.RingGeometry(1.92, 3.4, 64, 1), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, depthWrite: false, toneMapped: false }));
    const warnEdge = new THREE.Mesh(new THREE.RingGeometry(3.36, 3.42, 64), new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, toneMapped: false }));
    [protect, protectEdge, warn, warnEdge].forEach((m, i) => {
        m.rotation.x = -Math.PI / 2;
        m.position.y = 0.04 + i * 0.002;
        m.position.z = 0.5; // fields extend ahead of the robot
        safety.add(m);
    });
    scene.add(safety);

    function update(t, { graph: g = 0, safety: s = 0, z = 0, x = 0 }) {
        graph.visible = g > 0.01;
        if (graph.visible) {
            layoutGraph(z);
            nodeMat.opacity = 0.95 * g;
            edgeMat.opacity = 0.7 * g;
            loopMat.opacity = 0.75 * g;
            const ph = (t % 1.4) / 1.4;
            pulse.scale.setScalar(0.4 + ph * 11);
            pulse.position.set(x, 0.05, z);
            pulse.material.opacity = (1 - ph) * 0.55 * g;
        }
        safety.visible = s > 0.01;
        if (safety.visible) {
            safety.position.set(x, 0, z);
            const breathe = 0.85 + Math.sin(t * 3) * 0.15;
            protect.material.opacity = 0.16 * s * breathe;
            protectEdge.material.opacity = 0.9 * s;
            warn.material.opacity = 0.09 * s;
            warnEdge.material.opacity = 0.75 * s;
        }
    }

    return { update };
}
