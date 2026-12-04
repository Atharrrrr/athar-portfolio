/**
 * The scroll-driven 3D story on the home page.
 *
 * Each chapter owns a slice of the page's scroll length (`weight`, in
 * viewport heights) and a slice of the 3D scene's timeline (`sp`, 0→1).
 * The scene modules in src/scripts/scene key their transitions off `sp`,
 * so the `sp` ranges below line up with when each environment is on screen.
 * Change `weight` to give a chapter more or less reading time without
 * touching the scene code.
 */

export interface Chapter {
    id: string;
    /** Short label for the progress rail. */
    label: string;
    /** Eyebrow text above the headline. */
    tag: string;
    headline: string;
    body: string[];
    /** Accent colour for this chapter's card. */
    accent: string;
    /** Scroll length in viewport heights. */
    weight: number;
    /** Scene timeline range this chapter maps onto. */
    sp: [number, number];
    /** Optional link to related case studies. */
    related?: { label: string; href: string };
}

export const chapters: Chapter[] = [
    {
        id: 'intro',
        label: 'Intro',
        tag: 'Robotics Engineer',
        headline: 'I build robots that hold up outside the lab.',
        body: [
            'Perception, localization, planning, control, and the tools operators rely on. I work the whole stack, from the wiring harness to the dashboard. What I care about most is how the system behaves in the field.',
        ],
        accent: '#f5b301',
        weight: 1.0,
        sp: [0.0, 0.15],
    },
    {
        id: 'stack',
        label: 'The stack',
        tag: '01 · The full stack',
        headline: "Robots don't let you specialise into a corner.",
        body: [
            'The sensor lies. The planner freezes. The chassis vibrates at exactly the wrong frequency. You learn to follow the problem wherever it leads.',
            "Wheeled robot, autonomous vehicle, humanoid: the platform changes, the questions don't. Where am I? What's around me? Where do I go, and how do I get there safely? And will anyone trust it enough to run it?",
        ],
        accent: '#f59e0b',
        weight: 1.4,
        sp: [0.15, 0.37],
    },
    {
        id: 'lidar',
        label: 'LiDAR',
        tag: '02 · LiDAR',
        headline: 'Before a robot can act, it has to understand the space around it.',
        body: [
            'I’ve worked with LiDAR from two sides. For SLAM: scan matching, how drift accumulates, and where pipelines quietly fall apart once the environment stops cooperating.',
            'For perception: turning that same point cloud into meaning. Not just where surfaces are, but what they are and whether they’re a risk.',
        ],
        accent: '#22d3ee',
        weight: 1.4,
        sp: [0.37, 0.56],
        related: { label: 'Perception work', href: 'projects/#perception' },
    },
    {
        id: 'vision',
        label: 'Vision',
        tag: '03 · Camera & vision',
        headline: 'Geometry tells you where. Vision tells you what.',
        body: [
            'On the SLAM side: tracking features across frames and holding a continuous pose in places where LiDAR struggles.',
            'On the perception side: semantic understanding. Knowing what is in front of the robot, so it can decide how to respond, not just how far away something is.',
        ],
        accent: '#a78bfa',
        weight: 1.0,
        sp: [0.56, 0.665],
    },
    {
        id: 'gnss',
        label: 'RTK-GNSS',
        tag: '04 · RTK-GNSS',
        headline: 'Open fields give you nothing to anchor to.',
        body: [
            'LiDAR and visual SLAM both assume the world has structure. Out in an open field, it doesn’t.',
            'I’ve set up full RTK-GNSS systems (receivers, base station and software pipeline) to reach centimetre-level global accuracy where every other approach falls apart.',
        ],
        accent: '#4ade80',
        weight: 1.0,
        sp: [0.665, 0.775],
        related: { label: 'Localization work', href: 'projects/#localization' },
    },
    {
        id: 'planning',
        label: 'Planning',
        tag: '05 · Planning',
        headline: 'Finding a path is easy. Following the rules of the road isn’t.',
        body: [
            'Global planning, local replanning around moving obstacles, and the behaviour logic for when things don’t go to plan.',
            'Real sites have speed limits, keep-out zones and mandatory stops. I’ve built planning architecture where those constraints are first-class, not patches bolted on later.',
        ],
        accent: '#fb923c',
        weight: 1.0,
        sp: [0.775, 0.85],
        related: { label: 'Planning work', href: 'projects/#planning' },
    },
    {
        id: 'hardware',
        label: 'Hardware',
        tag: '06 · Hardware & control',
        headline: 'Every algorithm sits on hardware that has to work.',
        body: [
            'I’ve worked on vehicle electrical harnesses, which decide how power and signal move through the chassis. I’ve also worked on the low-level control that turns commands into motion: steering, differentials, and the feedback loops that keep it precise.',
            'It’s the least visible layer. It’s also where the whole system either holds together or doesn’t.',
        ],
        accent: '#f472b6',
        weight: 1.0,
        sp: [0.85, 0.935],
        related: { label: 'Hardware work', href: 'projects/#hardware' },
    },
    {
        id: 'operators',
        label: 'Operators',
        tag: '07 · Operator tools',
        headline: 'A robot nobody can operate isn’t finished.',
        body: [
            'Someone has to configure it, monitor it, and trust it enough to deploy it. I build the dashboards, visualisation and configuration tools that make that possible, and I treat them as part of the system, not an afterthought.',
        ],
        accent: '#38bdf8',
        weight: 1.1,
        sp: [0.935, 0.975],
        related: { label: 'Operator tooling', href: 'projects/#operator' },
    },
    {
        id: 'outro',
        label: 'Drive it',
        tag: 'End of the tour',
        headline: 'That’s the stack. Here’s the work.',
        body: [
            'Everything you just scrolled through is a live 3D scene running in your browser. Take the robot for a drive, or keep scrolling for projects and experience.',
        ],
        accent: '#f5b301',
        weight: 0.9,
        sp: [0.975, 1.0],
    },
];

export const storyLength = chapters.reduce((s, c) => s + c.weight, 0);
