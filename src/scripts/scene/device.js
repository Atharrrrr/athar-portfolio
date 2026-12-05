/**
 * device.js
 * One place that decides how hard the 3D stage may push the device.
 *
 *  phone: a touch device with a small screen (any orientation)
 *  lite:  phones, plus low-memory / low-core devices. Lite means:
 *         render resolution capped at 1.5x, 1K shadow map, no ambient
 *         occlusion, model textures downscaled to 512 px, and a frame-rate
 *         guard that lowers the resolution further if frames run slow.
 *
 * Override with ?lite=1 or ?lite=0 (handy for testing on a desktop).
 */

const q = new URLSearchParams(location.search);
const coarse = matchMedia('(pointer: coarse)').matches;
const shortSide = Math.min(screen.width, screen.height);

export const isTouch = coarse;
export const isPhone = coarse && shortSide < 600;
const weak = (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

export const LITE = q.get('lite') === '1' || (q.get('lite') !== '0' && (isPhone || (coarse && weak)));

export const TIER = {
    lite: LITE,
    dprCap: LITE ? 1.5 : 2,
    dprMin: 1,
    shadowSize: LITE ? 1024 : 2048,
    maxTexture: LITE ? 512 : Infinity,
    anisotropy: LITE ? 4 : 8,
};
