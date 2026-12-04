---
title: "This site: a robotics stack you can scroll through"
summary: A live Three.js scene that walks through LiDAR, vision, GNSS, planning and hardware, plus a drivable robot with collision detection.
layer: full-stack
role: Design & build
period: "2025 – 2026"
platform: Web (Three.js + Astro)
stack: [Three.js, WebGL shaders, Astro, TypeScript, GitHub Actions]
order: 6
featured: true
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

## Why

A list of skills on a page doesn't show how the pieces of a robot fit together. A scene you can move through does.

## What's in it

- **Scroll-driven story.** The page's scroll position drives a single timeline. The robot drives through a procedurally built warehouse, and the scene changes as you move through the stack.
- **LiDAR & semantic view.** The warehouse geometry is sampled into a point cloud and rendered with a custom shader. A second pass blends each point into its semantic class colour, with detection boxes and confidence labels on top.
- **Outdoor GNSS & planning.** A satellite link visualises RTK corrections, and a planning overlay shows the path, footprint and zone annotations.
- **Hardware x-ray.** A cut-away of the vehicle with spinning LiDAR, wheels and status LEDs.
- **Operator console.** Floating screens with a live map, telemetry and system status, drawn into canvas textures each frame.
- **Free-drive mode.** Steer the robot through the warehouse with WASD or touch controls, with collision checks against racks, columns and moving workers.

## How it's built

The 3D scene is plain ES modules on Three.js. The site around it is Astro, so the projects and experience sections are content files rather than hard-coded HTML, and it builds to static files deployed to GitHub Pages by a GitHub Actions workflow.
