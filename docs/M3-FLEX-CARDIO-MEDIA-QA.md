# M3 Flex — follow-along and media QA

Baseline: deployed V2 merge af237f456db3d18bf83ebc66ae2ea0d4619b57c4.
No changes to main, approved assets, athlete identity, workout prescriptions,
or public cardio release flag.

## Follow-along feature candidate

The flight-tested state machine is a 19:40 session with 3-minute warm-up,
15 x 40-second work phases, 14 x 20-second transitions and 2-minute cooldown.
Coach audio must use the original Marcus recordings. The new cue scheduler
requests spaced movement/breathing reminders in warm-up and cooldown and form,
ten-second and next-station countdowns, without overlapping instruction.
The clock still holds if matching playback or initial recorded cue fails.
Short source clips loop; they do not constitute a newly produced continuous
cinematic master. This is why public release remains disabled.

## Exercise library

Reviewed demonstrations and independent athletes retain their previous
identity and movement gates. Search results without matching candidates no
longer display an unrelated video. A third index lists existing movements
without a verified matching video, with existing instructions only.
No exercise is approved by appearing in this index.

## Test gates

- Exact cue timing and original 1180-second simulation.
- Production build, TypeScript and prior regressions.
- Real browser 45-second clock/loop pause-recovery.
- Technical inventory: every listed reviewed and candidate clip is loaded
  and played; report resolution/duration/role, matching label and matching
  Marcus audio if available. These checks do not certify technique,
  anatomy, gripping, voice acoustics, or injury suitability.
- Full real-time 1180-second browser test requires exactly 32 ordered
  phases, 17 moving phases with matching source playback (15 work plus
  warm-up/cooldown), no clock regressions, and isolated test storage.
- Record automated results in GitHub Actions artifacts;
  all candidate footage remains quarantined until human visual review.

No new video generation, paid voice calls or external service added.
