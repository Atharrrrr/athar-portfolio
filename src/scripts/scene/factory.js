/**
 * factory.js
 * Builds the indoor warehouse/factory environment:
 * - Procedural floor, walls, pillars, lights
 * - Storage racks, workbenches, consoles, conveyors, robot arms
 * - Animated factory workers
 * - LiDAR point cloud (surface-sampled from geometry)
 * - YOLO-style detection bounding boxes + CSS2D labels
 *
 * Exports the assembled group and all objects the animation loop needs to
 * reference: opacity-controlled materials, detection overlays, worker state.
 */

import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CSS2DObject }        from 'three/addons/renderers/CSS2DRenderer.js';
import { SEM, SEM_DEFAULT_RGB, DETECTIONS } from './scene-data.js';

// ── PROCEDURAL TEXTURES ────────────────────────────────────────────────────────

function noiseTex(size, intensity, repeat) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = size;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#888';
    ctx.fillRect(0, 0, size, size);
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

function createFactoryFloorTex(rx = 20, ry = 20) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1024;
    const ctx = cv.getContext('2d');
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(0, 0, 1024, 1024);
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 1024; i += 256) {
        ctx.beginPath(); ctx.moveTo(i, 0);    ctx.lineTo(i, 1024); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, i);    ctx.lineTo(1024, i); ctx.stroke();
    }
    // Safety lane markings
    ctx.strokeStyle = '#ffaa00';
    ctx.lineWidth = 8;
    ctx.setLineDash([32, 32]);
    ctx.beginPath(); ctx.moveTo(384, 0); ctx.lineTo(384, 1024); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(640, 0); ctx.lineTo(640, 1024); ctx.stroke();
    ctx.setLineDash([]);
    const t = new THREE.CanvasTexture(cv);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(rx, ry);
    return t;
}

// ── SHARED MATERIALS ──────────────────────────────────────────────────────────

const rackMat    = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.6, roughness: 0.5 });
const crateMat   = new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.8 });
const crateAccMat= new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.7 });
const barrelMat  = new THREE.MeshStandardMaterial({ color: 0x0284c7, metalness: 0.4, roughness: 0.6 });
const palletMat  = new THREE.MeshStandardMaterial({ color: 0x8b5a2b, roughness: 0.9 });
const bollardMat = new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.5 });
const equipMat   = new THREE.MeshStandardMaterial({ color: 0xef4444 });
const robotArmMat= new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.4, metalness: 0.1 });
const conveyorMat= new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.7, metalness: 0.5 });
const pillarMat  = new THREE.MeshStandardMaterial({ color: 0xd1d5db, roughness: 0.6 });
const wallMat    = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 });

// ── FURNITURE BUILDERS ────────────────────────────────────────────────────────

function createStorageRack(x, y, z) {
    const g = new THREE.Group(); g.userData.kind = 'rack';
    g.position.set(x, y, z);
    for (let i = 0; i < 4; i++) {
        const shelf = new THREE.Mesh(new THREE.BoxGeometry(4, 0.1, 1.2), rackMat);
        shelf.position.y = 0.3 + i * 1.2;
        shelf.castShadow = shelf.receiveShadow = true;
        g.add(shelf);
        for (let b = 0; b < 4; b++) {
            const r = Math.random();
            if (r > 0.4) {
                const ix = -1.5 + b * 1.0;
                if (r > 0.8) {
                    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.7, 16), barrelMat);
                    barrel.position.set(ix, shelf.position.y + 0.4, 0);
                    barrel.castShadow = true;
                    g.add(barrel);
                } else {
                    const bw = 0.5 + Math.random() * 0.4;
                    const bh = 0.5 + Math.random() * 0.5;
                    const bd = 0.5 + Math.random() * 0.4;
                    const box = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), Math.random() > 0.7 ? crateAccMat : crateMat);
                    box.position.set(ix, shelf.position.y + bh / 2 + 0.05, 0);
                    box.castShadow = true;
                    g.add(box);
                }
            }
        }
    }
    const postGeo = new THREE.BoxGeometry(0.1, 4.2, 0.1);
    [[-1.9,-0.5],[1.9,-0.5],[-1.9,0.5],[1.9,0.5]].forEach(p => {
        const post = new THREE.Mesh(postGeo, rackMat);
        post.position.set(p[0], 2.1, p[1]);
        post.castShadow = true;
        g.add(post);
    });
    return g;
}

