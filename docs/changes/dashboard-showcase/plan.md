# Plan: dashboard row fit and the README's showcase

1. **The chart row** — `.dashboard-grid` becomes two equal columns: the rhythm
   the dashboard's other two-column rows already use (the Money section's two
   halves, the activity and follow-up panels). The row fills the width and the
   funnel's bars stretch into the space the empty third column held.
2. **The README images** — `e2e/readme-shots.spec.ts`, in the shape of
   `screenshots.spec.ts`: the sample data reset, the pages settled (fonts and
   chart animations), a fixed 1440x900 laptop viewport, then the dashboard and
   the pipeline in both modes and the quote's document, into `assets/`. The spec
   runs with the suite, so the images change when the visuals do. The old
   `pipeline.png` goes; the README shows the dashboard and the pipeline in both
   modes and the quote document.

Checks: `npm run check`, then the dashboard in the browser at the laptop width
in both themes.
