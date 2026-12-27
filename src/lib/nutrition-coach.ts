/** Evidence-aware nutrition review, using only the existing saved nutrition log.
 * A partial food log, water-only day or weigh-in is never a completed food log.
 * No inferred intake, automatic target changes, health clearance or diagnosis.
 */
import type { AppState, NutritionDay, FoodEntry } from "@/lib/store";

export interface NutritionCoachSnapshot {
  today: {
    date: string; trainingDay: boolean; calories: number; calorieTarget: number;
    protein: number; proteinTarget: number; carbs: number; carbsTarget: number;
    fat: number; fatTarget: number; water: number; waterTarget: number; bodyweight?: number;
  };
  recent: {
    loggedDays: number; foodReviewedDays: number; waterReviewedDays: number;
    avgCaloriePct?: number; avgProteinPct?: number; avgWaterPct?: number;
    weighIns: number; weightDelta?: number;
  };
  headline: string; detail: string; contextLine: string; concern: boolean;
}
const finite = (v: unknown): v is number => typeof v==="number" && Number.isFinite(v) && v>=0;
const positive = (v: unknown): v is number => finite(v) && v>0;
const numeric = (v: unknown) => typeof v==="string" && /^\s*\d+(?:\.\d+)?\s*$/.test(v) && positive(Number(v)) ? Number(v) : undefined;
export function validNutritionDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const d=new Date(date+"T00:00:00Z");
  return Number.isFinite(d.valueOf()) && d.toISOString().slice(0,10)===date;
}
export function previousNutritionDates(date: string, count=7): string[] {
  if (!validNutritionDate(date)) return [];
  const day=Date.parse(date+"T00:00:00Z");
  return Array.from({length:count},(_,i)=>new Date(day-(i+1)*86400000).toISOString().slice(0,10));
}
const fields=["cal","protein","carbs","fat"] as const;
export function foodValuesKnown(entry: FoodEntry): boolean {
  return !!entry && entry.unknownMacros!==true && fields.every(k=>finite(entry[k]));
}
/** Show only known numeric values and keep incomplete data explicitly labelled. */
export function reviewFood(day: NutritionDay) {
  const totals={cal:0,protein:0,carbs:0,fat:0};
  const entries=Array.isArray(day?.entries) ? day.entries : [];
  let incomplete=entries.some(e=>!foodValuesKnown(e));
  for(const entry of entries) for(const key of fields) {
    if (entry && finite(entry[key])) totals[key]+=entry[key];
  }
  if (!fields.every(k=>finite(totals[k]))) {
    incomplete=true;
    for(const k of fields) if(!finite(totals[k])) totals[k]=0;
  }
  return {totals,entries:entries.length,incomplete,canReview:entries.length>0 && !incomplete && totals.cal>0};
}
export function foodLogReviewed(day: NutritionDay): boolean {
  return day?.foodReviewed===true && reviewFood(day).canReview;
}
export function waterLogReviewed(day: NutritionDay): boolean {
  return day?.waterReviewed===true && positive(day.water);
}
/** Updating a reviewed log must reopen that specific review. Review state is
 * metadata on the existing nutrition day, not a new store or second database.
 */
