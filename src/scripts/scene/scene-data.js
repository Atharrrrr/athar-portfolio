/**
 * scene-data.js
 * Shared constants and lookup tables used across multiple scene modules.
 * Keeping these here prevents duplication between factory, vehicle, and
 * the point-cloud sampler.
 */

import * as THREE from 'three';

// ── SEMANTIC COLOUR MAP ───────────────────────────────────────────────────────
// Maps a mesh's flat material colour (hex) to its semantic class in the scene.
// Used by the LiDAR point-cloud sampler to colour points by object category.
export const SEM = {
    0xd1d5db: { rgb:[0.42,0.36,0.91], label:'STRUCTURAL COLUMN', color:'#a78bfa' },
    0x475569: { rgb:[1.00,0.44,0.26], label:'STORAGE RACK',      color:'#fb7151' },
    0x94a3b8: { rgb:[0.15,0.78,0.85], label:'CARGO',             color:'#2dd4bf' },
    0xf59e0b: { rgb:[0.15,0.78,0.85], label:'CARGO',             color:'#2dd4bf' },
    0x0284c7: { rgb:[1.00,0.65,0.15], label:'BARREL',            color:'#fbbf24' },
    0x8b5a2b: { rgb:[0.40,0.73,0.42], label:'FLOOR PALLET',      color:'#86efac' },
    0xeab308: { rgb:[1.00,0.93,0.22], label:'BOLLARD',           color:'#fde047' },
    0x3b82f6: { rgb:[0.94,0.38,0.57], label:'PERSONNEL',         color:'#f472b6' },
    0xffccaa: { rgb:[0.94,0.38,0.57], label:null,                color:'#f472b6' },
    0xe2e8f0: { rgb:[0.15,0.65,0.60], label:'WORKSTATION',       color:'#2dd4bf' },
    0x334155: { rgb:[0.15,0.65,0.60], label:'EQUIPMENT',         color:'#2dd4bf' },
    0xef4444: { rgb:[0.94,0.27,0.27], label:'EQUIPMENT',         color:'#f87171' },
    0xf97316: { rgb:[0.98,0.45,0.09], label:'ROBOTIC ARM',       color:'#f97316' },
    0x111111: { rgb:[0.18,0.18,0.20], label:null,                color:null      },
    0x000000: { rgb:[0.18,0.18,0.20], label:null,                color:null      },
    0xffffff: { rgb:[0.88,0.94,1.00], label:'OVERHEAD LIGHTING', color:'#bae6fd' },
};
export const SEM_DEFAULT_RGB = [0.30, 0.30, 0.34];

// ── SCROLL BREAKPOINTS ────────────────────────────────────────────────────────
// The vehicle travels this many world units as the user scrolls 0→1.
export const TOTAL_DRIVE_DIST  = 80;
// Scroll progress at which the factory transitions to the outdoor GPS scene.
export const OUTDOOR_ENTRY_SP  = 0.68;
export const OUTDOOR_ENTRY_Z   = TOTAL_DRIVE_DIST * OUTDOOR_ENTRY_SP;

// ── BACKGROUND COLOURS ────────────────────────────────────────────────────────
export const BG_LIGHT   = new THREE.Color(0xf0f4f8);
export const BG_DARK    = new THREE.Color(0x04080f);
export const BG_OUTDOOR = new THREE.Color(0x87ceeb);

// ── DETECTION BOXES (YOLO overlay on the LiDAR/semantic scene) ───────────────
// Format: [label, confidence, cssColor, hexColor, cx, cy, cz, w, h, d]
export const DETECTIONS = [
    ['STORAGE RACK',   0.97, '#fb7151', 0xfb7151,  -7,   2.25,  48,   4.2, 4.5,  1.5],
    ['STORAGE RACK',   0.96, '#fb7151', 0xfb7151,  -7,   2.25,  54,   4.2, 4.5,  1.5],
    ['WORKSTATION',    0.92, '#2dd4bf', 0x2dd4bf,   6.5, 1.10,  48,   1.1, 2.2,  2.7],
    ['WORKSTATION',    0.89, '#2dd4bf', 0x2dd4bf,   6.5, 1.10,  54,   1.1, 2.2,  2.7],
    ['COLUMN',         0.99, '#a78bfa', 0xa78bfa,  -8,   7.0,   45,   1.1,14.2,  1.1],
    ['COLUMN',         0.99, '#a78bfa', 0xa78bfa,   8,   7.0,   45,   1.1,14.2,  1.1],
    ['FLOOR PALLET',   0.95, '#86efac', 0x86efac,  -5.2, 0.60,  51,   1.5, 1.2,  1.5],
    ['FLOOR PALLET',   0.93, '#86efac', 0x86efac,   5.2, 0.60,  51,   1.5, 1.2,  1.5],
    ['FLOOR PALLET',   0.91, '#86efac', 0x86efac,  -5.2, 0.60,  36,   1.5, 1.2,  1.5],
    ['FLOOR PALLET',   0.90, '#86efac', 0x86efac,   5.2, 0.60,  36,   1.5, 1.2,  1.5],
    ['BOLLARD',        0.91, '#fde047', 0xfde047,   6.8, 0.50,  43.8, 0.28,1.05, 0.28],
    ['ROBOTIC ARM',    0.98, '#f97316', 0xf97316,  -19,  1.50,  6,    2.0, 3.0,  2.0],
    ['CONVEYOR SYSTEM',0.94, '#a78bfa', 0x334155, -19,  0.60,  66,   1.5, 1.2,  12.0],
];
