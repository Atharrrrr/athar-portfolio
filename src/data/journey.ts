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
            'A 3D printer, then CNC plotters, built from scratch: frame, electronics, firmware, motion. Somewhere along the way that turned into a gesture-to-speech glove that became a paper and a patent, and an oxygen concentrator built during the COVID effort.',
            'Every one of them taught the same lesson. Nothing works until all of it works.',
        ],
        scene: 'hardware',
        sceneLabel: 'Inside out',
        year: '2019',
        project: 'maker-builds',
    },
    {
        id: 'wires',
        theme: 'Wires',
        title: 'The first robot started *as a harness.*',
        body: [
            'My first job was at the bottom of the stack: routing power and signal through a vehicle that didn’t exist yet, then writing the drive-by-wire firmware that let software move it.',
            'Then I took robots onto live factory floors, where the real requirements turn up.',
        ],
        scene: 'hardware-close',
        sceneLabel: 'Drive-by-wire',
        year: '2023',
        project: 'drive-by-wire',
    },
    {
        id: 'where',
        theme: 'Where am I?',
        title: 'A robot that’s lost *is just a heavy box.*',
        body: [
            'I took on localisation and mapping for a fleet that runs indoors and outdoors. LiDAR-inertial odometry, visual odometry and pose-graph optimisation, tuned until the map stopped drifting.',
        ],
        readout: { value: '<10 cm', label: 'error over a 15 km traverse' },
        scene: 'lidar',
        sceneLabel: 'LiDAR-inertial odometry',
        year: '2024',
        project: 'localisation-and-mapping',
    },
    {
        id: 'around',
        theme: 'What’s around me?',
        title: 'Seeing obstacles. *Protecting people.*',
        body: [
            'Point clouds and depth images, turned into an obstacle layer the planner can trust. Underneath it sits a safety layer for robots that share floors with people, enforced in hardware and in software.',
        ],
        scene: 'perception',
        sceneLabel: 'Obstacle detection',
        year: '2024',
        project: 'perception-and-safety',
    },
    {
        id: 'sky',
        theme: 'Open sky',
        title: 'When there are *no walls* to hold on to.',
        body: [
            'Out in the open, SLAM has nothing to anchor to. So I built RTK-GNSS into the robot from the antenna down: base station, receiver, placement, and the pipeline that fuses it all.',
        ],
        scene: 'gnss',
        sceneLabel: 'RTK-GNSS',
        year: '2025',
        project: 'localisation-and-mapping',
    },
    {
        id: 'rules',
        theme: 'Rules of the road',
        title: 'Finding a path is easy. *Following the site’s rules isn’t.*',
        body: [
            'Speed limits, keep-out zones, mandatory stops, all built into the navigation stack rather than bolted on. Below that, the control loops that turn a velocity into motion. Above it, the tools an operator needs to trust the robot.',
        ],
        scene: 'planning',
        sceneLabel: 'Navigation · site rules',
        year: '2025',
        project: 'navigation-for-real-sites',
    },
    {
        id: 'system',
        theme: 'The whole system',
        title: 'Now I design the robots, *and the sites they’ll run in.*',
        body: [
            'Today I architect the system end to end, and I built a simulator that models a customer’s site before a single robot arrives: routes, fleet size, cycle times, batteries.',
            'From the wires up. That’s the whole journey so far.',
        ],
        readout: { value: '100+', label: 'robots in the fleet' },
        scene: 'simulation',
        sceneLabel: 'Site simulation',
        year: '2026',
        project: 'site-simulation',
    },
];
