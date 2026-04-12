/**
 * main.js
 * Entry point. Sets up the Three.js renderer, camera, lights, and scene,
 * then delegates environment construction to the domain modules.
 * Finally starts the animation loop and wires the view tracker.
 *
 * Module dependency graph:
 *   main.js
 *   ├── scene-data.js   (constants, detection table)
 *   ├── factory.js      (warehouse, workers, LiDAR cloud, YOLO boxes)
 *   ├── vehicle.js      (AMR mesh + animated sub-parts)
 *   ├── outdoor.js      (road, GPS, planning overlay)
 *   ├── hardware.js     (x-ray display disk)
 *   ├── simulation.js   (free-drive mode)
 *   └── animation.js    (scroll-driven loop)
 */

import * as THREE from 'three';
import { OrbitControls }              from 'three/addons/controls/OrbitControls.js';
import { CSS2DRenderer }              from 'three/addons/renderers/CSS2DRenderer.js';
import { buildFactory }               from './factory.js';
import { buildVehicle }               from './vehicle.js';
import { buildOutdoor }               from './outdoor.js';
import { buildHardware }              from './hardware.js';
import { initSimulation }             from './simulation.js';
import { startLoop }                  from './animation.js';
import { BG_LIGHT }                   from './scene-data.js';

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

// ── INFINITY SCENE (contact / final section) ──────────────────────────────────
// Floating reflective tiles that drift slowly — acts as a visual rest after the
// technical scenes, drawing attention back to the contact panel
const infinityGroup = new THREE.Group();
scene.add(infinityGroup);
infinityGroup.visible = false;

const infFloor = new THREE.Mesh(
    new THREE.PlaneGeometry(1000, 1000),
    new THREE.MeshStandardMaterial({ color: 0xccd6e0, roughness: 0.8, metalness: 0.1 })
);
infFloor.rotation.x = -Math.PI / 2;
infFloor.position.y = -2;
infFloor.receiveShadow = true;
infinityGroup.add(infFloor);

const infDistantLight = new THREE.PointLight(0xffffff, 800, 500);
infDistantLight.position.set(0, 10, -150);
infinityGroup.add(infDistantLight);
infinityGroup.add(new THREE.AmbientLight(0xffffff, 1.2));

for (let i = 0; i < 15; i++) {
    const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(2, 0.1, 2),
        new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2, metalness: 0.8 })
    );
    mesh.position.set((Math.random()-0.5)*60, -1 + Math.random()*4, -30 - Math.random()*80);
    mesh.rotation.set(Math.random()*Math.PI, Math.random()*Math.PI, 0);
    mesh.userData = {
        rotSpeedX:  (Math.random()-0.5)*0.02,
        rotSpeedY:  (Math.random()-0.5)*0.02,
        floatSpeed: 0.5 + Math.random()*1.5,
        baseY:      mesh.position.y,
    };
    infinityGroup.add(mesh);
}

// ── BUILD SCENES ──────────────────────────────────────────────────────────────
const factory  = buildFactory(scene);
const vehicle  = buildVehicle(scene);
const outdoor  = buildOutdoor(scene);
const hardware = buildHardware(scene);

// ── TEXT OVERLAY ELEMENTS ─────────────────────────────────────────────────────
const overlayEls = {
    bioEl:     document.getElementById('bio'),
    s2El:      document.getElementById('section2'),
    s3El:      document.getElementById('section3'),
    s4El:      document.getElementById('section4'),
    s5El:      document.getElementById('section5'),
    s6El:      document.getElementById('section6'),
    s7El:      document.getElementById('section7'),
    s8El:      document.getElementById('section8'),
    contactEl: document.getElementById('contact'),
};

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
    overlayEls,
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
    sim,
    ...overlayEls,
});

// ── RESIZE HANDLER ────────────────────────────────────────────────────────────
window.addEventListener('resize', () => {
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(innerWidth, innerHeight);
    labelRenderer.setSize(innerWidth, innerHeight);
});

