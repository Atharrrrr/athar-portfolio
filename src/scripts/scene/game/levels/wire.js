/**
 * Level 1 · Embedded & electrical · "Wire it"
 * Wire the robot's harness: every load needs the right power rail and the
 * right data bus. Click a port, then the port it should connect to. Wrong
 * voltage blows a fuse and costs time. The x-ray robot turns behind the board.
 */

import * as THREE from 'three';

const SOURCES = [
    { id: '48V', label: 'Battery · 48 V', kind: 'power' },
    { id: '24V', label: 'DC-DC · 24 V', kind: 'power' },
    { id: '12V', label: 'DC-DC · 12 V', kind: 'power' },
    { id: 'CAN', label: 'ECU · CAN bus', kind: 'data' },
    { id: 'ETH', label: 'Compute · Ethernet', kind: 'data' },
    { id: 'USB', label: 'Compute · USB', kind: 'data' },
];
const LOADS = [
    { id: 'ml', label: 'Drive motor · left', power: '48V', data: 'CAN' },
    { id: 'mr', label: 'Drive motor · right', power: '48V', data: 'CAN' },
    { id: 'lidar', label: '3D LiDAR', power: '24V', data: 'ETH' },
    { id: 'safety', label: 'Safety controller', power: '24V', data: 'CAN' },
    { id: 'cam', label: 'Stereo camera', power: '12V', data: 'USB' },
    { id: 'lights', label: 'Status lights', power: '12V', data: null },
];
const W = 760, H = 520;
const SX = 205, LX = 545;

