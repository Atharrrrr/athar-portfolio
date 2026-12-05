/**
 * planners.js
 * A planning lab on the warehouse costmap: eleven planners from three
 * families, behind one interface so the game can run, replay and compare them.
 *
 *   Grid search   BFS · Dijkstra · A* · Weighted A* · Greedy · Jump Point Search
 *   Any-angle     Theta*
 *   Sampling      RRT · RRT-Connect · RRT* · PRM
 *
 * planAny(map, start, goal, key) → {
 *   kind: 'grid' | 'tree', found, pts: [{x,z}] (world path to follow),
 *   order: cells in expansion order (grid), edges: [x1,z1,x2,z2,…] (tree),
 *   expanded, cost (metres, raw planned path), ms }
 */

import { plan as gridPlan, smooth } from './planner.js';

export const PLANNERS = {
    bfs: { label: 'BFS', family: 'Grid search', blurb: 'Breadth-first: expands in rings, every step costing the same. Finds the fewest steps, not the shortest distance.' },
    dijkstra: { label: 'Dijkstra', family: 'Grid search', blurb: 'Expands evenly by true distance. Always the shortest grid path, but explores the most.' },
    astar: { label: 'A*', family: 'Grid search', blurb: 'Dijkstra plus an admissible heuristic pulling it toward the goal. Still optimal, far less exploring.' },
    wastar: { label: 'Weighted A*', family: 'Grid search', blurb: 'A* with the heuristic inflated ×2.5: much faster, and the path is at most 2.5× longer (usually far less).' },
    greedy: { label: 'Greedy', family: 'Grid search', blurb: 'Follows the heuristic alone. Lightning fast, no optimality guarantee.' },
    jps: { label: 'JPS', family: 'Grid search', blurb: 'Jump Point Search: A* that skips symmetric paths by jumping along straight lines. Same optimal path, a fraction of the nodes.' },
    theta: { label: 'Theta*', family: 'Any-angle', blurb: 'A* that lets each node link to its grandparent when there is line of sight, so paths are not forced onto grid angles.' },
    rrt: { label: 'RRT', family: 'Sampling', blurb: 'Rapidly-exploring random tree: grows toward random samples until it reaches the goal. Fast in big spaces, but the path is jagged.' },
    rrtconnect: { label: 'RRT-Connect', family: 'Sampling', blurb: 'Grows trees from both ends and greedily tries to join them. Usually the quickest sampling planner to a first solution.' },
    rrtstar: { label: 'RRT*', family: 'Sampling', blurb: 'RRT that chooses the cheapest parent and rewires neighbours, so the path keeps improving toward optimal.' },
    prm: { label: 'PRM', family: 'Sampling', blurb: 'Probabilistic roadmap: scatter samples, connect neighbours into a graph once, then search it. Great when you plan many queries.' },
};
export const PLANNER_KEYS = Object.keys(PLANNERS);

const SQRT2 = Math.SQRT2;
const len = (pts) => pts.reduce((s, p, i) => (i ? s + Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) : 0), 0);

export function planAny(map, start, goal, key) {
    const t0 = performance.now();
    let r;
    if (['dijkstra', 'astar', 'greedy', 'wastar'].includes(key)) r = grid(map, start, goal, key);
    else if (key === 'bfs') r = bfs(map, start, goal);
    else if (key === 'jps') r = jps(map, start, goal);
    else if (key === 'theta') r = theta(map, start, goal);
    else if (key === 'prm') r = prm(map, start, goal);
    else r = rrtFamily(map, start, goal, key);
    r.ms = performance.now() - t0;
    // sampling paths are reported raw (that's what the planner produced), but
    // the robot follows a shortcut-smoothed version, as OMPL/MoveIt do
    if (r.kind === 'tree' && r.found) r.pts = shortcut(map, r.pts);
    if (r.found) { r.pts[0] = { ...start }; r.pts[r.pts.length - 1] = { ...goal }; }
    return r;
}

// ── grid search ─────────────────────────────────────────────────────────────
function cellsToResult(map, found, path, order, extra = {}) {
    const raw = path.map(map.toWorld);
    return { kind: 'grid', found, order, expanded: extra.expanded ?? order.length, cost: found ? len(raw) : 0, pts: found ? (extra.anyAngle ? raw : smooth(map, path).map(map.toWorld)) : [], ...extra };
}