function createWorkbench(x, y, z, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'workbench';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const tableMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.6, metalness: 0.1 });
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.8, metalness: 0.5 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.1, 1.0), tableMat);
    top.position.y = 1.0;
    top.castShadow = top.receiveShadow = true;
    g.add(top);
    [[-1.1,-0.4],[1.1,-0.4],[-1.1,0.4],[1.1,0.4]].forEach(p => {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.0, 0.1), frameMat);
        leg.position.set(p[0], 0.5, p[1]);
        g.add(leg);
    });
    const panel = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.2, 0.05), frameMat);
    panel.position.set(0, 1.6, -0.45);
    g.add(panel);
    for (let i = 0; i < 15; i++) {
        const tool = new THREE.Mesh(
            new THREE.BoxGeometry(0.05, 0.15 + Math.random() * 0.1, 0.05),
            new THREE.MeshStandardMaterial({ color: Math.random() > 0.5 ? 0xef4444 : 0x111111 })
        );
        tool.position.set(-1.0 + Math.random() * 2.0, 1.3 + Math.random() * 0.6, -0.4);
        g.add(tool);
    }
    const screenMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00aaff, emissiveIntensity: 0.4 });
    const laptopBase = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.05, 0.4), frameMat);
    laptopBase.position.set(0.6, 1.05, -0.1);
    g.add(laptopBase);
    const laptopScreen = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.4, 0.05), screenMat);
    laptopScreen.position.set(0.6, 1.25, -0.25);
    laptopScreen.rotation.x = 0.2;
    g.add(laptopScreen);
    const toolbox = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.3, 0.4),
        new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.6, metalness: 0.2 }));
    toolbox.position.set(-0.8, 1.15, 0.0);
    g.add(toolbox);
    const motor = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.3, 16),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 }));
    motor.position.set(0, 1.2, 0.1);
    motor.rotation.x = Math.PI / 2;
    g.add(motor);
    return g;
}

function createConsole(x, y, z, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'console';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.0, 0.6),
        new THREE.MeshStandardMaterial({ color: 0x94a3b8, roughness: 0.6 }));
    base.position.y = 0.5;
    base.castShadow = base.receiveShadow = true;
    g.add(base);
    const screen = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.6, 0.1),
        new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0x00aaff, emissiveIntensity: 0.5 }));
    screen.position.set(0, 1.2, 0.1);
    screen.rotation.x = -0.3;
    g.add(screen);
    return g;
}

function createFloorPallet(x, y, z) {
    const g = new THREE.Group(); g.userData.kind = 'pallet';
    g.position.set(x, y, z);
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.15, 1.4), palletMat);
    base.position.y = 0.075;
    base.castShadow = base.receiveShadow = true;
    g.add(base);
    if (Math.random() > 0.5) {
        [[-0.35,-0.35],[0.35,-0.35],[-0.35,0.35],[0.35,0.35]].forEach(p => {
            const b = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.8, 16), barrelMat);
            b.position.set(p[0], 0.55, p[1]);
            b.castShadow = true;
            g.add(b);
        });
    } else {
        const box = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.0, 1.2), crateMat);
        box.position.y = 0.65;
        box.castShadow = true;
        g.add(box);
    }
    return g;
}

