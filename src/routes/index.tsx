import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  CheckCircle2,
  ClipboardCheck,
  Glasses,
  Play,
  RotateCcw,
  Undo2,
  X,
  Zap,
} from "lucide-react";
import { NUTRITION_CARD, orderedExercises, planForDay, weekOfDay } from "@/data/program";
import {
  completedCount,
  currentDayNumber,
  dayDateLabel,
  getDay,
  hasActiveSession,
  restartWorkout,
  saveAndExit,
  startWorkoutOnce,
  supersetsOn,
  updateDay,
  useApp,
} from "@/lib/store";

import { COACH_REFERENCE } from "@/data/coach-identity";
import { FlexCoachCommand } from "@/components/FlexCoachCommand";
import { ExerciseLibraryButton } from "@/components/ExerciseLibrary";
import { ReadinessCheck } from "@/components/ReadinessCheck";
import { LEGACY_MODE_KEY } from "@/components/LegacyRouteGate";
import { readRecoveryProgress, safeLocalRecoveryStorage, recoveryTitle, type RecoveryProgress } from "@/lib/recovery-progress";
import { SubstitutionSelect } from "@/components/SubstitutionSelect";
import { SCREENSHOT_WORKOUTS, screenshotMediaReady } from "@/v2/screenshot-workouts";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Today — Arm Growth & Conditioning Tracker" },
      {
        name: "description",
        content:
          "Today's session: readiness check, Mirror Me demos, set tracking, rest timers and a heads-up glasses mode.",
      },
      { property: "og:title", content: "Today — Arm Growth & Conditioning Tracker" },
      {
        property: "og:description",
        content: "Strength, weighted cardio and boxing conditioning with Mirror Me exercise demos.",
      },
    ],
  }),
  component: CleanToday,
});

