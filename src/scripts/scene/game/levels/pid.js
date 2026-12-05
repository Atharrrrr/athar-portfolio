/**
 * pid.js
 * The plant and controller for "Tune it": a robot driving a slalom at
 * constant speed, steered by a PID on cross-track error. The steering
 * actuator has lag and a rate limit, and one wheel is slightly weaker, so:
 *   - P alone is sluggish (low gain) or oscillates (high gain),
 *   - D damps the oscillation,
 *   - I removes the steady offset from the weak wheel.
 * Pure functions, no three.js, so it can be tested on its own.
 */

export const SPEED = 3.2;          // world units per second
export const TAU = 0.32;           // steering lag (s)
export const MAX_RATE = 1.7;       // rad/s
export const BIAS = 0.3;           // rad/s drift from wheel mismatch
export const LENGTH = 66;          // slalom length along z
export const NOISE = 0.03;         // cross-track measurement noise (m)
export const SLEW = 25;             // max steering command change (rad/s per s)

/** Slalom centreline: x as a function of z (and its slope). */
export function track(z) {
    const a = z < 12 ? (z / 12) * 2.4 : 2.4;
    const w = (2 * Math.PI) / 20;
    return { x: a * Math.sin(w * z), dx: a * w * Math.cos(w * z) + (z < 12 ? (2.4 / 12) * Math.sin(w * z) : 0) };
}

export function createRun(gains) {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 - 0.5; };
    return { x: 0, z: 0, th: 0, w: 0, cmd: 0, i: 0, d: 0, ePrev: 0, t: 0, sq: 0, n: 0, max: 0, done: false, off: false, gains, rnd };
}

/** Advance one fixed step. Returns the signed cross-track error. */
export function step(s, dt) {
    const { kp, ki, kd } = s.gains;
    const tr = track(s.z);
    // signed lateral error, positive when the robot is left (+x) of the line
    const th0 = Math.atan(tr.dx);
    const e = (s.x - tr.x) * Math.cos(th0);
    const meas = e + NOISE * (s.rnd() + s.rnd() + s.rnd()); // what the controller sees
    s.i = Math.max(-3, Math.min(3, s.i + meas * dt));
    s.d += ((meas - s.ePrev) / dt - s.d) * Math.min(1, dt / 0.1); // filtered derivative
    const de = s.d;
    s.ePrev = meas;
    const want = Math.max(-MAX_RATE, Math.min(MAX_RATE, -(kp * meas + ki * s.i + kd * de)));
    s.cmd += Math.max(-SLEW * dt, Math.min(SLEW * dt, want - s.cmd));
    s.w += (s.cmd - s.w) * Math.min(1, dt / TAU);
    s.th += (s.w + BIAS) * dt;
    s.x += SPEED * Math.sin(s.th) * dt;
    s.z += SPEED * Math.cos(s.th) * dt;
    s.t += dt;
    if (s.t > 0.4) { s.sq += e * e; s.n++; s.max = Math.max(s.max, Math.abs(e)); }
    if (Math.abs(e) > 2.2) { s.off = true; s.done = true; }
    if (s.z >= LENGTH) s.done = true;
    return e;
}

export const rms = (s) => Math.sqrt(s.sq / Math.max(1, s.n));
