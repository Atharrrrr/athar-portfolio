---
title: RTK-GNSS for open-field navigation
summary: Centimetre-level global localization in places with no walls, no structure and nothing for SLAM to hold on to.
layer: localization
role: Robotics Engineer
period: "[Year – Year]"
platform: Outdoor autonomous vehicle
stack: [RTK-GNSS, Base station, Sensor fusion, Localization]
order: 3
featured: true
---

<!-- TODO(Athar): add receiver/antenna models, correction source (own base vs. NTRIP), achieved accuracy and fix rate, and a photo of the base station or a trajectory plot. -->

## Context

LiDAR and visual SLAM both rely on one quiet assumption: the environment gives you something to anchor to. Take the vehicle into an open field and that assumption fails. There are no walls and no features, and every scan looks like the last one.

## Approach

I set up the full RTK-GNSS chain end to end:

- **Hardware:** receiver and antenna selection, mounting, and power and signal integration on the vehicle.
- **Base station:** configuration and placement of the correction source.
- **Software:** the pipeline that brings corrected fixes into the localization stack and handles what happens when the fix degrades.

## Result

Centimetre-level global accuracy in environments where every other approach fell apart. <!-- TODO(Athar): put the real figure here. -->

## What I took away

Most of the hard problems weren't in the algorithm. They were in the integration: antenna placement, cabling, and knowing when *not* to trust the fix.