function CleanToday() {
  const [more, setMore] = useState(false);
  const [saved, setSaved] = useState<{ title: string; sets: number } | null>(null);
  useEffect(() => {
    try {
      const value = JSON.parse(localStorage.getItem("m3-coach-v2-local-session-v1") || "null");
      if (value?.version === 2 && value.savedOn === new Intl.DateTimeFormat("en-CA", { timeZone: "America/Denver", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()) && value?.session?.workout?.title && value.session.phase !== "complete") {
        setSaved({ title: value.session.workout.title, sets: value.session.completedSetIds?.length || 0 });
      }
    } catch { /* Training remains available without saved data. */ }
  }, []);
  return (
    <main data-testid="flex-clean-today" className="mx-auto max-w-3xl px-5 py-7">
      <header className="flex items-center justify-between gap-3">
        <div><p className="text-xs font-bold uppercase tracking-[.25em] text-primary">M3 FLEX COACH</p>
          <h1 className="mt-2 text-3xl font-bold">Let’s get moving, Willie.</h1></div>
        <Link to="/settings" className="tap-target rounded-xl border border-border px-3 text-sm">Settings</Link>
      </header>
      <section className="relative mt-6 overflow-hidden rounded-3xl border border-border bg-card">
        <img src={COACH_REFERENCE} alt="Marcus, your approved personal trainer" className="h-[36dvh] min-h-56 max-h-96 w-full object-contain object-top" />
        <div className="border-t border-border p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-primary">Your personal trainer · Marcus</p>
          <h2 className="mt-2 text-2xl font-bold">{saved ? "Continue your training" : "Your next workout"}</h2>
          <p className="mt-2 text-sm text-muted-foreground">{saved ? `${saved.title} · ${saved.sets} sets completed` : "One exercise at a time. Demonstrations, coaching, sets and rest in one place."}</p>
          <Link to="/v2" data-testid="start-with-marcus" className="tap-target mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 py-4 font-bold text-primary-foreground"><Play className="size-5" />{saved ? "Continue with Marcus" : "Start with Marcus"}</Link>
          <p className="mt-2 text-center text-xs text-muted-foreground">Review your workout before starting.</p>
        </div>
      </section>
      <section className="mt-5 rounded-2xl border border-primary/30 bg-card p-4" data-testid="primary-five-routines">
        <h2 className="text-xl font-bold">Your five strength routines</h2>
        <p className="mt-1 text-xs text-muted-foreground">Original exercise order and set counts. Video coverage is registration only; pending movements remain listed. Confirm reps, rest and clearance before training.</p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          {SCREENSHOT_WORKOUTS.map(w => (
            <a key={w.id} href={"/v2?workout=" + w.id} className="tap-target flex flex-col justify-center rounded-xl border border-border px-4 py-3">
              <span className="font-bold">{w.title}</span>
              <span className="mt-1 text-xs text-muted-foreground">{w.exercises.length} exercises · {w.exercises.reduce((n,e)=>n+e.sets,0)} sets · {screenshotMediaReady(w)}/{w.exercises.length} videos registered</span>
            </a>
          ))}
        </div>
      </section>
      <div className="mt-4 grid grid-cols-2 gap-3">
        <Link to="/recovery" search={{ program: "recovery" }} className="tap-target rounded-2xl border border-border p-4 text-sm font-bold">Optional seated recovery</Link>
        <a href="/v2?focus=1" data-testid="open-hologram-display" className="tap-target rounded-2xl border border-border p-4 text-sm font-bold">Hologram display</a>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">Display mode follows the same workout. Use Samsung Smart View with your connected TV or projector; the physical hologram effect depends on your display hardware.</p>
      <button type="button" aria-expanded={more} onClick={() => setMore(!more)} className="tap-target mt-5 w-full rounded-xl border border-border px-4 text-sm font-semibold">{more ? "Close workout library and tools" : "Workout library and tools"}</button>
      {more && <div data-testid="flex-existing-tools"><Link to="/nutrition" className="tap-target mt-3 flex items-center justify-center rounded-xl border border-border text-sm font-bold">Nutrition</Link><a href="/recovery-coach/bench-core/index.html" className="tap-target mt-3 flex items-center justify-center rounded-xl border border-border text-sm font-bold">Seated bench core A/B</a><Today /></div>}
    </main>
  );
}

function Today() {
  const state = useApp();
  const navigate = useNavigate();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const day = mounted ? currentDayNumber(state) : 1;
  const plan = planForDay(day);
  const log = getDay(state, day);
  const useSS = supersetsOn(state, day);
  const list = orderedExercises(day, useSS);
  const [checking, setChecking] = useState(false);
  const [startChoice, setStartChoice] = useState(false);
  const [avatarOpen, setAvatarOpen] = useState(false);
  const [navError, setNavError] = useState("");
  const [legacyGateOpen, setLegacyGateOpen] = useState(false);
  const [legacyRiskConfirmed, setLegacyRiskConfirmed] = useState(false);
  const [legacyModeAllowed, setLegacyModeAllowed] = useState(false);
  const [recoverySession, setRecoverySession] = useState<RecoveryProgress | null>(null);
  useEffect(() => {
    const refresh = () => setRecoverySession(readRecoveryProgress(safeLocalRecoveryStorage()));
    refresh();
    window.addEventListener("focus", refresh);
    window.addEventListener("pageshow", refresh);
    return () => {
      window.removeEventListener("focus", refresh);
      window.removeEventListener("pageshow", refresh);
    };
  }, []);

  const doneSets = list.reduce(
    (n, e) => n + (log.exercises[e.id]?.sets.filter((s) => s.done).length ?? 0),
    0,
  );
  const totalSets = list.reduce((n, e) => n + e.sets, 0);
  const started = doneSets > 0 && !log.completed;
  const allResolved =
    list.length === 0 ||
    list.every((e) => {
      const el = log.exercises[e.id];
      return !!el && (el.skipped === true || el.complete === true);
    });
  const ready = !!log.readiness;

  const go = (path: string, to: "/workout/$day" | "/coach/$day") => {
    setNavError("");
    try {
      const r = navigate({ to, params: { day: String(day) } }) as unknown as Promise<void>;
      if (r && typeof (r as Promise<void>).catch === "function") {
        r.catch(() => {
          if (typeof window !== "undefined") window.location.assign(path);
        });
      }
    } catch {
      if (typeof window !== "undefined") window.location.assign(path);
      else setNavError("Could not open Coach Mode. Please try again.");
    }
    if (typeof window !== "undefined") {
      window.setTimeout(() => {
        if (window.location.pathname !== path) window.location.assign(path);
      }, 1200);
    }
  };

  const openWorkout = () => go(`/workout/${day}`, "/workout/$day");
  const openCoach = () => go(`/coach/${day}`, "/coach/$day");
  const launchLegacyCoach = () => {
    if (log.completed) return openCoach();
    if (hasActiveSession(state, day)) return setStartChoice(true);
    if (!ready) return setChecking(true);
    startWorkoutOnce(day);
    openCoach();
  };
  const requestLegacyCoach = () => {
    if (!legacyModeAllowed && !log.completed) {
      setLegacyRiskConfirmed(false);
      setLegacyGateOpen(true);
      return;
    }
    launchLegacyCoach();
  };

  return (
    <main className="px-4 pt-6">
      <header className="mb-4">
        <p className="text-sm font-semibold uppercase tracking-widest text-primary">
          Willie Moore III
        </p>
        <h1 className="text-3xl font-bold">Arm Growth &amp; Conditioning</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Day {day} · Week {weekOfDay(day)} · {plan.weekday} · {plan.title}
          {mounted ? ` · ${dayDateLabel(state, day)}` : ""}
        </p>
      </header>

      <section className="mb-5 overflow-hidden rounded-3xl border border-cyan-300/35 bg-[#030b13] p-4 text-white"
        data-testid="m3-immersive-launcher">
        <div className="flex items-center gap-4">
          <img src={COACH_REFERENCE} alt="Approved original Marcus coach" loading="eager"
            className="h-24 w-20 shrink-0 rounded-xl object-cover object-top" />
          <div className="min-w-0">
            <p className="text-[10px] font-black uppercase tracking-[.2em] text-cyan-300">M3 FLEX · MARCUS</p>
            <h2 className="text-xl font-black">Your trainer. One screen.</h2>
            <p className="mt-1 text-xs text-white/70">Full-screen coaching, voice, and workouts. Secondary controls stay out of the way.</p>
          </div>
        </div>
        <a href="/v2?focus=1" data-testid="open-marcus-focus"
          className="mt-4 flex min-h-14 items-center justify-center rounded-xl bg-cyan-300 px-4 text-center text-base font-black text-black">
          Open Marcus — Full Screen
        </a>
        <p className="mt-2 text-[11px] text-white/50">
          Projection-ready 2D preview. The approved interactive 3D Marcus model is not finished.
        </p>
      </section>
      <FlexCoachCommand />

      <section data-testid="m3-unified-workout-picker" className="surface-card mb-5 rounded-2xl p-4">
        <h2 className="text-xl font-bold">M3 FLEX · Choose your workout</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Choose regular training or a separate cast recovery workout. The two never share exercise, warm-up, rest or cooldown footage.
        </p>
        <div className="mt-3 grid gap-2 sm:grid-cols-2" data-testid="video-ready-cast-nocast-programs">
          <a href="/v2?workout=ready-cast-a" className="tap-target flex min-h-16 flex-col items-center justify-center rounded-xl border-2 border-cyan-300 bg-cyan-300/15 px-3 py-3 text-center text-base font-black text-cyan-100">
            CAST WORKOUTS
            <span className="mt-1 text-xs font-medium">Seated upper body · left cast supported</span>
          </a>
          <a href="/v2?workout=ready-no-cast-push" className="tap-target flex min-h-16 flex-col items-center justify-center rounded-xl border-2 border-amber-300 bg-amber-300/10 px-3 py-3 text-center text-base font-black text-amber-100">
            NO CAST WORKOUTS
            <span className="mt-1 text-xs font-medium">Original strength &amp; boxing · clearance required</span>
          </a>
        </div>
        <section className="mt-4 rounded-xl border border-amber-300/30 p-3" data-testid="five-imported-routines">
          <h3 className="text-sm font-black">Your original routines · regular training</h3>
          <p className="mt-1 text-xs text-muted-foreground">All five screenshot routines, exact exercise order and sets. Unavailable matching videos are explicitly marked pending.</p>
          <div className="mt-2 grid gap-2 sm:grid-cols-2">
            {["Workout A Monday","Workout B Wednesday","Workout C Friday","1 Fast Mass","2 Fast Mass"].map((title,i)=><a key={title} href={"/v2?workout="+["imported-workout-a","imported-workout-b","imported-workout-c","imported-fast-mass-1","imported-fast-mass-2"][i]} className="tap-target rounded-xl border border-border px-3 py-3 text-sm font-bold">{title}</a>)}
          </div>
        </section>
        <p className="mt-2 text-xs text-muted-foreground">Both open one real Coach/Hologram interface, with filmed exercises, sets, rest and approved Marcus English guidance. Empty video stages are excluded.</p>
        <details className="mt-3 rounded-xl border border-border p-3">
          <summary className="cursor-pointer text-sm font-bold">More workouts, saved sessions &amp; video review</summary>
        <div className="mt-3 grid gap-2 sm:grid-cols-3">
          <a href="/v2?workout=ready-no-cast-push" data-testid="open-m3-flex-movie"
            className="tap-target flex min-h-14 items-center justify-center rounded-xl border-2 border-lime-400 bg-lime-400/20 px-3 text-center text-sm font-black text-lime-100">
            Regular coach workout · Shared screen
          </a>
          <a href="/v2?workout=ready-no-cast-push&focus=1" data-testid="open-m3-flex-continuous"
            className="tap-target flex min-h-14 items-center justify-center rounded-xl border border-cyan-400 bg-cyan-400/10 px-3 text-center text-sm font-bold text-cyan-100">
            Regular hologram workout · Shared screen
          </a>
          <a href="/playable/#review" data-testid="open-m3-flex-approvals"
            className="tap-target flex min-h-14 items-center justify-center rounded-xl border border-amber-400 bg-amber-400/10 px-3 text-center text-sm font-bold text-amber-100">
            ✓ Approve / Disapprove Videos
          </a>
        </div>
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <Link to="/v2" data-testid="open-existing-v2" className="tap-target flex items-center justify-center rounded-xl border-2 border-accent bg-accent/15 px-3 text-center text-sm font-bold text-accent">
            Open M3 Coach V2 · Visual workout
          </Link>
          <Link to="/basketball" data-testid="open-live-basketball" className="tap-target flex min-h-14 items-center justify-center rounded-xl border border-cyan-500/60 bg-cyan-500/10 px-3 text-center text-sm font-bold text-cyan-200">
            Basketball · Live camera technique
          </Link>
          <p className="col-span-full mt-1 text-xs font-black uppercase tracking-wide text-cyan-200">Cast recovery workouts only</p>
          <Link to="/recovery" search={{ program: "recovery" }}
            className="tap-target flex items-center justify-center rounded-xl bg-primary px-3 text-center text-sm font-bold text-primary-foreground">
            Recovery · 5 approved moves
          </Link>
          <Link to="/recovery" search={{ program: "A" }}
            className="tap-target flex items-center justify-center rounded-xl border border-primary px-3 text-center text-sm font-bold">
            Workout A · Dumbbells &amp; boxing scenes
          </Link>
          <Link to="/recovery" search={{ program: "B" }}
            className="tap-target flex items-center justify-center rounded-xl border border-primary px-3 text-center text-sm font-bold">
            Workout B · INNSTAR &amp; arms
          </Link>
          <p className="col-span-full mt-1 text-xs font-black uppercase tracking-wide text-amber-200">Regular workout library</p>
          <button type="button" onClick={requestLegacyCoach}
            className="tap-target rounded-xl border border-border bg-elevated px-3 text-center text-sm font-bold">
            Original weekly strength &amp; cardio
          </button>
        </div>
        <Link to="/recovery" search={{ program: "recovery" }}
          className="mt-3 block text-center text-sm font-semibold text-primary">
          Open your complete approved/review scene library
        </Link>
        </details>
        {recoverySession && (
          <div data-testid="m3-recovery-saved-progress" className="mt-3 rounded-xl border border-primary/50 bg-primary/10 p-3">
            <p className="text-sm font-bold">Resume {recoveryTitle(recoverySession.program)} in this app</p>
            <p className="mt-1 text-xs text-muted-foreground">
              {recoverySession.completedSteps} timed demonstration stages saved · Set {recoverySession.workRound} of {recoverySession.targetRounds}
              {" · "}No actual reps or medical clearance inferred
            </p>
            <Link to="/recovery" search={{ program: recoverySession.program }}
              className="tap-target mt-2 flex items-center justify-center rounded-lg bg-primary px-3 text-sm font-bold text-primary-foreground">
              Continue your saved Recovery Coach session
            </Link>
          </div>
        )}
        <p className="mt-2 text-xs text-muted-foreground">
          Training requires exercise-specific medical clearance. Historical
          standing workouts remain behind their safety acknowledgement.
          Rendered drafts are viewable but not silently treated as approved.
        </p>
      </section>

      <section className="surface-card relative mb-5 overflow-hidden rounded-2xl">
        <button
          type="button"
          onClick={() => setAvatarOpen(true)}
          className="block w-full"
          aria-label="View full motivation image"
        >
          <img
            src={COACH_REFERENCE}
            alt="The approved coach training in the gym"
            className="mx-auto max-h-64 w-full object-contain"
            loading="eager"
          />
        </button>
        <p className="absolute inset-x-0 bottom-0 bg-background/55 p-2 text-center text-sm font-bold uppercase leading-tight tracking-wide backdrop-blur-sm">
          If you want it, <span className="text-primary">get off your ass and get it!</span>
        </p>
      </section>

      {avatarOpen && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-background/98 backdrop-blur"
          role="dialog"
          aria-modal="true"
          aria-label="Motivation image"
        >
          <div className="flex justify-end p-3">
            <button
              type="button"
              aria-label="Close image"
              onClick={() => setAvatarOpen(false)}
              className="grid size-11 place-items-center rounded-lg bg-primary text-primary-foreground"
            >
              <X className="size-5" />
            </button>
          </div>
          <div className="flex-1 overflow-auto p-3">
            <img
              src={COACH_REFERENCE}
              alt="The approved coach training in the gym"
              className="mx-auto h-auto w-full object-contain"
            />
          </div>
        </div>
      )}

      <section className="surface-card rounded-2xl p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-2xl font-bold">{plan.title}</h2>
            <p className="text-sm text-accent">{plan.focus}</p>
          </div>
          {log.completed && <CheckCircle2 className="size-7 shrink-0 text-success" />}
        </div>
        <p className="mt-2 text-sm text-muted-foreground">{plan.summary}</p>

        <div className="mt-4 grid gap-2">
          <ExerciseLibraryButton label="Exercise demo library" />
          <Link
            to="/glasses"
            search={{ day }}
            className="tap-target flex w-full items-center justify-center gap-2 rounded-xl border-2 border-primary bg-primary/10 px-4 text-base font-bold uppercase tracking-wide text-primary"
          >
            <Glasses className="size-5" aria-hidden /> Glasses mode
          </Link>
        </div>

        {plan.type !== "measure" && list.length > 0 && (
          <>
            <div className="mt-4 h-2 overflow-hidden rounded-full bg-muted">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${totalSets ? (doneSets / totalSets) * 100 : 0}%` }}
              />
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              {doneSets} / {totalSets} sets logged
            </p>

            {ready && (
              <p className="mt-2 flex items-center gap-1 text-xs text-success">
                <ClipboardCheck className="size-4" aria-hidden /> Readiness check done · energy{" "}
                {log.readiness?.energy}/5
              </p>
            )}

            {started && (
              <div className="mt-4 rounded-xl border border-accent/40 bg-accent/10 p-3">
                <p className="text-sm font-bold uppercase tracking-wide text-accent">
                  Workout in progress
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {doneSets} of {totalSets} sets logged
                  {log.savedIncomplete ? " · saved as incomplete" : ""}
                </p>
                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={requestLegacyCoach}
                    className="tap-target rounded-xl bg-primary text-xs font-bold uppercase text-primary-foreground"
                  >
                    Resume coached session
                  </button>
                  <button
                    type="button"
                    onClick={openWorkout}
                    className="tap-target rounded-xl bg-elevated text-xs font-bold uppercase"
                  >
                    Review workout
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartChoice(true)}
                    className="tap-target rounded-xl bg-elevated text-xs font-bold uppercase"
                  >
                    Start over
                  </button>
                  <button
                    type="button"
                    onClick={() => saveAndExit(day, true)}
                    className="tap-target rounded-xl border border-border bg-card text-xs font-bold uppercase"
                  >
                    End &amp; save incomplete
                  </button>
                </div>
                <p className="mt-2 text-[11px] text-muted-foreground">
                  Resuming opens the exact set you left on. The clock stays paused until you press
                  play.
                </p>
              </div>
            )}

            <div
              role="note"
              data-testid="seated-program-warning"
              className="mt-4 rounded-xl border border-accent/50 bg-accent/10 p-3 text-xs leading-relaxed text-foreground"
            >
              <p className="font-bold">Seated-only workout review still required</p>
              <p className="mt-1">
                This legacy weekly program includes standing, stepping and kicking movements.
                It has not been fully converted or cleared for foot-cast seated-only training.
                Do not use its standing exercises during seated-only recovery.
              </p>
              <a className="mt-2 inline-block font-bold underline underline-offset-4" href="/recovery-coach/index.html">
                Open reviewed seated recovery clips
              </a>
            </div>

            <a
              href="/recovery-coach/index.html"
              data-testid="seated-recovery-start"
              className="tap-target mt-3 flex w-full items-center justify-center gap-2 rounded-xl border-2 border-accent bg-accent/15 px-3 py-3 text-center text-sm font-black uppercase leading-snug text-accent"
            >
              <Play className="size-5 shrink-0" aria-hidden />
              ▶ Marcus Guided Flex · 7 approved animated scenes
            </a>
            <p className="mt-1 text-center text-[11px] text-muted-foreground">
              Marcus leads your approved seated sequence with the original voice,
              moving Flex avatar, timed sets and rest. Clinician clearance is
              required; Workout A/B animations are still being completed.
            </p>

            <a
              href="/v2?workout=core-foundation"
              data-testid="bench-core-workouts"
              className="tap-target mt-3 flex w-full items-center justify-center rounded-xl border border-accent/70 bg-elevated px-4 py-3 text-center text-sm font-bold text-accent"
            >
              Bench-Supported Core A &amp; Core B · Timed workouts
            </a>
            <p className="mt-1 text-center text-[11px] text-muted-foreground">
              Separate core and abdominal-bracing circuits with real sets, rest and tracking.
              Text-only until exercise footage and Marcus coaching are approved.
              Clinician clearance for cast positioning and core movements is required.
            </p>

            <button
              type="button"
              onClick={requestLegacyCoach}
              data-testid="legacy-workout-start"
              className="tap-target mt-4 flex w-full items-center justify-center gap-2 rounded-xl bg-primary px-3 py-3 text-center text-base font-bold uppercase leading-tight tracking-wide text-primary-foreground"
            >
              {started ? (
                <RotateCcw className="size-5 shrink-0" />
              ) : (
                <Play className="size-5 shrink-0" />
              )}
              {log.completed
                ? "Coach Mode — review session"
                : started
                  ? "Resume Coach Mode"
                  : "Coach Mode — Train with Coach"}
            </button>
            {navError && (
              <p className="mt-2 rounded-xl bg-destructive/15 p-2 text-center text-xs font-semibold text-destructive">
                {navError}
              </p>
            )}
            <p className="mt-2 text-center text-xs text-muted-foreground">
              Your coach guides sets, rest and form, with reviewed exercise demonstrations from your coach and workout partners.
            </p>

            <button
              type="button"
              onClick={openWorkout}
              className="tap-target mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-elevated text-sm font-semibold"
            >
              <ClipboardCheck className="size-4" aria-hidden /> Manual workout log
            </button>

            <button
              type="button"
              onClick={() => updateDay(day, (d) => ({ ...d, useSupersets: !useSS }))}
              aria-pressed={useSS}
              className="tap-target mt-3 flex w-full items-center justify-between rounded-xl bg-elevated px-4 text-sm font-semibold"
            >
              <span className="flex items-center gap-2">
                <Zap className="size-4 text-accent" aria-hidden /> Use supersets today
              </span>
              <span
                className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
                  useSS ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground"
                }`}
              >
                {useSS ? "On" : "Off"}
              </span>
            </button>
          </>
        )}

        {plan.type === "measure" && (
          <Link
            to="/progress"
            className="tap-target mt-4 flex w-full items-center justify-center rounded-xl bg-primary text-base font-bold uppercase tracking-wide text-primary-foreground"
          >
            Log final measurements
          </Link>
        )}

        <button
          type="button"
          disabled={!log.completed && !allResolved}
          onClick={() =>
            updateDay(day, (d) => ({
              ...d,
              completed: !d.completed,
              completedAt: d.completed ? undefined : new Date().toISOString(),
            }))
          }
          className="tap-target mt-3 flex w-full items-center justify-center gap-2 rounded-xl border border-border bg-elevated text-sm font-semibold disabled:opacity-40"
        >
          {log.completed ? <Undo2 className="size-5" /> : <CheckCircle2 className="size-5" />}
          {log.completed ? "Undo complete" : "Mark day complete"}
        </button>
        {!log.completed && !allResolved && (
          <p className="mt-2 text-center text-xs text-muted-foreground">
            Complete or skip every exercise to unlock "Mark day complete".
          </p>
        )}
      </section>

      {legacyGateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Legacy standing workout confirmation"
          data-testid="legacy-safety-gate"
          className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-background/95 p-4 backdrop-blur"
        >
          <div className="surface-card w-full max-w-lg rounded-2xl p-5">
            <h2 className="text-xl font-bold">This is not the seated Recovery Coach</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              The historical weekly workout includes squats, steps, kicks, standing
              exercises and foot loading. It is not cleared for training with a
              foot cast or seated-only restrictions. General readiness answers
              do not make these exercises safe.
            </p>
            <a
              href="/recovery-coach/index.html"
              className="tap-target mt-4 flex w-full items-center justify-center rounded-xl bg-primary px-3 text-center text-sm font-bold text-primary-foreground"
            >
              Open approved seated Recovery Coach
            </a>
            <label className="mt-5 flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                className="mt-1 size-5 accent-primary"
                checked={legacyRiskConfirmed}
                onChange={(event) => setLegacyRiskConfirmed(event.target.checked)}
              />
              <span>
                I understand I can bear weight, but this legacy program is
                not individually reviewed for my cast or the specific
                standing, loaded or impact movements it contains.
              </span>
            </label>
            <button
              type="button"
              disabled={!legacyRiskConfirmed}
              data-testid="legacy-acknowledge"
              onClick={() => {
                try {
                  window.sessionStorage.setItem(LEGACY_MODE_KEY, "acknowledged");
                } catch {
                  setNavError("Cannot safely open the old workout in this browser. Use Seated Recovery Coach.");
                  setLegacyGateOpen(false);
                  return;
                }
                setLegacyModeAllowed(true);
                setLegacyGateOpen(false);
                launchLegacyCoach();
              }}
              className="tap-target mt-4 w-full rounded-xl border border-border bg-elevated px-3 text-sm font-bold disabled:opacity-40"
            >
              Continue to legacy workout options
            </button>
            <button
              type="button"
              onClick={() => setLegacyGateOpen(false)}
              className="tap-target mt-2 w-full rounded-xl border border-border bg-card text-sm font-bold"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {checking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Readiness check"
          className="fixed inset-0 z-[60] overflow-y-auto bg-background/95 p-4 backdrop-blur"
        >
          <div className="mx-auto w-full max-w-lg pb-24">
            <ReadinessCheck
              onCancel={() => setChecking(false)}
              onSave={(r) => {
                updateDay(day, (d) => ({ ...d, readiness: r }));
                setChecking(false);
                startWorkoutOnce(day);
                openCoach();
              }}
            />
          </div>
        </div>
      )}

      {startChoice && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Unfinished workout"
          className="fixed inset-0 z-[60] flex items-end justify-center bg-background/80 p-4 backdrop-blur"
        >
          <div className="surface-card w-full max-w-lg rounded-2xl p-5">
            <h2 className="text-xl font-bold">You have an unfinished workout</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Day {day} · {doneSets} of {totalSets} sets logged. Pick up where you left off or start
              a brand-new session.
            </p>
            <div className="mt-5 space-y-2">
              <button
                type="button"
                onClick={() => {
                  setStartChoice(false);
                  openCoach();
                }}
                className="tap-target w-full rounded-xl bg-primary text-sm font-bold uppercase text-primary-foreground"
              >
                Resume existing workout
              </button>
              <button
                type="button"
                onClick={() => {
                  restartWorkout(day);
                  setStartChoice(false);
                  openCoach();
                }}
                className="tap-target w-full rounded-xl bg-elevated text-sm font-bold uppercase"
              >
                Start a new session
              </button>
              <button
                type="button"
                onClick={() => setStartChoice(false)}
                className="tap-target w-full rounded-xl border border-border bg-card text-sm font-bold uppercase"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {list.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-bold uppercase tracking-wide">Today's exercises</h2>
          <ul className="space-y-3">
            {list.map((e) => {
              const el = log.exercises[e.id];
              const blank = Array.from({ length: e.sets }, () => ({
                reps: "",
                weight: "",
                done: false,
              }));
              const ready =
                el?.skipped === true ||
                (!!el && el.sets.length > 0 && el.sets.every((s) => s.done));
              const done = !!el && (el.skipped === true || el.complete === true);
              const patch = (extra: Record<string, unknown>) =>
                updateDay(day, (d) => ({
                  ...d,
                  exercises: {
                    ...d.exercises,
                    [e.id]: { ...(d.exercises[e.id] ?? { sets: blank }), ...extra },
                  },
                }));
              return (
                <li
                  key={e.id}
                  className={`surface-card rounded-2xl p-4 ${done ? "opacity-80 ring-1 ring-success/40" : ""}`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className={`text-base font-bold ${done ? "text-success" : ""}`}>
                      {e.name}
                    </h3>
                    {el?.skipped ? (
                      <span className="text-xs text-muted-foreground">Skipped</span>
                    ) : (
                      el?.complete && (
                        <span className="text-xs font-bold text-success">Complete</span>
                      )
                    )}
                  </div>
                  {useSS && e.superset && (
                    <span className="mt-1 inline-flex items-center gap-1 rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                      <Zap className="size-3" aria-hidden /> Pair {e.superset} · {e.supersetSlot}
                    </span>
                  )}
                  <p className="text-sm text-muted-foreground">
                    {e.sets} × {e.reps} · {e.target}
                  </p>
                  {useSS && e.superset && e.supersetWarning && (
                    <p className="mt-2 rounded-xl bg-destructive/10 p-2 text-[11px] font-semibold text-destructive">
                      {e.supersetWarning}
                    </p>
                  )}
                  <SubstitutionSelect
                    exercise={e}
                    value={el?.replacedWith}
                    onChange={(v) => patch({ replacedWith: v })}
                  />
                  <button
                    type="button"
                    onClick={() => patch({ complete: !el?.complete, skipped: false })}
                    disabled={!ready && !el?.complete}
                    className={`tap-target mt-3 w-full rounded-xl text-sm font-bold uppercase ${
                      el?.complete
                        ? "bg-elevated text-muted-foreground"
                        : "bg-success/25 text-success disabled:bg-muted disabled:text-muted-foreground"
                    }`}
                  >
                    {el?.complete ? "Reopen exercise" : "Exercise Complete"}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section className="surface-card mt-6 rounded-2xl p-4">
        <h2 className="text-lg font-bold uppercase tracking-wide text-accent">
          {NUTRITION_CARD.title}
        </h2>
        <ul className="mt-2 space-y-2 text-sm">
          {NUTRITION_CARD.points.map((p) => (
            <li key={p} className="flex gap-2">
              <span className="text-accent">•</span>
              <span>{p}</span>
            </li>
          ))}
        </ul>
      </section>

      <p className="mt-6 text-center text-xs text-muted-foreground">
        {completedCount(state)} sessions complete
      </p>
    </main>
  );
}
