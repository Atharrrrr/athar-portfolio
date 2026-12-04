# athar-portfolio

My slice of the internet: a robotics stack you can scroll through.

**Live:** https://atharrrrr.github.io/athar-portfolio/

The home page tells one story: the journey from wiring a robot's harness to
designing whole systems, one layer of the robot at a time. As you scroll, a
framed 3D stage beside the text follows along: x-ray hardware, LiDAR
odometry, obstacle detection, RTK-GNSS, Nav2 site rules and a site
simulation. You can take the robot for a drive at any point.

## Stack

- [Astro](https://astro.build) builds the static site, with content collections for projects
- [Three.js](https://threejs.org) renders the 3D story (plain ES modules)
- GitHub Actions deploys to GitHub Pages on every push to `main`

## Develop

```bash
npm install
npm run dev       # http://localhost:4321/athar-portfolio/
npm run build     # static output in dist/
npm run preview
```

## Where things live

| What | Where |
| --- | --- |
| Journey chapters (copy, scene per chapter) | `src/data/journey.ts` |
| Contact details | `src/data/site.ts` |
| Scene camera and parameters per chapter | `src/scripts/scene/director.js` |
| Project case studies | `src/content/projects/*.md` |
| 3D scene modules | `src/scripts/scene/` |
| Styles | `src/styles/global.css` |

### Adding a project

Create `src/content/projects/my-project.md`:

```md
---
title: My project
summary: One line on what it is and why it matters.
layer: perception        # localization | perception | navigation | systems | hardware | making
year: "2025"
stack: [ROS 2, C++]
highlight: { value: "15 km", label: "optional single number" }
featured: true           # show on the home page
order: 1                 # lower sorts first
---

## Context
...
```

Images go in `public/projects/` and are referenced as
`/athar-portfolio/projects/<file>`.

### Tuning the journey

Each chapter in `src/data/journey.ts` names a `scene`. The scenes are defined
in `SCENES` at the top of `src/scripts/scene/director.js`: which environment
they use, where the robot drives, and the camera's orbit radius, angle and
target. Within one environment the director glides between scenes, and
switching environments fades through the page colour. Add `?debug` to the
URL to expose `window.__stage` for tuning camera values live.
