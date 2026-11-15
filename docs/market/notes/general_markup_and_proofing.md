# General-purpose visual review, proofing and drawing-markup software (competitors to calque)

Scope note: research done 2026-11-15. Calque's reference feature set, used as the yardstick throughout: (a) point pin and dragged-area notes on SVG/PNG/JPEG/WebP/PDF, (b) pasted reference images on a note, (c) numbered "rounds" that snapshot the drawing for version compare, (d) a printable report with the sheet plus numbered marks, a close-up crop per note, the words, images and replies, (e) notes stored as JSON next to the drawing in a git repo, read and answered by an AI agent through a CLI, (f) free, open source, local (Node at localhost). Fashion PLM and AI-coding-agent feedback tools are out of scope (covered by other researchers). Many price figures come from aggregators that disagree; vendor pages were fetched where possible and conflicts are flagged.

## 1. Creative proofing tools: point/area comments, version rounds with compare, and a printable/PDF report with per-comment close-ups

### Takeaway
Every mainstream proofing SaaS (Filestage, Ziflow, PageProof, ReviewStudio, GoVisually/GoProof, Frame.io, Pastel, Markup.io, Acrobat) does click-to-pin comments plus drawn markup shapes, and most do versions with side-by-side or overlay compare. A printable comment report is common but uneven: Frame.io's "Print Comments" (a thumbnail per comment) and Acrobat's "Summarize Comments" (connector lines or sequence numbers) come closest to calque's report, while Filestage's PDF report embeds native PDF comments rather than close-up crops. None of the sources show a report that combines a whole-sheet overview with numbered marks, a cropped close-up per note, and the reply thread in one document the way calque's does. Bluebeam's markup summary (thumbnail per markup) is the nearest match among technical tools (see section 2).

### Cited Findings

