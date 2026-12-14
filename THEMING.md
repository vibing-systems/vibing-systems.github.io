# Editing the VibeSys theme

Run `python3 -m http.server 8000 --bind 127.0.0.1` from the project root and open the [theme preview](http://127.0.0.1:8000/tools/theme.html). Change pages or switch to phone width while you tune the design. Reset clears the preview. Reloading also discards changes.

Choose **Copy CSS** and paste the overrides at the end of [assets/theme.css](assets/theme.css), or edit the original variables directly. Refresh any page to see the result. No build step is required. Merge repeated overrides back into the original declarations to keep the file easy to scan.

| To adjust | Edit |
| --- | --- |
| Canvas, text, links and chart line | `--bg`, `--ink`, `--accent` |
| Headings and text | `--display`, `--heading-weight`, `--hero-size`, `--hero-mobile`, `--sans`, `--mono` |
| Desktop spacing and width | `--section-gap`, `--maxw`, `--radius` |
| Architecture | `--diagram-type`, `--diagram-signal`, `--diagram-cache`, `--diagram-prompt` |
| Timeline | `--r-plan`, `--r-prof`, `--r-work`, `--r-judge`, `--r-merge` |

The preview reads the base colors as six-digit hex and the slider values in pixels. The other shades follow automatically. For example, changing `--good` updates cache activity and the baseline. Set `--diagram-cache` directly to give just the drawing its own color.

Check all three engine examples after changing label sizes. The drawings use fixed SVG coordinates. Screenshots and figures embedded as images retain their original colors.

## Comparing visual identities

Open [the identity studio](http://127.0.0.1:8000/tools/identity/) and choose **Try on site**. The toolbar changes the type, color, mark and component styles in a preview of the actual site. Switch among Light, Dark and System or check the phone layout. Trace is active on the main site. The header control follows the operating system by default and remembers a manual choice. Edit the first two palette blocks in the theme file to adjust each mode individually.

Start with the same request, same graph and same labels in each version. Check three things.

- **Recognition.** Cover the logo. Can you still recognize VibeSys from the headline, chart and diagram?
- **Reading order.** Can a serving engineer identify the workload, metric and baseline at a glance? Can a newcomer find the next action?
- **Restraint.** Each visual cue should mean the same thing in both modes. Use an accent for the best run, a dashed baseline, and labels for the exact values. Preserve meaning when animation is paused.

[systems.css](tools/identity/systems.css) defines the three comparison themes. [identity.js](tools/identity/identity.js) contains the marks and draws each specimen from the same measured trajectory. The local font files include their licenses. The preview applies the chosen theme in memory and leaves the source pages unchanged.

## Black pine and ice

Use deep blue on gray-green in daylight and ice blue on black pine at night. The headline, links and measured curve use `--accent`. Keep the mint baseline dashed so the lines remain distinct in grayscale. Change `--baseline` to adjust the reference alone. Warm tones distinguish incoming work.

Keep the broader set of role colors inside diagrams. Pair them with labels or symbols. `--good` and `--bad` are for outcomes, while the benchmark is a neutral comparison.

The light-only block in [theme.css](assets/theme.css) sets the paper and rule colors. Adjust `--grid` for chart guides and `--rule` for dividers. The light-specific layout rules are at the end of [site.css](assets/site.css) and [home.css](assets/home.css).

[Preview light mode](http://127.0.0.1:8000/tools/identity/?design=trace&mode=light) without changing your saved preference.
