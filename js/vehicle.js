/**
 * vehicle.js
 * Assembles the AMR (Autonomous Mobile Robot) — the central character of the
 * portfolio. The vehicle is built from scratch using Three.js primitives:
 * body, wheel assemblies, LiDAR spinner, cameras, antennas, and operator screen.
 *
 * All animated sub-parts are returned so the animation loop can drive them
 * without holding references to internal implementation details.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ── PROCEDURAL TEXTURES ────────────────────────────────────────────────────────

function noiseTex(size, intensity, repeat) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#888'; ctx.fillRect(0, 0, size, size);
    const d = ctx.getImageData(0, 0, size, size);
    for (let i = 0; i < d.data.length; i += 4) {
        const v = 128 + (Math.random() - 0.5) * intensity;
        d.data[i] = d.data[i+1] = d.data[i+2] = v;
    }
    ctx.putImageData(d, 0, 0);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(repeat, repeat);
    return t;
}

// ── SHARED VEHICLE MATERIALS ──────────────────────────────────────────────────

const matYellow   = new THREE.MeshStandardMaterial({ color: 0xffd500, roughness: 0.35, roughnessMap: noiseTex(256, 30, 8), metalness: 0.2 });
const matDark     = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.8, metalness: 0.1, bumpMap: noiseTex(256, 80, 5), bumpScale: 0.003 });
const matBlack    = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
const matGlass    = new THREE.MeshPhysicalMaterial({ color: 0x020202, roughness: 0.05, metalness: 0.9, clearcoat: 1.0 });
const matLightBar = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.0 });
const matTailLight= new THREE.MeshStandardMaterial({ color: 0xff0022, emissive: 0xff0022, emissiveIntensity: 2.0 });
const matStopRed  = new THREE.MeshStandardMaterial({ color: 0xcc0000, emissive: 0x550000, roughness: 0.4 });
const matAlu      = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.9, roughness: 0.2 });
const matMetal    = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8, roughness: 0.4 });

// ── SUB-BUILDERS ──────────────────────────────────────────────────────────────

function makeDecalTex() {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 128;
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, 1024, 128);
    ctx.font = 'bold 120px monospace';
    ctx.fillStyle = '#333';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText('A²', 50, 64);
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 16;
    return t;
}

function makePlateTex() {
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 64;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#0a0b0c'; ctx.fillRect(0, 0, 256, 64);
    ctx.strokeStyle = '#222'; ctx.lineWidth = 4; ctx.strokeRect(2, 2, 252, 60);
    ctx.fillStyle = '#444';
    ctx.beginPath(); ctx.arc(16, 32, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(240, 32, 4, 0, Math.PI * 2); ctx.fill();
    ctx.font = 'bold 32px monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffcc00'; ctx.shadowColor = '#ffcc00'; ctx.shadowBlur = 8;
    ctx.fillText('ATHAR', 128, 34);
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 16;
    return t;
}

function makeOpScreenTex() {
    const cv = document.createElement('canvas'); cv.width = 2048; cv.height = 1024;
    const ctx = cv.getContext('2d');
    ctx.scale(2, 2);
    ctx.fillStyle = '#050508'; ctx.fillRect(0, 0, 1024, 512);
    ctx.fillStyle = '#ffcc00'; ctx.fillRect(0, 0, 1024, 60);
    ctx.fillStyle = '#000'; ctx.font = 'bold 36px monospace';
    ctx.fillText('A² // OPERATOR DISPLAY', 30, 42);
    ctx.strokeStyle = '#113344'; ctx.lineWidth = 2;
    for (let i = 0; i <= 450; i += 50) {
        ctx.beginPath(); ctx.moveTo(20, i + 80);  ctx.lineTo(470, i + 80); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(i + 20, 80);  ctx.lineTo(i + 20, 530); ctx.stroke();
    }
    ctx.strokeStyle = '#00ffcc'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(120, 160, 60, 0, Math.PI*2); ctx.stroke();
    ctx.strokeStyle = '#ffd500'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(120,256); ctx.lineTo(120,160); ctx.lineTo(180,90); ctx.stroke();
    ctx.fillStyle = '#00ffcc'; ctx.font = 'bold 18px monospace'; ctx.fillText('STATUS: NOMINAL', 260, 80);
    ctx.fillStyle = '#ffffff'; ctx.font = '14px monospace';
    ['MODE: AUTONOMOUS', 'SOC : 87%', 'ETA : 4 MIN'].forEach((txt, i) => ctx.fillText(txt, 260, 110 + i * 22));
    const t = new THREE.CanvasTexture(cv);
    t.anisotropy = 16;
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

// ── PUBLIC BUILDER ────────────────────────────────────────────────────────────

/**
 * buildVehicle(scene)
 * Constructs the full AMR model and adds it to the scene.
 * Returns refs to animated sub-parts so the loop can update them each frame.
 */
