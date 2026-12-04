import { useApp,setState,todayKey } from "@/lib/store";
import { dailyCheck,dailyPlan,type DailyCheck } from "@/lib/flex-daily-plan";
import { READY_VIDEO_WORKOUTS } from "@/v2/ready-workout-programs";
export function FlexDailyPlan(){
 const state=useApp(), date=todayKey(), plan=dailyPlan(state,date,READY_VIDEO_WORKOUTS);
 const patch=(change:Partial<DailyCheck>)=>setState(s=>({...s,flexDailyCheck:{...dailyCheck(s.flexDailyCheck,date),...change}}));
 return <section data-testid="flex-daily-plan" className="mt-3 rounded-xl border border-border p-3">
   <h3 className="text-sm font-black">Today's coaching plan</h3>
   <label className="mt-2 block text-xs">Readiness<select aria-label="Daily readiness" className="mt-1 min-h-11 w-full rounded-lg bg-background px-2" value={plan.check.readiness} onChange={e=>patch({readiness:e.target.value as DailyCheck["readiness"]})}><option value="unknown">Not checked</option><option value="ready">Ready to review a workout</option><option value="low-energy">Low energy / recovery</option><option value="symptoms">Concerning symptoms</option></select></label>
   <label className="mt-2 block text-xs">Training focus<select aria-label="Daily training focus" className="mt-1 min-h-11 w-full rounded-lg bg-background px-2" value={plan.check.focus} onChange={e=>patch({focus:e.target.value as DailyCheck["focus"]})}><option value="strength">Strength</option><option value="martial arts">Martial arts</option><option value="conditioning">Conditioning</option><option value="mobility">Mobility</option></select></label>
   <label className="mt-2 block text-xs">Current restrictions / footage<select aria-label="Daily footage lane" className="mt-1 min-h-11 w-full rounded-lg bg-background px-2" value={plan.check.lane} onChange={e=>patch({lane:e.target.value as DailyCheck["lane"]})}><option value="unknown">Choose before training</option><option value="cast">Seated cast recovery (clinician-cleared only)</option><option value="no-cast">No-cast program (if cleared)</option></select></label>
   <p className="mt-3 font-bold text-sm" role="status">{plan.headline}</p><p className="mt-1 text-xs text-muted-foreground">{plan.detail}</p>
   {plan.workoutId&&<a href={"/v2?workout="+encodeURIComponent(plan.workoutId)} className="mt-3 inline-flex min-h-11 items-center rounded-xl bg-primary px-3 text-sm font-bold text-primary-foreground">Review suggested workout</a>}
   <p className="mt-2 text-xs text-muted-foreground">Review any separate Flex video session before starting. Food targets remain in your existing nutrition log.</p>
 </section>
}