export default {
    id: 'wire', layer: 'Embedded & electrical', title: 'Wire it',
    tagline: 'Power rails and data buses',
    time: 75, scoreLabel: 'Connections',
    brief: {
        title: 'Every robot starts <em>with a wire.</em>',
        text: 'The first vehicle build needs its harness. Give every component the right supply voltage and the right data bus, then power it up.',
        how: [
            'Click a <b>port</b> on a component, then the rail or bus it belongs on. Each card lists what it needs.',
            'The wrong voltage <b>blows a fuse</b> and costs 5 seconds. A data line on a power rail does too.',
            'Finish fast for three stars. The robot powers up when the last wire lands.',
        ],
    },

    setup(ctx) {
        ctx.show('hardware', { robotVisible: false });
        const s = this.s = { pick: null, wires: [], mistakes: 0, done: 0, t: 0, total: LOADS.reduce((n, l) => n + (l.data ? 2 : 1), 0) };
        const srcY = (i) => 70 + i * 74;
        const loadY = (i) => 60 + i * 76;

        const svg = `
        <svg viewBox="0 0 ${W} ${H}" class="g-board__svg" role="group" aria-label="Harness board">
            <g data-wires></g>
            ${SOURCES.map((p, i) => `
                <g class="g-src g-src--${p.kind}">
                    <rect x="20" y="${srcY(i) - 22}" width="170" height="44" rx="12" />
                    <text x="36" y="${srcY(i) + 5}">${p.label}</text>
                    <circle class="g-port" cx="${SX}" cy="${srcY(i)}" r="11" data-src="${p.id}" tabindex="0" role="button" aria-label="${p.label}" />
                </g>`).join('')}
            ${LOADS.map((l, i) => `
                <g class="g-load" data-load="${l.id}">
                    <rect x="${LX + 18}" y="${loadY(i) - 28}" width="195" height="${l.data ? 60 : 44}" rx="12" />
                    <text x="${LX + 34}" y="${loadY(i) - 6}" class="g-load__name">${l.label}</text>
                    <text x="${LX + 34}" y="${loadY(i) + 14}" class="g-load__spec">${l.power.replace('V', ' V')}${l.data ? ' · ' + l.data.replace('ETH', 'Ethernet') : ''}</text>
                    <circle class="g-port g-port--power" cx="${LX}" cy="${loadY(i) - 10}" r="10" data-load-port="${l.id}:power" tabindex="0" role="button" aria-label="${l.label} power" />
                    ${l.data ? `<circle class="g-port g-port--data" cx="${LX}" cy="${loadY(i) + 18}" r="10" data-load-port="${l.id}:data" tabindex="0" role="button" aria-label="${l.label} data" />` : ''}
                </g>`).join('')}
        </svg>`;
        const panel = ctx.hud.panel(`<p class="g-label">Harness board · click a port, then its rail or bus</p><div class="g-board">${svg}</div><p class="g-readout" data-readout>0 of ${s.total} connections</p>`);
        panel.classList.add('g-panel--board');
        s.panel = panel;
        s.wiresG = panel.querySelector('[data-wires]');
        s.readout = panel.querySelector('[data-readout]');
        s.srcPos = Object.fromEntries(SOURCES.map((p, i) => [p.id, [SX, srcY(i)]]));
        s.loadPos = {};
        LOADS.forEach((l, i) => { s.loadPos[`${l.id}:power`] = [LX, loadY(i) - 10]; if (l.data) s.loadPos[`${l.id}:data`] = [LX, loadY(i) + 18]; });

        panel.querySelectorAll('.g-port').forEach((p) => {
            const go = () => this.click(ctx, p);
            p.addEventListener('click', go);
            p.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } });
        });
        ctx.hud.objective('Wire every component to its rail and bus');
        ctx.hud.score(`0 / ${s.total}`, 'Connections');
    },

    click(ctx, port) {
        const s = this.s;
        const ref = port.dataset.src ? { src: port.dataset.src, el: port } : { load: port.dataset.loadPort, el: port };
        if (ref.load && s.wires.some((w) => w.load === ref.load)) return; // already wired
        if (!s.pick) { s.pick = ref; port.classList.add('is-picked'); return; }
        const a = s.pick, b = ref;
        a.el.classList.remove('is-picked');
        s.pick = null;
        const src = a.src || b.src, load = a.load || b.load;
        if (!src || !load) { if (a.el !== b.el) { s.pick = b; b.el.classList.add('is-picked'); } return; }
        const [lid, slot] = load.split(':');
        const spec = LOADS.find((l) => l.id === lid);
        const want = slot === 'power' ? spec.power : spec.data;
        const srcKind = SOURCES.find((p) => p.id === src).kind;
        const ok = want === src;
        this.drawWire(src, load, ok);
        if (!ok) {
            s.mistakes++;
            ctx.hud.addTime(-5);
            const why = (slot === 'power') !== (srcKind === 'power') ? 'power and data don’t mix' : `${spec.label} needs ${want.replace('V', ' V')}`;
            ctx.hud.toast(`Fuse blown · ${why} · −5 s`, 'bad');
            setTimeout(() => this.s?.wiresG?.querySelector('.is-bad')?.remove(), 700);
            return;
        }
        s.wires.push({ src, load });
        s.done++;
        ctx.hud.score(`${s.done} / ${s.total}`);
        s.readout.textContent = `${s.done} of ${s.total} connections${s.mistakes ? ` · ${s.mistakes} fuse${s.mistakes > 1 ? 's' : ''} blown` : ''}`;
        const card = s.panel.querySelector(`[data-load="${lid}"]`);
        const need = spec.data ? 2 : 1;
        if (s.wires.filter((w) => w.load.startsWith(lid + ':')).length === need) card.classList.add('is-done');
        if (s.done === s.total) this.powerUp(ctx);
    },

    drawWire(src, load, ok) {
        const s = this.s;
        const [x1, y1] = s.srcPos[src], [x2, y2] = s.loadPos[load];
        const kind = SOURCES.find((p) => p.id === src).kind;
        const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        p.setAttribute('d', `M${x1},${y1} C${x1 + 130},${y1} ${x2 - 130},${y2} ${x2},${y2}`);
        p.setAttribute('class', `g-wire g-wire--${src.toLowerCase()} g-wire--${kind}${ok ? '' : ' is-bad'}`);
        s.wiresG.appendChild(p);
    },

    powerUp(ctx) {
        const s = this.s;
        s.poweredAt = s.t;
        s.panel.classList.add('is-powered');
        ctx.hud.toast('All rails up · robot powered on');
        setTimeout(() => {
            if (this.s !== s) return;
            const stars = s.t <= 35 && s.mistakes === 0 ? 3 : s.t <= 55 && s.mistakes <= 2 ? 2 : 1;
            ctx.finish({ stars, score: `${s.t.toFixed(1)} s`, note: `${s.mistakes} fuse${s.mistakes === 1 ? '' : 's'} blown. ${stars === 3 ? 'Clean harness, first time.' : 'Under 35 s with no blown fuses earns three stars.'}` });
        }, 1200);
    },

    tick(ctx, dt, t) {
        const s = this.s;
        if (s.poweredAt === undefined) s.t += dt;
        const a = t * 0.25;
        ctx.camTo(new THREE.Vector3(Math.sin(a) * 9 + 3, 4.2, Math.cos(a) * 9), new THREE.Vector3(1.5, 1, 0), 2);
    },

    timeUp() {
        const s = this.s;
        return { stars: 0, score: `${s.done} / ${s.total}`, note: 'Out of time. Every card lists the rail and bus it needs.' };
    },

    teardown() { this.s = null; },
};
