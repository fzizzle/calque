# Fashion PLM, tech-pack and 3D tools that overlap with calque (pinned feedback on garment drawings)

Research date: 15 November 2026. Most product claims below come from vendor pages, help centres or vendor blogs; independent verification is scarce and is flagged where relevant. Older material is dated inline.

Reference: the calque pieces being compared are (a) a pin on a point or a dragged area of a drawing (SVG/PNG/JPEG/WebP/PDF), (b) pasted reference images, (c) numbered send rounds that snapshot the drawing, (d) the note records garment view, the SVG part under the pin and the position in garment mm so it survives a redraw, (e) a printable report with the sheet, numbered marks, a close-up per note, words, images and replies, (f) an AI coding agent that reads notes over a CLI, fixes the code-generated drawing, commits and replies, (g) free, local, open source.

## 1. Which apparel PLM / tech-pack tools support pinned or visual comments on flats, sketches or sample photos, with round tracking and comment reports?

### Takeaway
Visual markup on sketches and fit photos is now a standard feature in apparel PLM: Backbone, Techpacker, Z.Studio (formerly Zedonk), WFX, Delogue, Infor, Gerber YuniquePLM and Onbrand all have some form of it. But it is nearly always "draw callouts on an image, then save the image into the tech pack", tied to a style record and a sample stage. None of the sources describe a pin that keeps its position in garment coordinates when the drawing is redrawn. None describe a dedicated feedback report with one close-up per comment either. The output is the tech pack PDF.

### Cited Findings

