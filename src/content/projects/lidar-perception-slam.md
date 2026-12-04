---
title: LiDAR SLAM & point-cloud perception
summary: One stream of LiDAR data, two jobs. Keep the robot localized, and work out what the obstacles around it actually are.
layer: perception
role: Robotics Engineer
period: "[Year – Year]"
platform: Wheeled AMR
stack: [LiDAR, SLAM, Point-cloud segmentation, Sensor fusion]
order: 2
featured: true
---

<!-- TODO(Athar): replace with specifics: robot, sensor model, environment, team size, and at least one number (drift reduced, detection rate, map size, uptime). Add a screenshot or GIF of a map / segmented cloud to public/projects/ and reference it here. -->

## Context

The robot worked in a busy indoor facility: racks, pallets, moving people and equipment that never stayed put. LiDAR was the primary sensor, and it had to do two jobs at once.

## The problem

**Localization.** Scan matching works well until the environment stops cooperating. Long featureless aisles, repetitive racking and moving objects all feed drift into the map. The work was in understanding *where* the pipeline broke down, not just tuning parameters until a demo passed.

**Perception.** The same point cloud had to tell the robot more than "there is a surface here". It needed to separate structure from obstacles from people, and decide what was actually a risk.

## Approach

- Characterised where scan matching degraded and why, and built the pipeline around those failure modes.
- Segmented the point cloud into semantic classes so downstream planning could treat a rack, a pallet and a person differently.
- Kept localization and perception in the same data path, so improvements in one didn't silently break the other.

## What I took away

Both problems live in the same data. Treating them as one system rather than two teams' outputs made each of them more robust.