function grid(map, start, goal, key) {
    const s = map.nearestFree(start.x, start.z), g = map.nearestFree(goal.x, goal.z);
    const r = gridPlan(map, s, g, key === 'wastar' ? 'astar' : key, key === 'wastar' ? 2.5 : 1);
    return cellsToResult(map, r.found, r.path, r.order);
}

function bfs(map, start, goal) {
    const { cols, rows, blocked } = map;
    const s = map.nearestFree(start.x, start.z), g = map.nearestFree(goal.x, goal.z);
    const parent = new Int32Array(cols * rows).fill(-1), seen = new Uint8Array(cols * rows);
    const q = new Int32Array(cols * rows); let qh = 0, qt = 0;
    q[qt++] = s; seen[s] = 1;
    const order = [];
    let found = false;
    while (qh < qt) {
        const cur = q[qh++];
        order.push(cur);
        if (cur === g) { found = true; break; }
        const cc = cur % cols, cr = (cur / cols) | 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const c = cc + dc, r = cr + dr;
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
            const n = r * cols + c;
            if (seen[n] || blocked[n]) continue;
            if (dc && dr && (blocked[cr * cols + c] || blocked[r * cols + cc])) continue;
            seen[n] = 1; parent[n] = cur; q[qt++] = n;
        }
    }
    const path = [];
    if (found) for (let i = g; i !== -1; i = parent[i]) path.push(i);
    return cellsToResult(map, found, path.reverse(), order);
}

/** Jump Point Search (8-connected, no corner cutting). */
function jps(map, start, goal) {
    const { cols, rows, blocked } = map;
    const s = map.nearestFree(start.x, start.z), g = map.nearestFree(goal.x, goal.z);
    const gx = g % cols, gy = (g / cols) | 0;
    const ok = (x, y) => x >= 0 && y >= 0 && x < cols && y < rows && !blocked[y * cols + x];
    const scanned = [];
    const jump = (x, y, px, py) => {
        const dx = x - px, dy = y - py;
        if (!ok(x, y)) return null;
        scanned.push(y * cols + x);
        if (x === gx && y === gy) return [x, y];
        if (dx && dy) {
            if (jump(x + dx, y, x, y) || jump(x, y + dy, x, y)) return [x, y];
        } else if (dx) {
            if ((ok(x, y - 1) && !ok(x - dx, y - 1)) || (ok(x, y + 1) && !ok(x - dx, y + 1))) return [x, y];
        } else if (dy) {
            if ((ok(x - 1, y) && !ok(x - 1, y - dy)) || (ok(x + 1, y) && !ok(x + 1, y - dy))) return [x, y];
        }
        if (dx && dy) return ok(x + dx, y) && ok(x, y + dy) ? jump(x + dx, y + dy, x, y) : null;
        return jump(x + dx, y + dy, x, y);
    };
    const neighbours = (x, y, px, py) => {
        const out = [];
        if (px < 0) {
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                if (!ok(x + dx, y + dy)) continue;
                if (dx && dy && !(ok(x + dx, y) && ok(x, y + dy))) continue;
                out.push([x + dx, y + dy]);
            }
            return out;
        }
        const dx = Math.sign(x - px), dy = Math.sign(y - py);
        if (dx && dy) {
            if (ok(x, y + dy)) out.push([x, y + dy]);
            if (ok(x + dx, y)) out.push([x + dx, y]);
            if (ok(x, y + dy) && ok(x + dx, y)) out.push([x + dx, y + dy]);
        } else if (dx) {
            const next = ok(x + dx, y), top = ok(x, y + 1), bot = ok(x, y - 1);
            if (next) { out.push([x + dx, y]); if (top && ok(x + dx, y + 1)) out.push([x + dx, y + 1]); if (bot && ok(x + dx, y - 1)) out.push([x + dx, y - 1]); }
            if (top) out.push([x, y + 1]);
            if (bot) out.push([x, y - 1]);
        } else {
            const next = ok(x, y + dy), right = ok(x + 1, y), left = ok(x - 1, y);
            if (next) { out.push([x, y + dy]); if (right && ok(x + 1, y + dy)) out.push([x + 1, y + dy]); if (left && ok(x - 1, y + dy)) out.push([x - 1, y + dy]); }
            if (right) out.push([x + 1, y]);
            if (left) out.push([x - 1, y]);
        }
        return out;
    };
    const oct = (ax, ay, bx, by) => { const dx = Math.abs(ax - bx), dy = Math.abs(ay - by); return dx + dy + (SQRT2 - 2) * Math.min(dx, dy); };
    const G = new Map([[s, 0]]), parent = new Map([[s, -1]]), closed = new Set();
    const open = [[oct(s % cols, (s / cols) | 0, gx, gy), s]];
    let found = false, jumpPoints = 0;
    while (open.length) {
        let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
        const [, cur] = open.splice(bi, 1)[0];
        if (closed.has(cur)) continue;
        closed.add(cur); jumpPoints++;
        if (cur === g) { found = true; break; }
        const x = cur % cols, y = (cur / cols) | 0, p = parent.get(cur);
        const px = p >= 0 ? p % cols : -1, py = p >= 0 ? (p / cols) | 0 : -1;
        for (const [nx, ny] of neighbours(x, y, px, py)) {
            const jp = jump(nx, ny, x, y);
            if (!jp) continue;
            const ji = jp[1] * cols + jp[0];
            if (closed.has(ji)) continue;
            const ng = G.get(cur) + oct(x, y, jp[0], jp[1]);
            if (ng < (G.get(ji) ?? Infinity)) { G.set(ji, ng); parent.set(ji, cur); open.push([ng + oct(jp[0], jp[1], gx, gy), ji]); }
        }
    }
    // expand the jump-point chain back into cells
    const path = [];
    if (found) {
        const jpChain = [];
        for (let i = g; i !== -1; i = parent.get(i)) jpChain.push(i);
        jpChain.reverse();
        for (let k = 0; k < jpChain.length - 1; k++) {
            let x = jpChain[k] % cols, y = (jpChain[k] / cols) | 0;
            const tx = jpChain[k + 1] % cols, ty = (jpChain[k + 1] / cols) | 0;
            while (x !== tx || y !== ty) { path.push(y * cols + x); x += Math.sign(tx - x); y += Math.sign(ty - y); }
        }
        path.push(g);
    }
    return cellsToResult(map, found, path, scanned, { expanded: jumpPoints });
}

