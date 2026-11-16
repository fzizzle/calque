# Positioning calque

Two ways to tell people what calque is: as an **AI tool** and as a **design workflow tool**. Both rest on the research in [2026-11-15-competitors.md](2026-11-15-competitors.md). Competitor features there come from vendor docs and listings, not hands-on use.

The short version: calque is unique only where the two framings overlap. Selling it as an AI tool puts it next to Agentation and Pincushion, which beat it on web apps. Selling it as a design tool puts it next to CLO-SET and Acrobat, which beat it on sharing. It wins **when the drawing is made by code and an agent keeps it up to date**. So lead with the AI framing and use garment flats as the flagship case (see [Which to lead with](#which-to-lead-with)).

## The workflow calque fits into

```
  generate          review              fix                 hand off
┌──────────┐    ┌──────────────┐    ┌───────────────┐    ┌──────────────┐
│ code     │──▶ │ calque page  │──▶ │ agent reads   │──▶ │ round report │
│ (toile,  │    │ pin notes,   │    │ notes, edits  │    │ (print/PDF)  │
│ a script)│    │ press Send   │    │ the generator,│    │ to pattern   │
│ renders  │    │ = round N    │    │ tests, commits│    │ maker, client│
│ the SVG  │    └──────────────┘    │ replies per   │    │ or the file  │
└──────────┘           ▲            │ note + sha    │    └──────────────┘
                       │            └───────┬───────┘
                       └── page reloads ────┘
                           new drawing + replies, round N+1
```

What it replaces today, in order of how often we expect to see it:

1. Typing "the hood is too deep, and the pocket sits low" into the agent's chat, with no record of where you meant.
2. A screenshot with red marks pasted into chat. The agent sees pixels, not the part or the measurement.
3. A PDF marked up in Acrobat or Preview and emailed. A person, not the code, makes the change, and the next version starts from scratch.

calque keeps steps 1–3 in one place: where you pointed, what you said, what changed and in which commit, round by round.

---

## Framework 1: calque as an AI tool

### Positioning statement

> For people who **generate drawings with code and a coding agent**, calque is the **review loop for things that aren't web pages**. You pin notes on the drawing, the agent fixes the code that draws it and answers each note with the commit, and every round is kept and printable. Unlike Agentation, Pincushion or Cursor Design Mode, which pin notes on the DOM of a live web app, calque understands the drawing itself: the part under the pin and where it sits in real millimetres.

### The pieces

| | |
|---|---|
| **Category** | Human review for agent-made visual output. A new subcategory of the "annotate for agents" tools that appeared in 2026, which so far only cover web pages. |
| **Who it is for** | Developers and technical designers using Claude Code (or a similar agent) to generate SVG: garment flats with toile first, then diagrams, plots, laser-cut and plotter files, generative art, CAD exported to SVG. |
| **Alternatives they use today** | Describing the fix in chat; pasting marked-up screenshots; for web output, Agentation, Drawbridge, Pincushion or Cursor Design Mode; for design mocks, Figma comments through a community MCP. |
| **What only calque has** | Notes anchored to the drawing's own parts (SVG classes) and garment-mm positions that survive a redraw. An "area screenshot" crop per note. Numbered rounds with snapshots. A printable report of each round. All of it plain files next to the drawing, read through a CLI. |
| **What that's worth** | The agent gets the part and the measurement, not a guess from pixels, so fewer wrong fixes. The human can see what changed for each note and in which commit, and can go back to any round. The round report doubles as the hand-off document, so nobody writes a summary afterwards. |
| **Proof to show** | A screen recording of one round on the hoodie example: pin three notes, Send, agent replies with shas, page reloads. Then the printed report. |

### Messaging

- **Headline:** "Point at the drawing. The agent fixes the code."
- **Support:** "Every note knows the part and the millimetre. Every reply names the commit. Every round prints."
- **Do not claim:** that pin-and-the-agent-fixes-it is new. Agentation has `watch`/`reply`/`resolve`/`dismiss` and Pincushion stores a commit SHA. Claim the artefact and the rounds instead.

### Against the similar AI products

| Product | Same as calque | Different | calque is better | calque is worse |
|---|---|---|---|---|
| **Agentation** | Local; a call that blocks until notes arrive (`watch_annotations` ≈ `feedback wait`); reply, resolve with a summary, dismiss with a reason (≈ reply, wontfix, question). | Pins on the DOM of a running web app; notes travel over MCP. | Works on drawings, not just web pages; parts and mm; commit sha on each reply; resolved notes stay visible with their reply; rounds, snapshots, report; files in git. | Ships an MCP server, so any MCP agent finds it without instructions; captures React component trees and source paths; launched with an audience (#1 on Product Hunt); more mature. |
| **Pincushion** | Per-note agent reply; commit reference on the fix (SHA, branch, PR); local `.feedback/` folder. | Web apps; built for teams with clients commenting; cloud for resolving and sharing. | Fully local and free; no sign-in to resolve; rounds and a printable report; drawing semantics. | Checks each fix after deploy (verified / regressed), which calque doesn't; 39 MCP tools; free commenter seats for clients; share links; status workflow (approved, implementing…). |
| **Drawbridge** | Point and dragged-area notes with screenshots; local files an agent reads (`.moat/` ≈ `feedback.json`). | Chrome extension over web pages; to do / doing / done only. | Per-note replies and threads; commit links; rounds; report; clear open-source licence once calque adds one. | 972 stars and an existing user base; works with Cursor, Codex and Windsurf out of the box; batch and "yolo" modes. |
| **Cursor Design Mode** | Numbered pins and a single Send; point, area or text. | Built into Cursor's browser; the agent just edits code. | No per-note reply in Cursor; no record of rounds; no report; tied to one IDE. calque works with any agent that can run a command. | Zero setup for Cursor users; voice and multi-select; no separate server to start. |
| **Figma + comments MCP + "fix loop" skill** | Pins with threads that an agent reads and answers. | Pins are on the design mock, not on the code's output. | The fix is re-rendered and shown on the same page; you can resolve; local and free. | Figma is where most designers already are; multiplayer; no extra tool to learn. |

### Risks for this framing

- **The niche is small and the big tools could walk in.** Agentation or Drawbridge could accept a standalone SVG. Defence: the coordinate model (garment mm), rounds and the report are the hard part, and are where calque already is.
- **CLI, not MCP.** Claude Code follows `CLAUDE.md`, but other agents won't know `calque feedback` exists. A small `calque mcp` wrapping the same commands would close this cheaply.
- **"AI tool" may put off designers** who would use it as a design tool anyway. Keep the agent optional in the copy.

---

## Framework 2: calque as a design workflow tool

### Positioning statement

> For **independent designers, pattern makers and small brands** who keep their flats as files, calque is **the red pen for technical drawings**: pin a note on a point or area, attach a reference, send it as a round, and print a report with a close-up of every note. Unlike CLO-SET or a PLM, it is free, runs on your machine and works on any SVG, image or PDF in a folder. Unlike an Acrobat or Preview markup, it keeps every round and every answer.

### The pieces

| | |
|---|---|
| **Category** | Design review / fit-comment tool for technical drawings. Sits between a PDF template and a full PLM. |
| **Who it is for** | Solo designers, students, small labels and pattern makers working from a folder of flats, with no budget or need for a PLM. Code-generated flats (toile) get the most out of it. |
| **Alternatives they use today** | Acrobat or Preview markup and email; Word/PDF fit-session templates; Techpacker callouts ($35/user/month); CLO-SET free tier (3D only); Bluebeam (built for construction). |
| **What only calque has** | Rounds with snapshots of the drawing as sent; a report that combines a numbered overview of the whole sheet, a close-up per note, references and replies; pins that stay on the garment when it is redrawn at another scale; no account, no cloud, no seat price. |
| **What that's worth** | One document per round to give a pattern maker or factory, with nothing to rewrite. A history you can scroll back through. Nothing to pay and nothing uploaded. |
| **Proof to show** | A printed round report next to the same notes as an Acrobat comment summary. |

### Messaging

- **Headline:** "Mark up a flat. Get a report you can hand over."
- **Support:** "Click or drag to pin a note. Send it as a round. Print it with a close-up of every mark."
- **Do not claim:** collaboration. calque is one reviewer on one machine; the report is how others see it.

### Against the similar design products

| Product | Same as calque | Different | calque is better | calque is worse |
|---|---|---|---|---|
| **CLO-SET** | Pins on an exact point of the garment; threaded replies with attachments; one version per round; PDF export for factories. | 3D garments; cloud platform; best with CLO / Marvelous Designer files. | Works on 2D flats from any tool; local and free with no user limit; close-up per note in the report; notes anchored in garment mm survive a redraw; an agent can make the change. | 3D and 2D patterns; saved viewpoints; reviewers comment in a browser without installing anything; multiple users and roles; part of a full CLO pipeline. |
| **Browzwear Stylezone** | Pinned comments, drawing and image annotations, saved camera angles. | 3D; $75/month and up, $3,950/user/year for teams. | Free; 2D; rounds and report; files you own. | 3D; team review; industry adoption at brands. |
| **Backbone PLM** | Markers on sketches; rounds per sample stage. | A full PLM: BOM, size specs, suppliers. | Reads the part from the drawing itself instead of a hand-picked link; free; local; threads and replies. | Markers link to measurement points, BOM and construction libraries; supplier portal; permissions; sample tracking. |
| **Techpacker** | Numbered callouts on sketches. | Tech-pack builder; $35–$125/user/month. | Threads, replies and resolve states; rounds; report with close-ups; free. | Produces the tech pack itself; templates, BOM and spec sheets; built for sending to factories. |
| **Delogue** | Comments stay private until you set the sample to "Commented", much like calque's Send. | Sample-centred PLM with suppliers. | Free; local; drawing-level pins with close-ups. | Supplier collaboration; sample and PO workflow. |
| **Acrobat / Preview** | Point and area comments on a PDF; Acrobat's comment summary numbers them against the page. | General PDF tools; comments live in the PDF. | Rounds with snapshots; close-up per note; replies tied to changes; images pasted into notes. | Everyone already has it; nothing to install; works offline with a PDF; anyone can open the result. |
| **Bluebeam Revu** | Markup summary PDF with a thumbnail per markup, can be appended to the drawing set. | Construction; desktop plus cloud; $260–$590/user/year. | Free; garment semantics; replies; agent loop. | Mature markup tools (measure, stamps, tool sets); CSV and XML export; multi-user Studio sessions. |

### Risks for this framing

- **Designers live in shared tools.** A reviewer who isn't on the designer's machine can't add a note; they only get the report. A read-only shared view (or importing comments back) would matter more here than in the AI framing.
- **Setup cost.** Node, `npm install` and a terminal are a barrier most designers won't cross. A packaged app or a hosted page would be needed before marketing to them directly.
- **Raster and PDF drawings get less.** Only SVG from toile gets parts and garment mm; a PNG flat gets sheet positions. The strongest pitch only fully holds for code-made drawings.
- **No fashion data model.** No BOM, POM table, supplier or sample tracking. Position calque as the review step *before* the tech pack, not as a replacement for it.

---

## Which to lead with

| | AI tool | Design workflow tool |
|---|---|---|
| Who is easiest to reach | Claude Code / agent users: GitHub, Hacker News, MCP directories | Designers: harder to reach, expect an app |
| Strongest rival | Agentation, Pincushion (web only) | CLO-SET, Acrobat (better at sharing) |
| Where calque clearly wins | Any drawing that isn't a web page | Free rounds and a report with close-ups |
| Setup cost for the audience | Low (they already run Node and an agent) | High |
| What's needed before launch | Licence; `calque mcp`; a demo recording | Licence; a packaged app or hosted view; a share story |

**Recommendation:** lead with the AI framing, aimed at agent users who generate drawings, with garment flats from toile as the worked example. It reaches an audience that can install it today and plays to the one thing nobody else has: a review loop for code-made drawings. Keep the design framing for the README's second paragraph and for the report, which is the part a designer or pattern maker will see first even if they never run calque.

## Gaps to close, in order

1. **Add a licence** (MIT or Apache-2.0). Without one calque isn't open source, and several rivals (Agentation, Drawbridge, alkg-cloud/markup) aren't either, so this is a free difference.
2. **`calque mcp`**: the same commands as MCP tools, so agents other than Claude Code find them.
3. **A demo** of one round end to end, for the README.
4. **Check the fix**: after the agent replies, compare the new render with the round's snapshot at each pin (Pincushion's "verified / regressed", done for drawings).
5. **An export other tools read**, such as W3C Web Annotation JSON (used by Annotorious and Hypothesis).
6. Later, for the design framing: a read-only shared view of a round, and side-by-side or overlay compare of rounds.
