# M3 FLEX: upload-to-coach production protocol v1
Status: implementation contract; not a released feature. Preserve the existing Recovery Coach, approved video library, logbook and deployed routes.

## Owner experience
One upload action accepts ordered screenshots, photos, PDF pages or workout text. Generate Workout creates a draft program with named days, exercise cards, set counts, and a standard and optional clinician-gated non-weight-bearing mode. Tap a card for the exact movement demonstration; Start Workout uses the existing coach player. Clearly distinguish draft, needs prescription, needs media, review, and playable states. No placeholder video masquerades as approved.

## Extract and normalize
Extract each page independently, then combine without dropping or reordering days, exercises, sets or supersets. Keep original labels, muscle category, equipment, source page, visible dates (last-performed is history, not today's session), original prescribed reps/load/rest and actual logged results in separate fields. Null for absent information; unreadable or truncated values get explicit flags. Do not invent source values or assign today's date to a template. Preserve exercise IDs if supplied; otherwise assign stable internal IDs. Deduplicate only exact duplicate uploads, never repeated intentional movements. Proposed prescriptions are separately labeled, adjustable, and cannot become actual results.

## Production contract
1. Validate structured data and totals. Create immutable source record and editable draft; store owner uploads privately; no raw uploads in public repository.
2. Resolve exercise/equipment/mode against the existing approved media manifest. Reuse exact-match assets, including warm-up and cooldown only where appropriate. Keep existing clips unmodified. Never use similar-looking generic footage as an exact match.
3. Preserve original standard routine even if unavailable in recovery mode. Build adaptations as separate linked exercise variants with reason, equipment, and movement notes. In non-weight-bearing mode keep the affected limb supported and unloaded with no contact/pressure at foot or ankle as prescribed. Squats, standing hinges, shin-loaded extension machines, transfers onto hanging stations and any unverified loaded movement are not automatically enabled. Require clinician clearance for each relevant movement and safe setup; block unsupported substitutions, not the standard source record.
4. For missing media, prepare shot list with approved source avatar, identical appearance, exact equipment, joint motion, safe position, first-set explanation and subsequent short cues. Produce exercise thumbnail and moving full-body demonstration with synchronized approved Marcus - Warm & Friendly English (HeyGen catalog voice ID 0fadce1e82af494a93873aa38ea8d106; revalidate before rendering). Preserve the approved reference and existing approved clips; no new face or voice fallback. Keep costs disabled by default; before paid synthesis/rendering verify quota and exact estimated expense and obtain owner approval. Use existing media and local deterministic assembly first. Store asset version, approval, mode, checksum, duration and provenance. No secret keys or private media in repository.
5. Build session timeline from approved prescription: first-set instruction, exact rep/tempo guide, timed rest, paired supersets rest only after last exercise, pause/resume/skip, warm-up/cooldown and self-reported completion. Audio only during the corresponding video except explicitly approved rest cues; timers do not claim measured reps. Use same original Marcus voice throughout. Keep demonstration mode independent of coach session. Support exportable structured program plus approved media manifest; downloadable video optional when licensed and approved.
6. QA: verify source transcription, ordering, set and rep counts, equipment, avatar likeness, voice identity/lip sync, movement biomechanics, recovery safety and real media playback. Test mobile controls, safe pause/resume, set completion logging, duplicate upload and missing-data paths. All media approval and medical gates are independent; program stays draft if required media or prescriptions missing. Do not enable a recovery movement without clearance. Never change live deployment or merge based only on CI.

## Acceptance tests
- Three distinct routine pages with 5, 4, 5 exercises and 14, 12, 13 sets produce 14 exercises and 39 sets; no missing or extra entries.
- A truncated equipment attachment remains unresolved, not silently expanded.
- Missing reps, rest and resistance remain null in source; proposal is separate.
- Standard plan survives a blocked recovery movement unchanged.
- Exact-match approved clips reused; missing media produces pending state, not false success.
- One upload creates one draft; no duplicate program on retry.
- Paid generation off unless cost approved; no wrong avatar or substitute voice.
- Completed set log requires actual user confirmation.

## Integration
Add import capability to existing program review/coach flow, not another app. Use the current app's versioned program types, approved media manifest, existing local storage/export and consented private sync only when available. Use authenticated extraction/provider adapters and idempotent jobs; show blocked reasons and retry safely. Stage on a feature branch; run existing build and tests plus import fixture tests; verify preview before any production release.
