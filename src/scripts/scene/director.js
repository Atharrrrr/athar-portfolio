/**
 * director.js
 * Drives the 3D stage from the journey on the home page.
 *
 * The whole journey happens in one place: the robot is assembled on a test
 * stand inside the hall, drives a winding A*-planned route through it, rolls
 * out of the loading door into the yard and down the street. The finale rises
 * to an aerial digital twin of the site with a fleet at work.
 *
 * Each journey step names a scene. A scene sets where the robot is on the
 * route (a range of arc distance that scroll moves through), how the camera
 * frames it (orbit, follow or aerial), and the overlay weights (LiDAR,
 * semantics, pose graph, safety fields, GNSS, planning). Everything glides.
 */

import * as THREE from 'three';
import { BG_LIGHT, BG_DARK } from './scene-data.js';
import { createStoryOverlays } from './overlays.js';
import { STAND, OUT_Z } from './route.js';
import { createPlanViz } from './planviz.js';
import { setOpacity } from './assets.js';
import { walk } from './people.js';

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const SKY = new THREE.Color(0xc4dcec);
const AIR = new THREE.Color(0xe9eef2);

// Camera presets
//   orbit:  around `look`, radius r, polar angle (×π), turning at `spin` rad/s
//   follow: behind the robot: back, up, side (metres), looking `ahead` metres along its heading
//   aerial: high orbit over the site
export const SCENES = {
    warehouse:        { stop: 'stand',   cam: { mode: 'orbit', look: [STAND.x, 0.6, STAND.z + 4], r: 38, polar: 0.27, angle: Math.PI, sway: 0.1 } },
    hardware:         { stop: 'stand',   xray: 1, cam: { mode: 'orbit', look: [STAND.x, 1.1, STAND.z], r: 11.5, polar: 0.42, spin: 0.16 } },
    'hardware-close': { stop: 'stand',   xray: 1, cam: { mode: 'orbit', look: [STAND.x, 0.8, STAND.z], r: 6.6, polar: 0.36, spin: 0.1 } },
    lidar:            { drive: ['stand', 'aisle'], lidar: 1, graph: 1, cam: { mode: 'follow', back: 13, up: 13, side: -5, ahead: 5 } },
    perception:       { drive: ['aisle', 'cells'], lidar: 1, sem: 1, safety: 1, cam: { mode: 'follow', back: 10, up: 7, side: 4, ahead: 5 } },
    gnss:             { drive: ['cells', 'street'], sat: 1, cam: { mode: 'follow', back: 13, up: 5.5, side: -2.5, ahead: 8 } },
    planning:         { drive: ['street', 'rules'], plan: 1, cam: { mode: 'follow', back: 17, up: 13, side: -5, ahead: 12 } },
    simulation:       { stop: 'rules', twin: 1, cam: { mode: 'aerial', look: [0, 0, 10], r: 135, polar: 0.2, spin: 0.035 } },
};

