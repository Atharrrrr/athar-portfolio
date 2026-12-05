/**
 * hardware.js
 * Builds the x-ray hardware scene: a ghost-transparent replica of the AMR
 * mounted on a rotating display disk, exposing the internal wiring harness,
 * battery, ECU, and electro-mechanical sub-systems.
 *
 * This scene is a visual metaphor for understanding the vehicle from the
 * inside out — the same approach applied to the real hardware work.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ── SEMI-TRANSPARENT SHELL MATERIALS ──────────────────────────────────────────
// Shell materials are translucent so internal components are visible through them
const hwShellY = new THREE.MeshStandardMaterial({ color: 0xffd500, roughness: 0.1,  metalness: 0.4, transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });
const hwShellD = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.8,  metalness: 0.1, transparent: true, opacity: 0.15, depthWrite: false, side: THREE.DoubleSide });
const hwBlack  = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9  });
const hwYellow = new THREE.MeshStandardMaterial({ color: 0xffd500, roughness: 0.35, metalness: 0.2 });
const hwAlu    = new THREE.MeshStandardMaterial({ color: 0xaaaaaa, metalness: 0.9,  roughness: 0.2 });
const hwMetal  = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.8,  roughness: 0.4 });
const hwDark   = new THREE.MeshStandardMaterial({ color: 0x222428, roughness: 0.8,  metalness: 0.1 });
const hwGlass  = new THREE.MeshPhysicalMaterial({ color: 0x020202, roughness: 0.05, metalness: 0.9, clearcoat: 1.0 });
const hwWireHV = new THREE.MeshStandardMaterial({ color: 0xff5500, roughness: 0.5,  metalness: 0.1 }); // High-voltage power
const hwWireD  = new THREE.MeshStandardMaterial({ color: 0x0088ff, roughness: 0.5,  metalness: 0.1 }); // Data / comms
const hwEyeMat = new THREE.MeshStandardMaterial({ color: 0x00eeff, emissive: 0x00eeff, emissiveIntensity: 2.5 });
const hwLightB = new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 2.0 });
const hwTailL  = new THREE.MeshStandardMaterial({ color: 0xff0022, emissive: 0xff0022, emissiveIntensity: 2.0 });
const hwStopR  = new THREE.MeshStandardMaterial({ color: 0xcc0000, emissive: 0x550000, roughness: 0.4 });

// ── HELPERS ───────────────────────────────────────────────────────────────────

/** Smooth tube along a CatmullRom spline — used for visible wiring routes */
function xWire(pts, mat, r = 0.012) {
    return new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, r, 7, false),
        mat
    );
}

function xCamMod(x, y, z, rotY) {
    const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rotY;
    g.add(new THREE.Mesh(new RoundedBoxGeometry(0.14, 0.14, 0.02, 4, 0.01), hwDark));
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.052, 0.065, 32),
        new THREE.MeshStandardMaterial({ color: 0xffd500, roughness: 0.8 }));
    ring.position.z = 0.011; g.add(ring);
    const head = new THREE.Group(); head.position.z = 0.01;
    head.add(new THREE.Mesh(new RoundedBoxGeometry(0.1, 0.08, 0.1, 4, 0.02), hwDark));
    const bezel = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 16), hwBlack);
    bezel.rotation.x = Math.PI/2; head.add(bezel);
    const lens = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16), hwGlass);
    lens.position.z = 0.05; head.add(lens); g.add(head);
    return g;
}

function xEmStop(x, y, z) {
    const g = new THREE.Group(); g.position.set(x, y, z);
    g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.04, 16), hwYellow));
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.04, 16), hwBlack); btn.position.y = 0.02; g.add(btn);
    const mush = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 16), hwStopR); mush.position.y = 0.04; g.add(mush);
    return g;
}

// ── PUBLIC BUILDER ────────────────────────────────────────────────────────────

/**
 * buildHardware(scene)
 * Returns the hardware group and all objects the animation loop animates:
 * the rotating display disk, LiDAR spinner, wheel pivots, and blinking ECU LEDs.
 */
