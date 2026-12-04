---
title: Localisation & mapping for a mixed indoor–outdoor fleet
summary: One stack that knows where the robot is in a warehouse aisle, a factory yard and an open field.
layer: localization
year: "2024 – now"
stack: [LiDAR-inertial odometry, Visual odometry, RTK-GNSS, GTSAM, ROS 2]
highlight: { value: "<10 cm", label: "error over 15 km of validation traverses" }
order: 1
featured: true
---

A fleet that moves material across industrial sites doesn't get to choose its environment. The same robots run through tight indoor aisles, out across yards, and into open ground with nothing around them. Localisation has to hold in all three.

## Indoors: LiDAR and an IMU

The core is LiDAR-inertial odometry. IMU preintegration carries the robot between scans, and ICP/NDT scan matching corrects it against the world. A GTSAM pose graph ties it all together, with loop closures that pull accumulated drift back out of the map. The hard part isn't any one of those pieces. It's knowing when a loop closure is real and when the environment is only repeating itself, and suppressing the false ones before they bend the map.

## When LiDAR struggles: cameras

Some places give LiDAR little to work with. For those I worked across monocular, stereo and RGB-D visual odometry, picking the approach for each site based on its lighting, its structure and the sensors on the robot.

## Outdoors: RTK-GNSS

In the open there are no walls for SLAM to anchor to. I integrated RTK-GNSS from the ground up: receiver selection, antenna placement, base-station configuration, and the ROS 2 pipeline that fuses it into global positioning.

## Proving it

A localisation system is only as good as its worst day. We validated it over 15 km traverses against RTK-GNSS ground truth, with consistent loop closures across repeated loops and error under 10 cm.

Along the way the same sensors fed a 3D reconstruction pipeline, fusing LiDAR and camera data into colourised point clouds for site inspection.
