/**
 * main.js
 * Entry point for the home page's 3D stage. Sets up the renderer inside the
 * stage frame, builds every environment once, and hands control to the
 * director, which follows the journey as the reader scrolls.
 *
 *   main.js
 *   ├── journey.js      (which step is in view → scene + progress)
 *   ├── director.js     (scene families, gliding parameters, dip transitions)
 *   ├── factory.js      (warehouse, workers, LiDAR cloud, detection boxes)
 *   ├── vehicle.js      (AMR + animated parts)
 *   ├── outdoor.js      (street, RTK satellite link, planning overlay)
 *   ├── hardware.js     (x-ray display disk)
 *   ├── operator.js     (site simulation screens)
 *   └── simulation.js   (free-drive mode)
 */

import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer } from 'three/addons/renderers/CSS2DRenderer.js';
import { createJourney } from './journey.js';
import { startDirector, SCENES } from './director.js';
import { buildFactory } from './factory.js';
import { buildVehicle } from './vehicle.js';
import { buildOutdoor } from './outdoor.js';
import { buildHardware } from './hardware.js';
import { buildOperator } from './operator.js';
import { loadEnvironments } from './assets.js';
import { dressFactory, dressOutdoor } from './dressing.js';
import { initSimulation } from './simulation.js';
import { BG_LIGHT } from './scene-data.js';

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
    const tick = () => { journey.update(); requestAnimationFrame(tick); };
    tick();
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
    const camera = new THREE.PerspectiveCamera(38, w / h, 0.1, 500);
    camera.position.set(5, 2.8, 6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    view.prepend(renderer.domElement);

    // Detection labels and planning annotations, layered over the canvas
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(w, h);
    labelRenderer.domElement.className = 'stage__labels';
    view.appendChild(labelRenderer.domElement);

    const isTouch = matchMedia('(pointer: coarse)').matches;
    const controls = new OrbitControls(camera, isTouch ? document.getElementById('sim-ui') : renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.15;
    controls.target.set(0, 0.8, 0);
    controls.autoRotate = true;
    controls.autoRotateSpeed = 1.6;
    controls.enableRotate = false;
    controls.enableZoom = false;
    controls.enablePan = false;

    const ambient = new THREE.AmbientLight(0xffffff, 0.8);
    scene.add(ambient);
    const dirLight = new THREE.DirectionalLight(0xfff6e8, 1.5);
    dirLight.position.set(8, 12, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    Object.assign(dirLight.shadow.camera, { left: -22, right: 22, top: 22, bottom: -22, near: 1, far: 70 });
    dirLight.shadow.bias = -0.0004;
    dirLight.shadow.normalBias = 0.02;
    dirLight.shadow.radius = 4;
    scene.add(dirLight, dirLight.target);
    // Keep the shadow-casting light centred on whatever the camera looks at
    const aimLight = (x, y, z) => {
        dirLight.position.set(x + 10, y + 16, z + 12);
        dirLight.target.position.set(x, y, z);
    };
    const fillLight = new THREE.DirectionalLight(0xaabbff, 0.5);
    fillLight.position.set(-10, 5, -10);
    scene.add(fillLight);

    const factory = buildFactory(scene);
    const vehicle = buildVehicle(scene);
    const outdoor = buildOutdoor(scene);
    const hardware = buildHardware(scene);
    const operator = buildOperator(scene, camera);

    // CC0 lighting and models arrive asynchronously; the scene works without them.
    const extras = { env: {}, factory: null, outdoor: null, ambient };
    loadEnvironments(renderer).then((env) => {
        extras.env = env;
        ambient.intensity = 0.25;
    });
    dressFactory(factory).then((d) => { extras.factory = d; }).catch((e) => console.warn('factory dressing failed', e));
    dressOutdoor(outdoor).then((d) => { extras.outdoor = d; }).catch((e) => console.warn('outdoor dressing failed', e));

    const sim = initSimulation({
        scene, camera, controls, renderer, labelRenderer,
        amrGroup: vehicle.amrGroup,
        eyesGroup: vehicle.eyesGroup,
        animatedWheels: vehicle.animatedWheels,
        spinningSensors: vehicle.spinningSensors,
        animatedAntennas: vehicle.animatedAntennas,
        factoryGroup: factory.factoryGroup,
        factoryMats: factory.factoryMats,
        outdoorGroup: outdoor.outdoorGroup,
        hardwareGroup: hardware.hardwareGroup,
        infinityGroup: operator.operatorGroup,
        pointCloud: factory.pointCloud,
        detBoxMeshes: factory.detBoxMeshes,
        detLabelObjs: factory.detLabelObjs,
        planningLabelObjs: outdoor.planningLabelObjs,
        collisionBoxes: factory.collisionBoxes,
        movingWorkers: factory.movingWorkers,
        bgColors: { bgLight: BG_LIGHT },
        extras, aimLight,
    });

    startDirector({
        scene, camera, controls, renderer, labelRenderer,
        amrGroup: vehicle.amrGroup,
        eyesGroup: vehicle.eyesGroup,
        animatedWheels: vehicle.animatedWheels,
        spinningSensors: vehicle.spinningSensors,
        animatedAntennas: vehicle.animatedAntennas,
        factoryGroup: factory.factoryGroup,
        factoryMats: factory.factoryMats,
        movingWorkers: factory.movingWorkers,
        pointCloud: factory.pointCloud,
        ptMat: factory.ptMat,
        detBoxMeshes: factory.detBoxMeshes,
        detBoxMats: factory.detBoxMats,
        detLabelDivs: factory.detLabelDivs,
        detLabelObjs: factory.detLabelObjs,
        outdoorGroup: outdoor.outdoorGroup,
        satGroup: outdoor.satGroup,
        sigPositions: outdoor.sigPositions,
        sigGeo: outdoor.sigGeo,
        signalLine: outdoor.signalLine,
        planningGroup: outdoor.planningGroup,
        planningMats: outdoor.planningMats,
        planningVolMats: outdoor.planningVolMats,
        planningLabels: outdoor.planningLabels,
        planningLabelObjs: outdoor.planningLabelObjs,
        fp: outdoor.fp,
        hardwareGroup: hardware.hardwareGroup,
        diskGroup: hardware.diskGroup,
        hwLidarSpin: hardware.hwLidarSpin,
        hwSpinWheels: hardware.hwSpinWheels,
        hwBlinkingLeds: hardware.hwBlinkingLeds,
        operator, sim, journey, veil, extras, aimLight,
        hudPos: stage.querySelector('[data-stage-pos]'),
    });

    if (import.meta.env.DEV || location.search.includes("debug")) window.__stage = { camera, controls, scene, SCENES };

    // Follow the stage frame's size (it changes in free-drive mode and on resize)
    new ResizeObserver(() => {
        ({ w, h } = size());
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
        labelRenderer.setSize(w, h);
    }).observe(view);
}
