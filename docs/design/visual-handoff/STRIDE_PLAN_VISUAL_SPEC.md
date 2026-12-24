# Stride Plan — Visual Design Standard

**Revision:** 1.1 · December 16, 2026

**Scope:** Visual design, interaction and motion, reusable components, responsive composition and visual acceptance.

**Status:** Consolidation of the owner's agreed visual direction and December 16, 2026 approval of the interaction and motion requirement. Candidate implementation defaults and outstanding verification are identified below. This is not a claim of application implementation or installed-Windows acceptance, nor authorization to implement or merge a change.

## 0. Read first: authority, scope and usage

The objective is a professional, compact, local-first Windows running application: the restraint and hierarchy of Linear; the control quality of Raycast; the quantitative clarity of Vercel; the running-specific analytical depth of COROS; and the precise analytical interactions of TradingView. Figma and Things inform inspectors and typography. Apple informs optical geometry, not the operating-system appearance. These are references, not templates, dependencies, or permission to copy proprietary assets.

**Authority order:** later explicit owner decisions > approved product/screen specifications > this consolidation of agreed visual direction (for visual details only) > earlier prototypes > current implementation. Read `references/PRODUCT_DESIGN_HANDOFF_2026-12-10.txt` and the current task-specific approved repository specs for product behavior. If a later approved product requirement differs, retain the later requirement and record the discrepancy. This document does not replace product or backend specifications. Never use fictional mockup data to define a metric, workflow or source of truth.

### What is agreed vs what is still proposed

- **Agreed visual direction:** neutral white and neutral graphite themes, restrained green accent, Inter working typography, vibrant charts, balanced density, 6px panel rounding, 8px base padding and gaps; application-style unshaded tables; tonal controls with outlined data entry; contextual dropdowns and dialogs; selective outlines and restraint; optical refinements; normal maximized Today without page scrolling; weekly mileage treatment and pace-zone colors specified in section 6.
- **Candidate engineering defaults:** exact colors, typography scale, icon dimensions, motion durations, corner implementation, chart line widths, row heights, shell width and breakpoint values. Use as starting defaults and adjust centrally if evidence justifies. Exact light shades and other individual token values are not separately ratified pixel contracts. Preserve the agreed appearance.
- **Unverified:** real repository dependencies, Windows WebView support, font bundling/rendering, accessibility, scaling, actual dense-recording performance, responsive limits and final installed-app acceptance. The existing preview predates the final selective-border and optical refinements. It is not a pixel-perfect acceptance oracle.

## 1. Design restraint: visual hierarchy before decoration

Use the least visually demanding treatment that preserves comprehension and operation:

1. Typography and hierarchy.
2. Alignment and spacing.
3. Selective subtle dividers.
4. Meaningful surfaces and borders.
5. Semantic color and explicit labels.
6. Elevation only for genuinely floating elements.

- Avoid generic dashboard grids, large title blocks, nested cards, heavy headers, gradients, repeated badges, pills for ordinary attributes, decorative icons, gratuitous shadows, and excessive green tint.
- Establish a clear primary action in each workflow; do not give every action equal emphasis. Keep frequent and essential actions discoverable and keyboard accessible. Put truly secondary actions in a contextual menu when appropriate.
- Prefer ordinary text for classifications and metadata. Use icon + text for important states. Color alone must not distinguish statuses, series or selection.
- Do not repeat dates, titles, labels or numerical values merely to fill space. Keep meaningful distinctions: original vs scheduled vs actual, selected vs actual today, confirmed vs pending, core vs flexible.
- Separate large groups with space or one divider, not an outline around every unit. Empty states are quiet and compact; do not create empty dashboard cards.
- Keep typography-led metrics free of gratuitous icons. Reserve icons for navigation, actions, state and disambiguation.

### Boundary policy

| Element | Treatment |
|---|---|
| Primary workout and independently expandable workout | Defined thin boundary; retain visible affordance |
| Weekly calendar | One enclosing boundary; inset day selection; no seven independent card outlines |
| Other Activities / supporting context | Minimal boundary only if needed for interaction or distinct content |
| Summary numbers | Borderless grouping; shared baseline, optional divider |
| Charts | Selective shared outer boundary for distinct analytical modules; not mandatory per nested plot |
| Table/list | Optional enclosing boundary; never redundant inside an already bounded module |
| Map, graph, inspector | Common workspace boundaries where helpful; avoid card-within-card framing |
| Settings | Section titles and quiet dividers; no card per setting |
| Form fields | Clear editable boundary, except intentionally defined inline property controls |
| Menus, popovers, dialogs | Defined edge and subtle elevation |
| Buttons | Filled primary; tonal secondary; ghost/text for tertiary, outline where needed |

## 2. Foundation and tokens

Candidate CSS-pixel defaults, not physical pixels. Tokenize roles; do not hard-code page-specific colors. Follow Windows theme automatically, including runtime changes. Preview theme switches are demonstration controls, not approval for a new manual theme preference. Preserve accessible contrast in both themes.

| Token role | Light | Dark |
|---|---|---|
| canvas | `#FAFAFA` | `#141414` |
| sidebar | `#F3F3F3` | `#191919` |
| panel | `#FFFFFF` | `#1E1E1E` |
| boundary | `#DEDEDE` | `#333333` |
| primary text | `#242424` | `#EDEDED` |
| secondary text | `#696969` | `#A3A3A3` |
| neutral tonal control (candidate) | `#F2F2F2` | `#282828` |
| selected surface | `#E5EEE8` | `#24372D` |
| brand/primary action | `#154734` | `#94BFA8` |
| text on primary | `#FFFFFF` | `#163D29` |
| chart grid (candidate) | `#EEEEEE` | `#303030` |

