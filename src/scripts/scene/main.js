/**
 * main.js
 * Entry point for the home page's 3D stage. Builds one continuous site (the
 * hall, the yard and the street), plans the robot's route through it, and
 * hands control to the director, which follows the journey as you scroll.
 *
 *   main.js
 *   ├── journey.js      which step is in view → scene + progress
 *   ├── director.js     camera modes, route position, overlays, sky
 *   ├── route.js        A*-planned route from the assembly stand to the street
 *   ├── site.js         ground, yard, facade, assembly bay (+ CC0 dressing)
 *   ├── factory.js      the hall, workers, LiDAR cloud, detections
 *   ├── vehicle.js      the robot
 *   ├── outdoor.js      street, RTK satellite link, planning overlay
 *   ├── hardware.js     x-ray robot on the assembly stand
 *   ├── twin.js         finale: digital twin with a fleet at work
 *   └── simulation.js   the Bring-up campaign (game/)
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { createJourney } from './journey.js';
import { startDirector, SCENES } from './director.js';
import { buildFactory } from './factory.js';
import { buildVehicle } from './vehicle.js';
import { buildOutdoor } from './outdoor.js';
import { buildHardware } from './hardware.js';
import { buildRoute, laneMesh } from './route.js';
import { buildSite, dressSite } from './site.js';
import { createTwin } from './twin.js';
import { createVslam } from './vslam.js';
import { loadEnvironments } from './assets.js';
import { dressFactory, dressOutdoor } from './dressing.js';
import { photorealFactory, photorealSite, photorealOutdoor } from './photoreal.js';
import { initSimulation } from './simulation.js';
import { BG_LIGHT, DETECTIONS } from './scene-data.js';
import { TIER, isTouch } from './device.js';

const journey = createJourney();

function hasWebGL() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch { return false; }
}

if (hasWebGL()) {
    initScene();
} else {
    document.documentElement.classList.add('no-webgl');
    dispatchEvent(new Event('stage:ready'));
    const tick = () => { journey.update(); requestAnimationFrame(tick); };
    tick();
}

/**
 * Count the files three.js loaders fetch (models, textures, HDRIs) through
 * the default loading manager, so the veil can wait for the last texture.
 */
function trackDownloads() {
    const m = THREE.DefaultLoadingManager;
    let loaded = 0, total = 0;
    const waiters = [];
    const t = {
        onChange: null,
        fraction: () => (total ? loaded / total : 0),
        idle: () => (loaded >= total ? Promise.resolve() : new Promise((r) => waiters.push(r))),
    };
    const tick = (url, l, n) => {
        loaded = l; total = n;
        t.onChange?.();
        if (loaded >= total) waiters.splice(0).forEach((r) => r());
    };
    m.onStart = tick;
    m.onProgress = tick;
    m.onError = () => { loaded++; tick(null, loaded, total); };
    return t;
}

