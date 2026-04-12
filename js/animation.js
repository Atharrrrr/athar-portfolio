/**
 * animation.js
 * The scroll-driven animation loop.
 *
 * As the user scrolls the page, a normalised scroll progress (0→1) drives:
 * - The AMR's position through the factory and out onto the road
 * - Scene transitions: factory → LiDAR cloud → semantic → outdoor → hardware → infinity
 * - Text overlay fade in/out
 * - Camera radius and polar angle per scene
 * - Worker limb animation, LiDAR spin, antenna sway
 *
 * This module is intentionally flat — one `startLoop` call returns an
 * `animate()` closure. All state it needs is passed in at init time.
 */

import * as THREE from 'three';
import {
    TOTAL_DRIVE_DIST,
    OUTDOOR_ENTRY_Z,
    BG_LIGHT, BG_DARK, BG_OUTDOOR,
} from './scene-data.js';

// ── SCROLL STATE ───────────────────────────────────────────────────────────────
let targetSP = 0;
let smoothSP = 0;

window.addEventListener('scroll', () => {
    const max = document.body.scrollHeight - innerHeight;
    targetSP = Math.min(window.scrollY / Math.max(max, 1), 1);
});

// ── HELPERS ───────────────────────────────────────────────────────────────────
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ramp  = (v, a, b)   => clamp((v - a) / (b - a), 0, 1);

// ── PUBLIC ────────────────────────────────────────────────────────────────────

/**
 * startLoop(deps)
 * Wires everything together and starts the rAF loop.
 * @param {Object} deps — all scene handles from other modules
 */
