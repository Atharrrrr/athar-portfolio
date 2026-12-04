---
title: This site
summary: A robot you can scroll through, layer by layer, and then drive yourself.
layer: making
year: "2026"
stack: [Three.js, WebGL shaders, Astro]
order: 7
link: { label: Source on GitHub, href: "https://github.com/atharrrrr/athar-portfolio" }
---

A list of skills doesn't show how the parts of a robot fit together. A robot you can move through does.

## How it works

The home page has one 3D stage that follows the story as you scroll. Every environment is built procedurally in Three.js: the warehouse, the street, the x-ray hardware view and the simulation screens. A small director glides the camera and scene parameters between chapters, so going from warehouse to LiDAR to perception is one continuous shot. Moving between environments fades through to the page.

The LiDAR view samples the warehouse geometry into a point cloud and renders it with a custom shader, which then blends each point into its semantic class colour. At the end you can take the robot for a drive, with collision checks against racks, columns and moving workers.

The site around it is Astro, so the case studies are plain Markdown files.