Use separate semantic roles for success, warning, pending, error, focus, hover, pressed and disabled states. Example light success `#23754B`, warning `#94620C`, error `#B42318`; dark examples `#8AD3A6`, `#FFB74A`, `#F76B64`. These are candidate foreground colors, not approved contrast pairings; determine suitable surface/foreground combinations through verification. Brand green is for deliberate actions, selection and identity. Do not make all panels green, or use green to imply that exceeding planned mileage is good. Chart metric colors, pace zones and workout roles are distinct semantic families.

### Type and numerical presentation

- Inter is the chosen working direction, with Segoe UI and system sans-serif fallback. Bundle/license and verify locally if using Inter; do not rely on a CDN for a local-first desktop app. Do not introduce another typeface without a demonstrated need.
- Candidate scale: page title 24px/600, section title 14–16px/600, body and controls 13px/400–500, secondary labels 12px/400, small dense chart labels 11px/400 where legible. Important numerical metrics 24–28px/500, compact metrics 15–18px/500. Avoid ubiquitous 700 weight and uppercase labels. Line-height about 1.4–1.5 for body, 1.2–1.3 for headings. Test at actual desktop size and scaling; no font shrinking merely to fit Today.
- Use tabular numerals for changing metrics, aligned columns and comparable values. Right-align numerical data with shared precision; align values and units by baseline. Use quieter units and supporting text, not illegibly pale labels. No forced monospace font for all numbers.
- Mileage is fractional. Proposed default display: plan and aggregate mileage one decimal (6.0 mi, 32.7 mi, season 864.2 mi); recorded activity distance two decimals (6.24 mi); differences signed with one decimal (+1.3 mi); shoe total one decimal (248.6 mi). Retain appropriate additional precision in input/inspection where required. Whole-number axis ticks are fine. Do not turn a missing value into 0. Preserve source precision and sum underlying values before display rounding; do not round stored values or alter computation. Use configured units consistently; pace uses min/mi or min/km and duration uses time notation, not decimal hours unless explicitly labeled. Do not imply precision not available in source.

### Spacing, geometry and shell

| Role | Candidate value |
|---|---|
| Closely related label/value or icon/text gap | 4px (or optically adjusted 6px) |
| Base panel padding and panel gap | 8px |
| Separate control groups | 12px |
| Page inset / larger section separation | 16px |
| Major layout division only | 24px |
| Panel radius | 6px |
| Button/input radius | 5px |
| Menu radius | 6–8px |
| Dialog radius | 8–10px |
| Standard boundary | 1 CSS px |
| Ordinary table row | 36px baseline, taller for multi-line content |
| Standard button/input height | 32–34px baseline |
| Ordinary / navigation icon | 16px / 18px |
| Sidebar expanded width | ~200px (candidate) |
| Comfortable Today content width | ~1240px (candidate; do not constrain dense workspaces unnecessarily) |

Do not force every gap to 8px. Use proximity to communicate grouping. Keep desktop layouts efficient at wide and short viewports. Shared margins and columns should align across sections. Avoid stretch that produces excessive whitespace inside an ordinary workout card; use internal horizontal composition. Maintain readable controls and click targets; visual icon size is not the hit-target size.

## 3. Optical and interaction refinement

- Prefer restrained continuous-style corner curvature where supported and useful, particularly larger floating surfaces; the exact Apple geometry is not a requirement. Standard rounded fallback is acceptable. Evaluate `corner-shape`/appropriate native CSS support on the actual Windows runtime before using it. Do not add a rendering dependency solely for tiny corners, clip focus rings, or introduce unreliable SVG masks.
- Nested circular radii should be concentric where geometry warrants it: outer radius approximately inner radius + inset (or inner = max(0, outer − inset)). Continuous corners require optical adjustment, not blind application of the formula. Apply to inset calendar/segmented selections and nested controls, not every unrelated panel.
- Align text to baselines, icons by apparent visual center and adjacent controls to common edges. Use consistent Lucide-style stroke weights and centralized adjustments for asymmetrical glyphs. Avoid subpixel fuzz where feasible; inspect actual scaling instead of forcing half-pixel hacks everywhere.
- Tune light/dark color variants separately; OKLCH can aid candidate design but does not prove contrast. Use actual contrast and color-vision checks. Suggested verification benchmark: WCAG 2.2 AA 4.5:1 for ordinary text, 3:1 for qualifying large text and necessary non-text indicators, subject to applicable exceptions. Ensure disabled/placeholder/secondary text remains usable and focus clearly visible. Do not claim conformance from token values alone.
- Keep layout stable during loading, selection, status changes, long values and numerical updates. Reserve space where appropriate. Use semantic labels, sensible text wrapping/truncation with access to full content, and adequate hit areas.

### Interaction and motion standard

Interaction and motion quality is a project-wide requirement. Use motion to acknowledge input, explain where a surface came from, or help the eye follow a change. Acknowledge input immediately and keep focus and selected state in sync with the workflow. Handle repeated input and reversal from the current visual position. Every interaction must remain usable when motion is instant.