export function startLoop(deps) {
    const {
        scene, camera, controls, renderer, labelRenderer,
        amrGroup, eyesGroup,
        animatedWheels, spinningSensors, animatedAntennas,
        factoryGroup, factoryMats, movingWorkers,
        pointCloud, ptMat,
        detBoxMeshes, detBoxMats, detLabelDivs, detLabelObjs,
        outdoorGroup, satGroup, sigPositions, sigGeo, signalLine,
        planningGroup, planningMats, planningVolMats, planningLabels, planningLabelObjs, fp,
        hardwareGroup, diskGroup, hwLidarSpin, hwSpinWheels, hwBlinkingLeds,
        infinityGroup,
        sim,            // simulation controller from simulation.js
        // Text overlay elements
        bioEl, s2El, s3El, s4El, s5El, s6El, s7El, s8El, contactEl,
    } = deps;

    let lastTime = performance.now() / 1000;

    function animate() {
        requestAnimationFrame(animate);
        const t = performance.now() / 1000;

        // Delegate to sim controller when active — it handles its own render call
        if (sim.isSimulationMode) {
            sim.tickSim(t);
            return;
        }

        lastTime = t;
        smoothSP += (targetSP - smoothSP) * 0.15;
        const sp = smoothSP;

        // ── VEHICLE POSITION ────────────────────────────────────────────────────
        amrGroup.position.z = TOTAL_DRIVE_DIST * sp;

        const wheelSpeed = Math.min(sp * 8, 0.06);
        animatedWheels.forEach(w => { w.rotation.x += wheelSpeed; });

        // ── WORKER ANIMATION ────────────────────────────────────────────────────
        // Workers are hidden once the LiDAR scan phase begins (sp > 0.20)
        const workersVisible = sp < 0.20;
        movingWorkers.forEach(w => {
            w.mesh.visible = workersVisible;
            if (!workersVisible) return;
            w.z += w.speed * 0.02;
            if (w.z >  60) w.z = -60;
            if (w.z < -60) w.z =  60;
            w.mesh.position.z = w.z;
            const c = w.z * 3 + w.phase;
            w.la.rotation.x =  Math.sin(c) * 0.6;
            w.ra.rotation.x =  Math.sin(c + Math.PI) * 0.6;
            w.ll.rotation.x =  Math.sin(c + Math.PI) * 0.6;
            w.rl.rotation.x =  Math.sin(c) * 0.6;
            w.mesh.position.y = Math.abs(Math.sin(c * 2)) * 0.05;
        });

        // ── SENSOR ANIMATION ─────────────────────────────────────────────────────
        spinningSensors.forEach(s => { s.rotation.y += 0.15; });
        animatedAntennas.forEach(a => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t*2+a.phaseX)*0.08 + Math.sin(t*15+a.phaseX)*0.03;
            a.pivot.rotation.z = Math.cos(t*1.5+a.phaseZ)*0.06 + Math.cos(t*18+a.phaseZ)*0.02;
        });

        // Eye blink — periodic narrow + occasional double-blink
        const bp = t % 3.5;
        let targetSY = 1.0;
        if (bp < 0.1) targetSY = 0.05;
        else if (bp > 0.4 && bp < 0.5 && (t % 7.0 > 3.5)) targetSY = 0.05;
        eyesGroup.scale.y += (targetSY - eyesGroup.scale.y) * 0.4;
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;

        // ── OVERLAY TEXT FADE ───────────────────────────────────────────────────
        bioEl.style.opacity     = (1 - ramp(sp, 0.09, 0.15)).toFixed(3);
        s2El.style.opacity      = (ramp(sp, 0.17, 0.22) * (1 - ramp(sp, 0.32, 0.37))).toFixed(3);
        s3El.style.opacity      = (ramp(sp, 0.38, 0.43) * (1 - ramp(sp, 0.52, 0.57))).toFixed(3);
        s4El.style.opacity      = (ramp(sp, 0.57, 0.62) * (1 - ramp(sp, 0.65, 0.68))).toFixed(3);
        s5El.style.opacity      = (ramp(sp, 0.69, 0.73) * (1 - ramp(sp, 0.76, 0.79))).toFixed(3);
        s6El.style.opacity      = (ramp(sp, 0.79, 0.82) * (1 - ramp(sp, 0.85, 0.87))).toFixed(3);
        s7El.style.opacity      = (ramp(sp, 0.87, 0.89) * (1 - ramp(sp, 0.91, 0.93))).toFixed(3);
        s8El.style.opacity      = (ramp(sp, 0.93, 0.94) * (1 - ramp(sp, 0.95, 0.96))).toFixed(3);
        const contactOpacity    = ramp(sp, 0.96, 0.975);
        contactEl.style.opacity = contactOpacity.toFixed(3);
        if (window.matchMedia('(pointer: coarse)').matches) {
            contactEl.style.pointerEvents = 'none';
            document.getElementById('start-sim-btn').style.pointerEvents = 'auto';
        } else {
            contactEl.style.pointerEvents = contactOpacity > 0.5 ? 'auto' : 'none';
        }

        // ── SCENE TRANSITION PROGRESS VALUES ────────────────────────────────────
        const lidarP    = ramp(sp, 0.20, 0.37);
        const semP      = ramp(sp, 0.55, 0.60);
        const clearP    = ramp(sp, 0.62, 0.68);   // factory → outdoor
        const clearP2   = ramp(sp, 0.85, 0.87);   // outdoor → hardware
        const clearP3   = ramp(sp, 0.94, 0.95);   // hardware → infinity
        const isOutdoor  = clearP  >= 1.0;
        const isHardware = clearP2 >= 1.0;
        const isInfinity = clearP3 >= 1.0;
        const skyP      = ramp(sp, 0.68, 0.75);
        const planningP = ramp(sp, 0.75, 0.82) * (1 - ramp(sp, 0.83, 0.85));

        // ── CAMERA TARGET ────────────────────────────────────────────────────────
        let targetRadius = 22;
        let targetPolar  = Math.PI * 0.44;
        let tY = 0.8;
        let tZ = amrGroup.position.z;

        if (isInfinity) {
            targetRadius = 15; targetPolar = Math.PI * 0.46; tY = 1.0; tZ = -10;
        } else if (isHardware) {
            targetRadius = 12; targetPolar = Math.PI * 0.45; tY = 1.1; tZ =  0;
        } else if (isOutdoor) {
            targetRadius = 22; targetPolar = Math.PI * 0.44; tY = 1.2; tZ = amrGroup.position.z + planningP * 4;
        }
        controls.minDistance = controls.maxDistance = targetRadius;
        controls.minPolarAngle = controls.maxPolarAngle = targetPolar;
        controls.target.set(0, tY, tZ);
        controls.update();

        // ── SCENE VISIBILITY & MATERIAL STATE ───────────────────────────────────
        if (isInfinity) {
            factoryGroup.visible  = false;
            pointCloud.visible    = false;
            outdoorGroup.visible  = false;
            hardwareGroup.visible = false;
            amrGroup.visible      = false;
            infinityGroup.visible = true;
            detBoxMeshes.forEach(m => { m.visible = false; });
            detLabelObjs.forEach(o  => { o.visible = false; });
            planningLabelObjs.forEach(o => { o.visible = false; });

            scene.background.set(0xf8fafc);
            scene.fog.color.set(0xf8fafc);
            scene.fog.density = 0.018;

            infinityGroup.children.forEach(child => {
                if (child.userData && child.userData.floatSpeed) {
                    child.rotation.x += child.userData.rotSpeedX;
                    child.rotation.y += child.userData.rotSpeedY;
                    child.position.y  = child.userData.baseY + Math.sin(t * child.userData.floatSpeed) * 0.5;
                }
            });

        } else if (!isOutdoor) {
            // Factory / LiDAR / Semantic phase
            factoryGroup.visible  = true;
            pointCloud.visible    = true;
            outdoorGroup.visible  = false;
            hardwareGroup.visible = false;
            infinityGroup.visible = false;
            planningLabelObjs.forEach(o => { o.visible = false; });

            const fade = 1 - clearP;
            factoryMats.forEach(m => { m.opacity = Math.min((1 - lidarP) + semP * 0.15, 1) * fade; });
            ptMat.uniforms.uOpacity.value  = lidarP * fade;
            ptMat.uniforms.uSemBlend.value = semP;

            const detVisible = semP > 0;
            detBoxMeshes.forEach(m => { m.visible = detVisible; });
            detLabelObjs.forEach(o  => { o.visible = detVisible; });
            if (detVisible) {
                const detOp = semP * fade;
                detBoxMats.forEach(m  => { m.opacity = detOp; });
                detLabelDivs.forEach(d => { d.style.opacity = detOp.toFixed(3); });
            }

            scene.background.lerpColors(BG_LIGHT, BG_DARK, Math.max(lidarP, clearP));
            scene.fog.color.copy(scene.background);
            scene.fog.density = 0.015 + lidarP * 0.02;

        } else if (!isHardware) {
            // Outdoor GPS phase
            factoryGroup.visible  = false;
            pointCloud.visible    = false;
            outdoorGroup.visible  = true;
            hardwareGroup.visible = false;
            infinityGroup.visible = false;
            detBoxMeshes.forEach(m => { m.visible = false; });
            detLabelObjs.forEach(o  => { o.visible = false; });

            outdoorGroup.position.set(0, 0, OUTDOOR_ENTRY_Z);

            const bgProgress = skyP * (1 - clearP2);
            scene.background.lerpColors(BG_DARK, BG_OUTDOOR, bgProgress);
            scene.background.lerpColors(scene.background, BG_LIGHT, clearP2);
            scene.fog.color.copy(scene.background);
            scene.fog.density = 0.004;

            // Satellite only shows during the GPS/RTK section — permanently gone once planning begins
            const satFadeOut = 1 - ramp(sp, 0.73, 0.77);
            const satOpacity = satFadeOut;
            satGroup.visible = satOpacity > 0.01;
            if (satGroup.visible) {
                const vLocalZ = amrGroup.position.z - outdoorGroup.position.z;
                satGroup.position.z = vLocalZ + 30;
                satGroup.position.x = 12 * Math.sin(t * 0.3);
                satGroup.position.y = 10 + 1.5 * Math.cos(t * 0.4);
                satGroup.rotation.y += 0.005;
                satGroup.rotation.z  = Math.sin(t * 0.5) * 0.1;

                sigPositions[0] = 0;                  sigPositions[1] = 1.4;               sigPositions[2] = vLocalZ;
                sigPositions[3] = satGroup.position.x; sigPositions[4] = satGroup.position.y; sigPositions[5] = satGroup.position.z;
                sigGeo.attributes.position.needsUpdate = true;
                signalLine.computeLineDistances();
                signalLine.material.opacity = satFadeOut * 0.8;
            }
            signalLine.visible = satGroup.visible;

            // Planning overlay fades in and out around the planning section
            planningGroup.visible = planningP > 0;
            if (planningP > 0) {
                planningMats.forEach(m    => { m.opacity = planningP; });
                planningVolMats.forEach(m => { m.opacity = planningP * 0.15; });
                planningLabels.forEach(l  => { l.style.opacity = (planningP * 0.9).toFixed(3); });
                planningLabelObjs.forEach(o => { o.visible = true; });
                fp.position.set(0, 0.04, amrGroup.position.z - outdoorGroup.position.z);
            } else {
                planningLabelObjs.forEach(o => { o.visible = false; });
            }

        } else {
            // Hardware x-ray phase
            factoryGroup.visible  = false;
            pointCloud.visible    = false;
            outdoorGroup.visible  = false;
            hardwareGroup.visible = true;
            amrGroup.visible      = false;
            infinityGroup.visible = false;
            detBoxMeshes.forEach(m => { m.visible = false; });
            detLabelObjs.forEach(o  => { o.visible = false; });
            planningLabelObjs.forEach(o => { o.visible = false; });

            scene.background.set(0xf4f6f8);
            scene.fog.color.set(0xf4f6f8);
            scene.fog.density = 0.012;

            diskGroup.rotation.y    += 0.004;
            hwLidarSpin.rotation.y  += 0.15;
            hwSpinWheels.forEach(w  => { w.rotation.x -= 0.025; });
            hwBlinkingLeds.forEach(l => {
                const intensity = (Math.sin(t * 10 * l.speed + l.offset) + 1) / 2;
                l.mesh.material.emissiveIntensity = intensity > 0.8 ? 2 : 0;
            });
        }

        if (!isHardware && !isInfinity) amrGroup.visible = true;

        // Subtle breathing zoom on the camera (excluded in infinity to keep it calm)
        const originalPos  = camera.position.clone();
        const zoomFactor   = isInfinity ? 1.0 : 1.0 + Math.sin(t * 0.4) * 0.10;
        const offset       = camera.position.clone().sub(controls.target).multiplyScalar(zoomFactor);
        camera.position.copy(controls.target).add(offset);

        renderer.render(scene, camera);
        labelRenderer.render(scene, camera);

        // Restore position after render so OrbitControls state stays clean
        camera.position.copy(originalPos);
    }

    animate();
}
