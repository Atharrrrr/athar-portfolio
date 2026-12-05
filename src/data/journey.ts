/**
 * The journey: the home page's main section.
 *
 * It is told as a story of building, one layer of a robot at a time, not as
 * a CV. Each chapter is a passage in the left column; the 3D stage on the
 * right switches to `scene` while it is in view (scenes live in
 * src/scripts/scene/director.js). `year` only appears as a quiet marker on
 * the stage.
 */

export type SceneKey =
    | 'warehouse'
    | 'hardware'
    | 'hardware-close'
    | 'lidar'
    | 'perception'
    | 'gnss'
    | 'planning'
    | 'simulation';

export interface Chapter {
    id: string;
    /** One- or two-word theme, shown as the chapter's kicker. */
    theme: string;
    /** Headline. Wrap words in *asterisks* to set them in the serif italic. */
    title: string;
    /** One or two short paragraphs, first person. */
    body: string[];
    /** At most one number worth remembering. */
    readout?: { value: string; label: string };
    scene: SceneKey;
    /** Shown in the stage's corner. */
    sceneLabel: string;
    year: string;
    /** Optional link to a related case study (slug under /projects/). */
    project?: string;
}

export const chapters: Chapter[] = [
    {
        id: 'making',
        theme: 'Making',
        title: 'It started with a *tendency* to make things.',
        body: [
            'A 3D printer, then CNC plotters, built from scratch: frame, electronics, firmware, motion control. Then a gesture-to-speech glove that became an IEEE paper and a patent, and a medical oxygen concentrator built during the COVID effort.',
            'Every one of them was a small robot in disguise. Nothing works until all of it works.',
        ],
        scene: 'hardware',
        sceneLabel: 'Inside out',
        year: '2019',
        project: 'maker-builds',
    },
    {
        id: 'move',
        theme: 'How does it move?',
        title: 'Every robot starts *with a wire.*',
        body: [
            'Wiring harnesses, power distribution and signal routing for a vehicle that didn’t exist yet. Then the embedded layer on top: drive-by-wire firmware on CAN, and closed-loop motor control that turns a velocity command into precise motion.',
            'Then I put robots on live factory floors and commissioned them there, which is where you find out what you actually built.',
        ],
        scene: 'hardware-close',
        sceneLabel: 'Actuation & control',
        year: '2023',
        project: 'drive-by-wire',
    },
    {
        id: 'where',
        theme: 'Where am I?',
        title: 'Knowing where you are is *the hardest easy question.*',
        body: [
            'LiDAR-inertial odometry, visual odometry and a pose graph that pulls drift back out every time the robot recognises a place it has seen before. When hand-crafted features fall short, learned ones: SuperPoint and SuperGlue for matching.',
        ],
        readout: { value: '<10 cm', label: 'error over 15 km of traverses' },
        scene: 'lidar',
        sceneLabel: 'SLAM · pose graph',
        year: '2024',
        project: 'localisation-and-mapping',
    },
    {
        id: 'around',
        theme: 'What’s around me?',
        title: 'Seeing the world, *and the people in it.*',
        body: [
            'Point clouds and depth images turned into an obstacle layer a planner can trust: clustering, RANSAC, occupancy grids, depth fusion. Around it, safety fields on rated hardware for robots that share space with people.',
        ],
        scene: 'perception',
        sceneLabel: 'Perception & safety fields',
        year: '2024',
        project: 'perception-and-safety',
    },
    {
        id: 'sky',
        theme: 'Where am I, outside?',
        title: 'When there are *no walls* to hold on to.',
        body: [
            'Open ground gives SLAM nothing to anchor to, so I built RTK-GNSS in from the antenna down: base station, receiver, placement, and the fusion pipeline that ties global position to everything else.',
        ],
        scene: 'gnss',
        sceneLabel: 'RTK-GNSS',
        year: '2025',
        project: 'localisation-and-mapping',
    },
    {
        id: 'rules',
        theme: 'Where do I go?',
        title: 'From *a path* to a plan.',
        body: [
            'Global and local planning, kinematics, costmaps and replanning, with real-world rules built in: speed limits, keep-out zones, mandatory stops. Above it, the state machines and operator tools that decide what the robot does when things don’t go to plan.',
            'You can try it yourself: the campaign below has you plan with Dijkstra, A* and greedy search while the site changes around you.',
        ],
        scene: 'planning',
        sceneLabel: 'Planning · site rules',
        year: '2025',
        project: 'navigation-for-real-sites',
    },
    {
        id: 'system',
        theme: 'The whole system',
        title: 'Now I design *the whole robot,* and the world it runs in.',
        body: [
            'Today I architect robotic systems end to end, set the direction for localisation and mapping, and built a simulator that models a site before a robot ever arrives: routes, fleet size, cycle times, batteries.',
            'Wheeled robot, autonomous vehicle, humanoid: the platform changes, the questions don’t. Where am I, what’s around me, where do I go, how do I move, and can people trust it?',
        ],
        scene: 'simulation',
        sceneLabel: 'Digital twin · fleet',
        year: '2026',
        project: 'site-simulation',
    },
];

/** The robotics stack, bottom to top, for the "whole robot" section. */
export const stack: { layer: string; what: string; tools: string }[] = [
    { layer: 'Systems', what: 'Architecture, integration, simulation of sites and fleets before deployment.', tools: 'System design · Simulation · State machines' },
    { layer: 'Planning', what: 'Global and local planning, behaviour, rules of the road.', tools: 'ROS 2 · Nav2 · Path & motion planning · Costmaps' },
    { layer: 'Perception', what: 'Making sense of point clouds and images, and keeping people safe.', tools: '3D LiDAR · RGB-D · RANSAC · Depth fusion · PLd safety' },
    { layer: 'AI & learning', what: 'Learned perception and models that make robots more robust.', tools: 'PyTorch · SuperPoint · SuperGlue · Learned feature matching' },
    { layer: 'Localisation', what: 'Knowing where the robot is, indoors and out.', tools: 'LIO · VO · GTSAM · ICP / NDT · RTK-GNSS · SuperPoint / SuperGlue' },
    { layer: 'Control', what: 'Turning commands into precise, safe motion.', tools: 'Closed-loop motor control · Kinematics · Fault handling' },
    { layer: 'Embedded & electrical', what: 'The wires, boards and firmware everything else stands on.', tools: 'C / C++ · CAN · ESP32 · PCB · Harness design · PLC' },
];
