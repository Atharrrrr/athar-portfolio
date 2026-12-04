/**
 * director.js
 * Drives the 3D stage from the journey on the home page.
 *
 * Each journey step names a scene (see SCENES). A scene belongs to a
 * "family" — one physical environment — plus a set of parameters
 * (LiDAR blend, semantic blend, satellite, planning overlay, camera).
 * Within a family the director glides every parameter towards the new
 * scene's values, so warehouse → LiDAR → perception is one continuous
 * shot. Changing family (e.g. warehouse → outdoor) dips the stage to its
 * background colour, swaps the environment and fades back in.
 */

import * as THREE from 'three';
import { OUTDOOR_ENTRY_Z, BG_LIGHT, BG_DARK, BG_OUTDOOR } from './scene-data.js';
import { createStoryOverlays } from './overlays.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

// amr: [start, end] position along the drive, advanced by scroll within the step.
// cam: r = orbit radius, polar = polar angle (×π), tY = target height, tZ = target offset along the drive.
export const SCENES = {
    warehouse:        { family: 'factory',  amr: [0, 12],  lidar: 0, sem: 0, cam: { r: 15, polar: 0.25, tY: 0.6, tZ: 0 }, spin: 1.2 },
    hardware:         { family: 'hardware', cam: { r: 11.5, polar: 0.45, tY: 1.1, tZ: 0 }, spin: 1.4 },
    'hardware-close': { family: 'hardware', cam: { r: 6.8, polar: 0.36, tY: 0.7, tZ: 0 }, spin: 1.0 },
    lidar:            { family: 'factory',  amr: [16, 32], lidar: 1, sem: 0, graph: 1, cam: { r: 24, polar: 0.38, tY: 0.8, tZ: 0 }, spin: 1.6 },
    perception:       { family: 'factory',  amr: [38, 48], lidar: 1, sem: 1, safety: 1, cam: { r: 19, polar: 0.42, tY: 1.2, tZ: 2 }, spin: 1.4 },
    gnss:             { family: 'outdoor',  amr: [0, 6],   sat: 1, plan: 0, cam: { r: 22, polar: 0.44, tY: 1.2, tZ: 0 }, spin: 1.6 },
    planning:         { family: 'outdoor',  amr: [7, 14],  sat: 0, plan: 1, cam: { r: 22, polar: 0.40, tY: 1.2, tZ: 4 }, spin: 1.4 },
    simulation:       { family: 'console',  cam: { r: 15, polar: 0.46, tY: 1.0, tZ: 0 }, spin: 1.2 },
};

const BG = {
    hardware: new THREE.Color(0xf4f6f8),
    console: new THREE.Color(0xf8fafc),
};