| Interaction | Required behavior |
|---|---|
| Controls and navigation | Give immediate hover and press feedback, visible keyboard focus, and an explicit selected state. In adjacent Training views, the underline follows the selection while the content and accessible state update immediately. |
| Menus, popovers, and dialogs | Anchor floating controls to their trigger when applicable. Use the edge nearest the trigger after placement and collision handling. Preserve context during a dialog fade. Focus entry, Escape, dismissal and focus return work independently of animation. |
| Loading, progress, and outcomes | Reserve space for feedback near the action and keep its layout stable. Use measured determinate progress when available and a labeled busy state otherwise. Announce meaningful state changes. Show success after durable acknowledgement and keep unresolved errors and retry visible. |
| Charts and changing numbers | Keep pointer and keyboard inspection, synchronized crosshairs, and fixed readouts immediate. Show exact formatted values in stable tabular positions. A brief crossfade can help track a changed summary. Preserve gaps, unknown values, precision, and accessible data alternatives. |
| Rearrangement | Make the grabbed item, valid destinations, and proposed result distinguishable. Keep the keyboard Move path and shared swap command. Consider a critically damped spring only for release and settling, with zero overshoot and an instant reduced-motion equivalent. |

Use semantic CSS duration and easing tokens in the existing shared styles. Start with these candidate timings, then tune centrally using evidence. Use ease-out for entrance, a shorter ease-in for exit, and ease-in-out for movement between known positions. Keep visual emphasis restrained.

| Motion role | Starting duration |
|---|---|
| Hover transition | 100 ms |
| Selection indicator and anchored entrance | 120 ms |
| Panel expansion | 160–180 ms |
| Dialog fade | 150–180 ms |

Respect the platform reduced-motion preference across CSS transitions and keyframes, scripted motion, and charts. Replace spatial movement and nonessential loops with immediate state changes or static indicators. Focus, status text, data and progress remain available. Prefer short transform and opacity transitions for moving surfaces. Keep dense chart inspection responsive and profile representative recordings before adding motion to frequently updated views.

Own the motion policy in shared styles and components. Reuse native controls, the shared dialog, and Recharts. Add scripted motion only where interruption or retargeting requires it. Bring any new dependency forward for separate approval with evidence from the specific interaction and Windows WebView2.

## 4. Shared components

| Component | Agreed treatment | Implementation notes |
|---|---|---|
| Primary action | Filled green, medium text | One prominent action per workflow; not every action on page |
| Secondary action | Neutral tonal | Outlined if boundary or affordance requires; tertiary text/ghost |
| Icon action | Compact, neutral | Accessible name, sufficient hit target and visible focus |
| Destructive action | Restrained semantic red | Confirmation proportional to consequences; no automatic destructive selection |
| Data entry | Outlined fields with persistent labels | Clear units, blank vs actual value, validation and keyboard access |
| Search/filter | Soft neutral filled control | Clear search affordance, reset, results/empty states |
| Existing record / settings | Inline properties | Label/value alignment; discoverable edit affordance, not read-only-looking editable fields |
| Dropdown | Compact for short options; searchable for long lists; sectioned descriptive rows for meaningful records | Inset selected highlight and check; keyboard search, Escape, focus return; no forced shoe selection |
| Simple dialog | Minimal floating neutral surface | Clear title, body, stable actions, focus trap and return |
| Complex dialog | Structured workspace | Context block, grouped data entry, stable header/footer; scroll body as needed |
| Main tabs | Underline with text | Training, Activities, Analytics; visible selected state beyond color, keyboard navigation |
| Small view switch | Inset segmented controls | Use for compact mutually exclusive choices, not main navigation |
| Expandable component | Defined boundary and chevron | Independent states, no accidental nested-action activation |
| Feedback | Concise text/icon near affected component | Persistent unresolved problem; unobtrusive confirmed-success notice only after durable acknowledgement |

All controls: default, hover, pressed, keyboard focus, selected, disabled, loading, validation/error as relevant. Keep dimensions stable. Do not make placeholder elements look operational in production. Async actions must reflect durable success/failure; preserve retry identity and prevent double submission where required by the product contracts. Keyboard alternatives and semantic controls are required, including menus, week navigation, drag alternatives, chart inspection and expandable rows.

## 5. Tables and record presentation

**Do not reproduce Excel-like gray column headers, boxed cells or uniformly weighted rows.** Use neutral unshaded headers with quieter sentence-case labels. Prefer application-oriented rows with the important entity name/metric in medium weight and subordinate date, unit or provenance in smaller text. Use aligned numeric columns, subtle selective horizontal separators, no routine vertical gridlines, and no redundant outer border. Use a restrained green selected row, explicit selection indicator and keyboard focus. Don't rely on zebra striping by default; evaluate only for very wide dense tables.

