# Review page follow-ups (2026-11-14)

> The look described here has since been replaced. `CLAUDE.md` describes the current one.

User feedback after trying the first version: "a promising first start".

## Done (2026-11-14)

- **One face.** The page now uses Helvetica / Arial, the sketch's own face, at 13 px and 12 px with two weights. Archivo and the Google Fonts link are gone. It does not use `system-ui`, because on this machine `system-ui` and `sans-serif` resolve to Dank Mono.
- **A navigation toolbar** sits at the bottom left of the canvas: Pin tool (P or V), Pan tool (H), then −, the zoom level (click it to fit), and +.
  - Pinching on a trackpad, or Ctrl/⌘ with the wheel, zooms around the cursor. A plain wheel or two fingers scroll.
  - Holding Space, or dragging with the middle button, pans with any tool. Pins stay clickable with the Pan tool.
  - With the Pan tool, double-click zooms in ×2 on a spot, and Shift with double-click zooms out.
  - The keys `+`/`-`/`0` zoom (also with Ctrl/⌘, which no longer zooms the whole page).
- **A quieter look.**
  - A neutral grey canvas with no grid, and a 320 px inspector panel.
  - One muted blue accent, for answered notes, the active tool and Send. Drafts are white, sent notes dark grey, and done notes light grey.
  - No crosshair cursor: an arrow for pinning, and a grab hand for panning.

## Originally to fix

1. **Too many fonts — simplify.**
   - Today the page uses Archivo at three widths: 125 for the style name, 75 for part labels, group headings and controls, and 100 for body text.
   - The widths read as separate typefaces next to the sketch's own Helvetica.
   - Proposal (not yet agreed): one face at one width, two weights and fewer sizes.
2. **Navigation is cumbersome — zooming in and panning around the drawing.**
   - Today zoom is only the −/Fit/+ buttons (steps of ×1.5), and panning is only the mat's scrollbars, because click and drag on the sheet create notes.
   - Proposals (not yet agreed):
     - wheel or trackpad-pinch zoom around the cursor;
     - pan by dragging with space held, the middle button or two fingers;
     - double-click to zoom in on a spot;
     - keyboard `+`/`-`/`0`.

3. **The look is too loud. It should feel like a tool, not a tech demo.**
   - The user's words: "the look is all a bit too in your face and not simplistic enough needs to feel more like a tool and less techy".
   - What is probably loud today:
     - the saturated green cutting mat with its grid;
     - the wide 28 px display type for the style name;
     - the magenta and blue status colours on pins and labels;
     - the crosshair cursor.
   - Proposal (not yet agreed):
     - a quiet neutral grey canvas behind the sheet, with no grid;
     - the system UI font at small sizes, with no display type;
     - one muted accent, with status shown mainly by words and small marks;
     - a compact panel, like the inspector in a drawing app such as Figma or Preview.
   - This supersedes the plan's "cutting table" visual direction.

## Also open

- Main's Stage 8 plan (`2026-11-14-stage-8-review-loop.md`) wants `npm run review` for a static review gallery. Rename one of them, or fold the gallery's reference overlays into this page as a layer.
- Deferred minors from the final review, which are not in the repo yet:
  - The page server and the CLI share one `feedback.json.tmp` temp name.
  - A save or upload still in progress can lose a race with Send.
  - There is no client-side check of image size.
  - Each autosave re-renders the notes panel.
  - One broken `feedback.json` stops the whole `npm run feedback` listing.
  - The CLI only accepts `--commit` after the reply text.
  - A late sketch fetch can land after a style switch.
  - Nothing in `app.js` is tested.
