import type { AppState } from "./store";

export type MealPattern = "mixed" | "plant-based";
export type MealPlanPreferences = { meals: number; pattern: MealPattern };
export function mealPreferences(raw?: Partial<MealPlanPreferences>): MealPlanPreferences {
  return { meals: typeof raw?.meals==="number" && Number.isInteger(raw.meals) && raw.meals>=3 && raw.meals<=6 ? raw.meals : 5,
    pattern: raw?.pattern==="plant-based" ? "plant-based" : "mixed" };
}
const distribute = (total:number,count:number)=>Array.from({length:count},(_,i)=>Math.floor(total/count)+(i<total%count?1:0));
const validTarget=(n:number)=>Number.isFinite(n)&&n>0&&n<=10000;
export function flexMealPlan(state:AppState,date:string) {
  const prefs=mealPreferences(state.flexMealPreferences);
  const day=state.nutrition[date];
  const target=day?.trainingDay===false?state.targets.restCal:state.targets.trainingCal;
  const protein=state.targets.protein;
  const valid=validTarget(target)&&validTarget(protein)&&protein*4<=target;
  const kcal=valid?distribute(Math.round(target),prefs.meals):[];
  const grams=valid?distribute(Math.round(protein),prefs.meals):[];
  const labels=prefs.meals===3?["Breakfast","Lunch","Dinner"]:prefs.meals===4?["Breakfast","Lunch","Afternoon meal","Dinner"]:prefs.meals===5?["Breakfast","Mid-morning meal","Lunch","Afternoon meal","Dinner"]:["Breakfast","Mid-morning meal","Lunch","Afternoon meal","Dinner","Evening meal"];
  const mixed=["Eggs or another tolerated protein + oats + fruit","Chicken or tolerated protein + rice + vegetables","Fish or tolerated protein + potatoes + vegetables","Lean meat or tolerated protein + whole grains + fruit","Chicken or tolerated protein + beans + vegetables","Tolerated protein + fruit + whole grains"];
  const plants=["Beans or tolerated plant protein + oats + fruit","Lentils or tolerated plant protein + rice + vegetables","Chickpeas or tolerated plant protein + potatoes + vegetables","Tolerated plant protein + whole grains + fruit","Beans or tolerated plant protein + vegetables + grains","Tolerated plant protein + fruit + whole grains"];
  const preferences=[state.flexFoodPreferences?.avoidCheese !== false ? "No cheese" : "Cheese permitted", state.flexFoodPreferences?.preferLactoseFree !== false ? "Lactose-free preferred (not necessarily dairy-free)" : "No lactose-free preference"].join("; ");
  return {prefs,valid,target,protein,daySelected:Boolean(day),preferences, meals:labels.map((label,i)=>({label,calories:kcal[i]??null,protein:grams[i]??null,idea:(prefs.pattern==="plant-based"?plants:mixed)[i]})),
    note:"Meal budgets divide your existing saved targets, not verified recipe nutrition or a new prescription. Adjust portions using actual food labels. Review every ingredient against allergies, restrictions and dietary preferences; free-text preferences are not an allergen filter."};
}
