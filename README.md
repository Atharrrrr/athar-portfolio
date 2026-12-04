# athar-portfolio

My slice of the internet: a robotics stack you can scroll through.

**Live:** https://atharrrrr.github.io/athar-portfolio/

The home page is a live Three.js scene. A robot drives through a warehouse
while the page moves through LiDAR, vision, RTK-GNSS, planning, hardware and
operator tooling, and you can take the robot for a drive at the end. Below
the scene are case studies, experience and contact.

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
| Story chapters (copy, timing, colours) | `src/data/chapters.ts` |
| Experience timeline + toolbox | `src/data/experience.ts` |
| Contact details | `src/data/site.ts` |
| Project case studies | `src/content/projects/*.md` |
| 3D scene modules | `src/scripts/scene/` |
| Styles | `src/styles/global.css` |

### Adding a project

Create `src/content/projects/my-project.md`:

```md
---
title: My project
summary: One line on what it is and why it matters.
layer: perception        # perception | localization | planning | hardware | operator | full-stack
role: Robotics Engineer
period: "2025"
stack: [ROS 2, C++]
featured: true           # show on the home page
order: 1                 # lower sorts first
---

## Context
...
```

Images go in `public/projects/` and are referenced as
`/athar-portfolio/projects/<file>`.

### Tuning the story

Each chapter in `src/data/chapters.ts` has a `weight`, which is how many
screen-heights of scrolling it gets, and an `sp` range, which is the slice of
the 3D timeline it shows. Change `weight` to give a chapter more reading time.
The scene transitions themselves are in `src/scripts/scene/animation.js`.
