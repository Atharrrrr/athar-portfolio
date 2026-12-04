import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
    schema: z.object({
        title: z.string(),
        /** One-line pitch shown on cards and at the top of the case study. */
        summary: z.string(),
        /** Stack layer — matches a chapter in the 3D story. */
        layer: z.enum(['perception', 'localization', 'planning', 'hardware', 'operator', 'full-stack']),
        role: z.string(),
        period: z.string(),
        platform: z.string().optional(),
        stack: z.array(z.string()).default([]),
        /** Lower numbers sort first. */
        order: z.number().default(100),
        featured: z.boolean().default(false),
        link: z.object({ label: z.string(), href: z.string() }).optional(),
    }),
});

export const collections = { projects };