function initScene() {
    const stage = document.querySelector('[data-stage]');
    const view = stage.querySelector('[data-stage-view]');
    const veil = stage.querySelector('[data-stage-veil]');
    const size = () => ({ w: Math.max(view.clientWidth, 1), h: Math.max(view.clientHeight, 1) });

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf0f4f8);
    scene.fog = new THREE.FogExp2(0xf0f4f8, 0.015);

    let { w, h } = size();
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 900);
    camera.position.set(30, 30, -60);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    let dpr = Math.min(devicePixelRatio, TIER.dprCap);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    view.prepend(renderer.domElement);

    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(w, h);
    labelRenderer.domElement.className = 'stage__labels';
    view.appendChild(labelRenderer.domElement);

    // Kept for the campaign, which steers the camera through controls.target
    const controls = new OrbitControls(camera, isTouch ? document.getElementById('sim-ui') : renderer.domElement);
    controls.enabled = false;

    // ── lights ────────────────────────────────────────────────────────────────
    const ambient = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambient);
    const dirLight = new THREE.DirectionalLight(0xfff3e2, 1.6);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(TIER.shadowSize, TIER.shadowSize);
    Object.assign(dirLight.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 1, far: 90 });
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.02;
    scene.add(dirLight, dirLight.target);
    const aimLight = (x, y, z) => {
        dirLight.position.set(x + 14, y + 22, z + 16);
        dirLight.target.position.set(x, y, z);
    };
    aimLight(0, 0, -24);
    const fillLight = new THREE.DirectionalLight(0xb8c8ff, 0.45);
    fillLight.position.set(-10, 5, -10);
    scene.add(fillLight);

    // ── world ─────────────────────────────────────────────────────────────────
    const factory = buildFactory(scene);
    const vehicle = buildVehicle(scene);
    const outdoor = buildOutdoor(scene);
    const hardware = buildHardware(scene);
    const site = buildSite(scene);
    const route = buildRoute(factory.collisionBoxes);
    const lane = laneMesh(route);
    site.site.add(lane);
    const twin = createTwin(scene, vehicle.amrGroup, route.map);
    const vslam = createVslam({ scene, renderer, amrGroup: vehicle.amrGroup, factoryMats: factory.factoryMats, pointCloud: factory.pointCloud, collisionBoxes: factory.collisionBoxes, view, factoryGroup: factory.factoryGroup, movingWorkers: factory.movingWorkers, detections: DETECTIONS });

    // CC0 lighting and models arrive asynchronously; the scene works without them.
    // The stage stays behind its veil until all of it has arrived (or 12 s
    // pass), so nobody sees the placeholder world pop into the finished one.
    const extras = { env: {}, factory: null, outdoor: null, site: null, ambient };
    const net = trackDownloads();
    const loads = [
        loadEnvironments(renderer).then((env) => { extras.env = env; ambient.intensity = 0.25; }),
        dressFactory(factory).then((d) => { extras.factory = d; }).catch((e) => console.warn('factory dressing failed', e)),
        dressOutdoor(outdoor).then((d) => { extras.outdoor = d; }).catch((e) => console.warn('outdoor dressing failed', e)),
        photorealFactory(factory).catch((e) => console.warn('photoreal factory failed', e)),
        photorealSite(site).catch((e) => console.warn('photoreal site failed', e)),
        photorealOutdoor(outdoor).catch((e) => console.warn('photoreal outdoor failed', e)),
        dressSite(site.site, site.bay).then((d) => { extras.site = d; }).catch((e) => console.warn('site dressing failed', e)),
    ];
    const loading = { done: false, progress: 0 };
    const loadBar = document.querySelector('[data-stage-load]');
    addEventListener('stage:progress', (e) => { if (loadBar) loadBar.style.transform = `scaleX(${Math.max(0.04, e.detail).toFixed(3)})`; });
    let settled = 0;
    const report = () => {
        loading.progress = Math.min(0.99, 0.5 * (settled / loads.length) + 0.5 * net.fraction());
        dispatchEvent(new CustomEvent('stage:progress', { detail: loading.progress }));
    };
    loads.forEach((p) => p.finally(() => { settled++; report(); }));
    net.onChange = report;
    Promise.race([
        Promise.allSettled(loads).then(() => net.idle()),
        new Promise((r) => setTimeout(r, 12000)),
    ]).then(() => { loading.done = true; loading.progress = 1; dispatchEvent(new CustomEvent('stage:progress', { detail: 1 })); });

    // ── rendering: ambient occlusion where the device can afford it ──────────
    const composer = new EffectComposer(renderer);
    composer.addPass(new RenderPass(scene, camera));
    const gtao = new GTAOPass(scene, camera, w, h);
    gtao.updateGtaoMaterial({ radius: 0.6, distanceExponent: 1.4, thickness: 1.5, scale: 1.0, samples: 12 });
    gtao.blendIntensity = 0.85;
    composer.addPass(gtao);
    composer.addPass(new OutputPass());
    const q = new URLSearchParams(location.search);
    let aoOn = q.get('ao') === '1' || (!isTouch && !TIER.lite && innerWidth > 900 && q.get('ao') !== '0');
    // Frame-rate guard. GPU work is asynchronous, so timing render() on the
    // CPU misses a GPU that can't keep up; the gap between frames doesn't.
    // While frames keep arriving slower than the target, shed cost in steps:
    // first ambient occlusion, then resolution, 0.25x at a time down to 1x.
    const target = TIER.lite ? 34 : 21; // ms: ~30 fps on lite, ~48 fps elsewhere
    const pinned = q.has('ao') || q.has('dpr');
    if (q.has('dpr')) { dpr = Math.max(0.5, Math.min(3, +q.get('dpr') || 1)); renderer.setPixelRatio(dpr); }
    let lastFrame = 0, avgGap = 16, sinceDrop = -60;
    function guard(now) {
        const gap = now - lastFrame;
        lastFrame = now;
        if (gap > 250 || document.hidden) return; // paused, scrolled away or backgrounded
        avgGap += (gap - avgGap) * 0.05;
        if (pinned || ++sinceDrop < 90 || avgGap <= target) return;
        if (aoOn) aoOn = false;
        else if (dpr > TIER.dprMin) {
            dpr = Math.max(TIER.dprMin, +(dpr - 0.25).toFixed(2));
            renderer.setPixelRatio(dpr);
            composer.setPixelRatio?.(dpr);
        } else return;
        sinceDrop = 0; avgGap = target;
    }
    // World matrices: three.js would refresh all ~5,600 objects on every
    // render() call (and the camera inset renders up to three times a frame),
    // hidden ones included. Refresh only what's visible, once per frame.
    scene.matrixWorldAutoUpdate = false;
    function updateVisible(o) {
        if (!o.visible) return;
        if (o.matrixAutoUpdate) o.updateMatrix();
        if (o.parent) o.matrixWorld.multiplyMatrices(o.parent.matrixWorld, o.matrix); else o.matrixWorld.copy(o.matrix);
        o.matrixWorldNeedsUpdate = false;
        const c = o.children;
        for (let i = 0; i < c.length; i++) updateVisible(c[i]);
    }
    /** Draw a frame. Games pass allowAO = false. */
    function render(allowAO = true) {
        guard(performance.now());
        updateVisible(scene);
        if (aoOn && allowAO) composer.render(); else renderer.render(scene, camera);
        labelRenderer.render(scene, camera);
    }

    const common = {
        scene, camera, controls, renderer, labelRenderer, render,
        amrGroup: vehicle.amrGroup,
        eyesGroup: vehicle.eyesGroup,
        animatedWheels: vehicle.animatedWheels,
        spinningSensors: vehicle.spinningSensors,
        animatedAntennas: vehicle.animatedAntennas,
        factoryGroup: factory.factoryGroup,
        factoryMats: factory.factoryMats,
        movingWorkers: factory.movingWorkers,
        pointCloud: factory.pointCloud,
        roof: factory.roof,
        detBoxMeshes: factory.detBoxMeshes,
        detLabelObjs: factory.detLabelObjs,
        outdoorGroup: outdoor.outdoorGroup,
        planningLabelObjs: outdoor.planningLabelObjs,
        hardwareGroup: hardware.hardwareGroup,
        hwFloors: hardware.hwFloors,
        xrayGroup: hardware.xrayGroup,
        siteGroup: site.site,
        twin, extras, aimLight,
    };

    const sim = initSimulation({
        ...common,
        infinityGroup: new THREE.Group(),
        collisionBoxes: factory.collisionBoxes,
        bgColors: { bgLight: BG_LIGHT },
    });

    startDirector({
        ...common,
        ptMat: factory.ptMat,
        detBoxMats: factory.detBoxMats,
        detLabelDivs: factory.detLabelDivs,
        satGroup: outdoor.satGroup,
        sigPositions: outdoor.sigPositions,
        sigGeo: outdoor.sigGeo,
        signalLine: outdoor.signalLine,
        planningGroup: outdoor.planningGroup,
        planningMats: outdoor.planningMats,
        planningVolMats: outdoor.planningVolMats,
        planningLabels: outdoor.planningLabels,
        fp: outdoor.fp,
        diskGroup: hardware.diskGroup,
        hwLidarSpin: hardware.hwLidarSpin,
        hwSpinWheels: hardware.hwSpinWheels,
        hwBlinkingLeds: hardware.hwBlinkingLeds,
        route, lane, vslam, sim, journey, veil, view, loading,
        hudPos: stage.querySelector('[data-stage-pos]'),
    });

    if (import.meta.env.DEV || q.has('debug')) window.__stage = { camera, controls, scene, SCENES, route, renderer, composer, get ao() { return aoOn; } };

    new ResizeObserver(() => {
        ({ w, h } = size());
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        composer.setSize(w, h);
        labelRenderer.setSize(w, h);
    }).observe(view);
}
