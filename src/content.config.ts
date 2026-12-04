import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { z } from 'astro/zod';

const projects = defineCollection({
    loader: glob({ pattern: '**/*.md', base: './src/content/projects' }),
    schema: z.object({
        title: z.string(),
        /** One line: what it is and why it matters. */
        summary: z.string(),
        layer: z.enum(['localization', 'perception', 'navigation', 'systems', 'hardware', 'making']),
        year: z.string(),
        /** A few key technologies, shown quietly on the case study. */
        stack: z.array(z.string()).default([]),
        /** A single number worth remembering (optional). */
        highlight: z.object({ value: z.string(), label: z.string() }).optional(),
        order: z.number().default(100),
        featured: z.boolean().default(false),
        link: z.object({ label: z.string(), href: z.string() }).optional(),
    }),
});

export const collections = { projects };
