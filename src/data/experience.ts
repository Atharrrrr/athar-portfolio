/**
 * Experience timeline on the home page, most recent first.
 *
 * TODO(Athar): replace every value in [square brackets] with the real
 * company, dates and location, and adjust the highlights. The highlights
 * below only restate what the site already says about your work.
 */

export interface Role {
    role: string;
    org: string;
    period: string;
    location?: string;
    summary: string;
    highlights: string[];
    tags: string[];
}

export const experience: Role[] = [
    {
        role: 'Robotics Engineer',
        org: '[Company]',
        period: '[Start] – Present',
        location: '[City]',
        summary:
            'Full-stack robotics across wheeled robots and autonomous vehicles: from the electrical harness and motor control up through perception, localization and planning, to the operator tools on top.',
        highlights: [
            'Built LiDAR and camera pipelines for both SLAM and semantic perception.',
            'Set up and integrated RTK-GNSS end to end (hardware, base station, software) for centimetre-level outdoor localization.',
            'Designed a rule-aware planning architecture with speed limits, keep-out zones and mandatory stops as first-class constraints.',
            'Built operator dashboards and configuration tooling used to prepare and monitor deployments.',
        ],
        tags: ['SLAM', 'Perception', 'RTK-GNSS', 'Planning', 'Controls', 'Tooling'],
    },
    {
        role: '[Previous role]',
        org: '[Company]',
        period: '[Start] – [End]',
        location: '[City]',
        summary: '[One or two sentences on the scope of this role.]',
        highlights: ['[A concrete outcome you are proud of.]', '[Another one, ideally with a number.]'],
        tags: ['[Area]'],
    },
];

/** Grouped capabilities shown under the timeline. Add tools and languages you use. */
export const toolbox: { layer: string; items: string[] }[] = [
    { layer: 'Perception', items: ['LiDAR point clouds', 'Camera / vision', 'Semantic detection', 'Sensor integration'] },
    { layer: 'Localization', items: ['LiDAR SLAM', 'Visual SLAM', 'RTK-GNSS', 'Base station setup'] },
    { layer: 'Planning', items: ['Global planning', 'Local replanning', 'Behaviour logic', 'Rule / zone constraints'] },
    { layer: 'Hardware & control', items: ['Electrical harness', 'Steering & differential control', 'Feedback loops'] },
    { layer: 'Operator tools', items: ['Dashboards', 'Visualisation', 'Configuration tooling', '3D web (Three.js)'] },
];