export function startDirector(deps) {
    const {
        scene, camera, controls, renderer, labelRenderer,
        amrGroup, eyesGroup, animatedWheels, spinningSensors, animatedAntennas,
        factoryGroup, factoryMats, movingWorkers, pointCloud, ptMat,
        detBoxMeshes, detBoxMats, detLabelDivs, detLabelObjs,
        outdoorGroup, satGroup, sigPositions, sigGeo, signalLine,
        planningGroup, planningMats, planningVolMats, planningLabels, planningLabelObjs, fp,
        hardwareGroup, diskGroup, hwLidarSpin, hwSpinWheels, hwBlinkingLeds,
        operator, sim, journey, veil, hudPos, extras, aimLight,
    } = deps;
    const ENV = { factory: ['warehouse', 0.55], outdoor: ['city', 0.7], hardware: ['studio', 0.9], console: ['studio', 0.6] };
    let frameNo = 0;
    let announced = false;

    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Current (smoothed) state
    let family = null;
    const overlays = createStoryOverlays(scene, amrGroup);
    const cur = { amr: 0, lidar: 0, sem: 0, sat: 0, plan: 0, graph: 0, safety: 0, r: 21, polar: 0.43, tY: 0.8, tZ: 0, spin: 1.6 };
    let veilAlpha = 1;          // starts covered, fades in on first frame
    let dipping = false;
    let pendingKey = null;
    let lastT = performance.now() / 1000;

    function targetFor(key, f) {
        const s = SCENES[key];
        return {
            amr: s.amr ? lerp(s.amr[0], s.amr[1], f) : cur.amr,
            lidar: s.lidar ?? 0, sem: s.sem ?? 0, sat: s.sat ?? 0, plan: s.plan ?? 0, graph: s.graph ?? 0, safety: s.safety ?? 0,
            r: s.cam.r, polar: s.cam.polar, tY: s.cam.tY, tZ: s.cam.tZ, spin: s.spin,
        };
    }

    function showFamily(fam) {
        factoryGroup.visible = fam === 'factory';
        pointCloud.visible = fam === 'factory';
        outdoorGroup.visible = fam === 'outdoor';
        hardwareGroup.visible = fam === 'hardware';
        operator.operatorGroup.visible = fam === 'console';
        amrGroup.visible = fam === 'factory' || fam === 'outdoor';
        if (fam !== 'factory') {
            detBoxMeshes.forEach((m) => { m.visible = false; });
            detLabelObjs.forEach((o) => { o.visible = false; });
        }
        if (fam !== 'outdoor') planningLabelObjs.forEach((o) => { o.visible = false; });
        if (fam === 'outdoor') outdoorGroup.position.set(0, 0, OUTDOOR_ENTRY_Z);
    }

    function animateRobot(t, speed) {
        animatedWheels.forEach((w) => { w.rotation.x += speed; });
        spinningSensors.forEach((s) => { s.rotation.y += 0.15; });
        animatedAntennas.forEach((a) => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t * 2 + a.phaseX) * 0.08 + Math.sin(t * 15 + a.phaseX) * 0.03;
            a.pivot.rotation.z = Math.cos(t * 1.5 + a.phaseZ) * 0.06 + Math.cos(t * 18 + a.phaseZ) * 0.02;
        });
        const bp = t % 3.5;
        let sy = 1.0;
        if (bp < 0.1) sy = 0.05;
        else if (bp > 0.4 && bp < 0.5 && t % 7.0 > 3.5) sy = 0.05;
        eyesGroup.scale.y += (sy - eyesGroup.scale.y) * 0.4;
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;
    }

    function frameFactory(t) {
        const { lidar, sem } = cur;
        amrGroup.position.z = cur.amr;

        const workersVisible = lidar < 0.3;
        movingWorkers.forEach((w) => {
            w.mesh.visible = workersVisible;
            if (!workersVisible) return;
            w.z += w.speed * 0.02;
            if (w.z > 60) w.z = -60;
            if (w.z < -60) w.z = 60;
            w.mesh.position.z = w.z;
            const c = w.z * 3 + w.phase;
            w.la.rotation.x = Math.sin(c) * 0.6;
            w.ra.rotation.x = Math.sin(c + Math.PI) * 0.6;
            w.ll.rotation.x = Math.sin(c + Math.PI) * 0.6;
            w.rl.rotation.x = Math.sin(c) * 0.6;
            w.mesh.position.y = Math.abs(Math.sin(c * 2)) * 0.05;
        });

        factoryMats.forEach((m) => { m.opacity = Math.min(1 - lidar + sem * 0.15, 1); });
        ptMat.uniforms.uOpacity.value = lidar;
        ptMat.uniforms.uSemBlend.value = sem;

        const detVisible = sem > 0.01;
        detBoxMeshes.forEach((m) => { m.visible = detVisible; });
        detLabelObjs.forEach((o) => { o.visible = detVisible; });
        if (detVisible) {
            detBoxMats.forEach((m) => { m.opacity = sem; });
            detLabelDivs.forEach((d) => { d.style.opacity = sem.toFixed(3); });
        }

        scene.background.lerpColors(BG_LIGHT, BG_DARK, lidar);
        scene.fog.color.copy(scene.background);
        scene.fog.density = 0.015 + lidar * 0.02;
        controls.target.set(0, cur.tY, cur.amr + cur.tZ);
    }

    function frameOutdoor(t) {
        amrGroup.position.z = OUTDOOR_ENTRY_Z + cur.amr;
        scene.background.copy(BG_OUTDOOR);
        scene.fog.color.copy(scene.background);
        scene.fog.density = 0.004;

        const sat = cur.sat;
        satGroup.visible = sat > 0.01;
        signalLine.visible = satGroup.visible;
        if (satGroup.visible) {
            const vLocalZ = cur.amr;
            satGroup.position.set(12 * Math.sin(t * 0.3), 10 + 1.5 * Math.cos(t * 0.4), vLocalZ + 30);
            satGroup.rotation.y += 0.005;
            satGroup.rotation.z = Math.sin(t * 0.5) * 0.1;
            satGroup.scale.setScalar(4.5 * Math.max(sat, 0.001));
            sigPositions[0] = 0; sigPositions[1] = 1.4; sigPositions[2] = vLocalZ;
            sigPositions[3] = satGroup.position.x; sigPositions[4] = satGroup.position.y; sigPositions[5] = satGroup.position.z;
            sigGeo.attributes.position.needsUpdate = true;
            signalLine.computeLineDistances();
            signalLine.material.opacity = sat * 0.8;
        }

        const plan = cur.plan;
        planningGroup.visible = plan > 0.01;
        if (planningGroup.visible) {
            planningMats.forEach((m) => { m.opacity = plan; });
            planningVolMats.forEach((m) => { m.opacity = plan * 0.15; });
            planningLabels.forEach((l) => { l.style.opacity = (plan * 0.9).toFixed(3); });
            planningLabelObjs.forEach((o) => { o.visible = true; });
            fp.position.set(0, 0.04, cur.amr);
        } else {
            planningLabelObjs.forEach((o) => { o.visible = false; });
        }
        controls.target.set(0, cur.tY, amrGroup.position.z + cur.tZ);
    }

    function frameHardware(t) {
        scene.background.copy(BG.hardware);
        scene.fog.color.copy(scene.background);
        scene.fog.density = 0.012;
        diskGroup.rotation.y += 0.004;
        hwLidarSpin.rotation.y += 0.15;
        hwSpinWheels.forEach((w) => { w.rotation.x -= 0.025; });
        hwBlinkingLeds.forEach((l) => {
            const k = (Math.sin(t * 10 * l.speed + l.offset) + 1) / 2;
            l.mesh.material.emissiveIntensity = k > 0.8 ? 2 : 0;
        });
        controls.target.set(0, cur.tY, cur.tZ);
    }

    function frameConsole(t) {
        scene.background.copy(BG.console);
        scene.fog.color.copy(scene.background);
        scene.fog.density = 0.018;
        operator.tick(t);
        controls.target.set(0, cur.tY, -10 + cur.tZ);
    }

    const FRAMES = { factory: frameFactory, outdoor: frameOutdoor, hardware: frameHardware, console: frameConsole };

    function tick() {
        requestAnimationFrame(tick);
        const t = performance.now() / 1000;
        const dt = Math.min(t - lastT, 0.1);
        lastT = t;

        if (sim.isSimulationMode) {
            // The sim sets up its own scene; re-establish ours when it ends.
            family = null;
            veil.style.opacity = '0';
            sim.tickSim(t);
            return;
        }

        const { scene: key, f, visible } = journey.update();
        if (!visible && family !== null) return;

        const target = targetFor(key, f);
        const fam = SCENES[key].family;

        // ── family changes: dip to the veil, swap, fade back ──────────────────
        if (family === null) {
            family = fam; showFamily(fam); Object.assign(cur, target);
        } else if (fam !== family && !dipping) {
            dipping = true; pendingKey = key;
        }
        if (dipping) {
            veilAlpha = Math.min(1, veilAlpha + dt / (reduceMotion ? 0.01 : 0.28));
            if (veilAlpha >= 1) {
                const k = pendingKey !== key ? key : pendingKey;
                family = SCENES[k].family;
                showFamily(family);
                Object.assign(cur, targetFor(k, f));
                dipping = false;
            }
        } else {
            veilAlpha = Math.max(0, veilAlpha - dt / (reduceMotion ? 0.01 : 0.45));
        }
        veil.style.opacity = veilAlpha.toFixed(3);

        // ── glide parameters ──────────────────────────────────────────────────
        if (!dipping) {
            const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 3.2);
            for (const p in target) cur[p] = lerp(cur[p], target[p], k);
        }

        animateRobot(t, family === 'factory' || family === 'outdoor' ? 0.05 : 0);
        FRAMES[family](t);
        overlays.update(t, family === 'factory' ? { graph: cur.graph, safety: cur.safety, z: amrGroup.position.z } : {});
        if (family === 'factory') extras?.factory?.update(dt);
        if (family === 'outdoor') extras?.outdoor?.update(dt);
        const [envName, envI] = ENV[family];
        scene.environment = extras?.env?.[envName] ?? null;
        scene.environmentIntensity = envI;
        aimLight?.(controls.target.x, 0, controls.target.z);

        controls.autoRotateSpeed = reduceMotion ? 0 : cur.spin;
        controls.minDistance = controls.maxDistance = cur.r;
        controls.minPolarAngle = controls.maxPolarAngle = Math.PI * cur.polar;
        controls.update();

        // Subtle breathing zoom; restored after render so OrbitControls stays clean
        const saved = camera.position.clone();
        const zoom = reduceMotion ? 1 : 1 + Math.sin(t * 0.4) * 0.05;
        const offset = camera.position.clone().sub(controls.target).multiplyScalar(zoom);
        camera.position.copy(controls.target).add(offset);
        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
        camera.position.copy(saved);

        if (!announced) { announced = true; dispatchEvent(new Event('stage:ready')); }

        // Live readout in the stage corner, a few times a second
        if (hudPos && ++frameNo % 8 === 0) {
            if (family === 'factory' || family === 'outdoor') {
                const p = amrGroup.position;
                hudPos.textContent = `x ${p.x.toFixed(2)}  z ${p.z.toFixed(2)}`;
            } else if (family === 'hardware') {
                const deg = ((THREE.MathUtils.radToDeg(diskGroup.rotation.y) % 360) + 360) % 360;
                hudPos.textContent = `θ ${deg.toFixed(1)}°`;
            } else {
                hudPos.textContent = `t ${(t % 1000).toFixed(1)} s`;
            }
        }
    }

    tick();
}
