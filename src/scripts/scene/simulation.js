/**
 * simulation.js
 * The drivable robot: vehicle physics, input, collisions and camera for the
 * full-screen "Run a shift" mode. Game rules (missions, planners, autopilot,
 * safety field) live in mission.js; this module asks it for a command each
 * frame and reports back how far the robot moved.
 *
 * Exports: initSimulation(deps) → { isSimulationMode, enterSim, exitSim, tickSim }
 */

import * as THREE from 'three';
import { createMission } from './mission.js';

const MAX_SPEED = 8.5;      // world units / s (display scales to m/s)
const MAX_TURN = 2.4;       // rad / s
const ACCEL = 7, BRAKE = 14;

export function initSimulation({
    scene, camera, controls, renderer, labelRenderer,
    amrGroup, eyesGroup, animatedWheels, spinningSensors, animatedAntennas,
    factoryGroup, factoryMats, outdoorGroup, hardwareGroup, infinityGroup,
    pointCloud, detBoxMeshes, detLabelObjs, planningLabelObjs,
    collisionBoxes, movingWorkers, bgColors, extras, aimLight,
}) {
    let isSimulationMode = false;
    let lastTime = performance.now() / 1000;
    let speed = 0;
    let savedScrollY = 0;
    const keys = { w: false, a: false, s: false, d: false };
    const mission = createMission({ scene, amrGroup, collisionBoxes, movingWorkers });

    // ── input ─────────────────────────────────────────────────────────────────
    function bindBtn(id, key) {
        const btn = document.getElementById(id);
        if (!btn) return;
        const press = (e) => { e.preventDefault(); keys[key] = true; };
        const release = (e) => { e.preventDefault(); keys[key] = false; };
        btn.addEventListener('pointerdown', press);
        btn.addEventListener('pointerup', release);
        btn.addEventListener('pointerleave', release);
        btn.addEventListener('pointercancel', release);
    }
    bindBtn('btn-w', 'w'); bindBtn('btn-a', 'a'); bindBtn('btn-s', 's'); bindBtn('btn-d', 'd');

    const KEYMAP = { w: 'w', W: 'w', ArrowUp: 'w', s: 's', S: 's', ArrowDown: 's', a: 'a', A: 'a', ArrowLeft: 'a', d: 'd', D: 'd', ArrowRight: 'd' };
    window.addEventListener('keydown', (e) => {
        if (!isSimulationMode) return;
        if (e.key === 'Escape') { exitSim(); return; }
        if (e.key === 'c' || e.key === 'C') { toggleCamera(); return; }
        const k = KEYMAP[e.key];
        if (k) { e.preventDefault(); keys[k] = true; }
    });
    window.addEventListener('keyup', (e) => { const k = KEYMAP[e.key]; if (k) keys[k] = false; });

    const camBtn = document.querySelector('[data-g-cam]');
    function toggleCamera() {
        mission.camera = mission.camera === 'overview' ? 'chase' : 'overview';
        if (camBtn) camBtn.textContent = mission.camera === 'overview' ? 'Overview' : 'Chase';
    }
    camBtn?.addEventListener('click', toggleCamera);

    // ── enter / exit ──────────────────────────────────────────────────────────
    function enterSim() {
        isSimulationMode = true;
        savedScrollY = window.scrollY;
        document.body.classList.add('sim-active');

        factoryGroup.visible = true;
        outdoorGroup.visible = false;
        hardwareGroup.visible = false;
        infinityGroup.visible = false;
        amrGroup.visible = true;
        pointCloud.visible = false;
        factoryMats.forEach((m) => { m.opacity = 1.0; });
        detBoxMeshes.forEach((m) => { m.visible = false; });
        detLabelObjs.forEach((o) => { o.visible = false; });
        planningLabelObjs.forEach((o) => { o.visible = false; });
        movingWorkers.forEach((w) => { w.mesh.visible = true; });

        scene.background.copy(bgColors.bgLight);
        scene.fog.color.copy(bgColors.bgLight);
        scene.fog.density = 0.008;
        scene.environment = extras?.env?.warehouse ?? null;
        scene.environmentIntensity = 0.55;

        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        speed = 0;
        controls.autoRotate = false;
        controls.enableRotate = false;

        mission.open();
        lastTime = performance.now() / 1000;
        document.querySelector('[data-g-start]')?.focus();
    }

    function exitSim() {
        if (!isSimulationMode) return;
        isSimulationMode = false;
        mission.close();
        document.body.classList.remove('sim-active');
        window.scrollTo({ top: savedScrollY, behavior: 'instant' });
        keys.w = keys.a = keys.s = keys.d = false;
        controls.autoRotate = true;
        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        speed = 0;
    }

    document.querySelectorAll('[data-sim-start]').forEach((btn) => btn.addEventListener('click', enterSim));
    document.querySelectorAll('[data-sim-exit], #exit-sim-btn').forEach((btn) => btn.addEventListener('click', exitSim));

    // ── per frame ─────────────────────────────────────────────────────────────
    const offsets = [new THREE.Vector3(0, 0, 0.9), new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, 0, -0.9)];
    const _p = new THREE.Vector3();
    const _wp = new THREE.Vector3();
    const speedEl = document.getElementById('sim-speed');
    let frame = 0;

    function collides() {
        amrGroup.updateMatrixWorld(true);
        const radius = 0.65;
        for (const off of offsets) {
            _p.copy(off).applyMatrix4(amrGroup.matrixWorld);
            for (const box of collisionBoxes) {
                if (box.min.y > 2.0) continue;
                const cx = Math.max(box.min.x, Math.min(_p.x, box.max.x));
                const cz = Math.max(box.min.z, Math.min(_p.z, box.max.z));
                if ((_p.x - cx) ** 2 + (_p.z - cz) ** 2 < radius * radius) return true;
            }
        }
        for (const w of movingWorkers) {
            w.mesh.getWorldPosition(_wp);
            const dx = amrGroup.position.x - _wp.x, dz = amrGroup.position.z - _wp.z;
            if (dx * dx + dz * dz < 1.4) return true;
        }
        return false;
    }

    function animateWorkers(dt) {
        movingWorkers.forEach((w) => {
            w.z += w.speed * dt;
            if (w.z > 60) w.z = -60;
            if (w.z < -60) w.z = 60;
            w.mesh.position.z = w.z;
        });
        extras?.factory?.update(dt);
    }

    function tickSim(t) {
        const dt = Math.min(t - lastTime, 0.1);
        lastTime = t;

        const manual = { throttle: (keys.w ? 1 : 0) - (keys.s ? 1 : 0), turn: (keys.a ? 1 : 0) - (keys.d ? 1 : 0) };
        const cmd = mission.command(manual, dt);

        // speed tracks the commanded throttle, capped by the safety field
        const target = cmd.active ? cmd.throttle * MAX_SPEED * (cmd.throttle > 0 ? cmd.limit : 0.5) : 0;
        const rate = Math.abs(target) > Math.abs(speed) && Math.sign(target) === Math.sign(speed || target) ? ACCEL : BRAKE;
        speed += THREE.MathUtils.clamp(target - speed, -rate * dt, rate * dt);

        const oldPos = amrGroup.position.clone();
        const oldRot = amrGroup.rotation.y;
        if (cmd.active) amrGroup.rotation.y += cmd.turn * MAX_TURN * dt * (0.45 + 0.55 * Math.min(1, Math.abs(speed) / 3 + 0.4));
        amrGroup.translateZ(speed * dt);
        if (collides()) {
            amrGroup.position.copy(oldPos);
            amrGroup.rotation.y = oldRot;
            speed = 0;
        }
        amrGroup.position.x = THREE.MathUtils.clamp(amrGroup.position.x, -31, 31);
        amrGroup.position.z = THREE.MathUtils.clamp(amrGroup.position.z, -89, 109);
        mission.afterMove(amrGroup.position.distanceTo(oldPos), t);

        animateWorkers(dt);
        const wheelRot = (speed * dt) / 0.4;
        animatedWheels.forEach((w) => { w.rotation.x += wheelRot; });
        spinningSensors.forEach((s) => { s.rotation.y += 0.15; });
        animatedAntennas.forEach((a) => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t * 2 + a.phaseX) * 0.08 + Math.sin(t * 15 + a.phaseX) * 0.03;
            a.pivot.rotation.z = Math.cos(t * 1.5 + a.phaseZ) * 0.06 + Math.cos(t * 18 + a.phaseZ) * 0.02;
        });
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;
        if (speedEl && ++frame % 6 === 0) speedEl.textContent = (Math.abs(speed) * 0.2).toFixed(2);

        // camera
        const p = amrGroup.position;
        let camPos, look;
        if (mission.camera === 'overview') {
            camPos = new THREE.Vector3(p.x, 24, p.z - 15);
            look = new THREE.Vector3(p.x, 0, p.z + 3);
        } else {
            camPos = new THREE.Vector3(0, 3.6, -8).applyQuaternion(amrGroup.quaternion).add(p);
            look = new THREE.Vector3(0, 1.2, 4).applyQuaternion(amrGroup.quaternion).add(p);
        }
        camera.position.lerp(camPos, 1 - Math.exp(-dt * 4));
        controls.target.lerp(look, 1 - Math.exp(-dt * 6));
        controls.minDistance = 0; controls.maxDistance = Infinity;
        controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI;
        camera.lookAt(controls.target);
        aimLight?.(p.x, 0, p.z);

        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
    }

    return {
        get isSimulationMode() { return isSimulationMode; },
        enterSim, exitSim, tickSim,
    };
}