**Backbone PLM (owned by Bamboo Rose since 2023)**
- Image Annotator markers come in four types: Comment, Component, Construction Detail and Point of Measure (POM). Other tools are text, arrow/line, a dimension line (you type the measurement in), pen, rectangle and circle. — [Backbone help: Image Annotator overview](https://intercom.help/backbone-help-center/en/articles/5803193-image-annotator-overview)
- POM markers link live to the POM Library and the product's Size Spec. Component markers link to the Component Library and can "Add to BOM". Construction Detail markers link to the Construction Detail Library. Comment markers are free text with no data link. — [Backbone help: Image Annotator overview](https://intercom.help/backbone-help-center/en/articles/5803193-image-annotator-overview)
- Annotations can be copied from one image and pasted onto another, in the same product or a different one. This is a manual carry-over, not automatic re-anchoring. — [Backbone help: Image Annotator overview](https://intercom.help/backbone-help-center/en/articles/5803193-image-annotator-overview)
- Rounds are modelled as development stages. Each sample gets a stage in Measure Mode, and each round of comments is a record in the "Feedback and Revisions" tab, linked to the stage and the measured sample. Spec comments and images attach to that record. Replaced design files keep a "Source Files Version History". The tech pack is generated from feedback and revisions, and you choose what to include (updated images, graded spec, sample measurements, feedback, BOM). — [Backbone 101: managing product revisions](https://intercom.help/backbone-help-center/en/articles/6619340-backbone-101-how-to-manage-your-product-revisions)
- Bamboo Rose bought Backbone in March 2023, to bring "designer-centric product development" into its PLM and sourcing platform. Completion was recorded 2023-05-23 with terms undisclosed. — [PrivSource](https://www.privsource.com/acquisitions/deal/bamboo-rose-acquires-backbone-plm-7YS78J); [MergerLinks](https://app.mergerlinks.com/transactions/2023-05-23-backbone-plm); [Backbone help: now part of Bamboo Rose](https://intercom.help/backbone-help-center/en/articles/7174311-backbone-is-now-a-part-of-bamboo-rose)
- G2 rates Backbone 4.1/5 from 31 reviews, 93.5% of them from apparel and fashion. G2 also notes the profile "hasn't been active for over a year". — [G2 Backbone vs Centric](https://www.g2.com/compare/backbone-plm-vs-centric-software-centric-plm); [G2 Backbone features](https://www.g2.com/products/backbone-plm/features)

**Techpacker (tech-pack builder / light PLM for small brands)**
- The annotation tool lets you click on a detail of the sketch and type into a side field. It has arrow and curved callouts, text notes, numbered or lettered labels, and drag to reorder. PDF and .ai sketch files can be uploaded. — [Techpacker help: annotate a card sketch](https://helpcenter.techpacker.com/hc/en-us/articles/360001316014); [Techpacker blog: arrow callouts](https://techpacker.com/blog/design/arrow-callouts-annotations-on-technical-sketches/)
- The "sketch tag comments" feature (blog post of 1 Nov 2015, old) was billed as "A Free Tool to Tag Comments on Fashion Flats & Sketches". You click parts of the sketch to tag them, save the card, then export a PDF tech pack. The post mentions no threads or resolve state. — [Techpacker blog](https://techpacker.com/blog/fashion-sketch-tag-comments/)
- An April 2022 update added custom text on sketches, a new PDF layout and an updated Adobe Illustrator extension. — [Techpacker product updates](https://techpacker.com/blog/product-updates/april-2022/amp/)
- Pricing on the official page (as summarised from a May 2026 snapshot): Techpack Builder $35/user/month billed annually, PLM Professional $95, PLM Premium $125. There is a 7-day trial and a 60-day money-back guarantee. Older aggregator figures ($49/$69/$89) are out of date. — [Techpacker pricing](https://techpacker.com/pricing); [SaaSworthy (older)](https://www.saasworthy.com/product/techpacker/pricing)

**Z.Studio (formerly Zedonk)**
- The Projects "Fit Notes" tab holds fit-session photos with annotated fit comments. You add an annotation card, choose a detail type and type the comment. "Markup Studio" draws lines, shapes and text on the image. Photos can be uploaded from a phone by scanning a QR code during the fit meeting, up to 2000×2000 px. Fit notes from other stages show as read-only references, which is a weak form of round history. Each image card becomes one tech-pack page. — [Zedonkopedia: Fit Notes tab](https://zedonkopedia-zstudio.screenstepslive.com/a/1938921-projects-stage-specific-tab-fit-notes)

**WFX PLM (World Fashion Exchange)**
- Vendor page: "PP, TOP, fit, and size-set sample tracking with photo-annotated fit comments" and "Comments thread right on the spec", with vendor remarks attached to individual tech-pack line items. Cloud only. Rollout takes 8–12 weeks. No public pricing. — [WFX Fashion PLM](https://worldfashionexchange.com/fashion-plm-software); [WFX llms.txt](https://www.worldfashionexchange.com/llms.txt)
- Users confirm attaching photos to fit comments and "visual fit comments" in the platform. — [Capterra WFX reviews](https://www.capterra.com/p/42449/WFX-PLM/reviews/); [SelectHub WFX](https://www.selecthub.com/p/plm-software/wfx/)
- AI: the "AI Tech Pack Reader" takes "a PDF spec or a tech pack from three seasons ago" and returns structured POM, BOM and construction data for review. — [WFX Fashion PLM](https://worldfashionexchange.com/fashion-plm-software)

**Delogue (Danish cloud PLM for mid-size brands)**
- Sample commenting is a status workflow. The sample must be "Received" before you comment, and the supplier sees comments only once the status changes to "Commented"; until then they are private drafts. Photos can be attached to measurement comments. Size, quality and colour are marked Approved or Not Approved, with an optional written or visual comment. — [Delogue knowledge base: sample requests](https://knowledge.delogue.com/how-to-comment-a-sample); [Delogue core features](https://www.delogue.com/platform/core-features)
- Pricing figures conflict. Capterra lists €169/€229/€279 per user per month (Essential/Professional/Premium) plus a custom Enterprise tier. SoftwareAdvice AU lists €109–€189/month. FitGap says "from €290 per month". — [Capterra UK](https://www.capterra.co.uk/software/172875/delogue); [SoftwareAdvice AU](https://www.softwareadvice.com.au/reviews/176329/delogue-pm); [FitGap](https://us.fitgap.com/products/033739/delogue-plm)

**Infor PLM for Fashion**
- Image annotation is available in the Comments sections of Style, Materials and Trim, with text, graphics, icons and shapes. "Save as Copy" stores the annotated image as a new PNG next to the original. The markup is flattened into a picture, not kept as structured data. — [Infor docs 16.0.13](https://docs.infor.com/ifplm/16.0.13/en-us/ifplmceug/mao1582772136942.html)

**Gerber YuniquePLM / Lectra (Kubix Link)**
- YuniquePLM V6.1 (2015, old) added viewing, spinning, zooming and panning 3D CAD files inside a style or sample, and annotating them "with callout comments using a markup tool". — [Textile World, June 2015](https://www.textileworld.com/textile-world/knitting-apparel/2015/06/gerber-technology-introduces-yuniqueplm-v6-1-user-view-export-3d-file-upgrades-and-ui-enhancements/)
- Lectra's integration page says the YuSnap app captures fit-session images, with "comments on project status, revisions and fit notes". — [Lectra: integration with AccuMark and YuniquePLM](https://www.lectra.com/en/library/effortless-integration-with-gerber-accumark-and-gerber-yuniqueplm)
- A reseller listing claims Yunique Sample Manager can "capture fitting measurement data and auto create fit comments" and annotate virtual samples in a Gerber 3D viewer. This is a third-party claim. — [AIDOOS (third-party)](https://www.aidoos.com/kb/products-lectrafashionplm-streamlining-fashion-development-processes-with-gerber-yuniqueplm)
- Kubix Link's 2024 release added Kubix Forms, which let third parties fill in product data. No source found for image markup in Kubix Link. — [Textile World, April 2024](https://www.textileworld.com/textile-world/knitting-apparel/2024/04/lectra-unveils-the-new-version-of-its-collection-management-software-kubix-link-plm-to-the-fashion-industry/)

**PTC FlexPLM**
- Fit sample "image pages" are added from the Image tab of the Update Sample Request page, with a page type, a layout and a source file. The docs found do not describe drawing markup on these pages. — [PTC FlexPLM help](https://support.ptc.com/help/windchill/Windchill-FHC/en/FlexPLM_Help_Center/SamplesImagePageSubtypes.html)

**Onbrand PLM (growing brands)**
- G2: 4.9/5 from 6 reviews. One reviewer says attaching "fit notes, factory callouts, and sample measurements to the style" cut communication clutter; another praises the AI integration. Pricing is not public. A third-party listing says from $89/user/month. — [G2 Onbrand reviews](https://g2.com/products/onbrand-onbrand-plm/reviews); [FitGap Onbrand](https://us.fitgap.com/products/047419/onbrand-plm)
- "Onbrand AI Design" is pitched as early visual alignment feeding live tech packs (vendor marketing). — [Onbrand blog: PLM AI](https://www.onbrandplm.com/blog/plm-ai)

**Uphance**
- A May 2026 blog post argues that fit sessions belong in PLM ("The fit comment is a record. The measurement is a field. The photo is an attachment on the record.") and that comments should be tied to style, proto round and POM. The post does not confirm Uphance's own markup features. — [Uphance blog](https://uphance.com/blog/what-is-a-fit-session-and-why-it-belongs-in-plm/)

**Wave PLM**
- A May 2026 post describes AI that pre-populates measurements, BOM and care labels from similar past styles and visibly flags AI-supplied fields. Tech-pack versions are linked to sample approvals, supplier records and POs. — [Wave PLM blog](https://blog.waveplm.com/how-fashion-brands-use-ai-tech-pack-tools-in-2026/)

**Streamoid**
- Says it lets teams track sample versions and comments and store "annotated fit feedback". — [Streamoid guide](https://streamoid.com/resources/guides/run-samples-and-fit-reviews)

**Bamboo Rose TotalPLM**
- No source found for image markup in samples. Gartner shows 29 reviews averaging 4.4; G2 shows 3.9/5 from 10. — [Gartner](https://www.gartner.com/reviews/vendor/bamboo-rose); [G2](https://www.g2.com/products/bamboo-rose/reviews)
- CLO-SET has a Bamboo Rose plug-in. — [CLO-SET support](https://support.clo-set.com/hc/en-us/articles/45303277202841-New-in-CLO-SET-Bamboo-Rose-Plug-in)

### Inferences
- The common pattern is: markup lives on an image in a style record, rounds are "stages" or "sample requests", and the only output is the tech pack PDF (sometimes with the feedback included). calque's per-note close-up report (sheet with numbered marks, a close-up per note, words, images, replies) has no direct equivalent in the sources found.
- Backbone's POM, Component and Construction markers are the closest analogue to calque recording "the SVG part under the pin". In Backbone, though, the link is to a library item the user picks by hand. In calque it is derived from the drawing's own structure.
- Infor's "save as copy" PNG and Zedonk's image cards flatten the markup into a picture. The pin cannot follow the drawing when it changes.
- Delogue's draft/"Commented" status is a close cousin of calque's "Send" step: comments stay private until a deliberate hand-over.

### Gaps
- Centric PLM: no source found describing pinned or visual markup on sketches or fit photos (only its AI announcements; see §4).
- Fashion Cloud and "Hubble": no evidence of comment or markup features. Fashion Cloud appears to be a wholesale/B2B content platform, not a development tool (not verified in this round).
- No source shows Techpacker comment threads or resolve states (only callouts), and no vendor shows a resolve state per pin together with an exportable comment report.
- Whether Backbone's annotations are included in the generated tech pack PDF is not stated in the article fetched.

## 2. What do 3D tools (CLO 3D / CLO-SET, Browzwear VStitcher / Lotta / Stylezone, Style3D) offer for annotated review and comment threads?

### Takeaway
The 3D platforms are the closest competitors to calque's pin-and-thread model. CLO-SET and Browzwear Stylezone both pin comments to points on a 3D garment, save camera viewpoints, keep threaded replies, and track rounds as versions of one record. CLO-SET also exports 3D annotations to PDF for factories. Both work best with their own file formats, they are paid cloud SaaS, and neither documents re-anchoring pins across geometry changes in the material found.

### Cited Findings

**CLO-SET (CLO Virtual Fashion)**
- Feedback comes as "pinned annotations [that] mark an exact point on the garment" and "threaded comments [that] carry the reasoning and attachments". "3D annotations export to PDF when a factory wants the markup alongside the spec." (article dated 11 Aug 2026) — [CLO-SET: Digital Sample Review and Approval](https://style.clo-set.com/es/resources/article/83bcf55202f24384b7e226f9894d1b9b)
- Rounds: "Each round should be uploaded as a new version of the same record," so old share links still resolve and earlier rounds stay readable. CLO and Marvelous Designer users push ZPRJ/ZPAC files by Direct Upload. — [same article](https://style.clo-set.com/es/resources/article/83bcf55202f24384b7e226f9894d1b9b)
- Statuses: a Workflow Status per style and a Status per colourway, with names set in Company Settings (e.g. Approved, Approved with conditions, Revise). A browser 3D Viewer lets vendors "review without a license". Permissions are set at Space, Room or Style level. — [same article](https://style.clo-set.com/es/resources/article/83bcf55202f24384b7e226f9894d1b9b)
- Help-centre summary (the page itself returned 403; content from search snippet): annotations and comments work in the 3D, 2D pattern and render viewers. Replies and nested replies show in the Annotation List. There is an activity log and @-mentions for invited teammates. — [CLO-SET support: Review Design](https://support.clo-set.com/hc/en-us/articles/45303154798745-Review-Design)
- 2026 Q1 update (published 26 Jun 2026): "Reviewers can now save viewpoints before creating annotations", and "the improved marker workflow keeps multiple revision requests organized" across review cycles. — [CLO-SET 2026 Q1 updates](https://style.clo-set.com/en/resources/article/2a203b98da054e78a58c2719f03940d6)
- Later 2026 releases named on the same page: AI Visualizer (1 Sep 2026) and CLOFAB (21 Jul 2026). Neither is described as a review or comment feature. — [CLO-SET 2026 Q1 updates page](https://style.clo-set.com/en/resources/article/2a203b98da054e78a58c2719f03940d6)
- Pricing: Free tier at $0 for up to 3 users. Add-ons: rendering $10/GB, embed viewer $5 per 500 views, API $5 per 300 calls (Premium only). Standard and Premium prices are not shown publicly. Plans apply per Group, there are no refunds, and the "Advanced" plan was discontinued in Nov 2024. — [CLO-SET pricing](https://style.clo-set.com/service/pricing); [CLO-SET billing guideline](https://support.clo-set.com/hc/en-us/articles/45303191886361-Billing-Guideline); [CLO-SET additional terms](https://legal.clo-set.com/additional-terms/clo-set-additional-terms)
- CLO-SET's own comparison article concedes it is at its best when garments come from CLO or Marvelous Designer (vendor marketing). — [CLO-SET: Top 5 3D collaboration tools 2026](https://style.clo-set.com/pt/resources/article/222821d8dcbb41789514725484482880)

**Browzwear (VStitcher, Lotta, Stylezone)**
- Stylezone comments are "conversations about and … feedback on styles", and can be pinned to a spot on the style. Visual annotations on comments include arrows, typed text and images. Older material describes navigating the 3D garment and pinning comments with a saved camera angle. — [Browzwear help: Collaboration](https://help.browzwear.com/en/collections/17211859-collaboration); [Browzwear help: 3D annotations](https://help.browzwear.com/en/collections/17211863-3d-annotations)
- The Stylezone Annotation tool (blog of 29 Apr 2023, old) adds lines, circles, triangles, colour and line width, and a pencil, to "add comments, notes, and instructions directly onto 3D styles" and "track changes made to 3D styles". — [Browzwear blog](https://browzwear.com/blog/stylezone-annotations-communicate-your-design-intent-with-ease)
- VStitcher/Lotta annotations feed the tech pack. The Lotta 2022.2.5 release notes fix annotation numbering mismatches between the tech pack and VStitcher and keep markers inside the annotation frame (2022, old). — [Lotta 2022.2.5 release notes](https://help.browzwear.com/en/articles/13065137-release-notes-lotta-2022-2-5)
- Pricing (announced 9 Feb 2026, self-serve by credit card): Freelancer $75/month or $750/year (VStitcher, 1 Stylezone site/user, local rendering). Freelancer Plus $150/month or $1,500/year. Teams (up to 3 users) $3,950/user/year, with Tech Pack, cloud rendering, limited render credits and "limited AI capabilities". Enterprise is by quote. — [Browzwear pricing blog](https://browzwear.com/blog/browzwear-pricing-plan)
- Stylezone is built around Browzwear assets (CLO-SET's comparison, vendor-competitor source). — [CLO-SET comparison](https://style.clo-set.com/es/resources/article/top-5-3d-product-collaboration-tools-for-fashion-brands-2026-222821d8dcbb41789514725484482880)

**Style3D (Studio, Cloud, Fabric)**
- Style3D Cloud: "Manage, review and share 3D fashion assets across global teams." Its web editor shares links with view, comment or edit permission, with real-time multi-user editing, version control and "annotation tools". — [Style3D blog p=16632, 16 Jun 2026](https://www.style3d.com/blog/?p=16632); [Style3D blog p=13380](https://www.style3d.com/blog/?p=13380)
- Style3D's own post names "preserving those comments directly on 3D meshes — instead of losing them with every re-upload" as a practical concern, but does not say its product solves it. — [Style3D blog: virtual grading annotations](https://www.style3d.com/blog/?p=16632)
- Style3D admits that teams on unstable bandwidth struggle with real-time sync. — [Style3D blog, Jul 2026](https://www.style3d.com/blog/?p=17442)

### Inferences
- CLO-SET's model (pin + thread + version per round + PDF export + external browser reviewers) is the closest commercial match to calque's pin + rounds + report. The key differences: CLO-SET is cloud-hosted and tied to the CLO/MD formats; its round is an uploaded version, not a frozen "Send" bundle of notes; and it has no agent loop.
- The problem calque solves with garment-mm coordinates (pins surviving a redraw) is one Style3D names openly. That suggests it is a real, unsolved pain point in 3D review.
- The "saved viewpoint" in CLO-SET and Browzwear plays the same role as calque's "garment view" field (front/back) in 3D.

### Gaps
- Whether CLO-SET or Stylezone pins stay at the right spot when a new version with changed geometry is uploaded: not documented in the sources found.
- Exact CLO-SET Standard/Premium prices and CLO 3D desktop pricing: not visible in the search results (clo3d.com/pricing exists but was not fetched).
- Style3D pricing and any concrete documentation of its annotation UI: not found; the sources are marketing blogs only.
- Whether CLO-SET's PDF export includes a close-up per annotation: not stated.

## 3. Are there sample/fit review apps with photo markup?

### Takeaway
No standalone, widely used "fit session app" turned up. Fit-photo markup lives inside PLMs (Z.Studio Fit Notes with QR phone upload, Gerber YuSnap, WFX, Delogue, Backbone stages) and in templates. "FitRight" could not be confirmed as a product.

### Cited Findings
- Z.Studio Fit Notes: phone QR upload during the fit meeting, Markup Studio (lines, shapes, text), typed annotation cards, read-only notes from earlier stages. — [Zedonkopedia](https://zedonkopedia-zstudio.screenstepslive.com/a/1938921-projects-stage-specific-tab-fit-notes)
- Gerber/Lectra YuSnap app captures fit-session images, with comments and fit notes. — [Lectra](https://www.lectra.com/en/library/effortless-integration-with-gerber-accumark-and-gerber-yuniqueplm)
- Docsie sells a "Fit Session Report" document template (DOCX/PDF) that groups comments by body area. This is a document-template approach, not markup software. — [Docsie template](https://www.docsie.io/assets/templates/fashion-apparel/fit-session-report/template.pdf)
- Practitioner guidance: comments should go out the same day; one person should own the final written comments; photos with notes and illustrations help overseas factories. — [Wave PLM: How to run a fit session](https://blog.waveplm.com/?p=6640); [Coroflot portfolio](https://www.coroflot.com/alexandria_lopez/Iron-Fist-Fit-Comments)
- A fit guide says "fit comments are only useful once they become pattern edits", and every decision should be recorded so a pattern maker can act on it without being in the room. — [Minerva Patterns](https://minervapatterns.com/blog/fit-sessions-and-sample-reviews-getting-fit-right)

### Inferences
- In practice, fit-session feedback is often still Word/PDF templates plus photos. A free local tool producing a numbered, printable feedback report fills the gap between "a doc template" and "a full PLM".

### Gaps
- "FitRight" and any dedicated fit-review mobile app: no evidence found. Generic proofing tools (Filestage, Frame.io, Markup.io etc.) were outside this scope and not researched here.

## 4. Does any fashion product link a comment to a garment part or measurement position, or use AI to act on comments? 2025–2026 AI features

### Takeaway
Linking markup to garment data exists in a manual, library-driven form (Backbone POM, Component and Construction markers; WFX comments threaded on spec lines). Linking it to garment geometry exists only in 3D (pins on a mesh with saved viewpoints in CLO-SET and Stylezone). No source shows any fashion product where AI reads review comments and then changes the drawing, pattern or tech pack. 2025–2026 fashion AI focuses on producing tech packs or BOMs from sketches or old PDFs, on pre-filling fields, and on fit analytics, not on closing a comment→fix→reply loop.

### Cited Findings
- Backbone POM markers link dynamically to the POM Library and Size Spec; Component markers link to the BOM. — [Backbone help](https://intercom.help/backbone-help-center/en/articles/5803193-image-annotator-overview)
- WFX: vendor comments thread on individual spec line items. Its "AI Tech Pack Reader" turns old PDF specs into structured POM, BOM and construction data for human review. — [WFX](https://worldfashionexchange.com/fashion-plm-software)
- Centric AI, announced 10 Sep 2026 and shown at NRF Europe on 15–17 Sep 2026 in Paris, has four parts. The AI Companion handles natural-language search and actions. Centric AI MCP connects outside AI systems to Centric data "keeping product data, permissions and business context under control". AI Agents include a BOM & Tech Pack Agent that turns "a rough sketch or supplier document into a multi-line bill of materials". Centric AI Studio does generative ideation and visuals. Comments, fit and samples are not mentioned. No GA date or pricing. — [Dassault/Centric press release](https://www.3ds.com/newsroom/press-releases/centric-software-unveils-centric-ai-power-smarter-product-decisions-nrf-2026)
- Centric claims customers reclaim "90–98%" of time spent on manual work (vendor figure). It stresses a "human-in-the-loop" model. — [The Interline](https://www.theinterline.com/?p=33516) (via search summary)
- Wave PLM AI (May 2026): pre-populates measurements, BOM and care labels from the closest historical styles; flags AI-suggested fields; records technical designers' overrides to improve later suggestions. — [Wave PLM](https://blog.waveplm.com/how-fashion-brands-use-ai-tech-pack-tools-in-2026/)
- Gerber Yunique Sample Manager is claimed to "capture fitting measurement data and auto create fit comments" (third-party listing, undated). — [AIDOOS](https://www.aidoos.com/kb/products-lectrafashionplm-streamlining-fashion-development-processes-with-gerber-yuniqueplm)
- Fit Collective (founded 2023, London) merges PLM, ERP, returns, reviews and CRM data to suggest SKU-level fit and design changes to pattern cutters before production. One summary reports ~10% lower returns for some brands (company-reported). — [Built In London](https://builtinlondon.uk/company/fit-collective); [JoinEF](https://joinef.com/companies/fit-collective); [Chatgate summary](https://chatgate.ai/post/fit-collective)
- Browzwear Teams includes "limited AI capabilities" (unspecified). — [Browzwear pricing](https://browzwear.com/blog/browzwear-pricing-plan)
- Bamboo Rose acquired Verteego (AI decision intelligence) on 7 Jan 2025. This concerns supply-chain and retail decisions, not comments. — [ABI Research](https://www.abiresearch.com/market-research/insight/7785578-acquisitions-of-ai-vendors-bolstering-supp)

### Inferences
- Centric AI MCP is the nearest thing to calque's "agent reads the notes" interface: an external AI can reach PLM data through MCP. But it is enterprise-gated, and nothing says it exposes comments or acts on markup.
- calque's loop (structured note with SVG part class and garment-mm position → coding agent edits the generator → commit → reply on the note) has no equivalent in the sources. The closest are Backbone's typed markers (structured link, human action) and Fit Collective (AI suggests pattern changes, but from returns and reviews data, not from pinned notes).

### Gaps
- No source found for Techpacker, Delogue, Style3D or CLO AI features that act on review comments. CLO's AI Visualizer (Sep 2026) is not described as related to comments.
- Whether Centric's MCP server exposes sample comments or annotations: not documented publicly.

## 5. Pricing, deployment (cloud vs local) and openness

### Takeaway
Every product found is proprietary, closed-source SaaS (or desktop plus cloud for the 3D tools), priced per user per month or per year. Entry prices run from a free 3-user CLO-SET tier and $35/user/month (Techpacker) up to €169–279/user/month (Delogue), with enterprise quotes for Centric, WFX, Bamboo Rose, PTC and Lectra. No open-source or local-only competitor turned up in this domain.

### Cited Findings
- Techpacker: $35 / $95 / $125 per user per month billed annually (May 2026 snapshot); cloud. — [Techpacker pricing](https://techpacker.com/pricing)
- Delogue: €169–€279/user/month on Capterra, other listings differ; cloud. — [Capterra UK](https://www.capterra.co.uk/software/172875/delogue)
- Onbrand: not public; third-party listing says from $89/user/month; no free trial. — [FitGap](https://us.fitgap.com/products/047419/onbrand-plm); [G2 pricing](https://www.g2.com/products/onbrand-onbrand-plm/pricing)
- WFX: demo/quote only; "one cloud platform"; 8–12-week rollout. — [WFX](https://worldfashionexchange.com/fashion-plm-software)
- CLO-SET: free for up to 3 users; Standard/Premium by plan; usage add-ons ($10/GB render, $5/500 embed views, $5/300 API calls); cloud. — [CLO-SET pricing](https://style.clo-set.com/service/pricing)
- Browzwear: $75–$150/month for freelancers; $3,950/user/year for Teams; desktop VStitcher plus cloud Stylezone. — [Browzwear pricing](https://browzwear.com/blog/browzwear-pricing-plan)
- Centric AI: no pricing or GA date published. — [Centric press release](https://www.3ds.com/newsroom/press-releases/centric-software-unveils-centric-ai-power-smarter-product-decisions-nrf-2026)
- File-format lock-in: CLO-SET is best with CLO/MD ZPRJ/ZPAC; Stylezone is built around Browzwear assets. — [CLO-SET article](https://style.clo-set.com/es/resources/article/83bcf55202f24384b7e226f9894d1b9b); [CLO-SET comparison](https://style.clo-set.com/es/resources/article/top-5-3d-product-collaboration-tools-for-fashion-brands-2026-222821d8dcbb41789514725484482880)
- Techpacker accepts PDF and .ai sketch uploads and has an Adobe Illustrator extension. — [Techpacker help](https://helpcenter.techpacker.com/hc/en-us/articles/360001316014); [Techpacker April 2022 update](https://techpacker.com/blog/product-updates/april-2022/amp/)

### Inferences
- calque's differentiators against this field are: free, open source, runs locally, format-agnostic (SVG/raster/PDF), pins in garment coordinates, a feedback-specific printable report, and an agent-to-code fix loop. Its gaps against the field are: no BOM/POM/spec data model, no supplier portal or permissions, no 3D, and no sample/PO tracking.
- For a solo designer or a code-generated-pattern workflow (toile), the realistic alternatives are CLO-SET Free (3D-only, cloud) or Techpacker Builder ($35/user/month, annotations without threads or rounds).

### Gaps
- Centric, Bamboo Rose, PTC FlexPLM, Lectra Kubix Link, Infor: no public pricing found (enterprise quote only, as expected).
- Style3D pricing and deployment detail: not found.
- Export formats for annotations (other than PDF tech packs, PNG copies in Infor, and CLO-SET's PDF export): not documented in the sources found. No vendor documents an open or JSON export of comments.
