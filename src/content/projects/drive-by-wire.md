---
title: The first vehicle, from harness to drive-by-wire
summary: Wiring a robot that didn't exist yet, then writing the firmware that let software move it.
layer: hardware
year: "2023 – 2024"
stack: [Wiring harness, Power distribution, ATmega2560, CAN, Embedded C, PLC / HMI]
order: 5
featured: true
---

My first project at Virya Autonomous Technologies started before there was a robot to program.

## Power and signal

I designed the wiring harness, power distribution and signal routing for the first vehicle build. Those choices quietly decide how reliable everything above them can ever be. I also evaluated LiDAR, cameras and ultrasonic coverage for the vehicle's early architecture, before any software was written.

## Drive-by-wire

On top of the harness I built the drive-by-wire system: embedded firmware on an ATmega2560-based controller, with CAN communication, interrupt-driven control and fault handling, so higher-level software could drive the vehicle safely.

## Into the field

Then the robots went into live manufacturing environments. I commissioned AMRs on site and worked directly on the issues that only appear there, using PFMEA and DFMEA to find failure modes before they found us. Alongside that, I programmed PLCs for facility automation and built HMIs for operators to configure, monitor and step in.
