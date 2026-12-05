/**
 * site.js
 * Everything outside the hall's walls that ties the journey into one place:
 * the site ground, the yard apron, the front facade and loading door, and the
 * assembly bay inside. Static geometry is built here; CC0 Kenney models
 * (industrial buildings, tanks, containers, trucks, robot arms) are added by
 * dressSite() once they load.
 */

import * as THREE from 'three';
import { STAND, DOOR } from './route.js';
import { loadModel, instance, toneObject, fitInto } from './assets.js';

function concreteTex(base, line, size = 512, lines = 8) {
    const cv = document.createElement('canvas'); cv.width = cv.height = size;
    const g = cv.getContext('2d');
    g.fillStyle = base; g.fillRect(0, 0, size, size);
    const d = g.getImageData(0, 0, size, size);
    for (let i = 0; i < d.data.length; i += 4) { const n = (Math.random() - 0.5) * 10; d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
    g.putImageData(d, 0, 0);
    g.strokeStyle = line; g.lineWidth = 2;
    for (let i = 0; i <= size; i += size / lines) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, size); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(size, i); g.stroke(); }
    const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
    return t;
}

function signTex(text, sub) {
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 256;
    const g = cv.getContext('2d');
    g.fillStyle = '#26282d'; g.fillRect(0, 0, 1024, 256);
    g.fillStyle = '#f5b301'; g.fillRect(0, 0, 18, 256);
    g.fillStyle = '#ffffff'; g.font = '600 120px Inter, system-ui, sans-serif'; g.fillText(text, 60, 150);
    g.fillStyle = '#9aa0a8'; g.font = '500 44px Inter, system-ui, sans-serif'; g.fillText(sub, 64, 216);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
    return t;
}

export function buildSite(scene) {
    const site = new THREE.Group();
    site.name = 'site';
    scene.add(site);
    const mat = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...o });

    // Ground around the hall
    const groundTex = concreteTex('#d8d5ce', 'rgba(0,0,0,0.05)', 512, 4);
    groundTex.repeat.set(60, 70);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(800, 900), mat(0xffffff, { map: groundTex }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(0, -0.03, 150); ground.receiveShadow = true;
    site.add(ground);

    // Yard apron in front of the loading door, with bay markings
    const apronTex = concreteTex('#c9c6bf', 'rgba(0,0,0,0.08)', 512, 8);
    apronTex.repeat.set(4, 2.6);
    const apron = new THREE.Mesh(new THREE.PlaneGeometry(64, 26), mat(0xffffff, { map: apronTex }));
    apron.rotation.x = -Math.PI / 2; apron.position.set(0, 0.004, 123.5); apron.receiveShadow = true;
    site.add(apron);
    const paint = new THREE.MeshBasicMaterial({ color: 0xf5f3ee, toneMapped: false });
    for (let k = 0; k < 6; k++) {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(0.18, 9), paint);
        line.rotation.x = -Math.PI / 2; line.position.set(-28 + k * 4.2, 0.01, 116);
        site.add(line);
    }

    // Front facade: plinth, brand stripe, sign, door frame and a half-raised shutter
    const front = new THREE.Group(); front.position.z = 110.52; site.add(front);
    const plinth = (x, w) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.1, 0.06), mat(0x3a3d43)); m.position.set(x, 0.55, 0); front.add(m); };
    plinth(-12, 40); plinth(24, 16);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(64, 0.5, 0.06), mat(0xf2b705, { roughness: 0.5 }));
    stripe.position.set(0, 12.6, 0); front.add(stripe);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(14, 3.5), new THREE.MeshBasicMaterial({ map: signTex('HALL 01', 'ASSEMBLY · ROBOTICS'), toneMapped: false }));
    sign.position.set(-14, 8.5, 0.05); front.add(sign);
    const post = (x) => {
        const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 7, 0.5), mat(0x26282d)); m.position.set(x, 3.5, 0.2); front.add(m);
        for (let k = 0; k < 5; k++) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.35, 0.52), mat(0xf2b705)); b.position.set(x, 0.4 + k * 0.7, 0.2); front.add(b); }
    };
    post(DOOR.x - 4.1); post(DOOR.x + 4.1);
    const shutter = new THREE.Mesh(new THREE.BoxGeometry(8, 1.2, 0.3), mat(0x9ba1a8, { metalness: 0.4, roughness: 0.5 }));
    shutter.position.set(DOOR.x, 6.4, -0.1); front.add(shutter);
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(9, 0.5, 0.7), mat(0x26282d));
    lintel.position.set(DOOR.x, 7.15, 0.1); front.add(lintel);
    // dock bumpers either side
    [DOOR.x - 6, DOOR.x + 6].forEach((x) => { const b = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 0.5), mat(0x1c1e22)); b.position.set(x, 0.9, 0.25); front.add(b); });

    // Assembly bay inside: hatched floor zone around the test stand
    const bay = new THREE.Group(); bay.position.set(STAND.x, 0, STAND.z); site.add(bay);
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const g = cv.getContext('2d'); g.fillStyle = 'rgba(0,0,0,0)'; g.fillRect(0, 0, 256, 256);
    g.strokeStyle = '#f2b705'; g.lineWidth = 14;
    for (let i = -256; i < 512; i += 40) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i + 256, 256); g.stroke(); }
    const hatch = new THREE.CanvasTexture(cv); hatch.wrapS = hatch.wrapT = THREE.RepeatWrapping; hatch.repeat.set(3, 3);
    const ring = new THREE.Mesh(new THREE.RingGeometry(5.0, 6.2, 64), new THREE.MeshStandardMaterial({ map: hatch, transparent: true, roughness: 0.7 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.012; ring.receiveShadow = true; bay.add(ring);

    // Main-aisle safety lanes, symmetric about the hall's centre line, broken by the bay
    const laneMat = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.6 });
    const laneGeo = new THREE.PlaneGeometry(0.16, 1.6);
    for (const x of [-5, 5]) for (const [z0, z1] of [[-88, -31.5], [-16.5, 108]]) {
        for (let z = z0; z < z1; z += 3.2) {
            const d = new THREE.Mesh(laneGeo, laneMat);
            d.rotation.x = -Math.PI / 2; d.position.set(x, 0.011, z + 0.8);
            d.receiveShadow = true;
            site.add(d);
        }
    }

    return { site, bay, ground, apron, shutter };
}

