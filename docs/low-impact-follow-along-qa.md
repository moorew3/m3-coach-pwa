# Low-impact follow-along — QA record (2026-12-17)

Scope: existing V2 application, development branch only. No paid video or speech generation, no new Railway services, and no approved media replaced.

## Verified
- Local Windows Node 26 / Edge headless browser in an isolated test profile. Development bundle and TypeScript validation passed.
- Seven selected exercise/recovery MP4s and matching approved Marcus MP3s retrieved from the existing V2 server; each decoded, video advanced and audio had nonzero signal.
- Source media must be present before bundling to populate Nitro's static asset manifest. Copying an MP3 into .output/public after a build produced HTTP 404; rebuilt with assets in public/media and verified HTTP 200 audio/mpeg. Video range endpoint returned HTTP 206 video/mp4.
- Actual application: select QA preview, start warm-up, observe video and audio readiness gate, clock advance, pause stops clock, resume advances clock.
- Actual application phase boundaries verified by seeding only the disposable browser snapshot near each boundary and letting the ordinary clock advance: warm-up → work, work → next station transition, transition → work, last work → cooldown, cooldown → complete at 19:40. Each seed was reloaded to exercise restoration. QA storage is separate from regular session storage.
- Full state regression: 180s warm-up, 600s work, 280s recovery transitions, 120s cooldown, 15 work intervals; no forced skip or manual viewpoint change during circuit; original strength behavior preserved.
- Synthetic medical clearance was used solely inside disposable automated QA browser profiles; the owner's real clearance was not modified.

## Release decision
QA preview remains explicitly gated (`releaseReady: false`). Successful technical playback does not prove seamless repetition choreography or clinical suitability. Existing clips are about five to six seconds and loop. Some footage depicts standing or foot-braced rowing and boxing with foot movement; require clearance for exact demonstrated movements. No full-duration real-time viewing/listening of all 19:40 was performed, nor was production deployment tested. Do not describe short looping clips as a continuous newly produced workout film.

## Review
On a locally built copy with verified media present before build, visit `/v2?cardio-preview=1`, choose Weighted cardio · QA preview, review the movement restrictions and start only with appropriate medical clearance. Preview storage must never overwrite normal workout history. No changes to live application or its hosting were made.


## Full-duration and candidate review update
- The existing build check now runs the real 19:40 browser test when a push commit includes `[full-cardio-qa]`. The normal smoke test remains unchanged. This tests only existing approved footage and does not approve new media or publish the preview.
- A recovered band pull-apart candidate can be reviewed separately in a private, isolated local build. Put the exact recovered MP4 at `public/media/qa/bandPullApart-review.mp4` (do not commit or publish the unapproved movie or its source URL); build and run `node scripts/test-low-impact-browser-live.mjs --band-review`. The candidate is only selected by the explicit double query `/v2?cardio-preview=1&band-review=1`; it is labelled unapproved. The test demands byte-range support and moving candidate playback in all three band work intervals. Missing media fail closed; the approved source map is unchanged. Record the candidate SHA-256 privately before reviewing and do not mark approved without review.

## 2026-12-19 full-duration verification and Windows fixture
- GitHub Actions run 50514812963: success. Actual browser clock reached 1180 seconds, in exact order through all 32 phases; all baseline build/type/regression checks and 45-second forced-pause recovery also passed. This verifies the approved looped footage circuit, not continuous choreography or medical suitability.
- Private band candidate was staged and decoded on the designated local QA workstation. The private full-session attempt stopped in the warmup when Windows/Edge reported `document.hidden=true`; this was independently reproduced with media-event diagnostics. The paused video and held clock are expected safety behavior. An isolated headless Windows browser with occlusion controls and DevTools focus emulation completed a 45-second continuous diagnostic run; no operating-system power settings or app safety gates changed. Apply these controls **only** to the disposable Windows QA browser. Full candidate session subsequently passed (see below); no new approval or production release.

## Final private candidate playback verification — PASS
- On the designated Ryzen Windows QA workstation, the unchanged private preview build with the Windows-only test fixture completed exactly 1180 active seconds, all 32 ordered phases, all three band candidate work intervals (starting at 300, 600 and 900 seconds), and the cooldown. The runner exited 0 in 1210 wall-clock seconds. Confirmed the candidate was the source of moving playback in each round, with preview history isolated from normal workout history.
- Both approved-media baseline full QA (run 50514812963) and private candidate full QA passed. Regression run 50520345207 passed every scheduled check. The private review launcher verifies candidate digest and loopback video byte range before opening the preview; its check-only validation started and stopped its own server successfully. The exact private candidate and complete test log remain local to the owner's QA workstation; the unapproved asset was not published.
- **Technical QA complete; ready for owner's visual review.** This is a five-movement, three-round circuit using short repeating clips, approved coaching audio, 3-minute warm-up, 14:40 working/transitions and 2-minute cooldown. No complete continuous choreography, real device microphone/lip-sync validation, exercise medical clearance, or production release is represented by these tests. Owner must approve the candidate image/motion before replacing any approved media; keep releaseReady false and protect the live branch until release coordination and suitability review are completed.
