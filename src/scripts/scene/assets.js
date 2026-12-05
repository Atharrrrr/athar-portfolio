/**
 * assets.js
 * Loading and styling for the CC0 assets (credits: public/models/CREDITS.md).
 *
 * - Image-based lighting: small HDRIs from @pmndrs/assets, pre-filtered with
 *   PMREM so every PBR material gets soft, realistic light and reflections.
 * - Models: Kenney glTF kits, loaded once and cloned.
 * - tone(): pulls the kits' saturated palette toward the site's quiet one.
 * - fitInto(): scales a model to fill a target box (used to swap procedural
 *   placeholders for real models without moving any collision volume).
 */

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { clone as skeletonClone } from 'three/addons/utils/SkeletonUtils.js';
import { TIER } from './device.js';

const ROOT = `${import.meta.env.BASE_URL.replace(/\/$/, '')}/`;
const BASE = `${ROOT}models/`;
const gltfLoader = new GLTFLoader();
const cache = new Map();

const TEX_SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap'];
const shrunk = new WeakSet();
/**
 * On lite devices, redraw every texture of a loaded model at no more than
 * TIER.maxTexture px. A 1K RGBA texture costs ~5.6 MB of GPU memory with
 * mipmaps; at 512 px it's ~1.4 MB, which keeps phones well inside their
 * memory budget (and iOS Safari from reloading the tab).
 */
function shrinkTextures(root) {
    const max = TIER.maxTexture;
    if (!Number.isFinite(max)) return;
    root.traverse((o) => {
        if (!o.isMesh) return;
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) {
            for (const slot of TEX_SLOTS) {
                const t = m?.[slot];
                const img = t?.image;
                if (!img || shrunk.has(t) || !(img.width > max || img.height > max)) continue;
                shrunk.add(t);
                const k = max / Math.max(img.width, img.height);
                const c = document.createElement('canvas');
                c.width = Math.max(1, Math.round(img.width * k));
                c.height = Math.max(1, Math.round(img.height * k));
                c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                img.close?.();
                t.image = c;
                t.anisotropy = Math.min(t.anisotropy || 1, TIER.anisotropy);
                t.needsUpdate = true;
            }
        }
    });
}

/** Load a glTF once; resolves to the parsed gltf (scene + animations). */
export function loadModel(path) {
    if (!cache.has(path)) {
        cache.set(path, new Promise((resolve, reject) => gltfLoader.load(BASE + path, (g) => { shrinkTextures(g.scene); g.scene.traverse((o) => { o.userData.src = path; }); resolve(g); }, undefined, reject)));
    }
    return cache.get(path);
}

/** A fresh copy of a loaded model, safe for skinned meshes. */
export function instance(gltf) {
    const obj = skeletonClone(gltf.scene);
    obj.traverse((o) => {
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
    });
    return obj;
}

// ── colour treatment ──────────────────────────────────────────────────────────
const toned = new WeakSet();
/**
 * Desaturate and soften a material in the shader, so textured kits sit in the
 * same muted palette as the rest of the scene. amount 0 = original, 1 = grey.
 */
export function tone(material, amount = 0.5, lift = 0.08) {
    if (toned.has(material)) return material;
    toned.add(material);
    material.roughness = Math.max(material.roughness ?? 0.8, 0.65);
    material.metalness = Math.min(material.metalness ?? 0, 0.2);
    material.onBeforeCompile = (shader) => {
        shader.fragmentShader = shader.fragmentShader.replace(
            '#include <map_fragment>',
            `#include <map_fragment>
             float _l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(_l), ${amount.toFixed(2)});
             diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), ${lift.toFixed(2)});`,
        );
    };
    material.customProgramCacheKey = () => `tone-${amount}-${lift}`;
    material.needsUpdate = true;
    return material;
}

/**
 * "Clay" treatment for every stylised (Kenney) model: its texture is dropped
 * and it becomes a matte, warm off-white, like an architect's massing model.
 * That way people, cars and buildings sit naturally next to the photoreal
 * hall instead of looking like cartoons. Clay materials are cached per source
 * material, so clones share them.
 */
const CLAY = 0xeeebe4;
const clayCache = new Map();
export function clayMaterial(src) {
    const key = src?.uuid ?? 'default';
    if (!clayCache.has(key)) {
        // keep a hint of the original tone so glass and tyres still read
        let c = new THREE.Color(CLAY);
        if (src?.color && !src.map) { const l = src.color.r * 0.3 + src.color.g * 0.59 + src.color.b * 0.11; c = c.multiplyScalar(0.72 + 0.28 * Math.min(1, l * 1.6)); }
        clayCache.set(key, new THREE.MeshStandardMaterial({ color: c, roughness: 0.82, metalness: 0 }));
    }
    return clayCache.get(key);
}
export function toneObject(obj) {
    obj.traverse((o) => {
        if (!o.isMesh) return;
        o.material = Array.isArray(o.material) ? o.material.map(clayMaterial) : clayMaterial(o.material);
    });
    return obj;
}

// ── fading ───────────────────────────────────────────────────────────────────
/**
 * Set the opacity of a set of materials, and mark them transparent only while
 * they're actually see-through. Transparent materials are drawn back to front
 * with no early depth rejection, so leaving a whole hall "transparent" at
 * opacity 1 costs a lot of overdraw for nothing.
 */
