---
title: This site
summary: A robot you can scroll through layer by layer, then put to work with real path planners.
layer: making
year: "2026"
stack: [Three.js, WebGL shaders, PID, SLAM, Inverse kinematics, A*, Astro]
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

A list of skills doesn't show how the parts of a robot fit together. A robot you can move through, and then put to work, does.

## The story

The home page has one 3D stage that follows the journey as you scroll. A small director glides the camera and scene parameters between chapters, so warehouse to LiDAR to perception is one continuous shot, and fades between environments. Each chapter adds the visualisation that matters for it: the LiDAR view samples the warehouse into a point cloud and builds a pose graph behind the robot, with loop closures arcing back to earlier keyframes. Perception draws safety fields around the robot, and planning lays site rules over the road.

## The game: "Bring-up"

A six-level campaign that follows the robot up its stack. Each level is a small, honest model of the real problem:

1. **Wire it.** Connect every load to the right power rail and data bus on a harness board. The wrong voltage blows a fuse.
2. **Tune it.** A PID steering controller on a slalom, with steering lag, a slew limit, sensor noise, a filtered derivative and a weak wheel, so P, I and D each earn their place. Scored on RMS cross-track error.
3. **Map it.** SLAM in the dark. The map is built from LiDAR at the *estimated* pose, and odometry drifts. Returning to a mapped place closes a loop and relaxes the error back along the trajectory, and fiducial markers give absolute fixes. Scored on coverage × accuracy.
4. **Pick it.** A 4-axis arm with analytic inverse kinematics intercepts boxes on a moving belt and sorts out the defects.
5. **Deliver it.** Timed pick-and-drop with a real planning stack: an inflated costmap from the warehouse's collision volumes, Dijkstra / A* / greedy search replayed on the floor, line-of-sight smoothing and a pure-pursuit autopilot. Spills block aisles mid-route and force a replan, people trip the safety field, and the battery needs a charger.
6. **Run the fleet.** Dispatch three robots to a live order board. Each plans with A*; they yield by priority, and deadlocks are broken by replanning around the blocker.

## Assets

The environments use CC0 models from Kenney (factory, characters, vehicles, city kits) and CC0 HDRI lighting via @pmndrs/assets, originally from Poly Haven, toned down to match the site's palette. Credits are in `public/models/CREDITS.md`.
