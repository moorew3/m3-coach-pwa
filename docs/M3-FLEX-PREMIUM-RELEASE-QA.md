# M3 Flex — premium release engineering

## Existing product, not a replacement

The audited active V2 source baseline is `c7461dffd0966b78090fbe809cbfb7341697fdf1` on `rebuild/m3-coach-v2`. The existing main deployment is separate; do not merge the complete V2 project into main as part of this change. Preserve both services, the approved coach identity, Marcus recordings, reviewed exercise media, exercise IDs, session catalog, legacy health/manual logs and session reducer. Work on a narrow branch and require review and verification before updating the active V2 branch. No new provider, paid plan, media purchase, or secret is needed for these changes.

## First repair slice

- Replace unapproved dynamic browser TTS with local written replies; preserve only approved recording playback. An unmatched reply is text, not fabricated Flex speech.
- Remove the unverified talking-face inset/provider from the ordinary training route. Preserve the existing provider experiment separately. Boxing movement is never a talking face.
- Five primary destinations: Home, Train, Exercise Library, Progress and Health; settings separate. Training stage keeps controls outside the movement image/video and has a focus mode and hidden advanced settings.
- Fail closed on restricted movement permissions and symptom reports. A report interrupts coaching and pauses; reviewing a safety notice is not medical advice. No false completed sets on skip.
- Store V2 session checkpoints and per-set logged actual reps/weights locally, retaining legacy logs. Report known volume only, distinguish target from actual, export JSON. No invented measurements. Local records are not cloud-synchronized or account backups.

## Release gates (record evidence for the precise deployed commit)

| Area | Acceptance criteria | Status before deployment |
| --- | --- | --- |
| Source | Production build, type check, existing and new regressions pass | Local focused regression pass; CI pending |
| Voice | Marcus only on all released voice paths; listen to each new clip; zero robotic fallbacks | Policy regression passes; listening QA required |
| Lip-sync | Actual approved face, voice, audio/mouth alignment; never unrelated movement | Not validated; disabled in primary training |
| Media library | Each asset ID has source provenance, approval, movement/equipment, role, duration, dimensions, audio, review decision and restrictions | Existing approval records unchanged; full visual review pending |
| Video | Prefer native 1920x1080; full range and grip visible, correct anatomy/loads/reps, stable camera, no artifact, no wrong clip; reject or mark as awaiting production | No new assets promoted |
| Strength | Complete 5–6 movement session with warmup/rest/cooldown as available; pause/skip/replay and complete-set; manual weights/reps/corrections persist after refresh; no duplicates | Local state/history tests pass; end-to-end pending |
| Weighted cardio | Continuous matching movement playback, natural approved cues, correct order and timing, pause/buffer/audio recovery; 19:40 existing circuit fully exercised | 1180-second simulated sequence passes; unpublished, full video/audio quality not certified |
| Camera | Opt-in only; permission denial safe; movement-by-movement accuracy on repeatable consented footage; no automated medical claims | Existing experimental detectors not certified |
| Health | Actual data only, local privacy, no medical diagnosis; measure/export/restore; device connection only with authorization | Existing health functions preserved; integration testing pending |
| Sarah | Existing origin-scoped bridge, request validation, start and pause permissions, completed-session notification, replay/reconnect; test with actual Sarah host | Protocol regression pending CI; live host unverified |
| Responsive | Test phone, tablet, desktop and TV/full-screen; no athlete occlusion, focus/keyboard access, readable controls | Actual new deployment and device QA pending |
| Privacy and cost | No new API credits, secrets or subscriptions; review account ownership, usage and exposure; verify restore and data ownership | No new paid service initiated; existing charges and backups not independently verified |

## Next increments

1. Verify branch CI, stage the narrow update in the existing preview deployment, then run the deployed smoke and full sessions. If any gate fails, repair or retain the known working deployment.
2. Inventory every existing media/audio manifest entry and review the actual file with a trained movement reviewer. Keep each asset's approval and quality metadata and separate coach role from athlete demonstration. Do not claim 1080p by mere upscaling. Unapproved or unavailable media remain unpublished.
3. Complete a safely cleared weighted-cardio follow-along session with verified motion, exact timing, Marcus transitions/rest cues and audio interruption recovery. Expand searchable library incrementally without substituting footage.
4. Integrate extended individual strength history, PRs, notes, editable sessions, progression, training calendar, recovery and health tracking in the existing stores. Add account-bound export/restore prior to multi-user release; don't invent data or silently migrate records.
5. Test optional camera with per-movement ground truth, validate hands-free controls on actual phone and television, and test the existing Sarah host's two-way bridge. Keep non-validated features disabled/unreleased.
6. Verify existing operating costs, privacy, backups, authentication and data ownership before offering the product to others.

The present work is a foundational repair candidate, not a certified commercial fitness product.