- **Schedule tables (Training):** table-first, clear day and session identity, separate original/scheduled/actual fields, aligned numerical columns, visible role and revision, contextual expansion and actions. Preserve all approved columns; abbreviated mockups are not authority to omit them. 36px ordinary baseline; increase height for necessary multi-line prescriptions. Small role dots + text, not ubiquitous status pills.
- **Records (Activities, Shoes):** list-inspired rows with primary title and supporting date/model/source; align relevant values; keep selected record obvious and preview separate. Use compact row grouping rather than card per record.
- **Analytical (reps/splits):** unshaded headers, clear set grouping, aligned exact values, shared scale in-cell visualizations where meaningful, distinguish summaries and source/correction indicators. No arbitrary decorative bar lengths. If using pace bars, specify whether faster means longer and explain scale; use comparable quantities and label exact values. All metrics remain legible and accessible without color. Keep full-width repetitions table; preserve source-lap and interpretation distinctions. Don't strip data columns to imitate the sample.
- Row selection, expansion, sorting/filtering where approved must not hide context or jump unexpectedly. Preserve selection and scroll when possible. Show empty, unavailable and pending states honestly. Use horizontal scroll or responsive layout rather than illegible text at narrow sizes; keep essential columns and actions discoverable.

## 6. Charts and analytical design

Use the appropriate chart type for the actual data. Activity traces are precision lines; general analytics use simple bars, distributions, discrete points, scatter or compact records. Neutral backgrounds, subtle mostly horizontal guides, compact axis labels and explicit units. Candidate trace thickness 1.5–2px. No heavy area fill in multi-metric overlays; restrained area fill may be useful for single-metric trends. No dense sample markers by default. Avoid cosmetic interpolation, misleading scales and speculative computed judgments. Bar quantities use zero baseline. Missing values are not zero. Distinguish recorded and derived values, gaps and true pauses.

### Metric palettes (candidate exact values)

| Recorded metric | Light | Dark |
|---|---|---|
| Pace | `#0085F5` | `#399BFF` |
| Heart rate | `#E64940` | `#F76B64` |
| Elevation | `#159447` | `#42CA83` |
| Cadence | `#D88B16` | `#FFB74A` |
| Power | `#8062BD` | `#B799FF` |

Use consistent metric identity across graphs, legends, tables and readouts. Check perceptual balance and accessibility. Distinguish multiple series by labels, line/marker cues where needed, not color alone. Training role styling remains long run muted purple, workout amber, flexible blue, ordinary core neutral; roles are not pace zones.

### Pace-zone distribution — owner selected palette B

| Zone | Color | Candidate swatch |
|---|---|---|
| Easy | Blue | `#399BFF` |
| Steady | Green | `#22A447` |
| Threshold | Yellow | `#E8BB25` |
| Interval | Orange | `#F28B30` |
| Repetition | Red | `#E64940` |

Keep order and hue families; test theme variants and differentiation. Purple is not the highest-intensity zone. Recovery is not a sixth pace zone. Use stacked distribution plus horizontal per-zone bars with exact classified time and share (and appropriate denominator/unknown coverage). No fabricated classification or reassignment of historical zones; preserve effective-dated training pace profiles. Distinguish time vs distance distributions explicitly. Do not show a percentage without a meaningful denominator.

### Weekly mileage — final selected G-derived treatment

The owner approved the following after multiple alternatives. Supersedes earlier nested bars for all weeks, side-by-side columns, floating tooltip, labels inside bars and planned-only floating crossbars for future weeks.

| State | Chart encoding | Label/readout |
|---|---|---|
| Completed week | Saturated blue actual column + distinct horizontal planned target crossbar | Blue actual value outside bar; neutral signed actual − plan beneath week where practical |
| Current week | Blue confirmed actual fill over a pale blue/neutral-blue planned-height track; crossbar at planned height; optional subtle column highlight | Neutral planned value outside above target; fixed readout prominently shows blue actual, neutral plan and progress/remaining or above plan; In progress text |
| Upcoming | Gray planned-height column with neutral target crossbar | Neutral planned value outside above column; Upcoming text; actual is unavailable/not applicable, never fake zero |

Labels: no values inside bars. External actual text blue (candidate `#006BC7` light, `#74B8FF` dark) to distinguish it from gray plan text; position labels to avoid collisions and ambiguity, including over/under-target and dense season views. Use explicit legend, units and state text. Do not sacrifice accuracy or readability in a crowded view; use responsive label reduction and accessible fixed readout/table instead of overlaps. Preserve decimals, e.g. actual 24.7 / 44.0 mi, remaining 19.3 mi, mileage progress 56%. Signed deviations are neutral, not automatic success/error. Current-week below full target is not a failed workout or a recommendation to run extra. Actual may exceed planned height; scale includes both and never clips over-target. At zero actual, show truthful zero only if established; when plan unknown or zero, show unavailable percentage/target where not defined, and don't infer a planned volume from actual.

Candidate plot tokens: light planned target `#484848`, remaining `#EAF3FC`, future `#E5E5E5`, future outline `#B5B5B5`, current highlight `#F5F8FC`; dark target `#D1D1D1`, remaining `#29394B`, future `#373737`, future outline `#626262`, current highlight `#252B31`. Make markers visible even when target and actual coincide. Use one consistent zero-based scale. Define visible range in actual product context, not from mockup labels. Use authoritative plan projection and single-credit confirmed mileage. Distinguish planned core and flexible mileage and due-session completion; do not collapse these into a single unspecified target. A chart must state which plan total it compares and provide access to separate components, including revisions.

**Inspection:** no obstructive floating chart hover tooltip. The user explicitly dislikes hover blocking other values/graphs. Show important values persistently outside the plot; use a fixed-size numerical readout above or alongside it for selected/inspected period. Hover/focus/click may update that readout without overlaying the plot or neighboring modules; keyboard alternative and clear reset/return to default. Avoid layout jumps. Default readout may be current week; do not silently change application-wide selected date. Future actual remains missing, not zero. Provide drill-down using supported actions.

