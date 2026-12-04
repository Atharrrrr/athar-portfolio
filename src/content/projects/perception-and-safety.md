---
title: Obstacle detection & a safety layer for people
summary: Turning point clouds and depth images into something a planner can trust, on robots that share the floor with people.
layer: perception
year: "2024 – 2026"
stack: [3D LiDAR, RGB-D, Point-cloud clustering, RANSAC, Occupancy grids, PLd safety]
order: 2
featured: true
---

A robot working next to people has two jobs that pull against each other: keep moving, and never be the reason someone gets hurt.

## Seeing what's there

The obstacle layer fuses 3D LiDAR and RGB-D cameras. Point clouds are segmented with RANSAC to separate the ground from everything else. What's left is clustered into objects and written into occupancy grids, with depth data filling in the close-range gaps LiDAR leaves behind.

Most of the work wasn't in the algorithms. It was in the sensors: choosing them, deciding where they mount, calibrating them against each other, and making sure nothing near the robot falls into a blind spot. Ultrasonics cover the last few centimetres.

## Keeping people safe

On top of perception sits the safety layer, built on PLd-rated safety hardware. Safety zones are defined in both hardware and software, so the robot slows and stops predictably even if something higher up the stack misbehaves.
