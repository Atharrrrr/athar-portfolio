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

export function createStoryOverlays(scene, amrGroup, route) {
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
    // Keyframes sit on the route behind the robot, with a little lateral
    // wobble so the trajectory reads as an estimate rather than a ruler.
    const node = (k) => {
        const p = route.at(k * SPACING);
        const w = Math.sin(k * 0.7) * 0.14 + Math.sin(k * 0.23) * 0.22;
        return new THREE.Vector3(p.x + Math.cos(p.heading) * w, 0.16, p.z - Math.sin(p.heading) * w);
    };

    function layoutGraph(s) {
        const last = Math.floor(s / SPACING);
        if (last === lastCount) return;
        lastCount = last;
        const first = Math.max(0, last - MAX_NODES + 1);
        const count = Math.max(0, last - first + 1);
        const pts = [];
        for (let i = 0; i < count; i++) {
            const v = node(first + i);
            pts.push(v);
            m4.makeTranslation(v.x, v.y, v.z);
            nodes.setMatrixAt(i, m4);
            if (i > 0) edgePos.set([pts[i - 1].x, 0.16, pts[i - 1].z, v.x, 0.16, v.z], (i - 1) * 6);
        }
        nodes.count = count;
        nodes.instanceMatrix.needsUpdate = true;
        edgeGeo.setDrawRange(0, Math.max(0, count - 1) * 2);
        edgeGeo.attributes.position.needsUpdate = true;

        // a few short loop closures between recent and slightly older keyframes
        loops.forEach((l, j) => {
            const a = count - 1 - j * 4, b = a - (7 + j * 3);
            if (b < 0) { l.visible = false; return; }
            const pa = pts[a], pb = pts[b];
            const mid = pa.clone().lerp(pb, 0.5).add(new THREE.Vector3(0, 1.0 + j * 0.3, 0));
            l.geometry.dispose();
            l.geometry = new THREE.BufferGeometry().setFromPoints(new THREE.QuadraticBezierCurve3(pa, mid, pb).getPoints(24));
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

    function update(t, { graph: g = 0, safety: s = 0, z = 0, x = 0, dist = 0, heading = 0 }) {
        graph.visible = g > 0.01;
        if (graph.visible) {
            // Only the soft scan pulse is drawn in the story; the trajectory
            // trail read as clutter, and the VSLAM inset now carries this chapter.
            nodes.visible = false; edges.visible = false;
            loops.forEach((l) => { l.visible = false; });
            const ph = (t % 1.4) / 1.4;
            pulse.scale.setScalar(0.4 + ph * 11);
            pulse.position.set(x, 0.05, z);
            pulse.material.opacity = (1 - ph) * 0.3 * g;
        }
        safety.visible = s > 0.01;
        if (safety.visible) {
            safety.position.set(x, 0, z);
            safety.rotation.y = heading;
            const breathe = 0.85 + Math.sin(t * 3) * 0.15;
            protect.material.opacity = 0.16 * s * breathe;
            protectEdge.material.opacity = 0.9 * s;
            warn.material.opacity = 0.09 * s;
            warnEdge.material.opacity = 0.75 * s;
        }
    }

    return { update };
}
