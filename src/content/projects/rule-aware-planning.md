---
title: Rule-aware planning architecture
summary: A planner that treats speed limits, keep-out zones and mandatory stops as first-class constraints, not special cases.
layer: planning
role: Robotics Engineer
period: "[Year – Year]"
platform: Autonomous vehicle
stack: [Global planning, Local replanning, Behaviour logic, Zone constraints]
order: 1
featured: true
---

<!-- TODO(Athar): describe the site, how rules are authored (map layers? config?), how the planner consumes them, and an example of a situation the old approach got wrong. A diagram would land well here. -->

## Context

A path planner on its own answers "how do I get from A to B?". Real sites ask a harder question: how do I get there *while obeying the rules of this place*? That means speed limits on certain lanes, zones the vehicle must never enter, and points where it has to stop.

## The problem

When constraints like these get added after the fact, they turn into special cases scattered across the stack. Each new rule makes the system harder to reason about and easier to break.

## Approach

- Designed the planning architecture so site rules are an explicit input to the planner, not patches layered on top of it.
- Covered the stack at every level: global path planning, local replanning in dynamic environments, and the behaviour logic for when things don't go as expected.

## What I took away

The goal isn't a system that finds a path. It's one that handles whatever the site throws at it, and that someone else can extend without fear.