### Activity Analysis

- Raw pace default, source elapsed time horizontal axis; optional smoothing off by default. Optional HR, elevation, cadence and power overlays with labeled units/scales. Pace inversion explicitly labeled (faster = smaller duration per distance); do not silently use speed. True pauses subtle bands; distinct missing data gaps; never connect absent samples deceptively. Optional Compact Pauses off by default and labeled; source time/duration unchanged.
- Use immediate synchronized crosshair/sample marker and **fixed numerical readout**, not a tooltip obscuring other traces. Coordinated graph, map, phase sidebar, inspector and selected repetition. Phase/repetition selection and reset as specified in product handoff; phase autozoom with adjacent context. Preserve zoom while inspecting where appropriate. For no GPS, expand plot instead of wasting space. Allow keyboard inspection of samples/phases.
- Analytical table below graph/map, full width. Preserve raw FIT evidence, source laps, interpretations and correction/exclusion controls; no arbitrary workout classification or fabricated samples.

### General Analytics chart inventory

Respect 17 approved modules (section 7); choose suitable chart types as starting recommendations: weekly/volume columns with target treatment; run-type mix stacked bars; pace-zone distribution; long run columns/points; execution measures with labeled denominator; RPE discrete points; benchmark attempts and races as discrete observations; comparable-run efficiency scatter with clear eligibility criteria; repetition trends aligned observations; PBs compact records. Core completion separate from mileage progress. No speculative race predictions or invented training advice. Do not connect discrete points as though continuously measured. Accessible exact values, units, coverage/unknown state and source drill-down for each chart.

## 7. Screen-specific requirements (visual implementation overlay)

This is a condensed visual checklist. The complete recovered handoff in `references/PRODUCT_DESIGN_HANDOFF_2026-12-10.txt` and later approved repository specifications govern behavior and data. Do not reopen settled workflows merely because an existing branch lacks a feature. Do not add a seventh navigation destination.

### 7.1 Shell and Today

- Sidebar: persistent/collapsible, six destinations Today, Training, Activities, Analytics, Shoes, Settings. Integrated neutral surface with one separating line; a restrained green selected treatment, text/icon/accessible selection. Alt+1–6, accessible collapse and focus. Follow Windows theme changes. No preview toolbar in production.
- Today is a compact single-screen workspace. Heading with selected date context, unified seven-day strip, primary planned workout or Rest, linked double directly beneath, contextual actions, Other Activities, compact weekly progress, small next-session link. Never restore oversized Next Up. Distinguish actual today and selected date; week browsing does not change selected date, selecting day does, Today resets to local date. Future is not missed. Keep this order, independent expansion and authoritative links.
- Planned begins collapsed: title/run type, planned distance/duration, classification, revision/status, essential effort/pace/structure/strides, logging/review action. Use horizontal grouping; full prescription/recovery, coach wording, schedule/revisions/provenance revealed on expansion. Dynamic repetition boxes reflect source structure (not fixed count); compact recovery summary below, detailed source recoveries expanded. Unknown remains unknown.
- Completed begins expanded: approximately equal route/stats columns on desktop, assessment, observations/feedback below, original prescription, RPE/shoes, Full Analysis/Edit Log. At narrow widths stack; truthful unavailable states. Compact collapsed summary. Linked double independent; Other Activities separately identified. Rest compact, never failure; unspecified is not Rest. Do not replace a Rest instruction with an unplanned log.
- Manual-first, actual distance blank and separate explicit Use planned distance action. Import FIT is separate; pending Garmin evidence gets contextual Review Garmin Activity button inside relevant workout, not a big panel. Pending contributes no confirmed mileage. Preserve one-hour post-confirmation eligible focus behavior and controlled-clock tests: no reordering, selected-date change or overriding fresh manual choices; no trigger for pending imports.
- Weekly progress explicitly distinguishes confirmed distance, planned core, planned optional/flexible and due-session completion. Next-session link is deliberate navigation. Don't infer extra miles or completion from one metric.
- **Mandatory no-page-scroll acceptance for normal Today presentations in a maximized window.** Target actual usable app content viewports of 1920×1080, 1440×900 and 1366×768 CSS px, not monitor pixel resolution. Verify planned easy, structured, Rest, completed and typical linked-double presentations in both themes, including completed default-expanded main with linked double, visible weekly progress and next-session link. No hiding required content, font shrinking, clipping or turning normal Today into a series of internal scrolling panes to fake acceptance. Use compact heading/calendar, horizontal stats, reduced redundant labeling and adaptive map sizing. Very small windows, high accessibility scaling, explicit expansion of long coach text or unusually many independent activities may need responsive stacking and scrolling; retain access to every field. Agree and record practical minimum usable viewport if the target cannot be met; do not silently waive it. Use actual available content area after chrome/taskbar; test physical display sizes separately. Existing preview at 1366×768 still has reported ~40px completed-scenario overflow: open requirement, not excused by browser.

### 7.2 Training — Schedule and Weekly Review