function createPalletJack(x, y, z, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'palletJack';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const forkMat = new THREE.MeshStandardMaterial({ color: 0x111111 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 0.3), equipMat);
    base.position.set(0, 0.25, 0); g.add(base);
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.2), equipMat);
    handle.position.set(0, 0.8, -0.2); handle.rotation.x = -Math.PI/6; g.add(handle);
    const fork1 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.2), forkMat);
    fork1.position.set(-0.15, 0.1, 0.75); g.add(fork1);
    const fork2 = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.1, 1.2), forkMat);
    fork2.position.set(0.15, 0.1, 0.75); g.add(fork2);
    return g;
}

function createConveyor(x, y, z, length, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'conveyor';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const beltMat = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, length), conveyorMat);
    frame.position.y = 0.3; g.add(frame);
    const belt = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.1, length - 0.1), beltMat);
    belt.position.y = 0.65; g.add(belt);
    for (let i = -length/2+1; i < length/2; i += 3) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.6, 0.1), conveyorMat);
        leg.position.set(0, 0.3, i);
        g.add(leg);
    }
    for (let i = -length/2+1; i < length/2-1; i += 1.5) {
        if (Math.random() > 0.4) {
            const box = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.5, 0.6), Math.random() > 0.5 ? crateMat : crateAccMat);
            box.position.set(0, 0.95, i + (Math.random() * 0.2 - 0.1));
            box.rotation.y = Math.random() * 0.2 - 0.1;
            box.castShadow = true;
            g.add(box);
        }
    }
    return g;
}

function createRobotArm(x, y, z, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'robotArm';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x334155 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.7, 0.4, 16), baseMat);
    base.position.y = 0.2; base.castShadow = true; g.add(base);
    const joint1 = new THREE.Mesh(new THREE.SphereGeometry(0.4, 16, 16), robotArmMat);
    joint1.position.y = 0.6; joint1.castShadow = true; g.add(joint1);
    const arm1 = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 1.4, 16), robotArmMat);
    arm1.position.set(0, 1.3, 0); arm1.castShadow = true; g.add(arm1);
    const joint2 = new THREE.Mesh(new THREE.SphereGeometry(0.3, 16, 16), robotArmMat);
    joint2.position.set(0, 2.0, 0); joint2.castShadow = true; g.add(joint2);
    const arm2 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.15, 1.2, 16), robotArmMat);
    arm2.position.set(0.4, 2.4, 0); arm2.rotation.z = -Math.PI/4; arm2.castShadow = true; g.add(arm2);
    const tool = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.4, 0.2), baseMat);
    tool.position.set(0.8, 2.8, 0); tool.rotation.z = -Math.PI/4; tool.castShadow = true; g.add(tool);
    return g;
}

function createFencePanel(x, y, z, w, rotY) {
    const g = new THREE.Group(); g.userData.kind = 'fence';
    g.position.set(x, y, z);
    g.rotation.y = rotY;
    const m = new THREE.MeshStandardMaterial({ color: 0xeab308 });
    const p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2), m); p1.position.set(-w/2, 0.6, 0); g.add(p1);
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.2), m); p2.position.set( w/2, 0.6, 0); g.add(p2);
    const r1 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), m); r1.position.set(0, 1.1, 0); g.add(r1);
    const r2 = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.05), m); r2.position.set(0, 0.5, 0); g.add(r2);
    return g;
}

// ── LIDAR POINT CLOUD SAMPLER ─────────────────────────────────────────────────

const _pv  = new THREE.Vector3();
const _pa  = new THREE.Vector3();
const _pb  = new THREE.Vector3();
const _pc  = new THREE.Vector3();
const _col = new THREE.Color();
const _ws  = new THREE.Vector3();

