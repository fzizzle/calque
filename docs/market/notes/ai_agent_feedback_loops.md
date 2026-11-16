# AI agent feedback loops: tools where a human points at a visual, an agent fixes the code and replies per note

Research date: 2026-11-15. About 20 searches and fetches. Dates are given where a source states them. Where only an aggregator or a search-result summary was available, this is flagged.

Reference loop (calque): pin notes on a code-generated SVG in a localhost page → Send → `calque feedback wait` wakes Claude Code → the agent gets the SVG part classes under the pin, the position (garment mm and sheet), an area screenshot, attached images and the thread → it fixes the generator, re-renders, runs tests and commits → it replies on each note with the commit sha, or marks it wontfix, or asks a question → the page live-reloads the drawing and the replies. Feedback comes in numbered rounds with snapshots, and there is a printable report.

## Q1. Browser/UI annotation-for-agents tools (2024–2026): which let you pin on a visual and have an agent reply per note?

### Takeaway
The web-UI version of the loop is crowded and has matured fast in 2026. Agentation (open MCP server with `watch` / `reply` / `resolve` / `dismiss`) and Pincushion (pins with a commit SHA on `fix_and_resolve`) are functionally closest to calque, including a blocking "wait for notes" tool and per-note agent replies. Every one of them targets the DOM of a live web app (CSS selectors, React component trees). None understands a code-generated drawing's own semantics (part classes, garment-mm coordinates), rounds/snapshots, or a printable report.

### Cited Findings

