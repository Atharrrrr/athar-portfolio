---
title: This site
summary: A robot you can scroll through layer by layer, then put to work with real path planners.
layer: making
year: "2026"
stack: [Three.js, WebGL shaders, PID, SLAM, Inverse kinematics, A*, Anomaly detection, Astro]
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

A list of skills doesn't show how the parts of a robot fit together. A robot you can move through, and then put to work, does.

## The story

The home page is one continuous world. The robot is assembled on a test stand in the hall (that's the x-ray view). It then drives off on a route planned with A* around the hall's real obstacles: the localisation chapter shows the robot's own camera view with visual-SLAM features tracked frame to frame, and the perception view draws detections and safety fields. It rolls out of the loading door, across the yard and down the street, where the satellite link appears, then the planning layer: a global path, a speed zone, a keep-out zone, a crossing with a mandatory stop, a pedestrian with a predicted trajectory, and the local planner's candidate arcs, with the ones that would enter the keep-out zone rejected. The finale rises to an aerial digital twin of the whole site, with the roof lifted and a fleet running jobs on their own A* routes.

A small director turns each chapter into a position on the route, a camera move (orbit, follow or aerial) and a set of overlay weights, and glides between them as you scroll. The roof lifts automatically whenever the camera rises above it.

## The game: "Bring-up"

A seven-level campaign that follows the robot up its stack. Each level is a small, honest model of the real problem:

1. **Wire it.** Connect every load to the right power rail and data bus on a harness board. The wrong voltage blows a fuse.
2. **Tune it.** A PID steering controller on a slalom, with steering lag, a slew limit, sensor noise, a filtered derivative and a weak wheel, so P, I and D each earn their place. Scored on RMS cross-track error.
3. **Map it.** SLAM in the dark. The map is built from LiDAR at the *estimated* pose, and odometry drifts. Returning to a mapped place closes a loop and relaxes the error back along the trajectory, and fiducial markers give absolute fixes. Scored on coverage × accuracy.
4. **Pick it.** A 4-axis arm with analytic inverse kinematics intercepts boxes on a moving belt and sorts out the defects.
5. **Deliver it.** Timed pick-and-drop with a real planning stack: an inflated costmap from the warehouse's collision volumes, Dijkstra / A* / greedy search replayed on the floor, line-of-sight smoothing and a pure-pursuit autopilot. Spills block aisles mid-route and force a replan, people trip the safety field, and the battery needs a charger.
6. **Run the fleet.** Dispatch three robots to a live order board. Each plans with A*; they yield by priority, and deadlocks are broken by replanning around the blocker.
7. **Diagnose it.** Predictive maintenance on the fleet. An unsupervised anomaly model learns each robot's normal telemetry (Welford mean and variance), scores live readings as a smoothed z-score, and fits a trend to estimate remaining useful life. You set the alert threshold, trading false alarms from harmless glitches against missed faults, and decide who goes to maintenance.

## Assets

The environments use CC0 models from Kenney (factory, characters, vehicles, and the road, industrial and commercial city kits) and CC0 HDRI lighting via @pmndrs/assets, originally from Poly Haven, toned down to match the site's palette. Credits are in `public/models/CREDITS.md`.