/** Theta*: any-angle A* with line-of-sight parent shortcuts. */
function theta(map, start, goal) {
    const { cols, rows, blocked } = map;
    const s = map.nearestFree(start.x, start.z), g = map.nearestFree(goal.x, goal.z);
    const gx = g % cols, gy = (g / cols) | 0;
    const dist = (a, b) => Math.hypot((a % cols) - (b % cols), ((a / cols) | 0) - ((b / cols) | 0));
    const G = new Float32Array(cols * rows).fill(Infinity), parent = new Int32Array(cols * rows).fill(-1), closed = new Uint8Array(cols * rows);
    G[s] = 0; parent[s] = s;
    const open = [[Math.hypot((s % cols) - gx, ((s / cols) | 0) - gy), s]];
    const order = [];
    let found = false;
    while (open.length) {
        let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
        const [, cur] = open.splice(bi, 1)[0];
        if (closed[cur]) continue;
        closed[cur] = 1; order.push(cur);
        if (cur === g) { found = true; break; }
        const cc = cur % cols, cr = (cur / cols) | 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
            if (!dr && !dc) continue;
            const c = cc + dc, r = cr + dr;
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
            const n = r * cols + c;
            if (blocked[n] || closed[n]) continue;
            if (dc && dr && (blocked[cr * cols + c] || blocked[r * cols + cc])) continue;
            const pp = parent[cur];
            let ng, np;
            if (map.lineFree(pp, n)) { ng = G[pp] + dist(pp, n); np = pp; } else { ng = G[cur] + dist(cur, n); np = cur; }
            if (ng < G[n]) { G[n] = ng; parent[n] = np; open.push([ng + Math.hypot(c - gx, r - gy), n]); }
        }
    }
    const path = [];
    if (found) { for (let i = g; ; i = parent[i]) { path.push(i); if (i === s) break; } }
    return cellsToResult(map, found, path.reverse(), order, { anyAngle: true });
}

