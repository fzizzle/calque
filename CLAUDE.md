# calque

See the README for what calque is and how the code is laid out.

## Look and feel

The idea: a drawing on a cutting mat, with sheets of vellum (tracing paper, a *calque*) floating over it. Tokens, colour presets and shared surfaces live in `src/page/theme.css`, which the page and the report both use. Change the look there, not by adding one-off values.

- Three layers, each with its own depth: the mat (lowest), the paper on it (tight shadow), the vellum above (frosted, soft wide shadow). The toolbar, the notes panel and the settings sheet are vellum; the drawing, close-ups and the report are paper.
- One typeface, Archivo, bundled in `src/page/fonts` and named explicitly. Never rely on `system-ui` or `sans-serif`; on the owner's machine they resolve to a monospace face. Two styles only: text at normal width, and the heading style (`.head-style`, a little wider) for the wordmark, the design name, the report title and note headings. Weights 400 and 600. Sizes come from the five tokens (`--t-small`, `--t-ui`, `--t-read`, `--t-head`, `--t-title`).
- Three corner radii: `--r-panel` for vellum, `--r-control` for controls, `--r-key` for a key inside a group. Paper is square. Dots and pins are round.
- Buttons are flat and matte: one filled button per place for the main action, the rest outlined. No gradients, glows or shine. The raised key is only for the chosen option in a group.
- Colour comes from the preset the user picks in settings (lilac on green by default, lilac, green, or none). Each preset sets five values (`--mat`, `--mat-line`, `--accent`, `--accent-paper`, `--on-accent`); mix everything else from them. Light and dark are `light-dark()` pairs, so "match system" needs no script.
- The work surface holds only what the work needs. Appearance settings live in the settings sheet behind the calque name (Ctrl+,), never on the toolbar or the panel.

## Check feedback

The user pins notes on a drawing, presses Send, and then says "check feedback". When they do:

1. Run `calque feedback` (here: `npm run feedback -- --dir <folder>`). It lists every sent note: the design, the view, the SVG part classes under the pin, the position in garment mm and on the sheet, the note, any attached images and the thread so far. Read every image it lists; the "area screenshot" is the part of the sheet the user clicked or dragged over, with that area outlined.
2. Fix the drawing in the project that owns it, re-render it and run that project's tests.
3. Commit the fix.
4. Reply on each note: `calque feedback reply <design> <id> "<text>" --commit <sha>`. Say what changed in one or two plain sentences. To decline, use `calque feedback wontfix <design> <id> "<reason>"`.
5. If a note is unclear, reply with your question instead of a fix. It shows as answered, and the user answers by reopening it.
6. Tell the user in chat which notes you answered. The page picks up the new drawing and the replies by itself.

To be told when notes arrive instead of waiting to be asked, run `calque feedback wait` as a background command. It exits and lists the notes as soon as the user presses Send; then follow the steps above and start it again.

Never edit `feedback.json` by hand. The page and the commands each change only their own parts of a note.
