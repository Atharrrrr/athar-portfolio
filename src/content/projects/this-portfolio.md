---
title: This site
summary: A robot you can scroll through layer by layer, then put to work with real path planners.
layer: making
year: "2026"
stack: [Three.js, WebGL shaders, Grid search, Pure pursuit, Astro]
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

A list of skills doesn't show how the parts of a robot fit together. A robot you can move through, and then put to work, does.

## The story

The home page has one 3D stage that follows the journey as you scroll. A small director glides the camera and scene parameters between chapters, so warehouse to LiDAR to perception is one continuous shot, and fades between environments. Each chapter adds the visualisation that matters for it: the LiDAR view samples the warehouse into a point cloud and builds a pose graph behind the robot, with loop closures arcing back to earlier keyframes. Perception draws safety fields around the robot, and planning lays site rules over the road.

## The game

"Run a shift" turns the warehouse into a timed pick-and-drop task. Its planning stack is real, not faked:

- **Costmap.** The warehouse's collision volumes are rasterised into an occupancy grid and inflated by the robot's radius.
- **Search.** 8-connected grid search with **Dijkstra**, **A\*** (octile heuristic) or **greedy best-first**. Each expansion is recorded and replayed on the floor, so you can see why A* explores a fraction of what Dijkstra does while finding the same route, and why greedy is fast but not optimal.
- **Smoothing.** Line-of-sight shortcutting turns the grid path into straight segments.
- **Control.** The autopilot follows the route with pure-pursuit steering and slows for tight turns and the goal.
- **Safety.** People walking into the robot's field slow it down or stop it, in manual and autopilot mode alike.

## Assets

The environments use CC0 models from Kenney (factory, characters, vehicles, city kits) and CC0 HDRI lighting via @pmndrs/assets, originally from Poly Haven, toned down to match the site's palette. Credits are in `public/models/CREDITS.md`.
