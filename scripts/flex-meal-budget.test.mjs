import test from "node:test";
import assert from "node:assert/strict";
import {flexMealPlan,mealPreferences} from "../src/lib/flex-meal-plan.ts";
const date="2026-11-29";
const state={nutrition:{},targets:{trainingCal:2401,restCal:2200,protein:181},flexFoodPreferences:{avoidCheese:true,preferLactoseFree:true,flavor:"plain"}};
test("meal planner preserves existing profile and exact calorie/protein budgets",()=>{
 for(const meals of [3,4,5,6]){
  const p=flexMealPlan({...state,flexMealPreferences:{meals,pattern:"mixed"}},date);
  assert.equal(p.meals.length,meals);assert.equal(p.meals.reduce((n,m)=>n+m.calories,0),2401);assert.equal(p.meals.reduce((n,m)=>n+m.protein,0),181);assert.match(p.preferences,/No cheese/);
 }
});
test("rest day and invalid preferences do not modify stored targets",()=>{
 assert.equal(flexMealPlan({...state,nutrition:{[date]:{trainingDay:false}}},date).target,2200);
 assert.equal(mealPreferences({meals:99}).meals,5);
});
test("no automatic intake logging or allergen guarantee",()=>{
 const p=flexMealPlan(state,date);assert.match(p.note,/not an allergen filter/);assert.deepEqual(state.nutrition,{});
});
