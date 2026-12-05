/**
 * planner.js
 * A small, real path-planning stack for the pick-and-drop game.
 *
 *  - buildCostmap(): rasterises the warehouse's collision volumes into an
 *    occupancy grid and inflates obstacles by the robot's radius, like a
 *    navigation costmap.
 *  - plan(): 8-connected grid search with Dijkstra, A* or greedy best-first.
 *    Records the order cells were expanded so the search can be replayed.
 *  - smooth(): line-of-sight shortcutting ("string pulling") so the robot
 *    follows straight segments instead of grid zig-zags.
 */

export const ALGORITHMS = {
    dijkstra: {
        label: 'Dijkstra',
        blurb: 'Expands evenly in every direction. Always finds the shortest path, but explores the most.',
    },
    astar: {
        label: 'A*',
        blurb: 'Dijkstra plus a heuristic that pulls the search toward the goal. Still optimal, far less exploring.',
    },
    greedy: {
        label: 'Greedy',
        blurb: 'Follows the heuristic alone. Very fast to plan, but the route can be longer than it needs to be.',
    },
};

const SQRT2 = Math.SQRT2;

export function buildCostmap(boxes, { minX = -31.5, maxX = 31.5, minZ = -89.5, maxZ = 109.5, res = 0.5, inflate = 0.85 } = {}) {
    const cols = Math.ceil((maxX - minX) / res);
    const rows = Math.ceil((maxZ - minZ) / res);
    const occ = new Uint8Array(cols * rows);      // raw obstacles
    const blocked = new Uint8Array(cols * rows);  // inflated by robot radius

    const mark = (arr, x0, z0, x1, z1) => {
        const c0 = Math.max(0, Math.floor((x0 - minX) / res));
        const c1 = Math.min(cols - 1, Math.floor((x1 - minX) / res));
        const r0 = Math.max(0, Math.floor((z0 - minZ) / res));
        const r1 = Math.min(rows - 1, Math.floor((z1 - minZ) / res));
        for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) arr[r * cols + c] = 1;
    };
    for (const b of boxes) {
        if (b.min.y > 2.0 || b.max.y < 0.05) continue; // overhead or flat
        mark(occ, b.min.x, b.min.z, b.max.x, b.max.z);
        mark(blocked, b.min.x - inflate, b.min.z - inflate, b.max.x + inflate, b.max.z + inflate);
    }
    // keep a margin from the outer walls
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        if (c < 2 || r < 2 || c >= cols - 2 || r >= rows - 2) blocked[r * cols + c] = 1;
    }

    const toCell = (x, z) => {
        const c = Math.min(cols - 1, Math.max(0, Math.floor((x - minX) / res)));
        const r = Math.min(rows - 1, Math.max(0, Math.floor((z - minZ) / res)));
        return r * cols + c;
    };
    const toWorld = (i) => ({ x: minX + ((i % cols) + 0.5) * res, z: minZ + (Math.floor(i / cols) + 0.5) * res });

    /** Nearest free cell to a world point (spiral search). */
    const nearestFree = (x, z) => {
        const start = toCell(x, z);
        if (!blocked[start]) return start;
        const sc = start % cols, sr = Math.floor(start / cols);
        for (let rad = 1; rad < 40; rad++) {
            for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
                if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
                const r = sr + dr, c = sc + dc;
                if (r < 0 || c < 0 || r >= rows || c >= cols) continue;
                if (!blocked[r * cols + c]) return r * cols + c;
            }
        }
        return start;
    };

    /** Is every cell on the straight segment between two cells free? */
    const lineFree = (a, b) => {
        let x0 = a % cols, y0 = Math.floor(a / cols);
        const x1 = b % cols, y1 = Math.floor(b / cols);
        const dx = Math.abs(x1 - x0), dy = Math.abs(y1 - y0);
        const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
        let err = dx - dy;
        for (;;) {
            if (blocked[y0 * cols + x0]) return false;
            if (x0 === x1 && y0 === y1) return true;
            const e2 = 2 * err;
            if (e2 > -dy) { err -= dy; x0 += sx; }
            if (e2 < dx) { err += dx; y0 += sy; }
        }
    };

    return { cols, rows, res, minX, minZ, occ, blocked, toCell, toWorld, nearestFree, lineFree };
}