export function invalidateNutritionReviews(before:NutritionDay, after:NutritionDay):NutritionDay {
  const next={...after};
  if (before.entries!==after.entries || !reviewFood(after).canReview) next.foodReviewed=false;
  if (before.water!==after.water || !positive(after.water)) next.waterReviewed=false;
  return next;
}
const emptyDay=():NutritionDay=>({entries:[],water:0,bodyweight:"",trainingDay:true});
const pct=(value:number,target:number):number|undefined=>positive(target) && finite(value) ? value/target : undefined;
const avg=(values:(number|undefined)[])=>{
  const known=values.filter((v):v is number=>finite(v));
  return known.length?known.reduce((a,b)=>a+b,0)/known.length:undefined;
};
export function nutritionCoachSnapshot(s: AppState,date=new Date().toISOString().slice(0,10)):NutritionCoachSnapshot {
  const day=s.nutrition[date]??emptyDay();
  const food=reviewFood(day), totals=food.totals;
  const t=s.targets;
  const calorieTarget=day.trainingDay?t.trainingCal:t.restCal;
  // Seven preceding calendar days, never a partial current day or seven old,
  // nonconsecutive logged days. Food and water denominators are independent.
  const rows=previousNutritionDates(date).reverse().map(d=>s.nutrition[d]).filter((n):n is NutritionDay=>!!n);
  const measured=rows.filter(n=>reviewFood(n).entries>0 || positive(n.water) || numeric(n.bodyweight)!==undefined);
  const reviewedFood=rows.filter(foodLogReviewed);
  const reviewedWater=rows.filter(waterLogReviewed);
  const calRatios=reviewedFood.map(n=>pct(reviewFood(n).totals.cal,n.trainingDay?t.trainingCal:t.restCal));
  const proteinRatios=reviewedFood.map(n=>pct(reviewFood(n).totals.protein,t.protein));
  const waterRatios=reviewedWater.map(n=>pct(n.water,t.water));
  const avgCaloriePct=avg(calRatios),avgProteinPct=avg(proteinRatios),avgWaterPct=avg(waterRatios);
  const weights=measured.map(n=>numeric(n.bodyweight)).filter((v):v is number=>v!==undefined);
  const weightDelta=weights.length>=2?weights[weights.length-1]-weights[0]:undefined;
  let headline="Review your saved nutrition";
  let detail=food.entries===0
    ?"No food is logged for this date. That does not mean you did not eat."
    :food.incomplete
      ?"Some food values are missing. Totals show known logged amounts only; this food log cannot be marked reviewed yet."
      :`Saved entries so far: ${Math.round(totals.cal)} calories and ${Math.round(totals.protein)} g protein. Recorded amounts are not a complete intake assessment.`;
  let concern=false;
  if (calRatios.filter(v=>v!==undefined).length>=3 && avgCaloriePct!==undefined && avgCaloriePct<0.75) {
    headline="Reviewed food logs are below saved calorie targets";
    detail+=` Across ${reviewedFood.length} reviewed food days, recorded calories averaged ${Math.round(avgCaloriePct*100)}% of the applicable current saved targets. Review the records and targets; no intake or recovery conclusion is assumed.`;
    concern=true;
  } else if (proteinRatios.filter(v=>v!==undefined).length>=3 && avgProteinPct!==undefined && avgProteinPct<0.8) {
    headline="Reviewed food logs are below the saved protein target";
    detail+=` Across ${reviewedFood.length} reviewed food days, recorded protein averaged ${Math.round(avgProteinPct*100)}% of the current saved target. Review the records and target before drawing conclusions.`;
    concern=true;
  } else if (waterRatios.filter(v=>v!==undefined).length>=3 && avgWaterPct!==undefined && avgWaterPct<0.7) {
    headline="Reviewed water logs are below the saved water target";
    detail+=` Across ${reviewedWater.length} reviewed water days, recorded cups averaged ${Math.round(avgWaterPct*100)}% of the current saved target. This is not a hydration diagnosis.`;
    concern=true;
  }
  detail+=` Previous 7 calendar days: ${reviewedFood.length} reviewed food, ${reviewedWater.length} reviewed water. Partial, missing and weigh-in-only logs do not count as reviewed intake.`;
  if(weightDelta!==undefined) detail+=` Recorded bodyweight changed ${weightDelta>=0?"+":""}${weightDelta.toFixed(1)} ${s.settings.units} across ${weights.length} weigh-ins; no rate or cause is inferred.`;
  return {
    today:{date,trainingDay:day.trainingDay,calories:totals.cal,calorieTarget,protein:totals.protein,proteinTarget:t.protein,carbs:totals.carbs,carbsTarget:t.carbs,fat:totals.fat,fatTarget:t.fat,water:finite(day.water)?day.water:0,waterTarget:t.water,bodyweight:numeric(day.bodyweight)},
    recent:{loggedDays:measured.length,foodReviewedDays:reviewedFood.length,waterReviewedDays:reviewedWater.length,avgCaloriePct,avgProteinPct,avgWaterPct,weighIns:weights.length,weightDelta},
    headline,detail,contextLine:`${headline}. ${detail}`,concern,
  };
}