Week heading/navigation, compact borderless summary, dominant seven-day table, contextual details/actions, deterministic observations below. Tabs underline. Charts support, never displace the table. Distinguish original and scheduled prescriptions, day/date, run type/session identity, core/flexible, planned/actual, completion, revisions, actions and expanded instructions. Current week planned/completed through today vs remaining; upcoming never false missed; completed final metrics and history. Rearrange is explicit mode with seven stacked wide horizontal day bars (not columns), drag and accessible Move, whole-group swaps including doubles and Rest, past/performed lock, preview/cancel/undo, original dates preserved. Use small muted purple long-run, amber workout, blue flexible and neutral core cues with labels. Observations evidence-backed, non-prescriptive.

### 7.3 Activities — History and Needs Review

35/65 desktop list/detail split, responsive stack preserving selection/context. History reverse-chronological rows and preview with results, match, available map/timeline/phases/reps/feedback/shoes/provenance/corrections. A deliberate action opens analysis or review. Needs Review same structure with reason/age/issues and explicit Review; after confirmation return to queue, select next unresolved preview without automatically opening full review. Preserve filters/scroll/focus where practical. Review Match → Group → Feedback → Confirm; preserve source vs suggestion vs edit vs confirmed. Duplicate UI two comparable source cards + three substantial radio choices Merge / Keep Both / Review Later, no consequential preselection; preserve evidence. Exact timeline/editor placement in stages remains localized unresolved design work, not permission to omit timeline affordances.

### 7.4 Activity Analysis

Compact heading, phase sidebar, immediate graph, synchronized map where available, contextual inspector, full-width repetition table below. Prefer shared workspace frame rather than multiple nested boxes. Maintain visible phase controls and keyboard alternatives; narrow layout stacks. Exact initial graph/map divider geometry is open; validate with realistic content. No-GPS expands graph. Preserve logical repetition editing, source laps, treadmill corrections, exclusion reasons and immutable source evidence; visually distinguish recorded/derived/revised states. Follow section 6.

### 7.5 Analytics and Training Paces

Shared season selector and Overview / Training / Performance underlined tabs. Responsive columns; modules may show/hide, reorder, pin and reset (no arbitrary free resizing). Borderless grouped KPIs where appropriate, selective outlines for distinct chart modules. Full-width weekly mileage is a reference presentation choice, not a fixed mandatory geometry. Modules:

- Overview (6): Season Summary; Weekly Mileage; Core Completion; Run Days and Long Run; Recent Activity; Upcoming Context.
- Training (6): Volume over time; Run-type mix; Training-pace zones; Long-run progression; Workout execution; RPE trend.
- Performance (5): Fitness benchmark history; Comparable-run efficiency; Race results; Workout repetition trend; Personal bests.

Training Paces contextual entry, not extra destination. Show five zones, benchmark source, ranges, overrides, effective dates and historical profiles, explicit preview/approval before benchmark changes. No inferred algorithms, no speculative performance prediction. Keep exact chart values/drill-down accessible. Unavailable data should remain clearly unavailable rather than being fabricated.

### 7.6 Shoes

35/65 list/details. Active/retired grouping, model/nickname/mileage; detail brand/model/nickname/category, mileage, optional goal, contributing activities, full ledger, edit/retire. Seven categories Daily Trainer, Workout Shoe, Racing Shoe, Track Spikes, XC Spikes, Trail Shoe, Other. No automatically selected shoe during logging; preserve segment allocations and history. Application record-list styling, not product-card catalog.

### 7.7 Settings and contextual workflows

Settings quiet sections with labels/descriptions left and aligned controls right, responsive and keyboard accessible. Keep Garmin connection, sync controls and feedback, backup/restore, plan import/drafts, units/privacy/updates as specified. Mask credentials; no exposure in ordinary frontend state. No new manual theme control unless later approved; follow Windows. Never use offline status as an excuse to replace normal local functionality. Races remain contextual explicit records, not additional destination.

Manual log compact dialog, persistent labels, outlined inputs, actual distance blank, contextual plan info visually separate. Date/start, association, run type and environment separate, outcome, actual distance, duration/pace, RPE, shoe choice, notes, advanced disclosures and effects preview. No auto shoe, explain modifications, cancel safe. FIT import distinct ~780px candidate desktop dialog, stable header/footer, scrolling body, multi-file drop/list/status/duplicate/retry, Continue to Activity Review; partial successes preserved. Four-stage review structured workspace. Plan Import centered guided external-AI-to-JSON workflow, separate Copy AI Instructions / Download schema / Download example / Import converted JSON, validation and draft/approval; no ZIP conversion kit. Advanced Plan Review read-only 40/60 schedule/detail with source wording, warnings and explicit Save Draft vs activation. Backup/restore previews and pre-restore safety remain mandatory. No visual confirmation before durable persistence.

## 8. Engineering evaluation and design references

Reference products are visual/interaction inspiration. Do not use their trademarks, assets or screenshots in the application as UI content. These links are reference entry points, not proof of implementation compatibility.

