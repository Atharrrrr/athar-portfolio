/**
 * simulation.js
 * Handles the free-drive simulation mode that visitors can enter from any
 * [data-sim-start] button. The user steers the AMR through the factory using WASD or
 * on-screen buttons, with real-time collision detection against static obstacles
 * and moving workers.
 *
 * Exports: initSimulation(deps) — wires up all event listeners and returns
 * { isSimulationMode, enterSim, exitSim, tickSim }.
 */

import * as THREE from 'three';

export function initSimulation({
    scene,
    camera,
    controls,
    renderer,
    labelRenderer,
    amrGroup,
    eyesGroup,
    animatedWheels,
    spinningSensors,
    animatedAntennas,
    factoryGroup,
    factoryMats,
    outdoorGroup,
    hardwareGroup,
    infinityGroup,
    pointCloud,
    detBoxMeshes,
    detLabelObjs,
    planningLabelObjs,
    collisionBoxes,
    movingWorkers,
    bgColors,          // { bgLight, bgDark }
}) {
    let isSimulationMode = false;
    let lastTime = performance.now() / 1000;
    let simSpeed = 0;
    const keys = { w: false, a: false, s: false, d: false };

    // ── BUTTON BINDINGS (touch + mouse) ───────────────────────────────────────
    function bindBtn(id, key) {
        const btn = document.getElementById(id);
        const press   = e => { e.preventDefault(); keys[key] = true; };
        const release = e => { e.preventDefault(); keys[key] = false; };
        btn.addEventListener('mousedown',  press);
        btn.addEventListener('touchstart', press,   { passive: false });
        window.addEventListener('mouseup',  release);
        window.addEventListener('touchend', release);
    }
    bindBtn('btn-w', 'w'); bindBtn('btn-a', 'a'); bindBtn('btn-s', 's'); bindBtn('btn-d', 'd');

    const DRIVE_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '];
    window.addEventListener('keydown', e => {
        if (!isSimulationMode) return;
        if (DRIVE_KEYS.includes(e.key)) e.preventDefault();
        if (e.key === 'Escape') { exitSim(); return; }
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp')    keys.w = true;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown')  keys.s = true;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft')  keys.a = true;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') keys.d = true;
    });
    window.addEventListener('keyup', e => {
        if (e.key === 'w' || e.key === 'W' || e.key === 'ArrowUp')    keys.w = false;
        if (e.key === 's' || e.key === 'S' || e.key === 'ArrowDown')  keys.s = false;
        if (e.key === 'a' || e.key === 'A' || e.key === 'ArrowLeft')  keys.a = false;
        if (e.key === 'd' || e.key === 'D' || e.key === 'ArrowRight') keys.d = false;
    });

    // ── ENTER / EXIT ──────────────────────────────────────────────────────────
    let savedScrollY = 0;
    const speedEl = document.getElementById('sim-speed');
    const headingEl = document.getElementById('sim-heading');
    const bumpEl = document.getElementById('sim-bumps');
    let bumps = 0;

    function enterSim() {
        isSimulationMode = true;
        savedScrollY = window.scrollY;
        document.body.classList.add('sim-active');
        bumps = 0;

        factoryGroup.visible  = true;
        outdoorGroup.visible  = false;
        hardwareGroup.visible = false;
        infinityGroup.visible = false;
        amrGroup.visible      = true;
        pointCloud.visible    = false;

        factoryMats.forEach(m => { m.opacity = 1.0; });
        detBoxMeshes.forEach(m => { m.visible = false; });
        detLabelObjs.forEach(o => { o.visible = false; });
        planningLabelObjs.forEach(o => { o.visible = false; });

        scene.background.copy(bgColors.bgLight);
        scene.fog.color.copy(bgColors.bgLight);
        scene.fog.density = 0.015;

        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        simSpeed = 0;

        controls.autoRotate     = false;
        controls.enableRotate   = true;
        controls.maxPolarAngle  = Math.PI / 2 - 0.05;

        lastTime = performance.now() / 1000;
        document.getElementById('exit-sim-btn')?.focus();
    }

    function exitSim() {
        if (!isSimulationMode) return;
        isSimulationMode = false;
        document.body.classList.remove('sim-active');
        window.scrollTo({ top: savedScrollY, behavior: 'instant' });
        keys.w = keys.a = keys.s = keys.d = false;
        controls.autoRotate   = true;
        controls.enableRotate = false;
        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        simSpeed = 0;
    }

    document.querySelectorAll('[data-sim-start]').forEach(btn => {
        btn.addEventListener('click', enterSim);
    });
    document.getElementById('exit-sim-btn').addEventListener('click', exitSim);

    // ── PER-FRAME TICK ────────────────────────────────────────────────────────
    /**
     * tickSim(t)
     * Called each animation frame when isSimulationMode is true.
     * Handles physics, collision, camera follow, and sensor animation.
     * Returns true so the caller can skip its own render path.
     */
    function tickSim(t) {
        const dt = Math.min(t - lastTime, 0.1);
        lastTime = t;

        const oldPos = amrGroup.position.clone();
        const oldRot = amrGroup.rotation.clone();

        // Acceleration and braking
        if (keys.w)      simSpeed += 6.0 * dt;
        else if (keys.s) simSpeed -= 6.0 * dt;
        else {
            if (simSpeed > 0) simSpeed = Math.max(0, simSpeed - 12.0 * dt);
            if (simSpeed < 0) simSpeed = Math.min(0, simSpeed + 12.0 * dt);
        }
        simSpeed = Math.max(-4.0, Math.min(10.0, simSpeed));

        if (keys.a) amrGroup.rotation.y += 2.5 * dt;
        if (keys.d) amrGroup.rotation.y -= 2.5 * dt;

        amrGroup.translateZ(simSpeed * dt);
        amrGroup.updateMatrixWorld(true);

        // Cylinder sweep against static AABB obstacles (cheap, good enough for AMR radius)
        let collision = false;
        const radius  = 0.65;
        const offsets = [
            new THREE.Vector3(0, 0,  0.9),
            new THREE.Vector3(0, 0,  0.0),
            new THREE.Vector3(0, 0, -0.9),
        ];
        outer: for (const offset of offsets) {
            const pos = offset.clone().applyMatrix4(amrGroup.matrixWorld);
            for (const box of collisionBoxes) {
                if (box.min.y > 2.0) continue; // ignore overhead geometry
                const cx = Math.max(box.min.x, Math.min(pos.x, box.max.x));
                const cz = Math.max(box.min.z, Math.min(pos.z, box.max.z));
                if ((pos.x - cx)**2 + (pos.z - cz)**2 < radius * radius) {
                    collision = true;
                    break outer;
                }
            }
        }

        // Worker avoidance — simple distance check
        if (!collision) {
            for (const w of movingWorkers) {
                const wp = new THREE.Vector3();
                w.mesh.getWorldPosition(wp);
                const dx = amrGroup.position.x - wp.x;
                const dz = amrGroup.position.z - wp.z;
                if (dx*dx + dz*dz < 1.4) { collision = true; break; }
            }
        }

        if (collision) {
            amrGroup.position.copy(oldPos);
            amrGroup.rotation.copy(oldRot);
            if (Math.abs(simSpeed) > 1) bumps++;
            simSpeed = 0;
        }

        // HUD telemetry (world units ≈ metres; display scaled to AMR-ish speeds)
        if (speedEl) speedEl.textContent = (Math.abs(simSpeed) * 0.18).toFixed(2);
        if (headingEl) {
            const deg = ((THREE.MathUtils.radToDeg(amrGroup.rotation.y) % 360) + 360) % 360;
            headingEl.textContent = String(Math.round(deg)).padStart(3, '0');
        }
        if (bumpEl) bumpEl.textContent = String(bumps);

        // Hard world bounds — keeps the vehicle inside the factory
        amrGroup.position.x = Math.max(-31, Math.min(31,  amrGroup.position.x));
        amrGroup.position.z = Math.max(-89, Math.min(109, amrGroup.position.z));

        // Wheel spin proportional to speed
        const wheelRot = (simSpeed * dt) / 0.4;
        animatedWheels.forEach(w => { w.rotation.x += wheelRot; });

        // LiDAR and antennas animate at fixed rates
        spinningSensors.forEach(s => { s.rotation.y += 0.15; });
        animatedAntennas.forEach(a => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t*2+a.phaseX)*0.08 + Math.sin(t*15+a.phaseX)*0.03;
            a.pivot.rotation.z = Math.cos(t*1.5+a.phaseZ)*0.06 + Math.cos(t*18+a.phaseZ)*0.02;
        });
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;

        // Third-person camera follows the vehicle with lag
        const cameraOffset = new THREE.Vector3(0, 3.5, -8).applyQuaternion(amrGroup.quaternion);
        camera.position.lerp(amrGroup.position.clone().add(cameraOffset), 4.0 * dt);
        const lookAhead = new THREE.Vector3(0, 1.2, 4).applyQuaternion(amrGroup.quaternion);
        controls.target.lerp(amrGroup.position.clone().add(lookAhead), 6.0 * dt);
        controls.update();

        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
    }

    return {
        get isSimulationMode() { return isSimulationMode; },
        enterSim,
        exitSim,
        tickSim,
    };
}