**Agentation (closest open analogue; Benji Taylor, Dennis Jin, Alex Vanderzon)**
- Click elements in a running web app, add notes, and get structured output, or have agents read it via MCP. Desktop only. Captures the CSS selector (e.g. `button.submit-btn`) and, when available, source file paths, the React component tree and computed styles. The homepage does not mention screenshots or positions. — [agentation.com](https://www.agentation.com/)
- Licence: free for individuals and for companies' internal use. Commercial redistribution needs a licence (contact the team). No price is listed. npm download stats run "through 2026-09-19". — [agentation.com](https://www.agentation.com/). Earlier aggregator listings call it MIT-licensed — [banani.co review](https://www.banani.co/blog/agentation-dev-review). The licence appears to have changed or been described inconsistently, so check the repo.
- Launched on Product Hunt on 27 March 2026 and ranked #1 Product of the Day (from a search summary of hunted.space / Product Hunt). — [Product Hunt](https://www.producthunt.com/products/agentation), [hunted.space](https://hunted.space/product/agentation)
- MCP tools (9): `agentation_list_sessions`, `agentation_get_session`, `agentation_get_pending`, `agentation_get_all_pending`, `agentation_acknowledge`, `agentation_resolve`, `agentation_dismiss`, `agentation_reply`, `agentation_watch_annotations`. Statuses: `pending`, `acknowledged`, `resolved`, `dismissed`. Resolve takes an optional summary; dismiss requires a reason; reply adds to the annotation's thread for questions or updates. — [agentation.com/mcp](https://www.agentation.com/mcp)
- `agentation_watch_annotations` blocks until new annotations appear and then collects a batch (`batchWindowSeconds` default 10 s, max 60; `timeoutSeconds` default 120, max 300). "Call it in a loop for hands-free processing." This is the same idea as `calque feedback wait`. — [agentation.com/mcp](https://www.agentation.com/mcp)
- Local architecture: one process runs an HTTP server for the browser toolbar (default port 4747, loopback only) and an MCP stdio server over a shared store. Webhooks are best effort, kept in memory and lost on restart. — [agentation.com/mcp](https://www.agentation.com/mcp)
- No commit-sha field on resolve is documented; resolve has a free-text summary only. — [agentation.com/mcp](https://www.agentation.com/mcp)

**Pincushion (closest on commit traceability; commercial with a local mode)**
- Teammates and clients pin feedback on a live app. Each pin is a "work packet" with URL, CSS selector, screenshot, DOM snippet, viewport and comment thread. `pincushion-mcp` (npm 1.12.5) has 39 tools. — [Glama listing](https://glama.ai/mcp/servers/jcooley8/pincushion-plugin)
- Tools include `get_actionable_pins`, `add_agent_reply`, `fix_and_resolve` (takes a **commit SHA, branch and PR URL**) and `link_pin_deploy`. Statuses: open, approved, ready, pending_implementation, implementing, resolved, archived. Post-deploy verification: regressed / inconclusive / verified. Project settings for "commit trailers" and traceability. — [Glama listing](https://glama.ai/mcp/servers/jcooley8/pincushion-plugin)
- Local vs cloud: without sign-in it reads pins from the repo's local `.feedback/` directory. Claiming, resolving, cloud pins, AI critique, share reports and team features need sign-in or the cloud. Commenters are free; developer seats are paid (no amounts given); there are Pro/Team tiers. The plugin files are MIT; the npm package has its own licence. — [Glama listing](https://glama.ai/mcp/servers/jcooley8/pincushion-plugin)

**Drawbridge (breschio; local Chrome extension)**
- `C` comments on a clicked element; `R` drags a rectangle over an area. Captures "selector data, element context, bounding boxes, and screenshots." Tasks go to `.moat/moat-tasks.md` and `.moat/moat-tasks-detail.json`, screenshots to `.moat/screenshots/`. Statuses: to do / doing / done. Bridge modes: step, batch, yolo. Custom licence: use and modification are allowed; redistribution or a commercial service needs a commercial licence. 972 stars, 200 commits (as fetched 2026-11-15). Per-task agent replies are not documented. — [GitHub breschio/drawbridge](https://github.com/breschio/drawbridge)
- Works from Cursor, Claude Code, Codex and Windsurf off the same task files; no cloud dependency. — [brightcoding summary](https://converter.brightcoding.dev/blog/breschiodrawbridge-browser-annotations-to-ai-code-prompts)

**Stagewise (YC S25)**
- The CLI proxies the dev app and injects a toolbar. Click an element; the agent receives its HTML, computed styles, bounding box and selector path, with one debug file per selection. — [stagewise docs](https://stagewise.io/docs), [DOM context selector](https://docs.stagewise.io/features/dom-context-selector)
- Launched its own agent on 25 July 2025 — [stagewise news](https://stagewise.io/news/launching-the-stagewise-agent). Has since moved from a browser toolbar to an open-source "agentic IDE" — [yespress](https://yespress.io/glenn-toews) (secondary). It is a context selector feeding a chat, not a per-note reply system.

**React Grab (aidenybai; MIT)**
- Hover and press Cmd/Ctrl+C to copy element context (file name, React component, HTML source, component stack with source locations) for an agent. — [npm README v0.1.47](https://cdn.jsdelivr.net/npm/react-grab@0.1.47/README.md), [docs](https://www.mintlify.com/aidenybai/react-grab/introduction)
- MCP mode: the browser posts context to a server and the agent calls `get_element_context` for the latest selection. Single selection, no threads or replies. — [MCP guide](https://www.mintlify.com/aidenybai/react-grab/integrations/mcp)

**Cursor Design Mode / Annotate (commercial IDE)**
- In the Agents Window browser, click Annotate (Cmd/Ctrl+Shift+D) and point at an element, an area or text; the agent edits the code. With "Batch edits" on, notes collect as **numbered pins** and one **Send** delivers them all as one message. Requires Cursor 3.24.18+; canvas tabs keep the older pen-icon mode, where Batch edits doesn't apply. The docs don't describe per-note written replies. — [Cursor docs: Design Mode](https://cursor.com/docs/agent/design-mode)
- Cursor 3.7 (5 June 2026) added multi-element select and voice; Design Mode extended to Canvases on 4 June 2026 (search summary). — [Cursor 3.7 changelog](https://cursor.com/changelog/design-mode-improvements), [digitalapplied](https://digitalapplied.com/blog/cursor-3-7-design-mode-voice-multi-select-june-2026)
- Forum bug: after submitting a comment you must toggle Design Mode off and on again. — [Cursor forum](https://forum.cursor.com/t/when-you-submit-a-design-mode-comment-design-mode-breaks/169733)

**Claude Code (Anthropic) desktop Preview / in-app browser**
- Desktop Claude Code can start dev servers and preview the running app (announced February 2026, per search summary). — [Claude article](https://claude.com/resources/articles/preview-review-and-merge-with-claude-code)
- The Preview has a "Select element" control to pick a UI element and prompt about it. — [azukiazusa.dev (JA)](https://azukiazusa.dev/blog/claude-code-preview.md)
- Builder.io (March 2026): the preview lets the agent verify its own changes via screenshots and the DOM, "not a visual editor". — [Builder.io blog](https://www.builder.io/blog/claude-code-visual-editor)
- In-app browser on desktop listed in the week-28 2026 digest. — [code.claude.com what's new 2026-w28](https://code.claude.com/docs/en/whats-new/2026-w28.md)
- Open feature request: expose Claude Design annotations/comments via MCP (read, reply, resolve). — [claudeissues #78154](https://claudeissues.com/issue/78154-feature-expose-claude-design-annotations-comments-via-mcp-read-reply-resolve). Several April–June 2026 bugs report that plan-mode inline comments never reached the model. — [claudeissues #55813](https://claudeissues.com/issue/55813-bug-plan-mode-webview-select-text-to-add-comments-comments-never-reach-the-model)

**Long tail of small open-source/MCP web annotators (directory listings, not verified in depth)**
- Astrotation (Astro dev sites): pins change colour live as the agent works (○ open → ◑ in progress → ◆ feedback). — [Glama](https://glama.ai/mcp/servers/dpush91/astrotation)
- Others: vibe-annotations — [hunted.space](https://hunted.space/dashboard/vibe-annotations); draw2agent — [claudemarketplaces](https://claudemarketplaces.com/mcp/zero-abd/draw2agent); kuzmany/browser-annotations (CDP) — [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Fkuzmany%2Fbrowser-annotations); UIPin MCP — [Glama](https://glama.ai/mcp/servers/ihgzko9u06); instruckt-mcp (annotations and screenshots to disk) and ComiRadar (pins, arrows and rectangles on screenshots) (search summary of [Glama listings](https://glama.ai/mcp/servers/dpcc4f1ivk)); Snip — [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com%2Frixinhahaha%2Fsnip).
- Plannotator (Apache-2.0, local): annotate Markdown plans, rendered HTML and code diffs and send them to the coding agent. — [Plannotator docs](https://docs.plannotator.ai/open-source), [ecosyste.ms](https://awesome.ecosyste.ms/projects/github.com/backnotprop/plannotator)

**Bug-report tools with MCP**
- Marker.io MCP (`claude mcp add --transport http marker-io https://connect.marker.io/mcp`, OAuth): agents read reports, screenshots, console and network logs, update status and add comments. Included in all plans at no extra cost. — [Marker.io MCP](https://marker.io/marker-mcp). An "auto-resolve" post says the agent can pull full context and open a PR; it doesn't say whether the PR or commit is linked back to the report. — [Marker.io blog](https://marker.io/blog/mcp-server-auto-resolve-issues). A customer story routes it through ClickUp to a Claude agent. — [hiyield story](https://marker.io/customer-stories/hiyield)
- Jam MCP: "paste a Jam link and your AI agent ships the fix". Exposes console and network logs, user actions, video and transcripts. — [Jam blog](https://jam.dev/blog/meet-the-new-jam-mcp/)
- BugHerd: no MCP or agent integration found.

**PR-comment loops (code review rather than visual, but the closest "reply per comment with a commit" pattern)**
- GitHub Copilot coding agent: comment on its PR (write access needed) or mention @copilot; it reacts 👀, starts a session and pushes commits to the PR branch. It does not read replies to Copilot code-review comments; use "Fix with Copilot" instead. — [GitHub docs: review Copilot PRs](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/review-copilot-prs), [changelog 2025-08-05](https://github.blog/changelog/2025-08-05-copilot-coding-agent-improved-pull-request-review-experience)

### Inferences
- The core mechanics of calque (pins → structured context → MCP or CLI → blocking wait → reply/resolve/dismiss → live UI update) are now common to Agentation and Pincushion. calque cannot claim them as novel. Its difference has to come from the artifact (code-generated technical drawings), the domain coordinates, and the rounds, snapshots and report.
- Agentation's `acknowledge / reply / resolve(summary) / dismiss(reason)` maps almost one-to-one onto calque's reply / wontfix / question. Pincushion's `fix_and_resolve(commit, branch, PR)` is the only documented equivalent of `--commit <sha>`.
- The selector-based tools (Agentation, Stagewise, React Grab, Drawbridge) assume a DOM backed by components and source maps. An SVG emitted by a Python or JS generator has no React tree or source-map path, so they would capture at most an `<path class=…>` selector. That is roughly what calque already gives, minus the mm coordinates and the crop.
- Cursor's numbered pins plus one Send is the same interaction as calque's, but tied to Cursor's IDE and chat, with no per-note reply ledger.

### Gaps
- Not researched in depth: Onlook, v0, Lovable, Bolt "select element and edit", Windsurf previews, Builder.io Fusion, Linear/Jira → agent flows. Search results were low-quality aggregators ([neuronfeed](https://neuronfeed.com/compare/onlook-vs-v0-dev), [Builder.io v0 alternatives](https://www.builder.io/blog/v0-alternatives)). Onlook is described as an open-source visual editor for React/Next.js; v0 doesn't connect to existing projects. These are prompt-to-edit editors, not note-ledger tools.
- Agentation's GitHub licence and star count, and its exact first-release date, were not checked against the repo.
- Pincushion's pricing amounts were not found.

## Q2. Is anyone doing this for non-web artifacts (SVG/vector, CAD, diagrams, plots, fashion patterns)?

### Takeaway
I found no tool that lets a human pin notes on a CAD model, plot, standalone SVG or sewing pattern and have an agent fix the generator and reply per note. Code-CAD tooling gives the *agent* eyes (render and screenshot MCPs), not the *human* a pin-and-thread channel. AI pattern-making startups generate patterns but show no agent feedback loop. This looks like calque's clearest open niche.

### Cited Findings
- OCP Viewer MCP: captures the OCP CAD Viewer (VS Code) view as a base64 PNG so the assistant can check geometry. Agent self-inspection only. — [Glama README](https://glama.ai/mcp/servers/@dmilad/ocp-viewer-mcp/blob/24d0a11bce218df98bdfb6923bc2ae1ef31416f8/README.md)
- build123d-mcp: wraps build123d as MCP tools (create geometry, render views, query dimensions). Self-reports a CADGenBench (June 2026) score of 0.457 with GPT-5.5 vs 0.360 for plain scripts (vendor claim, unverified). — [PyPI build123d-mcp](https://pypi.org/project/build123d-mcp/0.3.70/)
- CAD-Query MCP Server: SVG generation for model inspection. — [mcpservers.org](https://mcpservers.org/servers/rishigundakaram/cadquery-mcp-server). agentcad: local CAD tool for coding agents (runs the script, JSON metrics, renders, STEP/mesh export). — [chatgate.ai](https://chatgate.ai/post/agentcad)
- Research: CADSmith pairs exact OCCT geometry checks with a vision-language judge. — [arXiv 2603.26512](https://arxiv.org/pdf/2603.26512). GVR-Coder is a visual-feedback framework for SVG generation (model self-critique, not human pins). — [alphaxiv 2607.28073](https://www.alphaxiv.org/abs/2607.28073)
- Diagrams: md-annotator (Claude Code plugin) annotates Markdown in a local browser and renders PlantUML blocks as SVG, so diagrams can be annotated only inside Markdown. — [ecosyste.ms md-annotator](https://awesome.ecosyste.ms/projects/github.com%2Fkonradmichalik%2Fmd-annotator). Plannotator annotates rendered HTML, which could include inline SVG (not confirmed). — [Plannotator docs](https://docs.plannotator.ai/open-source)
- Fashion patterns: Midnata Labs (Spain, founded early 2026) automates made-to-measure pattern drafting and fitting. — [FashionUnited, 23 June 2026](https://fashionunited.uk/news/business/three-spanish-entrepreneurs-create-a-platform-for-generating-made-to-measure-patterns-with-ai/2026062388834). Patternfast (YC launch). — [YC launch](https://www.ycombinator.com/launches/LrB-patternfast-ai-for-instantly-manufacturable-fashion). PatternGen demo turns garment images into SVG pattern pieces. — [pattern-gen.vercel.app](https://pattern-gen.vercel.app/). A vendor blog says AI drafts are "within a quarter inch on simple shapes" at best and accuracy "collapses" on fitted garments. — [Minerva Patterns (vendor)](https://minervapatterns.com/blog/can-ai-make-sewing-patterns-an-honest-2026-answer). None shows a human-pin → code-agent loop.

### Inferences
- The "agent renders, then looks at its own screenshot" pattern (OCP viewer, build123d-mcp, CADSmith, GVR-Coder) complements calque: it could run before the human round, but it doesn't replace human pins.
- For SVG drawn by code, the natural anchor is the SVG element's class or id plus domain coordinates. No tool found uses that anchor; calque's "part classes under the pin" plus garment mm is distinctive.

### Gaps
- Zoo / KittyCAD (text-to-CAD, Zoo Design Studio) and OpenSCAD AI tools were not checked for comment or annotation features. Onshape/Fusion comment APIs with agents were not checked.
- No searches on Jupyter or plot-annotation-for-agent tools specifically.

## Q3. MCP servers for annotations/feedback on images or PDFs

### Takeaway
There are a handful, but they are either generic document-annotation APIs (GroupDocs) or labelling tools (annomate/VIA). None carries the pin → thread → agent-resolve lifecycle onto static images or PDFs. The status-loop servers are all for live web pages.

### Cited Findings
- GroupDocs.Annotation MCP (.NET): add, list, update and remove annotations and render previews for PDF, Office and image documents. — [Socket listing](https://socket.dev/nuget/package/groupdocs.annotation.mcp)
- annomate-mcp: an MCP server for VIA v3 that lets Claude read and write image annotations in real time alongside the user; handles PDF pages and HEIC/AVIF. — [PyPI annomate-mcp](https://pypi.org/project/annomate-mcp/)
- ReviseMy: review UI, websites, slides or email from screenshots, a URL or a PDF via a review link. — [Glama](https://glama.ai/mcp/servers/heyderekj/revisemy)
- ainotate: teaches an agent to annotate images (the agent annotates; the human does not). — [mcpservers.org](https://mcpservers.org/servers/dontpayfull/ainotate)
- Figma: the official Figma MCP does not expose comments ([Figma forum request](https://forum.figma.com/suggest-a-feature-11/feature-request-figma-mcp-support-for-comments-52526/index1.html)). Community servers read and reply via REST ([Figma Comments MCP](https://glama.ai/mcp/servers/q1apkwlhqj), [figma-comments-mcp](https://glama.ai/mcp/servers/junsimon/figma-comments-mcp)), but **the Figma REST API cannot resolve comments**, so agents reply or react and a human resolves. — [figma-comments-mcp](https://glama.ai/mcp/servers/junsimon/figma-comments-mcp), [figma-comment-fix-loop skill](https://www.skills.sh/thiagoxikota/figma-maxxing/figma-comment-fix-loop). The "figma comment fix loop" skill is the closest design-tool analogue of calque's loop.

### Inferences
- Figma plus a community comments MCP plus a fix-loop skill is the nearest "pin on a design → agent fixes code → agent replies" setup outside the browser. The pin sits on a design mock, not on the code's output, so there is no re-render or verification step.

### Gaps
- Directory entries (Glama, mcpservers.org) were read via search summaries, not full READMEs. Maturity and activity are unknown.

## Q4. Open source vs commercial, local vs cloud, pricing

### Takeaway
The open, local tools (Agentation, Drawbridge, React Grab, Plannotator, Stagewise) are free but several use source-available or "no commercial redistribution" licences rather than OSI licences. The commercial ones (Pincushion, Marker.io, Jam, Cursor) put teams, sharing and resolve workflows in the cloud.

### Cited Findings
| Tool | Licence | Local/cloud | Price (as found) |
|---|---|---|---|
| Agentation | Free for individuals and internal company use; redistribution needs a licence ([site](https://www.agentation.com/)); MIT per older listings ([banani](https://www.banani.co/blog/agentation-dev-review)) | Local HTTP + MCP, loopback ([mcp](https://www.agentation.com/mcp)) | Free; commercial licence on request |
| Pincushion | Plugin MIT; npm package own licence | Local `.feedback/` read; resolve and teams need sign-in or cloud | Commenters free; dev seats paid; Pro/Team ([Glama](https://glama.ai/mcp/servers/jcooley8/pincushion-plugin)) |
| Drawbridge | Custom; no commercial redistribution or service | Local Chrome extension + `.moat/` files | Free ([GitHub](https://github.com/breschio/drawbridge)) |
| React Grab | MIT | Local | Free ([npm README](https://cdn.jsdelivr.net/npm/react-grab@0.1.47/README.md)) |
| Stagewise | Open source | Local CLI proxy; now an IDE | not checked ([docs](https://stagewise.io/docs)) |
| Plannotator | Apache-2.0 | Local | Free ([docs](https://docs.plannotator.ai/open-source)) |
| Cursor Design Mode | Proprietary | Cursor IDE | Pricing tier not in docs ([docs](https://cursor.com/docs/agent/design-mode)) |
| Marker.io MCP | Proprietary | Cloud (OAuth HTTP MCP) | Included in all plans; 15-day trial ([blog](https://marker.io/blog/mcp-server-auto-resolve-issues)) |
| Jam MCP | Proprietary | Cloud | not checked ([blog](https://jam.dev/blog/meet-the-new-jam-mcp/)) |
| GitHub Copilot coding agent | Proprietary | Cloud (GitHub) | Copilot plans (amounts not checked) ([docs](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/review-copilot-prs)) |

### Inferences
- A truly free, OSI-licensed, fully local tool with the full reply/resolve lifecycle is rarer than it looks. Agentation is the main one, and its licence wording now restricts redistribution. calque being fully open source and local is a real, if modest, difference.

### Gaps
- Pricing amounts for Pincushion, Jam, Cursor and Stagewise were not gathered.

## Q5. State of "agent replies to each comment with a commit reference"

### Takeaway
Only Pincushion documents a structured commit-SHA, branch and PR field on resolve, plus deploy linking and post-deploy verification. GitHub Copilot pushes commits in response to PR comments, but it doesn't reply per comment with a sha in a pin-like ledger. Agentation resolves with a free-text summary. Most others only change a status.

### Cited Findings
- Pincushion `fix_and_resolve` takes commit SHA, branch and PR URL; `link_pin_deploy` attaches a deploy URL; there are commit-trailer settings and verification states (regressed / inconclusive / verified). — [Glama listing](https://glama.ai/mcp/servers/jcooley8/pincushion-plugin)
- Agentation `agentation_resolve` takes an optional summary; `agentation_dismiss` requires a reason; `agentation_reply` threads a message. No commit field. — [agentation.com/mcp](https://www.agentation.com/mcp)
- Copilot coding agent pushes commits to the PR branch in response to comments and reacts with 👀; it ignores replies on its code-review comments. — [GitHub docs](https://docs.github.com/en/copilot/how-tos/use-copilot-agents/coding-agent/review-copilot-prs)
- Drawbridge: to do / doing / done statuses only. — [GitHub](https://github.com/breschio/drawbridge). Astrotation: open / in-progress / feedback colours. — [Glama](https://glama.ai/mcp/servers/dpush91/astrotation)
- Figma: agents can reply but cannot resolve via the API. — [figma-comments-mcp](https://glama.ai/mcp/servers/junsimon/figma-comments-mcp)
- Marker.io: the agent can open a PR; linking it back to the report is not documented. — [Marker.io blog](https://marker.io/blog/mcp-server-auto-resolve-issues)

### Inferences
- calque's per-note reply with `--commit <sha>`, plus wontfix-with-reason and question-as-reply that the human reopens, matches the best of Pincushion and Agentation combined, in a fully local open tool. Pincushion goes further on deploy verification; calque goes further on rounds/snapshots and a printable report, which no tool researched here offers.
- "Question as a reply, answered by reopening" is close to Agentation's reply-in-thread and Pincushion's `@mention` flow. It is not unique, but the explicit reopen semantics were not seen elsewhere.

### Gaps
- No tool was found with feedback in numbered rounds with snapshots, or a printable round report. This is absence of evidence from ~20 queries, not proof.
- Unconfirmed: whether Agentation keeps resolved notes and their replies visible to the human, as calque does. Its docs say a resolved annotation "disappears from the browser", which suggests it does not.