**Filestage** (SaaS, Frankfurt-hosted)
- "Tap anywhere on your file to leave a comment" on all plans. Draw, highlight and strike-through annotations on all plans, Free included — [Filestage pricing](https://filestage.io/pricing/)
- Side-by-side version compare from Starter up. "Advanced compare (overlay, text compare)" and "Auto compare text" on Business and Enterprise only — [Filestage pricing](https://filestage.io/pricing/)
- "PDF export of review report" and "PDF export of full file report" on Business and Enterprise only. API access and webhooks on Business and Enterprise only — [Filestage pricing](https://filestage.io/pricing/)
- In the review report PDF, comments are "embedded as native pdf comments". To print comments and replies you open it in a PDF viewer set to show and print embedded comments (Acrobat example given). The "full file report" merges all review reports of a file into one PDF for auditing — [Filestage help: export review report](https://help.filestage.io/en/articles/1482207-export-review-report-to-print-it-or-save-it-locally); [Filestage help: file reports](https://help.filestage.io/en/articles/6003341-export-file-reports-to-keep-a-record-of-your-approval-process)
- No mention of self-hosting. Files are stored on ISO 27017-certified servers in Frankfurt, with German data residency as an Enterprise add-on — [Filestage pricing](https://filestage.io/pricing/)

**Ziflow**
- Markup tools (square, circle, arrow, line, freehand) and text highlighting listed on all plans. Side-by-side and overlay compare, and pixel-level version comparison even on Free. "One-click download of all comments and markups" listed for all plans — [Ziflow pricing](https://www.ziflow.com/pricing) (page partly truncated, so the plan mapping is inferred from the checkmarks)
- The pricing page links to Ziflow API docs and a Developers page. API/webhook tiering is not stated in the plan grid. No on-prem option is mentioned; Enterprise lists SAML SSO and IP allowlisting — [Ziflow pricing](https://www.ziflow.com/pricing)
- Enterprise is described as 25+ users with ReviewAI, SSO/SAML, white-label and a lifetime audit trail — [G2 Ziflow pricing](https://www.g2.com/products/ziflow/pricing) (aggregator)

**PageProof**
- Markup tools on all plans (red pen, highlighter, freehand drawing, general comments). "Smart and side-by-side compare" on all plans — [PageProof pricing](https://pageproof.com/pricing)
- Reporting is "Basic audit and team dashboard & reporting" on Team and Team Plus. Enterprise lists "Full audit and compliance export". The page doesn't mention a per-comment PDF report with thumbnails — [PageProof pricing](https://pageproof.com/pricing)
- Webhooks and SDK: not on Team, an extra-cost add-on on Team Plus, included on Enterprise — [PageProof pricing](https://pageproof.com/pricing)

**ReviewStudio**
- Freehand, Note, Shape and Text Markup tools. "Versioning" and "Compare Mode" are listed even on the free Starter plan — [ReviewStudio pricing](https://www.reviewstudio.com/pricing/)
- Reporting is tiered (Basic on Pro, Reporting Dashboard on Advanced, Custom Reporting on Enterprise), but export formats are not described. "API Access" on Advanced and Enterprise; no webhooks mentioned. Hosted on AWS; no on-prem option mentioned — [ReviewStudio pricing](https://www.reviewstudio.com/pricing/)

**GoVisually / GoProof**
- GoVisually Pro lists "export comments". The sources don't say whether the export is a PDF report — [Capterra GoVisually](https://www.capterra.com/p/175993/GoVisually/) (aggregator); [GoVisually PageProof-alternative page](https://govisually.com/alternative/pageproof) (vendor marketing)
- GoProof's own page gives a starting price of $129/month (paid yearly) but no per-user or export detail — [GoProof blog](https://www.goproof.net/blog/the-best-online-proofing-software-solutions)

**Frame.io (Adobe)**
- "Print Comments" creates a printable page with a thumbnail of the frame or page for each comment, plus attachments, emoji reactions, annotations and anchored comment placements. You can print it or save it as PDF, and it follows the current sort order — [Frame.io help: comment printing and exporting](https://help.frame.io/en/articles/9105309-comment-printing-and-comment-exporting)
- "Export Comments" outputs CSV or plain text. Legacy versions also offered XML and NLE marker formats (Final Cut Pro, Avid, Resolve). Exports include only what the current filters show — [Frame.io help (V4)](https://help.frame.io/en/articles/9105309-comment-printing-and-comment-exporting); [Frame.io help (legacy)](https://help.frame.io/en/articles/414442-comment-exporting)
- Team plan adds internal-only comments and restricted projects — [Toolradar Frame.io pricing](https://toolradar.com/tools/frame-io/pricing) (aggregator)

**Adobe Acrobat (Pro)**
- Comments > Summarize Comments makes a separate PDF of the comments, or prints the summary directly. Four layouts: document and comments with connector lines on one page; the same on separate pages; comments only; document and comments with sequence numbers — [Adobe Help: Managing comments](https://helpx.adobe.com/acrobat/current/comments.html); [Adobe Experience League: Summarize](https://experienceleague.adobe.com/en/docs/document-cloud-learn/acrobat-learning/60-second/summarize-comments)
- The summary "is neither associated with nor linked to" the source PDF. One community report says a summary can show the connector line and text but drop the highlight itself — [Adobe Help](https://helpx.adobe.com/acrobat/current/comments.html); [Adobe community](https://community.adobe.com/questions-9/highlight-comments-missing-from-comment-summary-for-one-user-s-annotations-only-1638124)
- Tutorials note that connector lines get cluttered in complex reviews and recommend numbered sequence layouts — [Adobe blog: Ins and outs of summarizing comments](https://blog.adobe.com/en/publish/2015/12/17/the-ins-and-outs-of-summarizing-comments)

**Pastel (usepastel.com)**
- Canvas commenting on websites and images. Export to CSV includes "text, metadata, screenshot, and a link back to the original comment". Export to PDF is also available. A custom webhook export sends a JSON POST with page URL, comment URL, screenshot URL and resolved status. Integrations: Trello, Monday, Asana, Jira, Zapier — [Pastel help: CSV export](https://help.usepastel.com/en/articles/6442871-export-pastel-comments-to-a-csv-file); [Pastel help: PDF export](https://help.usepastel.com/en/articles/16241273-export-pastel-comments-to-a-pdf); [Pastel help: webhook](https://help.usepastel.com/en/articles/2434705-customizable-webhook-integration-powered-by-pastel)

**Markup.io**
- Retired its free plan in 2025. 14-day trial requires a card — [SimpleCommenter: Markup.io alternatives](https://www.simplecommenter.com/alternatives/markup-io-alternatives) (competitor-authored, treat with care)
- No source found on Markup.io's comment export or round compare (see Gaps)

**MarkUp Hero**
- Annotation app for images, PDFs and web pages. PDF export is on the paid "Superhero" tier only. Annotations "do not flatten permanently" — [G2 MarkUp Hero pricing](https://www.g2.com/products/markup-hero/pricing); [TrustRadius MarkUp Hero](https://www.trustradius.com/compare-products/markup-hero) (aggregators)

**Zeplin**
- Annotations, screen versioning, the Zeplin API and webhooks are listed even on the free tier. Reviewers comment for free with no paid seat — [Zeplin pricing](https://zeplin.io/pricing); [Zeplin support: choosing a plan](https://support.zeplin.io/en/articles/1166181-choosing-a-subscription-plan)

**Figma / FigJam**
- The comments REST API supports placing comments by position: `client_meta` takes a Vector, FrameOffset, Region or FrameOffsetRegion (point or area) — [Figma developer docs: comments endpoints](https://developers.figma.com/docs/rest-api/comments-endpoints)
- A `FILE_COMMENT` webhook fires on new comments — [Figma webhooks events](https://developers.figma.com/docs/rest-api/webhooks-events). Developers report that its payload lacks the position data (`client_meta`) — [Figma forum](https://forum.figma.com/ask-the-community-7/enhancement-request-include-client-meta-positioning-information-to-comment-webhook-28245). They also report unreliable delivery: one team webhook stopped silently after 1 to 4 hours — [Figma forum](https://forum.figma.com/report-a-problem-6/rest-v2-team-webhook-file-comment-silently-stops-delivering-after-1-to-4h-status-stays-active-no-failed-attempts-logged-55036)

**Miro**
- REST APIs are listed as included on every tier, Free included — [Miro pricing](https://miro.com/pricing/?facet1=pdf). Users have requested "export to PDF with comments" on the community ideas board, which implies it was missing when posted — [Miro community idea](https://community.miro.com/ideas/export-to-pdf-with-comments-245/index2.html)

### Inferences
- Filestage, Ziflow, PageProof and Frame.io all treat "point + markup shape" as the comment model. Area markup is a shape drawn alongside a comment, not a dragged region whose crop becomes evidence. Calque's "area screenshot / close-up crop per note" in the report seems unusual; only Frame.io (a thumbnail per comment) and Pastel (a screenshot per comment in CSV) store a per-comment image.
- Version compare is standard in commercial proofing, usually side-by-side or overlay. Formal numbered "rounds" are a Filestage/Ziflow-style concept: review stages, reviewer groups and per-review reports. Calque's "Send = a numbered round that snapshots the drawing" is close to Filestage's per-review report merged into a "full file report".
- Report features are often gated to upper tiers: Filestage PDF reports need Business (€329+/mo), MarkUp Hero PDF export needs a paid tier, and PageProof webhooks need Team Plus or Enterprise.
- Figma's API is the most developer-friendly in this group (positioned point/region comments over REST), but the data lives in Figma's cloud, not in files a developer can version.

### Gaps
- Markup.io: export formats (PDF/CSV), round compare and API were not found in sources searched.
- Pastel PDF export: the help article title confirms it exists, but its layout (per-comment screenshot or not) was not read in full.
- Ziflow's "download all comments and markups": the format (PDF with thumbnails or CSV) was not confirmed; the pricing page was truncated.
- PageProof's per-comment PDF summary: not described on the pricing page. Not verified in its help docs.
- Frame.io's API and webhooks for comments: not covered in the sources fetched (the help article doesn't mention them). Frame.io V4 has a developer API per general knowledge, but this was not verified here.
- Zeplin, Figma and Miro printable comment reports: no source found. Figma and Miro appear to have no native "comment report" PDF, but this is unverified.

## 2. Technical drawing markup tools (Bluebeam, Drawboard, ACC/Procore, Revizto, Kreo, Onshape) and their markup summary/report exports

### Takeaway
Construction and engineering tools have the strongest "markup report" tradition. Bluebeam's Markups List Summary exports PDF (with a thumbnail of each markup), CSV or XML, and can append to the drawing. ACC exports PDFs with markups and issues, and Revizto exports customizable PDF or spreadsheet issue reports. They are desktop or cloud and per-seat, with markups stored inside PDFs or vendor clouds. None is open source or file-based-JSON.

### Cited Findings

**Bluebeam Revu 21**
- Markups List Summary outputs CSV, XML or PDF, or prints. The PDF summary "includes a thumbnail preview of each markup along with the data". It can be saved as a separate PDF or appended to the end of the current PDF — [Bluebeam help: Markup Summary](https://support.bluebeam.com/online-help/revu20/Content/RevuHelp/Menus/Batch/Summary/Batch-Summary--MT.htm); [Bluebeam user manual: Markups List summary](https://support.bluebeam.com/no/user-manual/menus/window/markups-list-summary.html)
- On a Basics subscription the only summary output type is PDF (CSV/XML need a higher tier) — [Bluebeam help: Markup Summary](https://support.bluebeam.com/online-help/revu20/Content/RevuHelp/Menus/Batch/Summary/Batch-Summary--MT.htm)
- Batch Summary builds one markup summary across many PDFs, or one per PDF — [Bluebeam help: Batch Summary](https://support.bluebeam.com/user-manual/menus/batch/summary.html)
- Revu 21 is only available through the named-user subscriptions (Basics, Core, Complete, Max), which include Bluebeam Cloud — [Bluebeam subscription FAQ](https://support.bluebeam.com/revu/subscription/onboarding/bluebeam-subscription-faq.html); [Bluebeam pricing](https://www.bluebeam.com/pricing/)

**Drawboard Projects**
- "Custom exports" export drawings with or without annotations, issues and comment threads, on all plans. Overlay mode compares two revisions and lets you annotate the differences, plus revision switching. Offline markups work in the Windows and iOS apps. Pinned issues and on-drawing discussions are listed — [Drawboard Projects pricing](https://drawboard.com/projects/drawboard-projects-pricing)
- Projects integrates with Procore: admins can export drawings back to Procore Documents with markups visible — [Drawboard support](https://support.drawboard.com/hc/en-us/articles/360000517296)

**Autodesk Construction Cloud (ACC Build/Docs)**
- The ACC API sheet-export endpoint produces PDFs with standard markups and "feature markups" (Issues and Photos), choosing published, unpublished or both. Hyperlinks on feature markups don't export — [APS: Export Sheets tutorial](https://aps.autodesk.com/en/docs/acc/v1/tutorials/sheets/export-sheets); [APS: sheets exports POST](https://aps.autodesk.com/en/docs/acc/v1/reference/http/sheets-exports-POST)
- The UI export dialog lets you choose which markups, issues and photo locators go in. Batch export of many PDFs to a ZIP with markups, markup links and issues — [Symetri: ACC hidden gems](https://symetri.co.uk/insights/blog/autodesk-construction-cloud-hidden-gems); [Autodesk Build release notes May 2022](https://www.autodesk.com/blogs/construction/autodesk-build-releases-may-2022/)
- Users complain that exported markups are flattened "as an image ... rather as a standard markups that one can actually comment upon", and that export moved behind the paid Build module (user opinion) — [Autodesk forum idea](https://forums.autodesk.com/t5/bim-360-ideas/exporting-pdf-s-with-markups-in-the-construction-cloud/idi-p/10993304)

**Revizto**
- Issue reports export to a spreadsheet (for third-party apps) or a customizable PDF: choose fields, add a logo, include the markup update history, set the image size — [Revizto help: Managing reports](https://help.revizto.com/hc/en-us/articles/4404683836943-Managing-reports)
- A G2 reviewer wanted PDF issue exports that include all comments and attachments, and Revizto said it passed this on. This suggests a gap at the time of that review — [G2 Revizto](https://www.g2.com/products/revizto/pricing)

**Kreo** (2D takeoff with collaboration)
- Comments and markups on shared drawings, with permissions for view, edit and comment, and unlimited guest seats in the "Sharing & Collaboration" row — [SoftwareFinder Kreo](https://softwarefinder.com/construction/kreo-software) (aggregator); [Kreo pricing](https://www.kreo.net/pricing) (page content not retrieved)

**Onshape**
- Commenting on workspaces and versions in the CAD document — [Onshape help: Commenting](https://cad.onshape.com/help/Content/Collaboration/comments_on_workspaces.htm)
- The Comment API has CRUD on comments (about 10 operations), OAuth2 or basic auth — [API Evangelist: Onshape Comment API](https://apis.apievangelist.com/store/onshape-comment-api/) (third-party catalog). One forum post reports `GET /comments` returning reply counts without reply IDs — [Onshape forum](https://forum.onshape.com/discussion/comment/95077)

**Other PDF readers**
- Readdle PDF Expert exports an annotations list as HTML, Text or Markdown, but freehand pen contents and signatures are not exported — [Readdle support](https://support.readdle.com/pdfexpert/en_US/annotate-pdfs/export-annotation-summary)

### Inferences
- Bluebeam's PDF Markup Summary (a thumbnail per markup, appendable to the drawing set) is the closest established analogue to calque's report. It lacks calque's whole-sheet numbered overview plus a thread of replies per note in one view (not confirmed either way).
- The construction tools model feedback as "issues" with status and assignee, a heavier workflow than calque's notes plus agent replies.
- Exports here aim at audit and handover (PDF, CSV/XML), not machine round-tripping. Bluebeam's XML and CSV summaries are the most scriptable outputs found.

### Gaps
- Procore native markup export: no official doc found. Only the Drawboard-to-Procore integration was sourced.
- Fusion (Autodesk) comments/markup export: not researched, for lack of tool budget.
- Drawboard PDF (the single-user app) markup summary export: no source found.
- Bluebeam Studio / Bluebeam Cloud API for reading markups programmatically: not verified.

## 3. Open-source, self-hostable and local-first options; is there a file-based (JSON in repo) alternative?

### Takeaway
No found tool matches calque's combination: local, file-based JSON next to the drawing in git, a point and area pin UI, rounds, a printable report, and an agent CLI. The open-source pieces are libraries (Annotorious, W3C Web Annotation JSON), server apps backed by databases (Hypothesis h, Penpot, Priflow, FreeFrame, alkg-cloud/markup), or desktop PDF annotators that write into the PDF (Okular). The nearest conceptual neighbour, alkg-cloud/markup (self-hosted HTML mockup review "for humans and AI agents"), uses SQLite plus an HTTP API, takes HTML zips rather than images/PDF, and has 0 stars.

### Cited Findings
- **Annotorious**: a JavaScript image-annotation library under the BSD 3-Clause licence. It supports a subset of the W3C Web Annotation model and can load annotations from a JSON file (`anno.loadAnnotations('annotations.json')`). It builds on RecogitoJS internals — [Annotorious README (jsDelivr)](https://cdn.jsdelivr.net/npm/@annotorious/annotorious@3.8.0/README.md); [Annotorious: W3C Web Annotation model](https://annotorious.github.io/getting-started/web-annotation)
- **Hypothesis (h)**: the annotation server, BSD-2-Clause, self-hostable with Docker (PostgreSQL plus Elasticsearch). It serves the web annotations API. Export came historically from community tools built on the public API (HTML, CSV, text, Markdown) — [Zeabur h template](https://zeabur.com/templates/JPAKBM) (unofficial); [Hypothesis blog: viewing and exporting annotations](https://web.hypothes.is/blog/viewing-and-exporting-hypothesis-annotations/). It targets web pages and PDFs read in a browser, not drawings.
- **Penpot**: open-source design tool, MPL 2.0, self-hosted with Docker Compose. Threaded comments are pinned on designs — [pistack article (June 2026)](https://www.pistack.xyz/posts/2026-06-19-design-feedback-review-penpot-pastel-saber/); [Penpot GitHub](https://github.com/penpot/penpot). Webhooks are configured per team — [Penpot integration guide](https://help.penpot.app/technical-guide/integration/). The API has comment-thread methods (e.g. `get-comments`), but no official comment-export feature was found — [Penpot integrations & API](https://penpot.app/integrations-api); [withone.ai Penpot get-comments](https://www.withone.ai/knowledge/penpot/conn_mod_def%3A%3AGM6q_w0Y1gU%3A%3A4_Bud9PwTcaB8uNsgIS5qw) (third-party)
- **Priflow**: self-hosted open-source proofing (MIT per its own pages). Reviewers click a point on an image or multi-page PDF to leave a numbered comment. Versions v2 and v3 keep earlier ones on record; approve or request-changes; audit trail; guest links. PHP 8 plus MySQL, with no Docker or Node. The listing doesn't mention area comments, compare, PDF report export or an API — [Freedom251: Priflow](https://freedom251.com/apps/priflow/) (third-party listing; it shows the open-source status as "Not published", so the licence claim rests on priflow.org)
- **FreeFrame**: self-hosted review of video, image and audio with frame-accurate commenting — [ecosyste.ms: kitze/freeframe-selfhost](https://awesome.ecosyste.ms/api/v1/projects/github.com%2Fkitze%2Ffreeframe-selfhost)
- **alkg-cloud/markup**: self-hosted review of interactive HTML/CSS/JS mockups (zip upload). Reviewers pin comments on the live page. AI agents read them over a Bearer-token HTTP API and return fixes as unified diffs; Claude Code, Cursor and Aider are named. Storage is SQLite plus the filesystem under one `DATA_DIR`, not JSON in a repo. Elastic License 2.0 (not OSI open source). 0 stars, 545 commits — [GitHub alkg-cloud/markup](https://github.com/alkg-cloud/markup)
- **Saber**: described as an open-source document review and annotation platform for PDFs, images and design specs. It has stamps, shapes, rulers and side-by-side compare, exports annotation data as structured JSON, and deploys with Docker. No licence or repo was given — [pistack article](https://www.pistack.xyz/posts/2026-06-19-design-feedback-review-penpot-pastel-saber/) (single, unverified source)
- **Okular** (KDE desktop): older versions kept annotations in per-document XML under `~/.kde/share/apps/okular/docdata/`, keyed by file size plus name, so renaming a PDF lost them. Newer versions write annotations into the PDF itself — [KDE bug 188123](https://bugs.kde.org/show_bug.cgi?id=188123); [KDE bug 151614](https://bugs.kde.org/show_bug.cgi?id=151614)
- **Labelling tools are a different category**: LabelFlow is under the Business Source License (not fully open source), and ImageTagger (MIT) does ML image labelling, not client feedback — [ecosyste.ms LabelFlow](https://awesome.ecosyste.ms/projects/github.com%2Flabelflow%2Flabelflow); [AlternativeTo ImageTagger](https://alternativeto.net/software/imagetagger/about)
- **LocalFeedback**: a WordPress plugin for self-hosted visual feedback with screenshots on WordPress sites only — [WordPress.org LocalFeedback](https://wordpress.org/plugins/localfeedback/)
- **Pastel licence conflict**: the pistack article calls "Pastel" MIT-licensed and self-hostable with Docker — [pistack](https://www.pistack.xyz/posts/2026-06-19-design-feedback-review-penpot-pastel-saber/). This contradicts usepastel.com, which is a commercial SaaS with Free, paid and Enterprise tiers — [Pastel plans](https://usepastel.com/plans). The pistack site looks low-quality or auto-generated; treat its Pastel and Saber claims as unreliable.

### Inferences
- The open-source pieces calque could interoperate with: the W3C Web Annotation JSON model (Annotorious and Hypothesis both use it). Adopting or exporting to it would make calque notes readable by other tools. This is a design suggestion, not a sourced fact.
- Every self-hosted proofing app found stores comments in a database (MySQL, PostgreSQL, SQLite), not in plain files beside the artwork. Okular has moved away from sidecar XML toward embedding in the PDF. A "JSON next to the drawing in git" model appears to be unoccupied ground, at least among the tools surfaced.
- alkg-cloud/markup confirms that others are pursuing "human pins, then agent fixes", but for HTML mockups over HTTP rather than drawings over a CLI and files (overlaps with the AI-agent-tools researcher's scope).

### Gaps
- Recogito (Recogito Studio): status and licence not researched.
- Xournal++: the `.xopp` format (believed to be gzipped XML) and its PDF export were not confirmed. The search returned nothing.
- A direct GitHub search (`gh search repos`) returned no results (it appears unauthenticated or empty), so smaller GitHub projects may have been missed.
- Priflow's GitHub repo URL and FreeFrame's licence were not confirmed.

## 4. Which offer an API or webhook to read feedback programmatically, and which store comments in a developer-versionable format?

### Takeaway
APIs and webhooks are common but usually on upper tiers: Filestage Business+, PageProof Team Plus (add-on) or Enterprise, ReviewStudio Advanced+. Zeplin, Miro and Figma include APIs broadly, and Pastel offers a JSON webhook export. None stores comments as plain files a developer can commit. The closest are exports: Bluebeam XML/CSV summaries, Frame.io CSV/text, Pastel CSV/JSON webhook, and Annotorious W3C JSON (a library, so the developer chooses the storage).

### Cited Findings
- Filestage: API access and webhooks on Business and Enterprise — [Filestage pricing](https://filestage.io/pricing/)
- PageProof: webhooks and SDK as a paid add-on on Team Plus and included on Enterprise; not on Team — [PageProof pricing](https://pageproof.com/pricing)
- ReviewStudio: "API Access" on Advanced and Enterprise; webhooks not mentioned — [ReviewStudio pricing](https://www.reviewstudio.com/pricing/)
- Ziflow: API docs and Developers page linked from pricing; tier not specified — [Ziflow pricing](https://www.ziflow.com/pricing)
- Pastel: a webhook POSTs JSON comment exports (screenshot URL, comment URL, resolved flag), plus Zapier — [Pastel help: webhook](https://help.usepastel.com/en/articles/2434705-customizable-webhook-integration-powered-by-pastel)
- Zeplin: API and webhooks on the free tier — [Zeplin pricing](https://zeplin.io/pricing)
- Figma: comments REST API with point and region positions, and a `FILE_COMMENT` webhook whose payload lacks positions — [Figma comments endpoints](https://developers.figma.com/docs/rest-api/comments-endpoints); [Figma forum](https://forum.figma.com/ask-the-community-7/enhancement-request-include-client-meta-positioning-information-to-comment-webhook-28245)
- Miro: REST APIs included on all tiers — [Miro pricing](https://miro.com/pricing/?facet1=pdf)
- Penpot: API with comment methods and team-level webhooks, self-hostable — [Penpot integration guide](https://help.penpot.app/technical-guide/integration/)
- ACC: REST endpoints export PDFs with markups and issues — [APS sheets exports POST](https://aps.autodesk.com/en/docs/acc/v1/reference/http/sheets-exports-POST)
- Onshape: Comment API (CRUD) — [API Evangelist](https://apis.apievangelist.com/store/onshape-comment-api/)
- Bluebeam: markup summary exports to XML or CSV (not on Basics) — [Bluebeam help](https://support.bluebeam.com/online-help/revu20/Content/RevuHelp/Menus/Batch/Summary/Batch-Summary--MT.htm)
- Frame.io: comment export as CSV or plain text (legacy also had XML) — [Frame.io help](https://help.frame.io/en/articles/9105309-comment-printing-and-comment-exporting)
- Annotorious: annotations as W3C Web Annotation JSON, loadable from a file — [Annotorious docs](https://annotorious.github.io/getting-started/web-annotation)
- alkg-cloud/markup: an HTTP API made for AI agents, with SQLite storage — [GitHub](https://github.com/alkg-cloud/markup)

### Inferences
- For an AI agent to act on feedback in the SaaS tools, it would need API credentials, a paid tier, and network calls to a vendor cloud. Calque's CLI over local JSON avoids all three. That seems to be its clearest structural difference.
- "Version-controllable" in the incumbents means exporting a snapshot (CSV/XML/PDF) after the fact. None treats the comment store itself as a diffable source file.

### Gaps
- Frame.io V4 API comment endpoints and webhooks, Bluebeam Studio API, Drawboard API, and Markup.io/MarkUp Hero APIs: not verified.
- Acrobat comment export to FDF/XFDF (XML) is believed to exist (general knowledge) but was not sourced in this session.

## 5. Pricing per seat, as of 2026

### Takeaway
Proofing SaaS mostly uses flat team bundles of roughly $199–$499/month (Filestage, Ziflow, PageProof). Per-seat tools sit at $12–$40 per user per month (ReviewStudio, GoVisually, Frame.io, Miro, Figma, Drawboard). Bluebeam is $260–$590 per user per year. Free tiers exist (Filestage, Ziflow, ReviewStudio, Frame.io, Pastel, Zeplin, MarkUp Hero) but cap projects or files and usually exclude reports and APIs. Calque at $0 with no seat limits undercuts all of them. Aggregator prices conflict often, so the vendor-page figures below are preferred.

### Cited Findings
| Product | Price (2026) | Model | Source |
|---|---|---|---|
| Filestage | Free (1 active project, 5 files/mo, 10 members, 2 GB); Starter €199 or €249/mo; Business €329 or €399/mo (annual vs monthly not labelled; yearly = "2 months free"); Enterprise custom | Flat, 10 seats included, +5-seat bundles | [Filestage pricing](https://filestage.io/pricing/) |
| Ziflow | Free (2 users, 2 GB); Standard $199/mo annual (15 users); Pro $329/mo annual (20 users); Enterprise custom (25+) | Flat, +5-user packs | [Ziflow pricing](https://www.ziflow.com/pricing); TrustRadius instead lists $249/$399 — [TrustRadius](https://web-v2.prod.trustradius.com/products/ziflow/pricing) |
| PageProof | Team $249/mo or $2,499/yr; Team Plus $499/mo or $4,999/yr; Enterprise quote. Unlimited reviewers | Flat | [PageProof pricing](https://pageproof.com/pricing); a tracker reports Team Plus cut to $399/mo in 2026 W42 — [PricingSaaS diff](https://pricingsaas.com/companies/pageproof/diffs/2026W42) (conflict, unconfirmed) |
| ReviewStudio | Starter free (3 active reviews); Pro $15/user/mo ($12 yearly); Advanced $25/user/mo ($20 yearly, 5-user min); Enterprise custom (20-user min) | Per user | [ReviewStudio pricing](https://www.reviewstudio.com/pricing/) |
| GoVisually | Lite $20/user/mo ($16 annual), Pro $40/user/mo ($33 annual), both 3-user min; Solo about $9–12/mo | Per user | [GoVisually alternative page](https://govisually.com/alternative/pageproof); [Capterra UK](https://www.capterra.co.uk/software/175993/govisually) |
| GoProof | From $129/mo (yearly) | Not stated | [GoProof blog](https://www.goproof.net/blog/the-best-online-proofing-software-solutions) |
| Frame.io | Free (2 members, 2 GB); Pro $15/member/mo ($13 annual, up to 5); Team $25/member/mo ($22 annual, up to 15); Enterprise custom | Per member | [Toolradar](https://toolradar.com/tools/frame-io/pricing) (aggregator; vendor page not fetched) |
| Adobe Acrobat Pro | About $19.99/mo (annual, billed monthly); Standard $14.99; Studio $24.99 | Per user | [Xodo pricing explainer](https://www.xodo.com/blog/adobe-acrobat-pricing-explained); [Adobe compare versions](https://www.adobe.com/acrobat/pricing/compare-versions.html) |
| Pastel | Free Forever (1 user, 1 active canvas, unlimited guests); paid tiers reported at $35/$119/$450 per month (May 2026 snapshot); annual 17% cheaper | Tiered | [Pastel plans](https://usepastel.com/plans); [xpay snapshot](https://www.xpay.sh/saas-pricing/usepastel/) (other aggregators say $21–29, conflicting) |
| Markup.io | No free plan since 2025; Pro $79/mo (50 MarkUps, $4 each beyond); Business $499/mo; Enterprise custom | Flat | [SimpleCommenter](https://www.simplecommenter.com/alternatives/markup-io-alternatives); [Morphic](https://morphic.com/id/resources/alternatives/markup-io-alternatives) (both competitor-authored) |
| MarkUp Hero | Free (10 markups/mo); Superhero about $4–5/mo | Per user | [TrustRadius](https://www.trustradius.com/compare-products/markup-hero); [GetApp](https://www.getapp.com/collaboration-software/a/markup-hero/) |
| Zeplin | Free tier with API; paid from about $12–13.75/mo | Per seat | [Toolradar](https://toolradar.com/tools/zeplin/pricing); [Zeplin pricing](https://zeplin.io/pricing) |
| Figma | Professional: Full $16, Dev $12, Collab $3 per month (annual; $20/$15/$5 monthly). Organization: $55/$25/$5. Enterprise: $90/$35/$5 | Per seat type | [Banani](https://www.banani.co/blog/figma-pricing-and-credits); [Toolradar](https://toolradar.com/tools/figma/pricing) (aggregators) |
| Miro | Starter about $8/member/mo annual ($10 monthly); Business about $20 ($25 monthly); Enterprise custom, 30-member min | Per member | [Miro pricing](https://miro.com/pricing/?facet1=pdf); [CPO Club](https://cpoclub.com/tools/miro-pricing/) |
| Bluebeam Revu 21 | Basics $260, Core $330, Complete $440 per user per year; Max $590 (one source); free for eligible academics | Named user, annual | [ThePricer](https://www.thepricer.org/how-much-does-bluebeam-revu-cost/); [Drawboard blog](https://www.drawboard.com/blog/bluebeam-pricing); [CostBench](https://www.costbench.com/software/construction-management/bluebeam-revu/) |
| Drawboard Projects | Team $29/user/mo or $270/yr (up to 25 users); Growth $39/user/mo or $370/yr (up to 150); Enterprise custom (20+) | Per user | [Drawboard Projects pricing](https://drawboard.com/projects/drawboard-projects-pricing) |
| Revizto | Not published (contact sales); one estimate is $420–1,000/mo (unverified) | User, project or enterprise | [G2](https://www.g2.com/products/revizto/pricing); [Subscribed.fyi](https://subscribed.fyi/revizto/reviews/) |
| Kreo | Lite from $35/user/mo annual, Plus $70, Pro $175 (one source); £45/mo individual or £95/mo Pro (another) | Per user | [SoftwareFinder](https://softwarefinder.com/construction/kreo-software); [Tekpon](https://tekpon.com/software/kreo-software/reviews) (conflicting) |
| Penpot, Annotorious, Hypothesis h, Priflow | Free / open source (MPL 2.0, BSD-3, BSD-2, MIT respectively; self-host costs only) | — | See section 3 sources |

### Inferences
- For a solo maker or small studio, the realistic paid alternatives to calque cost about $150–$300 per user per year (ReviewStudio Pro, Frame.io Pro, Acrobat Pro, Bluebeam Basics). Team proofing suites with reports start around $2,400/year (PageProof Team, Ziflow Standard), or about €4,000/year for Filestage Business if the PDF report is needed.
- The features calque gives for free (a PDF/printable report, an API/agent access) are exactly the features incumbents gate to upper tiers.

### Gaps
- The Frame.io, Figma, Zeplin and MarkUp Hero vendor pricing pages were not fetched directly, so figures rest on aggregators.
- Filestage's page shows two price sets without labelling which is annual. The pairing (€199 annual, €249 monthly) is inferred from third-party comparisons, not confirmed.
- The Onshape, Procore and ACC per-seat prices were not researched (out of the tool budget, and these are platforms rather than markup tools).
