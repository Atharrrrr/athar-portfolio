---
title: Vehicle electrical harness & low-level control
summary: How power and signal move through the chassis, and the feedback loops that turn commands into precise motion.
layer: hardware
role: Robotics Engineer
period: "[Year – Year]"
platform: "[Vehicle platform]"
stack: [Electrical harness, Motor control, Steering, Differential control]
order: 4
---

<!-- TODO(Athar): add the vehicle, what you designed vs. modified, a harness diagram or photo, and a before/after on control performance (tracking error, oscillation, etc.). -->

## Context

Everything above in the stack assumes the hardware does what it's told. This project was about making that true.

## Approach

- **Electrical harness:** worked on how power and signal are routed through the chassis, and how that architecture affects reliability and everything built above it.
- **Low-level control:** worked on steering, differentials and the feedback loops that make movement precise and predictable.

## What I took away

This layer is less visible than the algorithms above it, but it's where the whole system either holds together or doesn't. A planner can't fix a loose connector.
