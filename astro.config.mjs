// @ts-check
import { defineConfig } from 'astro/config';

// Hosted on GitHub Pages as a project site: https://atharrrrr.github.io/athar-portfolio/
// If you move to a custom domain, set `site` to it and remove `base`.
export default defineConfig({
    site: 'https://atharrrrr.github.io',
    base: '/athar-portfolio',
    trailingSlash: 'ignore',
    vite: {
        // three.js is one large chunk by design
        build: { chunkSizeWarningLimit: 1200 },
    },
});
