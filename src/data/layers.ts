/** Stack layers — used to colour-code and group projects. Keys match the project schema. */
export const layers = {
    perception: { label: 'Perception', color: '#22d3ee' },
    localization: { label: 'Localization', color: '#4ade80' },
    planning: { label: 'Planning', color: '#fb923c' },
    hardware: { label: 'Hardware & control', color: '#f472b6' },
    operator: { label: 'Operator tools', color: '#38bdf8' },
    'full-stack': { label: 'Full stack', color: '#f5b301' },
} as const;

export type LayerKey = keyof typeof layers;
export const layerOrder: LayerKey[] = ['planning', 'perception', 'localization', 'hardware', 'operator', 'full-stack'];