| Reference | Purpose |
|---|---|
| [Linear](https://linear.app/) | Hierarchy, navigation, table/list restraint |
| [Raycast](https://www.raycast.com/) | Menus, search, keyboard workflows, compact controls |
| [Vercel Geist](https://vercel.com/geist) | Typography, neutral surfaces and component consistency |
| [COROS Training Hub](https://training.coros.com/) | Running-specific metrics and analytic richness, not its overall UI style |
| [TradingView](https://www.tradingview.com/) | Precision chart interaction and inspection without copying financial semantics |
| [Figma](https://www.figma.com/) / [Things](https://culturedcode.com/things/) | Contextual inspector and visual restraint |
| [Observable Plot](https://observablehq.com/plot/) | Quantitative visualization examples |

**No dependency approved by this document.** Inspect current manifest, existing shared components and chart stack first. Prefer improving existing stable implementation. Evaluate only for real gaps; avoid a frontend rewrite, redundant packages, or default library appearance. Record version, license, security/maintenance, offline operation, bundle impact, React/runtime compatibility, keyboard/accessibility, render performance and migration scope before proposing adoption.

| Candidate | Evaluation purpose |
|---|---|
| [Inter](https://github.com/rsms/inter) | Local typeface, verify licensing and embedding |
| [Lucide](https://lucide.dev/) | Consistent icons, reuse existing if present |
| [Radix Primitives](https://www.radix-ui.com/primitives) **or** [Base UI](https://base-ui.com/) | Unstyled accessible menu, popover, dialog, tabs; assess one against the other, do not install both by default |
| [shadcn/ui](https://ui.shadcn.com/docs/components) | Selective component source/patterns, no default shadcn aesthetic |
| [TanStack Table](https://tanstack.com/table/latest) | Headless table behavior only if existing logic insufficient |
| [uPlot](https://github.com/leeoniya/uPlot) | Dense elapsed-time activity data, irregular samples and synchronized inspection |
| [Apache ECharts](https://echarts.apache.org/) | General analytics and diverse chart types |
| [Lightweight Charts](https://tradingview.github.io/lightweight-charts/) | Optional evaluation of precise interactions, financial-time semantics must not distort elapsed running data |

Prefer one chart solution if it meets both use cases; don't add two by default. Proof of concept must cover real-like dense recordings, pause/missing-data gaps, multiple metric scales, stable fixed readout, selection synchronization, no-GPS and both themes. Library docs/current versions/licenses require confirmation at implementation time. No compatibility checks were performed in preparing this specification.

## 9. Acceptance and verification matrix

Do not claim visual acceptance solely from screenshots, synthetic preview, automated tests or unit counts. Distinguish implemented, automated-tested, manually inspected, owner-accepted, merged, installed-Windows verified. Use task-specific evidence and exact commit/build identifiers. Keep normal app profile untouched; use isolated synthetic/test profiles and safety copies per existing project policy. Do not disable host protections. Run appropriate existing project test suites and focused visual/interaction tests; record actual commands and outcomes.

| ID | Evidence required | Acceptance condition |
|---|---|---|
| V-01 | Token/component inspection and both-theme screenshots | Neutral backgrounds, green accents; no hard-coded conflicting styles; coherent shared components |
| V-02 | Side-by-side full screen comparison | Selective borders, restrained status, icons/labels, headings, no nesting clutter or repeated context; approved content retained |
| V-03 | Typography/geometry inspection at actual scale | Tabular alignment, units baseline, fractional values, concentric inset controls, no clipping or jagged focus; continuous fallback acceptable |
| V-04 | Keyboard/manual and automated interaction tests | Alt+1–6, collapse, tabs, menu/dialog focus, Escape and return, keyboard alternative to drag, and stable busy, success, error and disabled states |
| V-05 | Color contrast and color-vision checks | Legible text/controls/metric lines in both themes, state/series not communicated by color alone; document measured pairings and any exception |
| V-06 | Actual usable viewport measurements and screenshots | Normal Today maximized presentations fit at target 1920×1080, 1440×900, 1366×768 available app area; no page or hidden/internal-scroll workaround; document smaller/scaled exceptions and all access |
| V-07 | Real installed Windows checks at 100/150/200% | Actual theme switching, DPI scaling, readable controls, window resize, responsive stacking, no clipped modal actions; no claim based solely on browser zoom |
| V-08 | Training/Activities/Shoes and analytical table states | Unshaded header, selective lines, selection/focus, long labels, expandable rows, exact aligned numbers, source/revision states and full-width reps table |
| V-09 | Weekly chart fixtures | Completed under/equal/over; current zero/partial/equal/over; upcoming no actual; missing/zero plan; fractional totals/variance; revised plan; stable fixed inspection, labels don't collide, color distinction, no hover overlay |
| V-10 | Activity chart fixtures and performance | Raw pace default, smoothing off, real pauses vs missing gaps, optional overlays and compact pauses, elapsed axes, selection/map/table synchronization, no GPS, long/dense activities, keyboard inspection |
| V-11 | All 17 modules and responsive layout | Appropriate chart types/units/denominators, exact values and drill-down, reorder/show/hide/pin/reset as approved; no free resizing or invented metrics |
| V-12 | Workflow safety regression | Blank actual distance, no auto shoes, review pending not credited, durable confirmation, single-credit mileage, cancel/retry/duplicate/correction preserve evidence; no semantic change from style work |
| V-13 | Reduced motion / focus / overflow | Immediate chart inspection, rapid input and interrupted transitions, reduced motion across CSS/script/charts, and stable layout and focus with long or missing content |
| V-14 | Final owner review on installed build | Owner confirms intended appearance and representative workflows; explicit known exceptions documented; merge and formal acceptance remain separate |

Use screenshots at normal scale in light/dark, normal and narrow window, and actual Windows scale factors. For performance, record test machine, sample count and measured interactions; do not invent thresholds without evidence. Test both mouse and keyboard, actual focus outlines, long coach text, empty/rest/unknown, revised, doubles, multiple activities and busy/error/pending states. Keep no-GPS and unknown states truthful. Capture differences against this spec rather than chasing pixels from a synthetic HTML example.

## 10. Resumable implementation plan (proposal, not authorization)

This is a suggested order to minimize repeated context and usage interruptions, not a new product roadmap. Reconcile with current main, open PRs and existing approved work before execution. Avoid overlapping feature branches and mass refactors. Do not independently edit the central `docs/PROJECT_STATUS.md` from feature branches; project tracker is maintained by dedicated main documentation updates per owner policy. For routine merges within approved scope, follow the standing authorization and merge gates in [AGENTS.md](../../../AGENTS.md). Obtain the appropriate owner approval before installing new dependencies, changing approved scope, or resolving conflicts destructively. Preserve active work and inspect branch state before changes; do not reset or overwrite unrelated changes.

| Stage | Scoped deliverable | Exit/checkpoint |
|---|---|---|
| V0 | Read spec + product handoff, inspect current repository and open work, inventory tokens/components/visual differences | Exact base/head, files and scoped plan; no changes yet; owner approval for implementation |
| V1 | Shared tokens, theme, typography, geometry, navigation and basic controls | Both theme renders, focus, existing behavior tests; no screen redesign |
| V2 | Shared tables/lists, dialogs/menu/forms, restraint rules and optical components | Component examples, keyboard/contrast checks; no new workflow behavior |
| V3 | Today and Training visual composition | Typical no-scroll Today fixtures + table and rearrange regressions; document installed checks outstanding if unavailable |
| V4 | Activities/Review, Shoes, Settings and contextual forms | Split layouts, review/manual/FIT/data-truth regressions; preserve original flow |
| V5 | Shared charts and Activity Analysis | Library gap assessment/proposal if necessary; precise overlays, fixed readout, synchronization and dense data evidence |
| V6 | Analytics 17-module styling and weekly chart | Decimal/plan/current/future fixtures; no-obstruction and dashboard layout checks |
| V7 | Cross-screen restraint/optical/Windows acceptance audit | Installed checks, explicit owner visual review, remaining exceptions and central status update separately |

Work on one approved small slice at a time. If a prerequisite feature is not implemented, do not fake it visually or expand scope; log dependency and continue only the safe independent slice. No changes to data model, canonical source or confirmation semantics solely for visual consistency. Each checkpoint should be a durable commit on the appropriate task branch if authorized, with a concise task-specific record rather than requiring a chat history. Keep an interruption-ready state before expensive tests or limits; do not assume an agent can resume automatically.

**Interaction and motion rollout.** Record the requirement now and keep portable backup and clean-profile restore ahead of motion implementation. At the next eligible, separately scoped UI milestone, use the Training view underline as the first pilot. Verify rapid selection, interruption, focus, resize and reduced motion before applying the shared pattern to related controls. Refine drag feedback in Training rearrangement and dense chart interactions in Activity Analysis. Use the existing Chromium suite and representative isolated Windows checks, with explicit evidence for V-04, V-07, V-10 and V-13 as applicable.

### Minimum resumption record (copy into task-specific documentation)

```
Task / scope / owner authorization:
Worktree / branch / base SHA / checkpoint HEAD:
Current PR state (if any):
Completed / changed paths:
Acceptance IDs covered:
Tests run / exact result / evidence locations:
Not tested / blockers / remaining exceptions:
Next smallest safe action:
Commands to resume (include exact PowerShell cd to correct worktree):
Owner decisions required before proceeding:
```

Use the actual path, not a guessed directory. At interruption, preserve work, report dirty files, and identify whether tests are partial; no unverified success. Continue from the checkpoint after reviewing repository state. Dedicated task docs hold evidence; central tracker remains separate. Don't ask the owner to repeat already recorded design decisions.

## 11. Reference package and limitations

The companion bundle contains:

- `STRIDE_PLAN_VISUAL_SPEC.md` (this document, takes precedence for later agreed appearance).
- `references/PRODUCT_DESIGN_HANDOFF_2026-12-10.txt` (unaltered recovered product handoff supplied by owner; behavioral authority subject to later approved task-specific specs).
- `references/integrated/study.html` and PNGs (prior integrated mockup before selective-outline and optical refinement; synthetic visual reference only).
- `references/study03/study.html` and PNGs (all screen/theme variants from earlier study; superseded component/chart details, useful for screen composition).

Historical original prototypes and full archive remain owner materials; not all are repeated here. See the product handoff for names and authority. The final integrated preview was previously reported to pass its theme/tab/navigation and demonstration interactions in Chromium, not actual production functionality; this package does not rerun those tests. Some source CSS starts with older tokens and later overrides; do not copy CSS wholesale. No implementation or dependency changes made. The visual reference has not been re-rendered after the later selective-border, restraint and optical decisions. The written decisions in this document supersede those visuals. Installed Windows no-scroll, scaling, accessibility and real data acceptance are still open. The mockups use fictional data, schematic maps and illustrative charts; do not reproduce incidental values or omissions.

Open localized product issues preserved from the handoff: exact Review timeline placement within approved stages, graph/map divider geometry, evidence-backed assessment/comparison algorithms and thresholds, some RPE recency/environment/race metadata rules, and finer visual parameters. Resolve only where needed; do not restart discovery or invent behavior. A source or repository conflict must be surfaced and reconciled with the owner-approved authority order.
