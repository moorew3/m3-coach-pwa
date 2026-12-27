// Versioned Sarah interface for the existing V2 player. No storage, network,
// paid requests, camera/microphone access, or approval changes.
export const SARAH_WORKOUT_ORIGIN = "https://m3-sarah-voice.cvill4life.chatgpt.site";
const COMMANDS = ["status", "start", "pause", "resume", "next", "stop"] as const;
export type SarahCommand = typeof COMMANDS[number];
export type SarahAction = "start" | "pause" | "select-next";
export type SarahControlState = {
  hydrated: boolean; preview: boolean; allowed: boolean; visible: boolean;
  activated: boolean; circuit: boolean; mediaReady: boolean;
  running: boolean; phase: string; index: number; exerciseCount: number;
  exercise: string; program: string; secondsRemaining: number | null;
};
type Decision = { ok: boolean; note?: string; error?: string; action?: SarahAction };
export function sarahPublicStatus(s: SarahControlState) {
  const mode = s.preview ? "preview" : !s.hydrated ? "waiting" : !s.allowed ? "safety" :
    s.phase === "complete" ? "complete" : !s.running ? (s.phase === "ready" ? "ready" : "paused") :
    s.phase === "rest" || s.phase === "transition" ? "rest" :
    s.circuit && (!s.visible || !s.mediaReady) ? "waiting" : "running";
  return { mode, exercise: s.preview ? "Private review" : s.exercise,
    program: s.preview ? "Not released" : s.program,
    secondsRemaining: s.preview ? null : s.secondsRemaining,
    actualRepsMeasured: false };
}
export function decideSarahCommand(s: SarahControlState, cmd: Exclude<SarahCommand,"status">): Decision {
  if (s.preview) return {ok:false,error:"Private review is controlled only inside Flex."};
  if (!s.hydrated) return {ok:false,error:"Flex is still loading."};
  // Stop or pause must remain available when movement clearance changes.
  if (cmd === "stop" || cmd === "pause") return s.running ?
    {ok:true,action:"pause",note:"Workout paused; history preserved."} :
    {ok:true,note:"Workout is already paused or not started."};
  if (!s.allowed) return {ok:false,error:"Review movement permissions in Flex before continuing."};
  if (s.phase === "complete") return {ok:false,error:"Session complete. Choose the next workout in Flex."};
  if (cmd === "next") {
    if (s.circuit) return {ok:false,error:"Follow-along intervals advance automatically."};
    if (s.index+1 >= s.exerciseCount) return {ok:false,error:"You are at the last movement."};
    if (s.running && (!s.visible || !s.activated)) return {ok:false,error:"Bring Flex into view before changing an active exercise."};
    return {ok:true,action:"select-next",note:"Next exercise selected without logging a completed set."};
  }
  if (s.running) return {ok:true,note:"The workout is already started; check the player status."};
  if (!s.visible || !s.activated) return {ok:false,error:"Open Flex and tap a player control before starting or resuming remotely."};
  return {ok:true,action:"start",note:"Start/resume applied; follow the displayed player status."};
}
export type SarahPlayer = {
  status: () => ReturnType<typeof sarahPublicStatus>;
  command: (cmd: Exclude<SarahCommand,"status">) => Promise<Decision>;
};
export function installSarahWorkoutBridge(root: Window, player: SarahPlayer) {
  const owner = root.opener;
  if (!owner) return () => {};
  const seen = new Set<string>();
  const send = (id:string, result:Decision) => {
    try { owner.postMessage({type:"m3-flex-response",version:1,id,ok:result.ok,
      ...(result.note ? {note:result.note}:{}), ...(result.error?{error:result.error}:{}),
      status:player.status()}, SARAH_WORKOUT_ORIGIN); }
    catch { /* The owner may have closed the window. Never retry a command. */ }
  };
  const onMessage = async (event: MessageEvent) => {
    if (event.source !== owner || event.origin !== SARAH_WORKOUT_ORIGIN) return;
    const m=event.data;
    if (!m || m.type!=="sarah-flex-command" || m.version!==1 ||
        typeof m.id!=="string" || !m.id.length || m.id.length>100 ||
        !COMMANDS.includes(m.command)) return;
    if (seen.has(m.id)) return;
    // Heartbeats are read-only. Do not exhaust the mutation replay budget just
    // because the owner has left both browser windows open.
    if (m.command === "status") {
      try { send(m.id, {ok:true}); }
      catch { send(m.id,{ok:false,error:"Workout status could not be confirmed. Check the player."}); }
      return;
    }
    if (seen.size>=500) {
      try { owner.postMessage({type:"m3-flex-response",version:1,id:m.id,ok:false,error:"Reconnect the workout window."}, SARAH_WORKOUT_ORIGIN); } catch {}
      return;
    }
    seen.add(m.id);
    try { send(m.id,await player.command(m.command)); }
    catch { send(m.id,{ok:false,error:"Workout command could not be confirmed. Check the player."}); }
  };
  root.addEventListener("message",onMessage);
  return () => root.removeEventListener("message",onMessage);
}