function sampleSurface(mesh, ptPos, ptCol, ptColSem) {
    const geo     = mesh.geometry;
    const posAttr = geo.attributes.position;
    if (!posAttr) return;
    const wm = mesh.matrixWorld;

    const mat    = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    const hexCol = (mat && mat.color) ? mat.color.getHex() : 0x888888;
    const sem    = SEM[hexCol];
    const sRGB   = sem ? sem.rgb : SEM_DEFAULT_RGB;

    mesh.getWorldScale(_ws);
    const bbox = new THREE.Box3().setFromBufferAttribute(posAttr);
    const sz = new THREE.Vector3(); bbox.getSize(sz);
    sz.multiply(_ws);
    const sa     = 2 * (sz.x*sz.y + sz.y*sz.z + sz.x*sz.z);
    const numPts = Math.max(10, Math.min(250, Math.round(sa * 40)));

    const tris = [];
    if (geo.index) {
        const idx = geo.index;
        for (let i = 0; i < idx.count; i += 3) tris.push(idx.getX(i), idx.getX(i+1), idx.getX(i+2));
    } else {
        for (let i = 0; i < posAttr.count; i += 3) tris.push(i, i+1, i+2);
    }
    if (tris.length < 3) return;
    const numTris = tris.length / 3;

    for (let s = 0; s < numPts; s++) {
        const t = Math.floor(Math.random() * numTris) * 3;
        _pa.fromBufferAttribute(posAttr, tris[t]);
        _pb.fromBufferAttribute(posAttr, tris[t+1]);
        _pc.fromBufferAttribute(posAttr, tris[t+2]);
        let u = Math.random(), v = Math.random();
        if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const w = 1 - u - v;
        _pv.set(
            _pa.x*u + _pb.x*v + _pc.x*w,
            _pa.y*u + _pb.y*v + _pc.y*w,
            _pa.z*u + _pb.z*v + _pc.z*w
        ).applyMatrix4(wm);
        ptPos.push(_pv.x, _pv.y, _pv.z);
        const h = Math.min(_pv.y / 13, 1);
        _col.setHSL(0.51 - h * 0.04, 1.0, 0.28 + h * 0.44);
        ptCol.push(_col.r, _col.g, _col.b);
        ptColSem.push(sRGB[0], sRGB[1], sRGB[2]);
    }
}

// ── PUBLIC BUILDER ────────────────────────────────────────────────────────────

/**
 * buildFactory(scene)
 * Constructs the entire factory environment and adds it to the scene.
 * Returns all handles the animation loop needs to drive the scene.
 */
