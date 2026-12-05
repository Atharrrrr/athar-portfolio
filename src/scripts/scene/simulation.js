/**
 * simulation.js
 * Host for "Bring-up": a six-level campaign that follows the robotics stack,
 * from wiring the robot to running a fleet. Each level lives in ./game/levels
 * and gets a small context (scene access, camera, HUD, input). This module
 * owns the full-screen mode, level select, briefings, results and progress.
 *
 * Exports: initSimulation(deps) → { isSimulationMode, enterSim, exitSim, tickSim }
 */

import * as THREE from 'three';
import { buildCostmap } from './planner.js';
import { stepVehicle, fmtTime, esc } from './game/kit.js';
import { LEVELS } from './game/levels/index.js';
import { track } from '../track.js';
import { setOpacity } from './assets.js';
import { walk } from './people.js';

export function initSimulation(deps) {
    const {
        scene, camera, controls, renderer, labelRenderer,
        amrGroup, eyesGroup, animatedWheels, spinningSensors, animatedAntennas,
        factoryGroup, factoryMats, outdoorGroup, hardwareGroup, infinityGroup,
        pointCloud, detBoxMeshes, detLabelObjs, planningLabelObjs,
        collisionBoxes, movingWorkers, bgColors, extras, aimLight, render,
    } = deps;

    const $ = (s) => document.querySelector(s);
    const el = {
        ui: $('#sim-ui'), level: $('[data-g-level]'), layer: $('[data-g-layer]'), objective: $('[data-g-objective]'),
        timer: $('[data-g-timer]'), scoreLabel: $('[data-g-score-label]'), score: $('[data-g-score]'),
        panel: $('[data-g-panel]'), minimap: $('[data-g-minimap]'), alert: $('[data-g-alert]'), toast: $('[data-g-toast]'),
        menu: $('[data-g-menu]'), levels: $('[data-g-levels]'), total: $('[data-g-total]'),
        brief: $('[data-g-brief]'), briefLayer: $('[data-g-brief-layer]'), briefTitle: $('[data-g-brief-title]'), briefText: $('[data-g-brief-text]'), briefHow: $('[data-g-brief-how]'),
        result: $('[data-g-result]'), resultTitle: $('[data-g-result-title]'), resultStars: $('[data-g-result-stars]'), resultScore: $('[data-g-result-score]'), resultNote: $('[data-g-result-note]'), next: $('[data-g-next]'),
        top: $('.g-top'),
    };

    // ── progress ──────────────────────────────────────────────────────────────
    let progress = {};
    try { progress = JSON.parse(localStorage.getItem('bringup') || '{}'); } catch {}
    const save = () => { try { localStorage.setItem('bringup', JSON.stringify(progress)); } catch {} };
    const starStr = (n) => '★★★'.slice(0, n) + '☆☆☆'.slice(0, 3 - n);

    // ── shared state ──────────────────────────────────────────────────────────
    let isSimulationMode = false;
    let savedScrollY = 0;
    let lastTime = performance.now() / 1000;
    let mode = 'menu';           // menu | brief | play | result
    let level = null;
    let timeLeft = null;
    const robot = { speed: 0 };
    const input = { up: false, down: false, left: false, right: false };
    let map = null;              // costmap, built on first use
    const camGoal = { pos: new THREE.Vector3(0, 20, -15), look: new THREE.Vector3(), k: 4 };
    let toastTimer = 0;

    const hud = {
        objective(t) { if (el.objective) el.objective.textContent = t; },
        score(v, label) { if (el.score) el.score.textContent = v; if (label && el.scoreLabel) el.scoreLabel.textContent = label; },
        panel(html) { el.panel.innerHTML = html; el.panel.hidden = !html; return el.panel; },
        alert(text, lvl = 'warn') { el.alert.hidden = !text; if (text) { el.alert.textContent = text; el.alert.dataset.level = lvl; } },
        toast(text, tone = 'ok') {
            el.toast.textContent = text; el.toast.dataset.tone = tone; el.toast.hidden = false;
            el.toast.classList.remove('is-on'); void el.toast.offsetWidth; el.toast.classList.add('is-on');
            toastTimer = 2.2;
        },
        minimap(on) { el.minimap.hidden = !on; return el.minimap; },
        addTime(s) { if (timeLeft !== null) { timeLeft += s; el.timer.dataset.bonus = ''; setTimeout(() => delete el.timer.dataset.bonus, 900); } },
    };

    // ── scene control for levels ──────────────────────────────────────────────
    function show(family, { robotVisible = true, workers = false, ghost = 1 } = {}) {
        factoryGroup.visible = family === 'factory';
        outdoorGroup.visible = family === 'outdoor';
        hardwareGroup.visible = family === 'hardware';
        infinityGroup.visible = false;
        pointCloud.visible = false;
        detBoxMeshes.forEach((m) => { m.visible = false; });
        detLabelObjs.forEach((o) => { o.visible = false; });
        planningLabelObjs.forEach((o) => { o.visible = false; });
        amrGroup.visible = robotVisible;
        setOpacity(factoryMats, ghost);
        movingWorkers.forEach((w) => { w.mesh.visible = workers && family === 'factory'; });
        // the journey's world: no roof, no fleet; the x-ray robot gets its own floor
        if (deps.roof) deps.roof.visible = false;
        if (deps.twin) deps.twin.group.visible = false;
        if (deps.siteGroup) deps.siteGroup.visible = family === 'factory' && ghost === 1;
        if (family === 'hardware') {
            hardwareGroup.position.set(0, 0, 0);
            hardwareGroup.scale.setScalar(1);
            deps.hwFloors?.forEach((m) => { m.visible = true; });
            if (deps.xrayGroup) deps.xrayGroup.visible = true;
        }
        const bg = family === 'hardware' ? 0xf4f6f8 : family === 'none' ? 0xf2f1ec : 0xf0f4f8;
        scene.background.set(ghost < 1 ? 0x080b11 : bg);
        scene.fog.color.copy(scene.background);
        scene.fog.density = ghost < 1 ? 0.01 : 0.008;
        const env = family === 'factory' ? 'warehouse' : family === 'outdoor' ? 'city' : 'studio';
        scene.environment = extras?.env?.[env] ?? null;
        scene.environmentIntensity = ghost < 1 ? 0.15 : 0.6;
    }

    const ctx = {
        THREE, scene, camera, renderer, labelRenderer, hud, input, robot, deps,
        get map() { if (!map) map = buildCostmap(collisionBoxes); return map; },
        show,
        /** Ask the camera to ease toward a position, looking at a point. */
        camTo(pos, look, k = 4) { camGoal.pos.copy(pos); camGoal.look.copy(look); camGoal.k = k; },
        /** Drive the player robot with a command; returns distance moved. */
        drive(cmd, dt, opts = {}) {
            return stepVehicle(amrGroup, robot, cmd, dt, { boxes: collisionBoxes, circles: opts.circles ?? [], maxSpeed: opts.maxSpeed });
        },
        manual() { return { throttle: (input.up ? 1 : 0) - (input.down ? 1 : 0), turn: (input.left ? 1 : 0) - (input.right ? 1 : 0) }; },
        finish(result) { finishLevel(result); },
        get timeLeft() { return timeLeft; },
    };

    // ── menu ──────────────────────────────────────────────────────────────────
    function renderMenu() {
        const total = LEVELS.reduce((s, l) => s + (progress[l.id] || 0), 0);
        el.total.textContent = `${total} / ${LEVELS.length * 3}`;
        el.levels.innerHTML = LEVELS.map((l, i) => `
            <button class="g-lvl" type="button" data-level="${i}">
                <span class="g-lvl__n">${String(i + 1).padStart(2, '0')}</span>
                <span class="g-lvl__layer">${esc(l.layer)}</span>
                <span class="g-lvl__title">${esc(l.title)}</span>
                <span class="g-lvl__tag">${esc(l.tagline)}</span>
                <span class="g-lvl__stars" aria-label="${progress[l.id] || 0} of 3 stars">${starStr(progress[l.id] || 0)}</span>
            </button>`).join('');
        el.levels.querySelectorAll('[data-level]').forEach((b) => b.addEventListener('click', () => openBrief(+b.dataset.level)));
    }

    function setModal(name) {
        el.menu.hidden = name !== 'menu';
        el.brief.hidden = name !== 'brief';
        el.result.hidden = name !== 'result';
        syncUi();
    }

    /** Expose the mode to CSS: the touch pad only shows in levels you drive. */
    function syncUi() {
        if (!el.ui) return;
        el.ui.dataset.mode = mode;
        if (mode === 'play' && level?.pad) el.ui.dataset.pad = level.pad; else delete el.ui.dataset.pad;
    }

    function openMenu() {
        teardownLevel();
        mode = 'menu';
        renderMenu();
        setModal('menu');
        el.top.hidden = true;
        hud.panel('');
        hud.minimap(false);
        hud.alert(null);
        show('factory', { workers: true });
        amrGroup.position.set(0, 0, 0); amrGroup.rotation.set(0, 0, 0);
        el.levels.querySelector('[data-level]')?.focus();
    }

    let briefIndex = 0;
    function openBrief(i) {
        teardownLevel();
        briefIndex = i;
        const l = LEVELS[i];
        mode = 'brief';
        el.briefLayer.textContent = `Level ${i + 1} · ${l.layer}`;
        el.briefTitle.innerHTML = l.brief.title; // static, authored markup
        el.briefText.textContent = l.brief.text;
        el.briefHow.innerHTML = l.brief.how.map((h) => `<li>${h}</li>`).join('');
        setModal('brief');
        el.top.hidden = true;
        $('[data-g-start]')?.focus();
    }

    function startLevel() {
        const l = LEVELS[briefIndex];
        teardownLevel();
        level = l;
        mode = 'play';
        setModal(null);
        el.top.hidden = false;
        el.level.textContent = l.title;
        el.layer.textContent = `${String(briefIndex + 1).padStart(2, '0')} · ${l.layer}`;
        hud.score('0', l.scoreLabel || 'Score');
        hud.alert(null);
        timeLeft = l.time ?? null;
        el.timer.hidden = timeLeft === null;
        if (timeLeft !== null) el.timer.textContent = fmtTime(timeLeft);
        robot.speed = 0;
        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        l.setup(ctx);
        syncUi();
        lastTime = performance.now() / 1000;
        track('level-start', { level: l.title });
    }

    function teardownLevel() {
        if (level) { level.teardown(ctx); level = null; }
        hud.panel('');
        hud.minimap(false);
        hud.alert(null);
    }

    function finishLevel(result) {
        if (mode !== 'play') return;
        mode = 'result';
        const l = level;
        const prev = progress[l.id] || 0;
        if (result.stars > prev) { progress[l.id] = result.stars; save(); }
        el.resultTitle.textContent = result.title || (result.stars ? `${l.title}: done` : `${l.title}: not quite`);
        el.resultStars.textContent = starStr(result.stars);
        el.resultStars.dataset.n = result.stars;
        el.resultScore.textContent = result.score;
        el.resultNote.textContent = result.note || '';
        el.next.hidden = briefIndex >= LEVELS.length - 1;
        setModal('result');
        track('level-finish', { level: l.title, stars: result.stars, score: String(result.score) });
    }

    // ── input ─────────────────────────────────────────────────────────────────
    const KEYMAP = { w: 'up', W: 'up', ArrowUp: 'up', s: 'down', S: 'down', ArrowDown: 'down', a: 'left', A: 'left', ArrowLeft: 'left', d: 'right', D: 'right', ArrowRight: 'right' };
    window.addEventListener('keydown', (e) => {
        if (!isSimulationMode) return;
        if (e.target.closest?.('input, textarea')) return;
        if (e.key === 'Escape') { if (mode === 'menu') exitSim(); else openMenu(); return; }
        if (e.key === 'Enter' && mode === 'brief') { startLevel(); return; }
        const k = KEYMAP[e.key];
        if (k) { e.preventDefault(); input[k] = true; }
        if (mode === 'play' && level?.key) level.key(ctx, e);
    });
    window.addEventListener('keyup', (e) => { const k = KEYMAP[e.key]; if (k) input[k] = false; });

    const PAD = { 'btn-w': 'up', 'btn-s': 'down', 'btn-a': 'left', 'btn-d': 'right' };
    Object.entries(PAD).forEach(([id, k]) => {
        const b = document.getElementById(id);
        if (!b) return;
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); input[k] = true; });
        ['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) => b.addEventListener(ev, () => { input[k] = false; }));
    });

    // click-to-pick in the 3D view (levels opt in with a `pointer` handler)
    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    window.addEventListener('pointerdown', (e) => {
        if (!isSimulationMode || mode !== 'play' || !level?.pointer) return;
        if (e.target.closest?.('.g-card, .g-modal, .g-rotate, button, input, label, .g-board, #sim-controls')) return;
        const r = renderer.domElement.getBoundingClientRect();
        ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(ndc, camera);
        level.pointer(ctx, ray, e);
    });

    $('[data-g-start]')?.addEventListener('click', startLevel);
    $('[data-g-retry]')?.addEventListener('click', () => openBrief(briefIndex));
    el.next?.addEventListener('click', () => openBrief(Math.min(briefIndex + 1, LEVELS.length - 1)));
    document.querySelectorAll('[data-g-open-menu]').forEach((b) => b.addEventListener('click', openMenu));
    document.querySelectorAll('[data-sim-exit], #exit-sim-btn').forEach((b) => b.addEventListener('click', exitSim));

    // ── enter / exit ──────────────────────────────────────────────────────────
    function enterSim(levelIndex) {
        isSimulationMode = true;
        savedScrollY = window.scrollY;
        document.body.classList.add('sim-active');
        controls.autoRotate = false;
        controls.enableRotate = false;
        controls.minDistance = 0; controls.maxDistance = Infinity;
        controls.minPolarAngle = 0; controls.maxPolarAngle = Math.PI;
        camera.position.set(0, 20, -16);
        if (Number.isInteger(levelIndex)) openBrief(levelIndex); else openMenu();
        lastTime = performance.now() / 1000;
        track('game-open', { from: Number.isInteger(levelIndex) ? `level ${levelIndex + 1}` : 'campaign' });
    }

    // ── phones: ask for landscape (CSS shows .g-rotate when held upright) ─────
    const canLock = !!(document.documentElement.requestFullscreen && screen.orientation?.lock);
    let wentFullscreen = false;
    const rotateBtn = $('[data-g-rotate-go]');
    if (rotateBtn) {
        if (!canLock) rotateBtn.hidden = true;
        rotateBtn.addEventListener('click', async () => {
            try {
                await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
                wentFullscreen = true;
                await screen.orientation.lock('landscape');
            } catch { /* not allowed here: rotating by hand still works */ }
        });
    }
    $('[data-g-rotate-skip]')?.addEventListener('click', () => document.body.classList.add('rotate-ok'));

    function exitSim() {
        if (!isSimulationMode) return;
        if (wentFullscreen && document.fullscreenElement) {
            try { screen.orientation?.unlock?.(); } catch { /* ignore */ }
            document.exitFullscreen().catch(() => {});
        }
        wentFullscreen = false;
        teardownLevel();
        setModal(null);
        isSimulationMode = false;
        mode = 'menu';
        document.body.classList.remove('sim-active');
        window.scrollTo({ top: savedScrollY, behavior: 'instant' });
        Object.keys(input).forEach((k) => { input[k] = false; });
        controls.autoRotate = true;
        amrGroup.position.set(0, 0, 0);
        amrGroup.rotation.set(0, 0, 0);
        amrGroup.visible = true;
        setOpacity(factoryMats, 1);
    }

    document.querySelectorAll('[data-sim-start]').forEach((btn) => btn.addEventListener('click', () => {
        const n = btn.dataset.simStart;
        enterSim(n ? Number(n) : undefined);
    }));

    // ── per frame ─────────────────────────────────────────────────────────────
    function animateWorld(t, dt) {
        if (factoryGroup.visible) {
            movingWorkers.forEach((w) => {
                if (!w.mesh.visible) return;
                w.z += w.speed * dt;
                if (w.z > 60) w.z = -60;
                if (w.z < -60) w.z = 60;
                w.mesh.position.z = w.z;
                w.phase += Math.abs(w.speed) * dt * 3.4;
                walk(w, w.phase);
            });
            extras?.factory?.update(dt);
        }
        const wheelRot = (robot.speed * dt) / 0.4;
        animatedWheels.forEach((w) => { w.rotation.x += wheelRot; });
        spinningSensors.forEach((s) => { s.rotation.y += 0.15; });
        animatedAntennas.forEach((a) => {
            a.pivot.rotation.x = a.baseLean + Math.sin(t * 2 + a.phaseX) * 0.08 + Math.sin(t * 15 + a.phaseX) * 0.03;
            a.pivot.rotation.z = Math.cos(t * 1.5 + a.phaseZ) * 0.06 + Math.cos(t * 18 + a.phaseZ) * 0.02;
        });
        eyesGroup.position.x = Math.sin(t * 1.2) * 0.12;
        eyesGroup.position.y = 0.15 + Math.cos(t * 0.8) * 0.03;
    }

    function tickSim(t) {
        const dt = Math.min(t - lastTime, 0.1);
        lastTime = t;

        if (mode === 'play' && level) {
            if (timeLeft !== null) {
                timeLeft -= dt;
                el.timer.textContent = fmtTime(timeLeft);
                el.timer.toggleAttribute('data-low', timeLeft < 10);
                if (timeLeft <= 0) { timeLeft = 0; finishLevel(level.timeUp(ctx)); }
            }
            if (mode === 'play') level.tick(ctx, dt, t);
        } else {
            // idle behind menus: slow orbit over the warehouse
            const a = t * 0.08;
            ctx.camTo(new THREE.Vector3(Math.sin(a) * 26, 18, Math.cos(a) * 26), new THREE.Vector3(0, 0, 0), 1.5);
            robot.speed = 0;
        }
        if (toastTimer > 0 && (toastTimer -= dt) <= 0) el.toast.hidden = true;

        animateWorld(t, dt);

        const k = 1 - Math.exp(-dt * camGoal.k);
        camera.position.lerp(camGoal.pos, k);
        controls.target.lerp(camGoal.look, Math.min(1, k * 1.5));
        camera.lookAt(controls.target);
        aimLight?.(controls.target.x, 0, controls.target.z);

        render(false);
    }

    return {
        get isSimulationMode() { return isSimulationMode; },
        enterSim, exitSim, tickSim,
    };
}
