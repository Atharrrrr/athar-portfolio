---
title: Navigation that follows a site's rules
summary: Extending ROS 2 Nav2 with speed limits, keep-out zones and mandatory stops, down to the motor control loops and up to the operator's screen.
layer: navigation
year: "2024 – 2026"
stack: [ROS 2, Nav2, Costmaps, Kinematics, Closed-loop motor control]
order: 3
featured: true
---

Off-the-shelf navigation finds a path. A real site wants more: slow down in this aisle, never enter that zone, always stop at this crossing.

## Rules as part of the planner

I extended the ROS 2 Nav2 stack so those rules are part of how the robot plans, not exceptions patched on afterwards. That meant modelling the vehicle's real kinematics, encoding site-specific speed limits, restricted zones and mandatory stops, tuning costmaps for each environment, and replanning when the world moves.

## All the way down

Below the planner are the control loops that turn a velocity command into wheels turning: closed-loop motor control, with fault handling for when the hardware doesn't do what it was told.

## And back up to people

Above it is the operator tooling: system visualisation, sensor health monitoring, parameter tuning, deployment configuration, and adjusting operating constraints without touching code. A robot nobody can confidently operate isn't finished.
