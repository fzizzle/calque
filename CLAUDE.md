# calque

See the README for what calque is and how the code is laid out.

## Look and feel

- A quiet, plain tool: neutral greys and one muted blue accent. Not a showpiece.
- One typeface, Helvetica or Arial, named explicitly. Never rely on `system-ui` or `sans-serif`; on the owner's machine they resolve to a monospace face.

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
