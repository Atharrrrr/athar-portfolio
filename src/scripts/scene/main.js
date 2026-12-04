/**
 * main.js
 * Entry point for the home-page 3D story. Sets up the Three.js renderer,
 * camera, lights and scene, delegates environment construction to the
 * domain modules, then starts the scroll-driven loop.
 *
 * Module dependency graph:
 *   main.js
 *   ├── story.js        (scroll → chapter → scene timeline, chapter cards, rail)
 *   ├── scene-data.js   (constants, detection table)
 *   ├── factory.js      (warehouse, workers, LiDAR cloud, YOLO boxes)
 *   ├── vehicle.js      (AMR mesh + animated sub-parts)
 *   ├── outdoor.js      (road, GPS, planning overlay)
 *   ├── hardware.js     (x-ray display disk)
 *   ├── operator.js     (operator console screens)
 *   ├── simulation.js   (free-drive mode)
 *   └── animation.js    (scroll-driven loop)
 */

import * as THREE from 'three';
import { OrbitControls }              from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer }              from 'three/addons/renderers/CSS2DRenderer.js';
import { chapters }                   from '../../data/chapters';
import { createStory }                from './story.js';
import { buildFactory }               from './factory.js';
import { buildVehicle }               from './vehicle.js';
import { buildOutdoor }               from './outdoor.js';
import { buildHardware }              from './hardware.js';
import { buildOperator }              from './operator.js';
import { initSimulation }             from './simulation.js';
import { startLoop }                  from './animation.js';
import { BG_LIGHT }                   from './scene-data.js';

const story = createStory(chapters);

function hasWebGL() {
    try {
        const c = document.createElement('canvas');
        return !!(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
    } catch { return false; }
}

if (hasWebGL()) {
    initScene();
} else {
    // No 3D: keep the chapter cards and rail working on a static backdrop.
    document.documentElement.classList.add('no-webgl');
    const tick = () => { story.render(story.targetR()); requestAnimationFrame(tick); };
    tick();
}

function initScene() {
    // ── RENDERER ──────────────────────────────────────────────────────────────────
    const container = document.getElementById('canvas-container');
    const scene     = new THREE.Scene();
    scene.background = new THREE.Color(0xf0f4f8);
    scene.fog        = new THREE.FogExp2(0xf0f4f8, 0.015);

    const camera = new THREE.PerspectiveCamera(38, innerWidth / innerHeight, 0.1, 500);
    camera.position.set(5, 2.8, 6);

    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(innerWidth, innerHeight);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type    = THREE.PCFSoftShadowMap;
    renderer.toneMapping       = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.0;
    container.appendChild(renderer.domElement);

    // CSS2D renderer shares the same viewport — used for detection labels and planning annotations
    const labelRenderer = new CSS2DRenderer();
    labelRenderer.setSize(innerWidth, innerHeight);
    labelRenderer.domElement.style.cssText = 'position:fixed;top:0;left:0;pointer-events:none;z-index:50;';
    document.body.appendChild(labelRenderer.domElement);

    // ── CAMERA CONTROLS ───────────────────────────────────────────────────────────
    const isTouchDevice = window.matchMedia('(pointer: coarse)').matches;
    const controls = new OrbitControls(camera, isTouchDevice ? document.getElementById('sim-ui') : renderer.domElement);
    controls.enableDamping     = true;
    controls.dampingFactor     = 0.15;
    controls.target.set(0, 0.8, 0);
    controls.autoRotate        = true;
    controls.autoRotateSpeed   = 2.5;
    controls.enableRotate      = false;
    controls.enableZoom        = false;
    controls.enablePan         = false;

    // ── LIGHTING ──────────────────────────────────────────────────────────────────
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));

    const dirLight = new THREE.DirectionalLight(0xffffff, 1.5);
    dirLight.position.set(8, 12, 10);
    dirLight.castShadow = true;
    dirLight.shadow.mapSize.set(2048, 2048);
    scene.add(dirLight);

    const fillLight = new THREE.DirectionalLight(0xaabbff, 0.5);
    fillLight.position.set(-10, 5, -10);
    scene.add(fillLight);

    // ── BUILD SCENES ──────────────────────────────────────────────────────────────
    const factory  = buildFactory(scene);
    const vehicle  = buildVehicle(scene);
    const outdoor  = buildOutdoor(scene);
    const hardware = buildHardware(scene);
    const operator = buildOperator(scene, camera);
    const infinityGroup = operator.operatorGroup;

    // ── SIMULATION ────────────────────────────────────────────────────────────────
    const sim = initSimulation({
        scene, camera, controls, renderer, labelRenderer,
        amrGroup:         vehicle.amrGroup,
        eyesGroup:        vehicle.eyesGroup,
        animatedWheels:   vehicle.animatedWheels,
        spinningSensors:  vehicle.spinningSensors,
        animatedAntennas: vehicle.animatedAntennas,
        factoryGroup:     factory.factoryGroup,
        factoryMats:      factory.factoryMats,
        outdoorGroup:     outdoor.outdoorGroup,
        hardwareGroup:    hardware.hardwareGroup,
        infinityGroup,
        pointCloud:       factory.pointCloud,
        detBoxMeshes:     factory.detBoxMeshes,
        detLabelObjs:     factory.detLabelObjs,
        planningLabelObjs:outdoor.planningLabelObjs,
        collisionBoxes:   factory.collisionBoxes,
        movingWorkers:    factory.movingWorkers,
        bgColors: { bgLight: BG_LIGHT },
    });

    // ── ANIMATION LOOP ────────────────────────────────────────────────────────────
    startLoop({
        scene, camera, controls, renderer, labelRenderer,
        amrGroup:         vehicle.amrGroup,
        eyesGroup:        vehicle.eyesGroup,
        animatedWheels:   vehicle.animatedWheels,
        spinningSensors:  vehicle.spinningSensors,
        animatedAntennas: vehicle.animatedAntennas,
        factoryGroup:     factory.factoryGroup,
        factoryMats:      factory.factoryMats,
        movingWorkers:    factory.movingWorkers,
        pointCloud:       factory.pointCloud,
        ptMat:            factory.ptMat,
        detBoxMeshes:     factory.detBoxMeshes,
        detBoxMats:       factory.detBoxMats,
        detLabelDivs:     factory.detLabelDivs,
        detLabelObjs:     factory.detLabelObjs,
        outdoorGroup:     outdoor.outdoorGroup,
        satGroup:         outdoor.satGroup,
        sigPositions:     outdoor.sigPositions,
        sigGeo:           outdoor.sigGeo,
        signalLine:       outdoor.signalLine,
        planningGroup:    outdoor.planningGroup,
        planningMats:     outdoor.planningMats,
        planningVolMats:  outdoor.planningVolMats,
        planningLabels:   outdoor.planningLabels,
        planningLabelObjs:outdoor.planningLabelObjs,
        fp:               outdoor.fp,
        hardwareGroup:    hardware.hardwareGroup,
        diskGroup:        hardware.diskGroup,
        hwLidarSpin:      hardware.hwLidarSpin,
        hwSpinWheels:     hardware.hwSpinWheels,
        hwBlinkingLeds:   hardware.hwBlinkingLeds,
        infinityGroup,
        operator,
        sim,
        story,
    });

    // ── RESIZE HANDLER ────────────────────────────────────────────────────────────
    window.addEventListener('resize', () => {
        camera.aspect = innerWidth / innerHeight;
        camera.updateProjectionMatrix();
        renderer.setSize(innerWidth, innerHeight);
        labelRenderer.setSize(innerWidth, innerHeight);
    });
}