export function buildVehicle(scene) {
    const amrGroup         = new THREE.Group();
    const animatedCameras  = [];
    const spinningSensors  = [];
    const animatedAntennas = [];
    const animatedWheels   = [];

    function createCameraModule(x, y, z, rotY) {
        const g = new THREE.Group();
        g.position.set(x, y, z);
        g.rotation.y = rotY;
        g.add(new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.14, 0.02, 4, 0.01), matDark));
        const sticker = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.065, 32),
            new THREE.MeshStandardMaterial({ color: 0xffd500, roughness: 0.8 }));
        sticker.position.z = 0.011; g.add(sticker);
        const head = new THREE.Group(); head.position.z = 0.01;
        head.add(new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.08, 0.1, 4, 0.02), matDark));
        const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 16), matBlack);
        bezel.rotation.x = Math.PI/2; head.add(bezel);
        const lens = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16), matGlass);
        lens.position.z = 0.05; head.add(lens);
        const led = new THREE.Mesh(new THREE.CircleGeometry(0.008, 8),
            new THREE.MeshStandardMaterial({ color: 0x00ffcc, emissive: 0x00ffcc, emissiveIntensity: 2 }));
        led.position.set(0.03, 0.025, 0.051); head.add(led);
        g.add(head);
        animatedCameras.push({ head, phase: Math.random() * Math.PI * 2 });
        return g;
    }

    function createEmergencyStop(x, y, z) {
        const g = new THREE.Group(); g.position.set(x, y, z);
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), matYellow));
        const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 16), matBlack); btn.position.y = 0.02; g.add(btn);
        const mush = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), matStopRed); mush.position.y = 0.04; g.add(mush);
        return g;
    }

    function createEarAntenna(x, y, z, tiltZ) {
        const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = tiltZ;
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.06, 16), matDark));
        const pivot = new THREE.Group(); pivot.position.y = 0.03;
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.008, 0.6, 8), matBlack); mast.position.y = 0.3; pivot.add(mast);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16),
            new THREE.MeshStandardMaterial({ color: 0x00eeff, emissive: 0x00eeff, emissiveIntensity: 2.5 }));
        tip.position.y = 0.6; pivot.add(tip);
        g.add(pivot);
        animatedAntennas.push({ pivot, phaseX: Math.random() * Math.PI * 2, phaseZ: Math.random() * Math.PI * 2, baseLean: 0.1 });
        return g;
    }

    function createWheelAssembly(x, y, z) {
        const isLeft = x > 0;
        const wg = new THREE.Group(); wg.position.set(x, y, z);
        const archLip = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 16, 32, Math.PI), matDark);
        archLip.rotation.y = Math.PI/2; archLip.position.set(isLeft ? 0.08 : -0.08, 0, 0); wg.add(archLip);
        const archFill = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.18, 32, 1, false, 0, Math.PI), matDark);
        archFill.rotation.z = Math.PI/2; wg.add(archFill);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.25, 16), matAlu);
        col.position.set(isLeft ? -0.15 : 0.15, 0.1, 0); wg.add(col);
        const steerM = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 16), matBlack);
        steerM.position.set(isLeft ? -0.15 : 0.15, 0.25, 0); wg.add(steerM);
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 16), matMetal);
        axle.rotation.z = Math.PI/2; axle.position.set(isLeft ? -0.05 : 0.05, 0, 0); wg.add(axle);
        const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 16), matAlu);
        hubM.rotation.z = Math.PI/2; hubM.position.x = isLeft ? -0.1 : 0.1; wg.add(hubM);
        const spinPivot = new THREE.Group();
        const wheelG = new THREE.Group();
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.22, 32), matBlack);
        tire.castShadow = true; wheelG.add(tire);
        wheelG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 32), matDark));
        const dg = new THREE.Group(); dg.position.y = 0.12;
        const ring = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 32), matYellow);
        ring.rotation.x = Math.PI/2; dg.add(ring);
        dg.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), matYellow));
        for (let i = 0; i < 10; i++) {
            const a = (i/10) * Math.PI * 2;
            const spoke = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.01, 0.14, 2, 0.01), matYellow);
            spoke.position.set(Math.cos(a) * 0.15, 0, Math.sin(a) * 0.15);
            spoke.rotation.y = -a; dg.add(spoke);
        }
        wheelG.add(dg);
        wheelG.rotation.z = isLeft ? -Math.PI/2 : Math.PI/2;
        spinPivot.add(wheelG);
        wg.add(spinPivot);
        amrGroup.add(wg);
        animatedWheels.push(spinPivot);
    }

    // ── BODY ──────────────────────────────────────────────────────────────────
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.4, 1.45, 2.3, 16, 0.35), matYellow);
    body.position.set(0, 1.05, 0); body.castShadow = true; amrGroup.add(body);

    const skirt = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.25, 2.32, 16, 0.1), matDark);
    skirt.position.set(0, 0.45, 0); amrGroup.add(skirt);

    const sidePanel = new THREE.Mesh(new RoundedBoxGeometry(1.41, 1.1, 1.4, 8, 0.1), matYellow);
    sidePanel.position.set(0, 1.1, 0); amrGroup.add(sidePanel);

    const decalMat = new THREE.MeshStandardMaterial({ map: makeDecalTex(), transparent: true, roughness: 0.6, metalness: 0.1, depthWrite: false });
    const decalGeo = new THREE.PlaneGeometry(1.1, 0.14);
    const decalL = new THREE.Mesh(decalGeo, decalMat); decalL.position.set( 0.706, 0.65, 0); decalL.rotation.y =  Math.PI/2; amrGroup.add(decalL);
    const decalR = new THREE.Mesh(decalGeo, decalMat); decalR.position.set(-0.706, 0.65, 0); decalR.rotation.y = -Math.PI/2; amrGroup.add(decalR);

    amrGroup.add(createEmergencyStop(-0.45, 1.76,  0.8));
    amrGroup.add(createEmergencyStop( 0.45, 1.76, -0.8));

    // ── FRONT FASCIA ──────────────────────────────────────────────────────────
    const plateTex = makePlateTex();
    const plateMat = new THREE.MeshStandardMaterial({ map: plateTex, emissiveMap: plateTex, emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.4, metalness: 0.6 });
    const plateGeo = new RoundedBoxGeometry(0.35, 0.1, 0.02, 2, 0.01);

    const frontGroup = new THREE.Group();
    frontGroup.position.set(0, 1.05, 1.0); frontGroup.rotation.x = -0.06;
    frontGroup.add(new THREE.Mesh(new RoundedBoxGeometry(1.38, 1.25, 0.4, 16, 0.2), matDark));
    const frontPlate = new THREE.Mesh(plateGeo, plateMat); frontPlate.position.set(0, -0.62, 0.215); frontGroup.add(frontPlate);
    const frontScreen = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.9, 0.42, 12, 0.15), matGlass);
    frontScreen.position.set(0, 0.1, 0.05); frontGroup.add(frontScreen);

    const eyesGroup = new THREE.Group(); eyesGroup.position.set(0, 0.15, 0.265);
    const eyeGeo = new THREE.CapsuleGeometry(0.06, 0.08, 4, 16);
    const eyeMat = new THREE.MeshStandardMaterial({ color: 0x00eeff, emissive: 0x00eeff, emissiveIntensity: 2.5 });
    const eyeL = new THREE.Mesh(eyeGeo, eyeMat); eyeL.position.set( 0.25, 0, 0); eyeL.scale.z = 0.2; eyesGroup.add(eyeL);
    const eyeR = new THREE.Mesh(eyeGeo, eyeMat); eyeR.position.set(-0.25, 0, 0); eyeR.scale.z = 0.2; eyesGroup.add(eyeR);
    frontGroup.add(eyesGroup);

    const lightBar = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.05, 0.45, 4, 0.02), matLightBar);
    lightBar.position.set(0, -0.22, 0.06); frontGroup.add(lightBar);
    frontGroup.add(createCameraModule(0, 0.5, 0.22, 0));
    frontGroup.add(createEarAntenna( 0.55, 0.58, 0.1, -0.4));
    frontGroup.add(createEarAntenna(-0.55, 0.58, 0.1,  0.4));
    amrGroup.add(frontGroup);

    // ── REAR / OPERATOR SCREEN ────────────────────────────────────────────────
    const rearGroup = new THREE.Group();
    rearGroup.position.set(0, 1.05, -1.0); rearGroup.rotation.x = 0.04;
    rearGroup.add(new THREE.Mesh(new RoundedBoxGeometry(1.38, 1.25, 0.4, 16, 0.2), matDark));
    const rearPlate = new THREE.Mesh(plateGeo, plateMat);
    rearPlate.position.set(0, -0.62, -0.215); rearPlate.rotation.y = Math.PI; rearGroup.add(rearPlate);
    const screenBezel = new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.6, 0.05, 4, 0.02), matBlack);
    screenBezel.position.set(0, 0, -0.2); rearGroup.add(screenBezel);
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissiveMap: makeOpScreenTex(), emissive: 0xffffff, emissiveIntensity: 1.0, roughness: 0.1 });
    const screenFace = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.55), screenMat);
    screenFace.rotation.y = Math.PI; screenFace.position.set(0, 0, -0.226); rearGroup.add(screenFace);
    const tailBar = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.05, 0.42, 4, 0.02), matTailLight);
    tailBar.position.set(0, -0.45, -0.05); rearGroup.add(tailBar);
    rearGroup.add(createCameraModule(0, 0.48, -0.22, Math.PI));
    amrGroup.add(rearGroup);

    // ── LIDAR TURRET ──────────────────────────────────────────────────────────
    const lidarGroup = new THREE.Group(); lidarGroup.position.set(0, 1.77, 0);
    lidarGroup.add(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.04, 0.3, 8, 0.02), matDark));
    const staticNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 32), matDark);
    staticNeck.position.y = 0.05; lidarGroup.add(staticNeck);
    const spinningHead = new THREE.Group(); spinningHead.position.y = 0.14;
    spinningHead.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 32), matBlack));
    const laserWin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.092, 0.092, 0.08, 32, 1, false, 0, Math.PI * 0.6),
        new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.9 })
    );
    laserWin.rotation.y = -Math.PI * 0.3; spinningHead.add(laserWin);
    for (let i = 0; i < 4; i++) {
        const em = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.008, 0.015),
            new THREE.MeshStandardMaterial({ color: 0x00ffcc, emissive: 0x00ffcc, emissiveIntensity: 2 }));
        em.position.set(0, -0.03 + i * 0.02, 0.088); spinningHead.add(em);
    }
    lidarGroup.add(spinningHead);
    spinningSensors.push(spinningHead);
    amrGroup.add(lidarGroup);

    // Side cameras
    amrGroup.add(createCameraModule( 0.71, 1.45, 0,  Math.PI/2));
    amrGroup.add(createCameraModule(-0.71, 1.45, 0, -Math.PI/2));

    // Four-wheel drive layout
    createWheelAssembly( 0.78, 0.4,  1.0);
    createWheelAssembly(-0.78, 0.4,  1.0);
    createWheelAssembly( 0.78, 0.4, -1.0);
    createWheelAssembly(-0.78, 0.4, -1.0);

    amrGroup.scale.set(0.75, 0.75, 0.75);
    scene.add(amrGroup);

    return {
        amrGroup,
        eyesGroup,
        animatedCameras,
        spinningSensors,
        animatedAntennas,
        animatedWheels,
    };
}