export function buildFactory(scene) {
    const factoryGroup = new THREE.Group();
    const obstacles    = [];

    function addObs(obj) { factoryGroup.add(obj); obstacles.push(obj); }

    // Floor
    const floor = new THREE.Mesh(
        new THREE.PlaneGeometry(64, 200),
        new THREE.MeshStandardMaterial({ color: 0xffffff, map: createFactoryFloorTex(3.2, 10), roughness: 0.15, metalness: 0.1 })
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.z = 10;
    floor.receiveShadow = true;
    factoryGroup.add(floor);

    // Perimeter walls
    const wallL = new THREE.Mesh(new THREE.BoxGeometry(1, 14, 200), wallMat); wallL.position.set(-32, 7,   0); addObs(wallL);
    const wallR = new THREE.Mesh(new THREE.BoxGeometry(1, 14, 200), wallMat); wallR.position.set( 32, 7,   0); addObs(wallR);
    const wallB = new THREE.Mesh(new THREE.BoxGeometry(64, 14, 1),  wallMat); wallB.position.set(  0, 7, -90); addObs(wallB);
    // Front wall with a loading door (x 8..16, 7 m high) the robot drives out of
    const wallFL = new THREE.Mesh(new THREE.BoxGeometry(40, 14, 1), wallMat); wallFL.position.set(-12, 7, 110); addObs(wallFL);
    const wallFR = new THREE.Mesh(new THREE.BoxGeometry(16, 14, 1), wallMat); wallFR.position.set( 24, 7, 110); addObs(wallFR);
    const wallFH = new THREE.Mesh(new THREE.BoxGeometry(8, 7, 1),   wallMat); wallFH.position.set( 12, 10.5, 110); factoryGroup.add(wallFH);

    // Roof (hidden for top-down views); never casts shadows, so the hall stays lit
    const roof = new THREE.Mesh(new THREE.BoxGeometry(65, 0.5, 201), new THREE.MeshStandardMaterial({ color: 0xd9dbd8, roughness: 0.9 }));
    roof.position.set(0, 14.25, 10);
    roof.userData.noScan = true;
    factoryGroup.add(roof);

    const pillarGeo     = new THREE.BoxGeometry(1.0, 14, 1.0);
    const beamGeo       = new THREE.BoxGeometry(16, 0.5, 0.5);
    const lightPlaneGeo = new THREE.PlaneGeometry(14, 0.6);
    const lightPlaneMat = new THREE.MeshBasicMaterial({ color: 0xffffff });

    // Zone layout — three functional zones along Z
    for (let z = -75; z <= 90; z += 15) {
        for (const x of [-24, -8, 8, 24]) {
            const pillar = new THREE.Mesh(pillarGeo, pillarMat);
            pillar.position.set(x, 7, z);
            pillar.castShadow = pillar.receiveShadow = true;
            addObs(pillar);
            const bx = x > 0 ? x - 1.2 : x + 1.2;
            for (const bz of [z + 1.2, z - 1.2]) {
                const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 16), bollardMat);
                bollard.position.set(bx, 0.5, bz);
                bollard.castShadow = true;
                addObs(bollard);
            }
        }

        // Zone 1: Storage (-75 to -30)
        if (z <= -30) {
            addObs(createStorageRack(-16, 0, z + 3)); addObs(createStorageRack(-16, 0, z + 9));
            addObs(createStorageRack(-22, 0, z + 3)); addObs(createStorageRack(-22, 0, z + 9));
            if (Math.random() > 0.3) addObs(createFloorPallet(-19, 0, z + 6));
            addObs(createStorageRack(16, 0, z + 3));  addObs(createStorageRack(16, 0, z + 9));
            addObs(createStorageRack(22, 0, z + 3));  addObs(createStorageRack(22, 0, z + 9));
            if (Math.random() > 0.3) addObs(createFloorPallet(19, 0, z + 6));
            if (z !== -30) {   // z = -30 is the assembly bay
                addObs(createStorageRack(-7.0, 0, z + 3)); addObs(createStorageRack(-7.0, 0, z + 9));
                if (Math.random() > 0.5) addObs(createFloorPallet(6.5, 0, z + 6));
            }
            if (z === -45) addObs(createPalletJack(-4, 0, z + 5, Math.PI/3));
            if (z === -60) addObs(createPalletJack(12, 0, z + 7, -Math.PI/4));
        }
        // Zone 2: Assembly / Manufacturing (-15 to 30)
        else if (z > -30 && z <= 30) {
            addObs(createRobotArm(-19, 0, z + 6, Math.PI/4));
            addObs(createFencePanel(-16, 0, z + 6, 8, Math.PI/2));
            addObs(createFencePanel(-19, 0, z + 2, 6, 0));
            addObs(createFencePanel(-19, 0, z + 10, 6, 0));
            addObs(createWorkbench(16, 0, z + 3, -Math.PI/2)); addObs(createWorkbench(16, 0, z + 9, -Math.PI/2));
            addObs(createWorkbench(22, 0, z + 3, -Math.PI/2)); addObs(createWorkbench(22, 0, z + 9, -Math.PI/2));
            addObs(createConsole(-6.8, 0, z + 4, Math.PI/2));
            addObs(createConsole(-6.8, 0, z + 8, Math.PI/2));
            addObs(createStorageRack(7.0, 0, z + 6));
        }
        // Zone 3: Shipping / Packaging (45 to 90)
        else {
            addObs(createConveyor(-19, 0, z + 6, 12, Math.PI/2));
            addObs(createFloorPallet(18, 0, z + 4)); addObs(createFloorPallet(22, 0, z + 8)); addObs(createFloorPallet(18, 0, z + 10));
            addObs(createConveyor(-6.5, 0, z + 6, 10, Math.PI/2));
            addObs(createConsole(6.8, 0, z + 4, -Math.PI/2));
            if (z === 60) addObs(createPalletJack(10, 0, z + 8, Math.PI/2));
        }

        // Overhead beams and lights run the full length
        const beam = new THREE.Mesh(beamGeo, pillarMat);
        beam.position.set(0, 13.5, z); factoryGroup.add(beam);
        const lp = new THREE.Mesh(lightPlaneGeo, lightPlaneMat);
        lp.rotation.x = Math.PI/2; lp.position.set(0, 13.24, z); factoryGroup.add(lp);
        const pt = new THREE.PointLight(0xffffff, 60, 40);
        pt.position.set(0, 13, z);
        if (Math.abs(z) <= 20) { pt.castShadow = true; pt.shadow.mapSize.set(1024, 1024); pt.shadow.bias = -0.002; }
        factoryGroup.add(pt);
        const ptL = new THREE.PointLight(0xffffff, 40, 40); ptL.position.set(-16, 13, z); factoryGroup.add(ptL);
        const ptR = new THREE.PointLight(0xffffff, 40, 40); ptR.position.set( 16, 13, z); factoryGroup.add(ptR);
    }

    scene.add(factoryGroup);

    // Bake static collision volumes once — used by the simulation module
    const collisionBoxes = [];
    factoryGroup.updateMatrixWorld(true);
    obstacles.forEach(obs => collisionBoxes.push(new THREE.Box3().setFromObject(obs)));

    // All factory materials need opacity control for the LiDAR transition
    const factoryMats = new Set();
    factoryGroup.traverse(obj => {
        if (!obj.isMesh) return;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        mats.forEach(m => { m.transparent = true; factoryMats.add(m); });
    });

    // ── ANIMATED WORKERS ───────────────────────────────────────────────────────
    const movingWorkers = [];
    const suitMat = new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.8 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffccaa, roughness: 0.6 });
    const hatMat  = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.4 });
    const armGeo  = new THREE.CylinderGeometry(0.04, 0.04, 0.5, 8); armGeo.translate(0, -0.25, 0);
    const legGeo  = new THREE.CylinderGeometry(0.05, 0.05, 0.6, 8); legGeo.translate(0, -0.3, 0);

    for (let i = 0; i < 90; i++) {
        const w = new THREE.Group();
        const torso = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.6, 0.2), suitMat); torso.position.y = 0.9; w.add(torso);
        const head  = new THREE.Mesh(new THREE.SphereGeometry(0.12, 16, 16), skinMat); head.position.y = 1.3; w.add(head);
        const hat   = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 16), hatMat); hat.position.y = 1.38; w.add(hat);
        const la = new THREE.Mesh(armGeo, suitMat); la.position.set( 0.18, 1.15, 0); w.add(la);
        const ra = new THREE.Mesh(armGeo, suitMat); ra.position.set(-0.18, 1.15, 0); w.add(ra);
        const ll = new THREE.Mesh(legGeo, suitMat); ll.position.set( 0.08, 0.6, 0); w.add(ll);
        const rl = new THREE.Mesh(legGeo, suitMat); rl.position.set(-0.08, 0.6, 0); w.add(rl);
        const lx  = (Math.random() > 0.5 ? 1 : -1) * (3.0 + Math.random() * 25.0);
        const sz  = (Math.random() - 0.5) * 160;
        const dir = Math.random() > 0.5 ? 1 : -1;
        const spd = (1.2 + Math.random() * 0.8) * dir;
        w.position.set(lx, 0, sz);
        w.rotation.y = dir > 0 ? 0 : Math.PI;
        w.userData.worker = true;
        factoryGroup.add(w);
        movingWorkers.push({ mesh: w, la, ra, ll, rl, z: sz, speed: spd, phase: Math.random() * Math.PI * 2 });
    }

    // ── LIDAR POINT CLOUD ──────────────────────────────────────────────────────
    scene.updateMatrixWorld(true);
    const ptPos = [], ptCol = [], ptColSem = [];
    // People move, so they are not baked into the static scan
    const skip = (o) => { for (let q = o; q; q = q.parent) if (q.userData.worker || q.userData.noScan) return true; return false; };
    factoryGroup.traverse(obj => { if (obj.isMesh && !skip(obj)) sampleSurface(obj, ptPos, ptCol, ptColSem); });

    // Dense ground-plane returns give the scan a realistic floor signature
    for (let i = 0; i < 10000; i++) {
        ptPos.push((Math.random()-0.5)*30, 0.01, (Math.random()-0.5)*130);
        ptCol.push(0.0, 0.20, 0.26);
        ptColSem.push(0.14, 0.14, 0.16);
    }

    const ptGeo = new THREE.BufferGeometry();
    ptGeo.setAttribute('position',   new THREE.Float32BufferAttribute(ptPos,    3));
    ptGeo.setAttribute('lidarColor', new THREE.Float32BufferAttribute(ptCol,    3));
    ptGeo.setAttribute('colorSem',   new THREE.Float32BufferAttribute(ptColSem, 3));

    // Custom shader interpolates between height-coded LiDAR colour and semantic colour
    const ptMat = new THREE.ShaderMaterial({
        uniforms: {
            uOpacity:  { value: 0 },
            uSemBlend: { value: 0 },
        },
        vertexShader: `
            attribute vec3 lidarColor;
            attribute vec3 colorSem;
            uniform float uSemBlend;
            varying vec3  vColor;
            void main() {
                vColor = mix(lidarColor, colorSem, uSemBlend);
                vec4 mv = modelViewMatrix * vec4(position, 1.0);
                gl_PointSize = 0.12 * 300.0 / max(0.1, -mv.z);
                gl_Position  = projectionMatrix * mv;
            }
        `,
        fragmentShader: `
            uniform float uOpacity;
            varying vec3  vColor;
            void main() {
                if (length(gl_PointCoord - 0.5) > 0.5) discard;
                gl_FragColor = vec4(vColor, uOpacity);
            }
        `,
        transparent: true,
        depthWrite:  false,
    });

    const pointCloud = new THREE.Points(ptGeo, ptMat);
    scene.add(pointCloud);

    // ── YOLO DETECTION OVERLAYS ────────────────────────────────────────────────
    const detBoxMats   = [];
    const detBoxMeshes = [];
    const detLabelDivs = [];
    const detLabelObjs = [];

    DETECTIONS.forEach(([label, conf, cssCol, hexCol, cx, cy, cz, w, h, d]) => {
        const edges = new THREE.EdgesGeometry(new THREE.BoxGeometry(w, h, d));
        const mat   = new THREE.LineBasicMaterial({ color: hexCol, transparent: true, opacity: 0, depthTest: false });
        const box   = new THREE.LineSegments(edges, mat);
        box.position.set(cx, cy, cz);
        box.visible = false;
        scene.add(box);
        detBoxMats.push(mat);
        detBoxMeshes.push(box);

        const div = document.createElement('div');
        div.className = 'det-label';
        div.style.background = cssCol + 'cc';
        div.innerHTML = `${label} <span class="conf">${conf}</span>`;
        const obj = new CSS2DObject(div);
        obj.position.set(cx - w * 0.5, cy + h * 0.5, cz + d * 0.5);
        obj.visible = false;
        scene.add(obj);
        detLabelDivs.push(div);
        detLabelObjs.push(obj);
    });

    return {
        factoryGroup,
        factoryMats,
        movingWorkers,
        pointCloud,
        ptMat,
        collisionBoxes,
        roof,
        detBoxMeshes,
        detBoxMats,
        detLabelDivs,
        detLabelObjs,
    };
}