/** CC0 Kenney dressing for the site. Resolves to { update(dt, t) }. */
export async function dressSite(site, bay) {
    const names = [
        'industrial/building-c', 'industrial/building-e', 'industrial/building-g', 'industrial/building-i', 'industrial/building-k',
        'industrial/building-m', 'industrial/building-p', 'industrial/chimney-large', 'industrial/detail-tank-large', 'industrial/detail-tank',
        'industrial/shipping-container-a', 'industrial/shipping-container-b', 'industrial/shipping-container-c', 'industrial/water-tower',
        'industrial/solar-panel-landscape-group', 'commercial/building-skyscraper-a', 'commercial/building-skyscraper-c',
        'commercial/building-a', 'commercial/building-c', 'commercial/building-f', 'commercial/building-h', 'commercial/low-detail-building-a',
        'commercial/low-detail-building-wide-a', 'cars/truck-flat', 'cars/delivery', 'factory/robot-arm-a', 'factory/robot-arm-b', 'factory/screen-panel-wide',
    ];
    const M = Object.fromEntries((await Promise.all(names.map((n) => loadModel(`${n}.glb`)))).map((g, i) => [names[i].split('/')[1], g]));
    const put = (key, x, z, w, d, { h = 60, turn = 0, amount = 0.4, by = 'footprint', parent = site } = {}) => {
        const m = toneObject(instance(M[key]), amount, 0.05);
        fitInto(m, new THREE.Box3(new THREE.Vector3(x - w / 2, 0, z - d / 2), new THREE.Vector3(x + w / 2, h, z + d / 2)), { uniform: true, by, turn });
        parent.add(m);
        return m;
    };

    // Industrial neighbours either side of the hall and along the street
    put('building-g', -58, 30, 34, 34);
    put('building-k', -56, -40, 30, 30, { turn: Math.PI / 2 });
    put('building-e', 58, -20, 32, 32, { turn: -Math.PI / 2 });
    put('building-m', 60, 60, 34, 34, { turn: -Math.PI / 2 });
    put('chimney-large', -46, 75, 7, 7, { h: 30, by: 'height' });
    put('detail-tank-large', 44, 104, 11, 11);
    put('detail-tank', 44, 118, 7, 7);
    put('water-tower', -44, 104, 9, 9, { h: 22, by: 'height' });
    put('solar-panel-landscape-group', 50, 140, 14, 10);
    // containers stacked in the yard
    [['shipping-container-a', -26, 124, 0], ['shipping-container-b', -26, 128.5, 0], ['shipping-container-c', -19, 126, 0]].forEach(([k, x, z]) => put(k, x, z, 6.5, 2.6));
    const top = put('shipping-container-c', -26, 126.3, 6.5, 2.6); top.position.y += 2.6;
    // trucks at the dock
    put('truck-flat', -6, 124, 3.4, 8.5, { turn: Math.PI });
    put('delivery', 26, 126, 3, 6.5, { turn: Math.PI });

    // Street frontage (street group starts at z 135): buildings either side, skyline at the far end
    const streetLeft = ['building-c', 'building-i', 'building-p', 'building-e'];
    const streetRight = ['building-a', 'building-c', 'building-f', 'building-h'];
    streetLeft.forEach((k, i) => put(k, -34, 170 + i * 48, 28, 30, { turn: Math.PI / 2 }));
    streetRight.forEach((k, i) => put(k, 30, 165 + i * 46, 18, 22, { turn: -Math.PI / 2 }));
    [[-30, 410], [-8, 430], [16, 420], [38, 405]].forEach(([x, z], i) => put(i % 2 ? 'building-skyscraper-c' : 'building-skyscraper-a', x, z, 16, 16));
    [[-60, 380], [62, 370], [0, 460]].forEach(([x, z]) => put('low-detail-building-wide-a', x, z, 30, 20));

    // Assembly bay: two robot arms and a control station around the test stand
    const arms = [put('robot-arm-a', -6.4, 0, 2.2, 2.2, { h: 2.8, by: 'height', parent: bay, amount: 0.3, turn: Math.PI / 2 }), put('robot-arm-a', 6.4, 0, 2.2, 2.2, { h: 2.8, by: 'height', parent: bay, amount: 0.3, turn: -Math.PI / 2 })];
    put('screen-panel-wide', 0, -7.2, 3, 1.4, { h: 2, by: 'footprint', parent: bay, amount: 0.3 });
    const base = arms.map((a) => a.rotation.y);

    return {
        update(dt, t, working) {
            arms.forEach((a, i) => { a.rotation.y = base[i] + (working ? Math.sin(t * 0.9 + i * 1.7) * 0.6 : 0); });
        },
    };
}