export function buildHardware(scene) {
    const hardwareGroup = new THREE.Group();
    scene.add(hardwareGroup);
    hardwareGroup.visible = false;

    const hwFloor = new THREE.Mesh(new THREE.PlaneGeometry(300, 300),
        new THREE.MeshStandardMaterial({ color: 0xf0f3f7, roughness: 0.8, metalness: 0.0 }));
    hwFloor.rotation.x = -Math.PI/2; hardwareGroup.add(hwFloor);

    const hwGrid = new THREE.GridHelper(200, 80, 0xd0d8e4, 0xd0d8e4);
    hwGrid.position.y = 0.001; hardwareGroup.add(hwGrid);

    // Presentation disk — rotates slowly to reveal all sides of the vehicle
    const diskGroup = new THREE.Group(); hardwareGroup.add(diskGroup);

    const diskBaseMat = new THREE.MeshStandardMaterial({ color: 0xdde3ea, metalness: 0.3, roughness: 0.45 });
    const diskMesh = new THREE.Mesh(new THREE.CylinderGeometry(5.0, 5.1, 0.10, 72), diskBaseMat);
    diskMesh.position.y = 0.05; diskGroup.add(diskMesh);

    const diskRingMat = new THREE.MeshStandardMaterial({ color: 0xffd500, emissive: 0xffd500, emissiveIntensity: 0.3, metalness: 0.4 });
    const diskRing = new THREE.Mesh(new THREE.TorusGeometry(4.85, 0.065, 8, 72), diskRingMat);
    diskRing.rotation.x = Math.PI/2; diskRing.position.y = 0.10; diskGroup.add(diskRing);

    const diskInnerRing = new THREE.Mesh(new THREE.TorusGeometry(3.5, 0.025, 8, 72),
        new THREE.MeshStandardMaterial({ color: 0xb0bcc8, metalness: 0.3, roughness: 0.5 }));
    diskInnerRing.rotation.x = Math.PI/2; diskInnerRing.position.y = 0.102; diskGroup.add(diskInnerRing);

    for (let i = 0; i < 12; i++) {
        const a = (i/12) * Math.PI * 2;
        const pts = [new THREE.Vector3(0, 0.102, 0), new THREE.Vector3(Math.cos(a)*4.8, 0.102, Math.sin(a)*4.8)];
        diskGroup.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),
            new THREE.LineBasicMaterial({ color: 0xb0bcc8, transparent: true, opacity: 0.45 })));
    }

    // Ghost vehicle — scaled at 1.25 so it's prominent on the disk
    const xrayGroup = new THREE.Group();
    xrayGroup.position.y = 0.10; xrayGroup.scale.setScalar(1.25); diskGroup.add(xrayGroup);

    // ── SHELL (transparent) ────────────────────────────────────────────────────
    const xBody  = new THREE.Mesh(new RoundedBoxGeometry(1.4, 1.45, 2.3, 16, 0.35), hwShellY); xBody.position.set(0, 1.05, 0); xrayGroup.add(xBody);
    const xSkirt = new THREE.Mesh(new RoundedBoxGeometry(1.42, 0.25, 2.32, 16, 0.1), hwShellD); xSkirt.position.set(0, 0.45, 0); xrayGroup.add(xSkirt);

    // Front fascia
    const xFrontG = new THREE.Group(); xFrontG.position.set(0, 1.05, 1.0); xFrontG.rotation.x = -0.06;
    xFrontG.add(new THREE.Mesh(new RoundedBoxGeometry(1.38, 1.25, 0.4, 16, 0.2), hwShellD));
    const xFScreen = new THREE.Mesh(new RoundedBoxGeometry(1.25, 0.9, 0.42, 12, 0.15), hwGlass); xFScreen.position.set(0, 0.1, 0.05); xFrontG.add(xFScreen);
    const xEyeGp = new THREE.Group(); xEyeGp.position.set(0, 0.15, 0.265);
    const xEGeo = new THREE.CapsuleGeometry(0.06, 0.08, 4, 16);
    [0.25, -0.25].forEach(ex => { const e = new THREE.Mesh(xEGeo, hwEyeMat); e.position.x = ex; e.scale.z = 0.2; xEyeGp.add(e); });
    xFrontG.add(xEyeGp);
    const xLBar = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.05, 0.45, 4, 0.02), hwLightB); xLBar.position.set(0, -0.22, 0.06); xFrontG.add(xLBar);
    xFrontG.add(xCamMod(0, 0.5, 0.22, 0));
    // Antennas — same pivot structure as the main vehicle for animation compatibility
    const hwAntennaAnims = [];
    function xEarAntenna(x, y, z, tiltZ) {
        const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.z = tiltZ;
        g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.06, 16), hwDark));
        const pivot = new THREE.Group(); pivot.position.y = 0.03;
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.003, 0.008, 0.6, 8), hwBlack); mast.position.y = 0.3; pivot.add(mast);
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.025, 16, 16),
            new THREE.MeshStandardMaterial({ color: 0x00eeff, emissive: 0x00eeff, emissiveIntensity: 2.5 }));
        tip.position.y = 0.6; pivot.add(tip); g.add(pivot);
        hwAntennaAnims.push({ pivot, phaseX: Math.random()*Math.PI*2, phaseZ: Math.random()*Math.PI*2, baseLean: 0.1 });
        return g;
    }
    xFrontG.add(xEarAntenna( 0.55, 0.58, 0.1, -0.4));
    xFrontG.add(xEarAntenna(-0.55, 0.58, 0.1,  0.4));
    xrayGroup.add(xFrontG);

    // Rear panel
    const xRearG = new THREE.Group(); xRearG.position.set(0, 1.05, -1.0); xRearG.rotation.x = 0.04;
    xRearG.add(new THREE.Mesh(new RoundedBoxGeometry(1.38, 1.25, 0.4, 16, 0.2), hwShellD));
    const xScrCvs = document.createElement('canvas'); xScrCvs.width = 512; xScrCvs.height = 256;
    const xScrCtx = xScrCvs.getContext('2d');
    xScrCtx.fillStyle = '#050508'; xScrCtx.fillRect(0, 0, 512, 256);
    xScrCtx.fillStyle = '#ffd500'; xScrCtx.fillRect(0, 0, 512, 32);
    xScrCtx.fillStyle = '#000'; xScrCtx.font = 'bold 20px monospace'; xScrCtx.fillText('A² // OPERATOR DISPLAY', 14, 22);
    xScrCtx.strokeStyle = '#113344'; xScrCtx.lineWidth = 1;
    for (let i = 0; i < 256; i += 24) { xScrCtx.beginPath(); xScrCtx.moveTo(0, i+32); xScrCtx.lineTo(512, i+32); xScrCtx.stroke(); }
    xScrCtx.strokeStyle = '#00ffcc'; xScrCtx.lineWidth = 1.5; xScrCtx.beginPath(); xScrCtx.arc(120, 160, 60, 0, Math.PI*2); xScrCtx.stroke();
    xScrCtx.strokeStyle = '#ffd500'; xScrCtx.lineWidth = 3; xScrCtx.beginPath(); xScrCtx.moveTo(120,256); xScrCtx.lineTo(120,160); xScrCtx.lineTo(180,90); xScrCtx.stroke();
    xScrCtx.fillStyle = '#00ffcc'; xScrCtx.font = 'bold 18px monospace'; xScrCtx.fillText('STATUS: NOMINAL', 260, 80);
    xScrCtx.fillStyle = '#ffffff'; xScrCtx.font = '14px monospace';
    ['MODE: AUTONOMOUS','SOC : 87%','ETA : 4 MIN'].forEach((txt,i) => xScrCtx.fillText(txt, 260, 110+i*22));
    const xScrTex = new THREE.CanvasTexture(xScrCvs); xScrTex.colorSpace = THREE.SRGBColorSpace;
    const xScrM = new THREE.MeshStandardMaterial({ color:0, emissiveMap:xScrTex, emissive:0xffffff, emissiveIntensity:1, roughness:0.1 });
    xRearG.add(new THREE.Mesh(new RoundedBoxGeometry(1.0, 0.6, 0.05, 4, 0.02), hwBlack));
    const xScrFace = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.55), xScrM);
    xScrFace.rotation.y = Math.PI; xScrFace.position.set(0, 0, -0.226); xRearG.add(xScrFace);
    const xTailBar = new THREE.Mesh(new RoundedBoxGeometry(1.15, 0.05, 0.42, 4, 0.02), hwTailL);
    xTailBar.position.set(0, -0.45, -0.05); xRearG.add(xTailBar);
    xRearG.add(xCamMod(0, 0.48, -0.22, Math.PI));
    xrayGroup.add(xRearG);

    // LiDAR turret — spins independently
    const xLidarG = new THREE.Group(); xLidarG.position.set(0, 1.77, 0);
    xLidarG.add(new THREE.Mesh(new RoundedBoxGeometry(0.3, 0.04, 0.3, 8, 0.02), hwDark));
    const xLNeck = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.06, 32), hwDark); xLNeck.position.y = 0.05; xLidarG.add(xLNeck);
    const hwLidarSpin = new THREE.Group(); hwLidarSpin.position.y = 0.14;
    hwLidarSpin.add(new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.12, 32), hwBlack));
    const hwLWin = new THREE.Mesh(
        new THREE.CylinderGeometry(0.092, 0.092, 0.08, 32, 1, false, 0, Math.PI*0.6),
        new THREE.MeshStandardMaterial({ color: 0x050505, roughness: 0.05, metalness: 0.9 }));
    hwLWin.rotation.y = -Math.PI*0.3; hwLidarSpin.add(hwLWin);
    for (let i = 0; i < 4; i++) {
        const em = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.008, 0.015),
            new THREE.MeshStandardMaterial({ color: 0x00ffcc, emissive: 0x00ffcc, emissiveIntensity: 2 }));
        em.position.set(0, -0.03 + i*0.02, 0.088); hwLidarSpin.add(em);
    }
    xLidarG.add(hwLidarSpin); xrayGroup.add(xLidarG);

    xrayGroup.add(xCamMod( 0.71, 1.45, 0,  Math.PI/2));
    xrayGroup.add(xCamMod(-0.71, 1.45, 0, -Math.PI/2));
    xrayGroup.add(xEmStop(-0.45, 1.76,  0.8));
    xrayGroup.add(xEmStop( 0.45, 1.76, -0.8));

    // ── WHEEL ASSEMBLIES ───────────────────────────────────────────────────────
    const hwSpinWheels = [];
    function xWheelAssembly(x, y, z) {
        const isLeft = x > 0; const wg = new THREE.Group(); wg.position.set(x, y, z);
        const archLip = new THREE.Mesh(new THREE.TorusGeometry(0.48, 0.05, 16, 32, Math.PI), hwShellD);
        archLip.rotation.y = Math.PI/2; archLip.position.set(isLeft ? 0.08 : -0.08, 0, 0); wg.add(archLip);
        const archFill = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.18, 32, 1, false, 0, Math.PI), hwShellD);
        archFill.rotation.z = Math.PI/2; wg.add(archFill);
        const col = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.25, 16), hwAlu);
        col.position.set(isLeft ? -0.15 : 0.15, 0.1, 0); wg.add(col);
        const steerM = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.08, 16), hwBlack);
        steerM.position.set(isLeft ? -0.15 : 0.15, 0.25, 0); wg.add(steerM);
        const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 16), hwMetal);
        axle.rotation.z = Math.PI/2; axle.position.set(isLeft ? -0.05 : 0.05, 0, 0); wg.add(axle);
        const hubM = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 16), hwAlu);
        hubM.rotation.z = Math.PI/2; hubM.position.x = isLeft ? -0.1 : 0.1; wg.add(hubM);
        const spinPivot = new THREE.Group(); const wheelG = new THREE.Group();
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.22, 32), hwBlack); tire.castShadow = true; wheelG.add(tire);
        wheelG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.24, 32), hwDark));
        const detG = new THREE.Group(); detG.position.y = 0.12;
        const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.012, 8, 32), hwYellow); ring2.rotation.x = Math.PI/2; detG.add(ring2);
        detG.add(new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 16), hwYellow));
        const spokeG = new RoundedBoxGeometry(0.035, 0.01, 0.14, 2, 0.01);
        for (let i = 0; i < 10; i++) {
            const a = (i/10)*Math.PI*2;
            const sp = new THREE.Mesh(spokeG, hwYellow); sp.position.set(Math.cos(a)*0.15, 0, Math.sin(a)*0.15); sp.rotation.y = -a; detG.add(sp);
        }
        wheelG.add(detG); wheelG.rotation.z = isLeft ? -Math.PI/2 : Math.PI/2;
        spinPivot.add(wheelG); wg.add(spinPivot); xrayGroup.add(wg); hwSpinWheels.push(spinPivot);
    }
    xWheelAssembly( 0.78, 0.4,  1.0); xWheelAssembly(-0.78, 0.4,  1.0);
    xWheelAssembly( 0.78, 0.4, -1.0); xWheelAssembly(-0.78, 0.4, -1.0);

    // ── INTERNAL COMPONENTS ────────────────────────────────────────────────────
    const xBattery = new THREE.Mesh(new RoundedBoxGeometry(1.1, 0.15, 1.9, 8, 0.02), hwMetal);
    xBattery.position.set(0, 0.25, 0); xrayGroup.add(xBattery);

    [-0.4, 0.4].forEach(rx => {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.1), hwAlu);
        r.position.set(rx, 0.35, 0); xrayGroup.add(r);
    });

    // ECU with cooling fins and status LEDs
    const xECUG = new THREE.Group(); xECUG.position.set(0, 0.4, 0.2);
    xECUG.add(new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.1, 0.5, 4, 0.02), hwAlu));
    for (let i = -10; i <= 10; i++) {
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.02, 0.02), hwAlu);
        ridge.position.set(0, 0.06, i*0.02); xECUG.add(ridge);
    }
    const hwBlinkingLeds = [];
    for (let i = 0; i < 4; i++) {
        const lm = new THREE.MeshStandardMaterial({ color: 0x00ffcc, emissive: 0x00ffcc, emissiveIntensity: 2 });
        const led = new THREE.Mesh(new THREE.SphereGeometry(0.008, 8, 8), lm);
        led.position.set(0.15 - i*0.03, 0.06, 0.23); xECUG.add(led);
        hwBlinkingLeds.push({ mesh: led, speed: 1 + Math.random()*5, offset: Math.random()*Math.PI*2 });
    }
    xrayGroup.add(xECUG);

    // Wiring harness — routed from ECU to each wheel motor
    const xWheelCoords = [{x:0.78,y:0.4,z:1.0},{x:-0.78,y:0.4,z:1.0},{x:0.78,y:0.4,z:-1.0},{x:-0.78,y:0.4,z:-1.0}];
    xWheelCoords.forEach((pos, idx) => {
        const sx = idx % 2 === 0 ? 0.2 : -0.2;
        const hv = [
            new THREE.Vector3(sx, 0.4, 0.2),
            new THREE.Vector3(sx*1.5, 0.3, pos.z*0.5),
            new THREE.Vector3(pos.x > 0 ? pos.x-0.2 : pos.x+0.2, pos.y, pos.z)
        ];
        xrayGroup.add(xWire(hv, hwWireHV, 0.015));
        xrayGroup.add(xWire(hv.map(p => new THREE.Vector3(p.x, p.y+0.03, p.z-0.02)), hwWireD, 0.008));
    });
    // Data cable from ECU to operator screen
    xrayGroup.add(xWire([
        new THREE.Vector3(0, 0.4, 0),
        new THREE.Vector3(0, 0.35, -0.4),
        new THREE.Vector3(0.1, 0.5, -0.8),
        new THREE.Vector3(0, 1.05, -0.9)
    ], hwWireD, 0.012));

    return {
        hardwareGroup,
        diskGroup,
        xrayGroup,
        hwFloors: [hwFloor, hwGrid],
        hwLidarSpin,
        hwSpinWheels,
        hwBlinkingLeds,
        hwAntennaAnims,
    };
}