export function setOpacity(mats, v) {
    const see = v < 0.999;
    mats.forEach((m) => {
        m.opacity = v;
        if (m.transparent !== see) { m.transparent = see; m.needsUpdate = true; }
    });
}

// ── PBR surfaces (Poly Haven, CC0) ────────────────────────────────────────────
const texLoader = new THREE.TextureLoader();
/**
 * A tiling PBR material from public/textures/<key>_{diff,nor,rough}.jpg.
 * repeat is in texture tiles across the mesh's UV range.
 */
export function pbrMaterial(key, repeat = [1, 1], extra = {}) {
    const load = (suffix, srgb) => {
        const t = texLoader.load(`${ROOT}textures/${key}_${suffix}.jpg`);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(repeat[0], repeat[1]);
        t.anisotropy = TIER.anisotropy;
        if (srgb) t.colorSpace = THREE.SRGBColorSpace;
        return t;
    };
    return new THREE.MeshStandardMaterial({ map: load('diff', true), normalMap: load('nor'), roughnessMap: load('rough'), roughness: 1, metalness: 0, ...extra });
}

// ── fitting ───────────────────────────────────────────────────────────────────
const _b = new THREE.Box3();
const _s = new THREE.Vector3();
const _c = new THREE.Vector3();

/**
 * Scale and place `model` so its bounding box fills `target` (a Box3 in the
 * parent's local space). With uniform=true the model keeps its proportions and
 * is scaled to the target's height, centred on its footprint. If the model's
 * long axis doesn't match the target's, it is turned 90°.
 */
export function fitInto(model, target, { uniform = false, by = 'height', turn = 0 } = {}) {
    model.rotation.set(0, turn, 0);
    model.scale.set(1, 1, 1);
    model.position.set(0, 0, 0);
    model.updateMatrixWorld(true);
    _b.setFromObject(model);
    _b.getSize(_s);
    const t = target.getSize(new THREE.Vector3());
    const mayTurn = !uniform || by === 'footprint';
    if (mayTurn && (_s.x > _s.z) !== (t.x > t.z) && Math.abs(_s.x - _s.z) > 0.05 * Math.max(_s.x, _s.z)) {
        model.rotation.y = turn + Math.PI / 2;
        model.updateMatrixWorld(true);
        _b.setFromObject(model);
        _b.getSize(_s);
    }
    if (uniform) {
        const k = by === 'height' ? t.y / _s.y : Math.min(t.x / _s.x, t.z / _s.z);
        model.scale.setScalar(k);
    } else {
        const sx = t.x / _s.x, sz = t.z / _s.z, sy = t.y / _s.y;
        // rotation by 90° swaps which local axis maps to world x/z
        if (Math.abs(Math.sin(model.rotation.y)) > 0.5) model.scale.set(sz, sy, sx); else model.scale.set(sx, sy, sz);
    }
    model.updateMatrixWorld(true);
    _b.setFromObject(model);
    _b.getCenter(_c);
    const tc = target.getCenter(new THREE.Vector3());
    model.position.set(tc.x - _c.x, target.min.y - _b.min.y, tc.z - _c.z);
    return model;
}

/** Bounding box of a group's contents in the group's own local space. */
export function localBox(group) {
    const saved = { p: group.position.clone(), q: group.quaternion.clone(), s: group.scale.clone(), parent: group.parent };
    group.position.set(0, 0, 0); group.quaternion.identity(); group.scale.set(1, 1, 1);
    group.updateMatrixWorld(true);
    // ignore the parent's transform too
    const inv = group.parent ? new THREE.Matrix4().copy(group.parent.matrixWorld).invert() : null;
    const box = new THREE.Box3().setFromObject(group);
    if (inv) box.applyMatrix4(inv);
    group.position.copy(saved.p); group.quaternion.copy(saved.q); group.scale.copy(saved.s);
    group.updateMatrixWorld(true);
    return box;
}

// ── image-based lighting ──────────────────────────────────────────────────────
/**
 * Loads the HDRIs and returns PMREM-filtered environment maps keyed by name.
 * Each HDRI is a small CC0 equirect from @pmndrs/assets (originally Poly Haven).
 */
export async function loadEnvironments(renderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const hdr = new HDRLoader();
    const exr = new EXRLoader();
    // Poly Haven (CC0): an empty warehouse for the hall, a factory yard outside
    const sources = {
        warehouse: async () => hdr.loadAsync((await import('../../assets/hdri/hall.hdr.js')).default),
        city: async () => hdr.loadAsync((await import('../../assets/hdri/yard.hdr.js')).default),
        studio: async () => exr.loadAsync((await import('@pmndrs/assets/hdri/studio.exr')).default),
    };
    const out = {};
    await Promise.all(Object.entries(sources).map(async ([name, load]) => {
        try {
            const tex = await load();
            tex.mapping = THREE.EquirectangularReflectionMapping;
            out[name] = pmrem.fromEquirectangular(tex).texture;
            if (name === 'city') out.sky = tex; else tex.dispose();
        } catch (e) {
            console.warn('environment failed to load:', name, e);
        }
    }));
    pmrem.dispose();
    return out;
}