export function startDirector(deps) {
    const {
        scene, camera, renderer, labelRenderer,
        amrGroup, eyesGroup, animatedWheels, spinningSensors, animatedAntennas,
        factoryGroup, factoryMats, movingWorkers, pointCloud, ptMat, roof,
        detBoxMeshes, detBoxMats, detLabelDivs, detLabelObjs,
        outdoorGroup, satGroup, sigPositions, sigGeo, signalLine,
        planningGroup, planningMats, planningVolMats, planningLabels, planningLabelObjs, fp,
        hardwareGroup, diskGroup, xrayGroup, hwLidarSpin, hwSpinWheels, hwBlinkingLeds, hwFloors,
        siteGroup, lane, vslam, route, twin, sim, journey, veil, hudPos, extras, aimLight, render, loading,
    } = deps;

    const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const overlays = createStoryOverlays(scene, amrGroup, route);
    const planViz = createPlanViz(scene, route, amrGroup, deps.view);

    // Route stops, as arc distances
    const STOPS = {
        stand: 0,
        aisle: route.sAt(11.6, 22),
        cells: route.sAt(11.6, 72),
        street: route.sAt(4, 200),
        rules: route.sAt(4, 267),
    };

    const cur = { s: 0, xray: 0, lidar: 0, sem: 0, graph: 0, safety: 0, sat: 0, plan: 0, twin: 0, outside: 0 };
    const camPos = new THREE.Vector3(30, 30, -60);
    const camLook = new THREE.Vector3(STAND.x, 0.6, STAND.z);
    let orbitAngle = 0.9;
    let first = true;
    let veilAlpha = 1;
    let lastT = performance.now() / 1000;
    let frameNo = 0;
    let announced = false;
    let readyFrames = 0;
    let resetAfterSim = false;

    outdoorGroup.position.set(0, 0, OUT_Z);

    function targets(key, f) {
        const sc = SCENES[key];
        const s = sc.drive ? lerp(STOPS[sc.drive[0]], STOPS[sc.drive[1]], f) : STOPS[sc.stop];
        return {
            s, xray: sc.xray ?? 0, lidar: sc.lidar ?? 0, sem: sc.sem ?? 0, graph: sc.graph ?? 0,
            safety: sc.safety ?? 0, sat: sc.sat ?? 0, plan: sc.plan ?? 0, twin: sc.twin ?? 0,
        };
    }

    function animateRobot(t, speed) {
        animatedWheels.forEach((w) => { w.rotation.x += speed; });
        spinningSensors.forEach((s) => { s.rotation.y += 0.15; });
        animatedAntennas.forEach((a) => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t * 2 + a.phaseX) * 0.08 + Math.sin(t * 15 + a.phaseX) * 0.03;
            a.pivot.rotation.z = Math.cos(t * 1.5 + a.phaseZ) * 0.06 + Math.cos(t * 18 + a.phaseZ) * 0.02;
        });
        const bp = t % 3.5;
        const sy = bp < 0.1 || (bp > 0.4 && bp < 0.5 && t % 7.0 > 3.5) ? 0.05 : 1.0;
        eyesGroup.scale.y += (sy - eyesGroup.scale.y) * 0.4;
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;
    }

    function animateWorkers(dt) {
        movingWorkers.forEach((w) => {
            w.z += w.speed * dt * 0.9;
            if (w.z > 60) w.z = -60;
            if (w.z < -60) w.z = 60;
            w.mesh.position.z = w.z;
            w.phase += Math.abs(w.speed) * dt * 3.4;
            walk(w, w.phase);
            // keep the assembly bay clear while the robot is on the stand
            const nearStand = Math.abs(w.mesh.position.x - STAND.x) < 7 && Math.abs(w.z - STAND.z) < 8;
            w.mesh.visible = cur.lidar < 0.3 && !(nearStand && cur.s < 4);
        });
    }

    const _c = new THREE.Color();
    function applyWorld(t, dt, key) {
        // robot pose on the route
        const pose = route.at(cur.s);
        amrGroup.position.set(pose.x, 0, pose.z);
        amrGroup.rotation.set(0, pose.heading, 0);
        cur.outside = clamp((pose.z - 104) / 14, 0, 1);

        // hardware: stand stays in the hall; x-ray robot only while it's being built
        hardwareGroup.visible = true;
        hardwareGroup.position.set(STAND.x, 0, STAND.z);
        hardwareGroup.scale.setScalar(0.85);
        hwFloors.forEach((m) => { m.visible = false; });
        const xr = cur.xray > 0.5;
        xrayGroup.visible = xr;
        amrGroup.visible = !xr;
        if (xr) {
            diskGroup.rotation.y += 0.004;
            hwLidarSpin.rotation.y += 0.15;
            hwSpinWheels.forEach((w) => { w.rotation.x -= 0.025; });
            hwBlinkingLeds.forEach((l) => { l.mesh.material.emissiveIntensity = (Math.sin(t * 10 * l.speed + l.offset) + 1) / 2 > 0.8 ? 2 : 0; });
        }
        extras?.site?.update(dt, t, xr);

        // hall + LiDAR + semantics
        factoryGroup.visible = true;
        siteGroup.visible = cur.lidar < 0.3;
        setOpacity(factoryMats, Math.min(1 - cur.lidar + cur.sem * 0.15, 1));
        pointCloud.visible = cur.lidar > 0.01;
        ptMat.uniforms.uOpacity.value = cur.lidar;
        ptMat.uniforms.uSemBlend.value = cur.sem;
        const det = cur.sem > 0.01;
        detBoxMeshes.forEach((m) => { m.visible = det; });
        detLabelObjs.forEach((o) => { o.visible = det; });
        if (det) {
            detBoxMats.forEach((m) => { m.opacity = cur.sem; });
            detLabelDivs.forEach((d) => { d.style.opacity = cur.sem.toFixed(3); });
        }
        animateWorkers(dt);
        if (factoryGroup.visible) extras?.factory?.update(dt);

        // street, satellite, planning
        outdoorGroup.visible = cur.outside > 0.01 || cur.sat > 0.01 || cur.plan > 0.01 || cur.twin > 0.01;
        if (outdoorGroup.visible) extras?.outdoor?.update(dt);
        const vx = pose.x, vz = pose.z - OUT_Z;
        // the RTK link only locks once the robot is out under open sky
        const sky = cur.sat * clamp((pose.z - 120) / 14, 0, 1);
        satGroup.visible = sky > 0.01;
        signalLine.visible = satGroup.visible;
        if (satGroup.visible) {
            satGroup.position.set(vx + 12 * Math.sin(t * 0.3), 11 + 1.5 * Math.cos(t * 0.4), vz + 26);
            satGroup.rotation.y += 0.005;
            satGroup.rotation.z = Math.sin(t * 0.5) * 0.1;
            satGroup.scale.setScalar(4.5 * Math.max(sky, 0.001));
            sigPositions.set([vx, 1.4, vz, satGroup.position.x, satGroup.position.y, satGroup.position.z]);
            sigGeo.attributes.position.needsUpdate = true;
            signalLine.computeLineDistances();
            signalLine.material.opacity = sky * 0.8;
        }
        // the old costmap overlay is retired; planviz.js draws this chapter
        planningGroup.visible = false;
        planningLabelObjs.forEach((o) => { o.visible = false; });
        planViz.update(t, dt, cur.plan, extras?.outdoor?.traffic);

        // digital twin
        if (lane) lane.visible = !!SCENES[key].drive || cur.twin > 0.5;
        twin.group.visible = cur.twin > 0.5;
        twin.update(dt);

        overlays.update(t, { graph: cur.graph, safety: cur.safety, x: pose.x, z: pose.z, dist: cur.s, heading: pose.heading });

        // sky, fog and lighting
        _c.copy(BG_LIGHT).lerp(BG_DARK, cur.lidar).lerp(SKY, cur.outside * (1 - cur.lidar)).lerp(AIR, cur.twin);
        scene.background.copy(_c);
        scene.fog.color.copy(_c);
        scene.fog.density = lerp(lerp(0.012 + cur.lidar * 0.02, 0.0045, cur.outside), 0.0012, cur.twin);
        const env = extras?.env ?? {};
        scene.environment = (cur.outside > 0.5 || cur.twin > 0.5 ? env.city : xr ? env.studio : env.warehouse) ?? null;
        scene.environmentIntensity = cur.twin > 0.5 ? 0.75 : cur.outside > 0.5 ? 0.7 : 0.55;
        return pose;
    }

    const _fwd = new THREE.Vector3(), _side = new THREE.Vector3(), _want = new THREE.Vector3(), _look = new THREE.Vector3();
    function frameCamera(key, pose, dt) {
        const c = SCENES[key].cam;
        if (c.mode === 'follow') {
            _fwd.set(Math.sin(pose.heading), 0, Math.cos(pose.heading));
            _side.set(_fwd.z, 0, -_fwd.x);
            _want.set(pose.x, 0, pose.z).addScaledVector(_fwd, -c.back).addScaledVector(_side, c.side);
            _want.y = c.up;
            _look.set(pose.x, 0.8, pose.z).addScaledVector(_fwd, c.ahead);
        } else {
            if (c.angle !== undefined) orbitAngle = c.angle + (reduceMotion ? 0 : Math.sin(performance.now() / 4000) * c.sway);
            else orbitAngle += (reduceMotion ? 0 : c.spin) * dt;
            const [lx, ly, lz] = c.look;
            const ph = Math.PI * c.polar;
            _look.set(lx, ly, lz);
            _want.set(lx + c.r * Math.sin(ph) * Math.sin(orbitAngle), ly + c.r * Math.cos(ph), lz + c.r * Math.sin(ph) * Math.cos(orbitAngle));
        }
        // keep follow cameras inside the hall's walls
        if (c.mode === 'follow' && pose.z < 108) _want.x = clamp(_want.x, -29, 29);
        const k = first || reduceMotion ? 1 : 1 - Math.exp(-dt * (c.mode === 'aerial' ? 1.2 : 2.6));
        camPos.lerp(_want, k);
        camLook.lerp(_look, first || reduceMotion ? 1 : 1 - Math.exp(-dt * 4));
        camera.position.copy(camPos);
        camera.lookAt(camLook);
        // cut-away: lift the roof whenever we look down from above it
        roof.visible = camera.position.y < 13.6;
        aimLight?.(camLook.x, 0, camLook.z);
    }

    function tick() {
        requestAnimationFrame(tick);
        const t = performance.now() / 1000;
        const dt = Math.min(t - lastT, 0.1);
        lastT = t;

        if (sim.isSimulationMode) {
            veil.style.opacity = '0';
            if (!resetAfterSim) {
                // entering a game: switch off every chapter overlay so none of
                // them (predictions, chips, safety fields, satellite) leaks in
                vslam?.render(0);
                planViz.update(t, 0, 0);
                overlays.update(t, {});
                satGroup.visible = signalLine.visible = false;
                planningGroup.visible = false;
                planningLabelObjs.forEach((o) => { o.visible = false; });
                detLabelObjs.forEach((o) => { o.visible = false; });
                if (lane) lane.visible = false;
            }
            resetAfterSim = true;
            sim.tickSim(t);
            return;
        }
        if (resetAfterSim) {
            // back from a game: snap straight to this chapter's state
            resetAfterSim = false; first = true; twin.group.visible = false;
            for (const k in cur) cur[k] = 0;
        }

        const { scene: key, f, visible } = journey.update();
        if (!visible && !first) return;

        const tg = targets(key, f);
        const k = first || reduceMotion ? 1 : 1 - Math.exp(-dt * 3.2);
        const prevS = cur.s;
        for (const p in tg) cur[p] = lerp(cur[p], tg[p], k);
        // the x-ray swap is a cut, not a fade
        cur.xray = tg.xray;
        cur.twin = tg.twin;

        const pose = applyWorld(t, dt, key);
        animateRobot(t, Math.min(0.12, Math.abs(cur.s - prevS) * 2.5));
        frameCamera(key, pose, dt);
        first = false;

        // hold the veil until every model and texture is in (a few frames more
        // to upload them to the GPU), then fade the finished world in
        if (!loading || loading.done) readyFrames++;
        if (readyFrames > 3) veilAlpha = Math.max(0, veilAlpha - dt / (reduceMotion ? 0.01 : 0.6));
        veil.style.opacity = veilAlpha.toFixed(3);
        veil.toggleAttribute('data-loading', veilAlpha >= 1);

        render();
        vslam?.render(cur.graph, cur.sem);

        if (!announced && readyFrames > 3) { announced = true; dispatchEvent(new Event('stage:ready')); }
        if (hudPos && ++frameNo % 8 === 0) {
            hudPos.textContent = cur.xray > 0.5
                ? `θ ${(((THREE.MathUtils.radToDeg(diskGroup.rotation.y) % 360) + 360) % 360).toFixed(1)}°`
                : cur.twin > 0.5 ? '6 robots · live' : `x ${pose.x.toFixed(2)}  z ${pose.z.toFixed(2)}`;
        }
    }

    tick();
}