function shortcut(map, pts) {
    const { segFree } = space(map);
    const out = [pts[0]];
    let i = 0;
    while (i < pts.length - 1) {
        let j = pts.length - 1;
        while (j > i + 1 && !segFree(pts[i], pts[j])) j--;
        out.push(pts[j]);
        i = j;
    }
    return out;
}

// ── sampling-based ──────────────────────────────────────────────────────────
function space(map) {
    const x0 = map.minX + 1, x1 = map.minX + map.cols * map.res - 1, z0 = map.minZ + 1, z1 = map.minZ + map.rows * map.res - 1;
    const free = (x, z) => x > x0 && x < x1 && z > z0 && z < z1 && !map.blocked[map.toCell(x, z)];
    const segFree = (a, b) => {
        const d = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(1, Math.ceil(d / (map.res * 0.5)));
        for (let i = 0; i <= n; i++) if (!free(a.x + ((b.x - a.x) * i) / n, a.z + ((b.z - a.z) * i) / n)) return false;
        return true;
    };
    const sample = () => ({ x: x0 + Math.random() * (x1 - x0), z: z0 + Math.random() * (z1 - z0) });
    return { free, segFree, sample };
}

function nearest(nodes, p) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < nodes.length; i++) { const d = (nodes[i].x - p.x) ** 2 + (nodes[i].z - p.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return bi;
}
const steer = (a, b, step) => { const d = Math.hypot(b.x - a.x, b.z - a.z); return d <= step ? { x: b.x, z: b.z } : { x: a.x + ((b.x - a.x) / d) * step, z: a.z + ((b.z - a.z) / d) * step }; };
const treeEdges = (nodes, out = []) => { for (const n of nodes) if (n.p >= 0) out.push(nodes[n.p].x, nodes[n.p].z, n.x, n.z); return out; };
const chain = (nodes, i) => { const pts = []; for (; i >= 0; i = nodes[i].p) pts.push({ x: nodes[i].x, z: nodes[i].z }); return pts.reverse(); };

function rrtFamily(map, start, goal, key) {
    const S = space(map), STEP = 2.2, BUDGET_MS = key === 'rrtstar' ? 260 : 200;
    const t0 = performance.now();
    if (key === 'rrtconnect') {
        const A = [{ ...start, p: -1 }], B = [{ ...goal, p: -1 }];
        let trees = [A, B], found = null, it = 0;
        const extend = (T, q) => {
            const ni = nearest(T, q), nw = steer(T[ni], q, STEP);
            if (!S.segFree(T[ni], nw)) return -1;
            T.push({ ...nw, p: ni });
            return T.length - 1;
        };
        while (!found && performance.now() - t0 < BUDGET_MS && it++ < 6000) {
            const [Ta, Tb] = trees;
            const q = S.sample();
            const ai = extend(Ta, q);
            if (ai >= 0) {
                // connect: keep extending Tb toward the new node
                let bi = -1;
                for (let k = 0; k < 60; k++) {
                    const ni = extend(Tb, Ta[ai]);
                    if (ni < 0) break;
                    bi = ni;
                    if (Math.hypot(Tb[ni].x - Ta[ai].x, Tb[ni].z - Ta[ai].z) < 1e-6) { found = [Ta, ai, Tb, bi]; break; }
                }
            }
            trees = [Tb, Ta];
        }
        const edges = treeEdges(B, treeEdges(A));
        if (!found) return { kind: 'tree', found: false, pts: [], edges, expanded: A.length + B.length, cost: 0 };
        const [Ta, ai, , bi] = found;
        const [ia, ib] = Ta === A ? [ai, bi] : [bi, ai];
        const pts = [...chain(A, ia), ...chain(B, ib).reverse().slice(1)];
        return { kind: 'tree', found: true, pts, edges, expanded: A.length + B.length, cost: len(pts) };
    }

    const nodes = [{ ...start, p: -1, c: 0 }];
    let best = -1, it = 0;
    const star = key === 'rrtstar';
    while (performance.now() - t0 < BUDGET_MS && it++ < (star ? 4000 : 6000)) {
        if (!star && best >= 0) break;
        const q = Math.random() < 0.08 ? goal : S.sample();
        const ni = nearest(nodes, q), nw = steer(nodes[ni], q, STEP);
        if (!S.free(nw.x, nw.z) || !S.segFree(nodes[ni], nw)) continue;
        let p = ni, c = nodes[ni].c + Math.hypot(nw.x - nodes[ni].x, nw.z - nodes[ni].z);
        let near = [];
        if (star) {
            const r = Math.max(STEP * 1.6, Math.min(9, 32 * Math.sqrt(Math.log(nodes.length + 1) / (nodes.length + 1))));
            for (let i = 0; i < nodes.length; i++) if ((nodes[i].x - nw.x) ** 2 + (nodes[i].z - nw.z) ** 2 < r * r) near.push(i);
            for (const i of near) {
                const ci = nodes[i].c + Math.hypot(nw.x - nodes[i].x, nw.z - nodes[i].z);
                if (ci < c && S.segFree(nodes[i], nw)) { c = ci; p = i; }
            }
        }
        nodes.push({ ...nw, p, c });
        const k = nodes.length - 1;
        if (star) for (const i of near) {
            const ci = c + Math.hypot(nw.x - nodes[i].x, nw.z - nodes[i].z);
            if (ci < nodes[i].c && S.segFree(nodes[k], nodes[i])) { nodes[i].p = k; nodes[i].c = ci; }
        }
        const dg = Math.hypot(nw.x - goal.x, nw.z - goal.z);
        if (dg < STEP && S.segFree(nw, goal)) {
            const gc = c + dg;
            if (best < 0 || gc < nodes[best].c) { nodes.push({ ...goal, p: k, c: gc }); best = nodes.length - 1; }
        }
    }
    // costs can change after rewiring; recompute the goal chain's length
    const pts = best >= 0 ? chain(nodes, best) : [];
    return { kind: 'tree', found: best >= 0, pts, edges: treeEdges(nodes), expanded: nodes.length, cost: len(pts) };
}

function prm(map, start, goal) {
    const S = space(map), N = 650, K = 10, R = 10;
    const nodes = [{ ...start }, { ...goal }];
    for (let i = 0; nodes.length < N && i < N * 6; i++) { const p = S.sample(); if (S.free(p.x, p.z)) nodes.push(p); }
    const adj = nodes.map(() => []), edges = [];
    for (let i = 0; i < nodes.length; i++) {
        const cand = [];
        for (let j = 0; j < nodes.length; j++) {
            if (i === j) continue;
            const d = Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
            if (d < R) cand.push([d, j]);
        }
        cand.sort((a, b) => a[0] - b[0]);
        for (const [d, j] of cand.slice(0, K)) {
            if (j < i && adj[j].some(([k]) => k === i)) continue;
            if (!S.segFree(nodes[i], nodes[j])) continue;
            adj[i].push([j, d]); adj[j].push([i, d]);
            edges.push(nodes[i].x, nodes[i].z, nodes[j].x, nodes[j].z);
        }
    }
    // Dijkstra on the roadmap
    const D = new Float64Array(nodes.length).fill(Infinity), P = new Int32Array(nodes.length).fill(-1), done = new Uint8Array(nodes.length);
    D[0] = 0;
    for (;;) {
        let u = -1; for (let i = 0; i < nodes.length; i++) if (!done[i] && (u < 0 || D[i] < D[u])) u = i;
        if (u < 0 || D[u] === Infinity || u === 1) break;
        done[u] = 1;
        for (const [v, w] of adj[u]) if (D[u] + w < D[v]) { D[v] = D[u] + w; P[v] = u; }
    }
    const found = D[1] < Infinity;
    const pts = [];
    if (found) for (let i = 1; i >= 0; i = P[i]) { pts.push({ x: nodes[i].x, z: nodes[i].z }); if (i === 0) break; }
    pts.reverse();
    return { kind: 'tree', found, pts, edges, expanded: nodes.length, cost: found ? len(pts) : 0 };
}
