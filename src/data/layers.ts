/** Themes used to group and colour-code projects. Keys match the project schema. */
export const layers = {
    localization: { label: 'Localisation', color: '#0e9f6e' },
    perception: { label: 'Perception & safety', color: '#0891b2' },
    navigation: { label: 'Navigation', color: '#ea580c' },
    systems: { label: 'Systems', color: '#7c3aed' },
    hardware: { label: 'Hardware', color: '#db2777' },
    making: { label: 'Making', color: '#ca8a04' },
} as const;

export type LayerKey = keyof typeof layers;
export const layerOrder: LayerKey[] = ['localization', 'perception', 'navigation', 'systems', 'hardware', 'making'];