// Binary min-heap keyed by f
class Heap {
    constructor() { this.k = []; this.v = []; }
    get size() { return this.k.length; }
    push(key, val) {
        const k = this.k, v = this.v;
        let i = k.length; k.push(key); v.push(val);
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (k[p] <= key) break;
            k[i] = k[p]; v[i] = v[p]; i = p;
        }
        k[i] = key; v[i] = val;
    }
    pop() {
        const k = this.k, v = this.v;
        const top = v[0];
        const lk = k.pop(), lv = v.pop();
        if (k.length) {
            let i = 0;
            const n = k.length;
            for (;;) {
                let c = 2 * i + 1;
                if (c >= n) break;
                if (c + 1 < n && k[c + 1] < k[c]) c++;
                if (k[c] >= lk) break;
                k[i] = k[c]; v[i] = v[c]; i = c;
            }
            k[i] = lk; v[i] = lv;
        }
        return top;
    }
}

/**
 * Grid search from start to goal cell.
 * Returns { found, path (cell indices), order (expansion order), expanded, cost, ms }.
 */
export function plan(map, start, goal, algo = 'astar', hWeight = 1) {
    const t0 = performance.now();
    const { cols, rows, blocked, res } = map;
    const n = cols * rows;
    const g = new Float32Array(n).fill(Infinity);
    const parent = new Int32Array(n).fill(-1);
    const closed = new Uint8Array(n);
    const order = [];
    const gc = goal % cols, gr = Math.floor(goal / cols);
    const h = (i) => {
        const dx = Math.abs((i % cols) - gc), dy = Math.abs(Math.floor(i / cols) - gr);
        return (dx + dy) + (SQRT2 - 2) * Math.min(dx, dy); // octile distance
    };
    const wG = algo === 'greedy' ? 0 : 1;
    const wH = algo === 'dijkstra' ? 0 : hWeight;

    const open = new Heap();
    g[start] = 0;
    open.push(wH * h(start), start);
    const N = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, SQRT2], [1, -1, SQRT2], [-1, 1, SQRT2], [-1, -1, SQRT2]];
    let found = false;

    while (open.size) {
        const cur = open.pop();
        if (closed[cur]) continue;
        closed[cur] = 1;
        order.push(cur);
        if (cur === goal) { found = true; break; }
        const cc = cur % cols, cr = Math.floor(cur / cols);
        for (const [dc, dr, w] of N) {
            const c = cc + dc, r = cr + dr;
            if (c < 0 || r < 0 || c >= cols || r >= rows) continue;
            const ni = r * cols + c;
            if (blocked[ni] || closed[ni]) continue;
            // no cutting corners past obstacles
            if (dc && dr && (blocked[cr * cols + c] || blocked[r * cols + cc])) continue;
            const ng = g[cur] + w;
            if (ng < g[ni]) {
                g[ni] = ng;
                parent[ni] = cur;
                open.push(wG * ng + wH * h(ni) * (algo === 'greedy' ? 1 : 1.0001), ni);
            }
        }
    }

    const path = [];
    if (found) for (let i = goal; i !== -1; i = parent[i]) path.push(i);
    path.reverse();
    return { found, path, order, expanded: order.length, cost: found ? g[goal] * res : 0, ms: performance.now() - t0 };
}

/** Drop intermediate cells that have line of sight to a later one. */
export function smooth(map, path) {
    if (path.length < 3) return path.slice();
    const out = [path[0]];
    let i = 0;
    while (i < path.length - 1) {
        let j = path.length - 1;
        while (j > i + 1 && !map.lineFree(path[i], path[j])) j--;
        out.push(path[j]);
        i = j;
    }
    return out;
}
