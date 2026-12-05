---
title: This site
summary: A robot you can scroll through layer by layer, then put to work with real path planners.
layer: making
year: "2026"
stack: [Three.js, WebGL shaders, PID, SLAM, Inverse kinematics, A* / JPS / Theta*, RRT* / PRM, Anomaly detection, Behaviour cloning, Astro]
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

A list of skills doesn't show how the parts of a robot fit together. A robot you can move through, and then put to work, does.

## The story

The home page is one continuous world. The robot is assembled on a test stand in the hall (that's the x-ray view). It then drives off on a route planned with A* around the hall's real obstacles: the localisation chapter shows the robot's own camera view with visual-SLAM features tracked frame to frame. The perception chapter's camera shows a semantic-segmentation mask wiped over the image, with 2D detections and confidences, alongside the 3D detections and safety fields. It rolls out of the loading door, across the yard and down the street, where the satellite link appears, then the planner's view, drawn in the visual language of AV tools such as Apollo Dreamview: the planned path coloured by planned speed, decision fences where it slows and stops (with the reason), a nudge zone around roadworks, every road user boxed with its predicted trajectory (multi-modal, with probabilities, for the pedestrian), and a speed-versus-distance plot of the plan. The finale rises to an aerial digital twin of the whole site, with the roof lifted and a fleet running jobs on their own A* routes.

A small director turns each chapter into a position on the route, a camera move (orbit, follow or aerial) and a set of overlay weights, and glides between them as you scroll. The roof lifts automatically whenever the camera rises above it.

## The game: "Bring-up"

An eight-level campaign that follows the robot up its stack. Each level is a small, honest model of the real problem:

1. **Wire it.** Connect every load to the right power rail and data bus on a harness board. The wrong voltage blows a fuse.
2. **Tune it.** A PID steering controller on a slalom, with steering lag, a slew limit, sensor noise, a filtered derivative and a weak wheel, so P, I and D each earn their place. Scored on RMS cross-track error.
3. **Map it.** SLAM in the dark. The map is built from LiDAR at the *estimated* pose, and odometry drifts. Returning to a mapped place closes a loop and relaxes the error back along the trajectory, and fiducial markers give absolute fixes. Scored on coverage × accuracy.
4. **Pick it.** A 4-axis arm with analytic inverse kinematics intercepts boxes on a moving belt and sorts out the defects.
5. **Deliver it.** A planning lab on the warehouse costmap with eleven planners in three families. Grid search: BFS, Dijkstra, A*, Weighted A*, greedy best-first and Jump Point Search. Any-angle: Theta*. Sampling: RRT, RRT-Connect, RRT* and PRM. Grid planners replay their expansion on the floor, and sampling planners grow their trees. "Compare" races all eleven on the same start and goal, draws every route, and tabulates path length, cells or nodes explored, and plan time. Meanwhile spills block aisles and force replans, people trip the safety field, and the battery needs a charger.
6. **Run the fleet.** Dispatch three robots to a live order board. Each plans with A*; they yield by priority, and deadlocks are broken by replanning around the blocker.
7. **Diagnose it.** Predictive maintenance on the fleet. An unsupervised anomaly model learns each robot's normal telemetry (Welford mean and variance), scores live readings as a smoothed z-score, and fits a trend to estimate remaining useful life. You set the alert threshold, trading false alarms from harmless glitches against missed faults, and decide who goes to maintenance.
8. **Teach it.** Behaviour cloning. You drive laps while the robot records nine range readings and your steering; a small neural network (9 → 12 tanh → 1, trained with Adam on mirrored samples) learns from the demonstrations in the browser, then drives the track on its own. You can watch its activations live.

## Assets

The world mixes two kinds of free, CC0 assets on purpose. The hall, yard and street are photoreal, from Poly Haven: polished concrete, corrugated walls and asphalt; steel shelving stocked with boxes, tool carts, fluorescent fittings, an overhead crane, a roller-shutter door, street lamps and hydrants; lit by real HDR environments. People, vehicles and neighbouring buildings come from Kenney's kits but are rendered as matte clay, like an architect's model. The robot and every data overlay keep their colour.

To stay fast, the scanned meshes are decimated with meshoptimizer (a 17k-triangle box becomes 400), textures are capped at 512–1024 px, and static props are merged in 30 m chunks so the renderer can still skip what's off screen. Credits are in `public/models/CREDITS.md`.
