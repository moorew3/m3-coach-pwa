import test from "node:test";
import assert from "node:assert/strict";
import {flexMealPlan,mealPreferences} from "../src/lib/flex-meal-plan.ts";
import {flexMartialPlan} from "../src/lib/flex-martial-plan.ts";
const date="2026-11-29";
const base={nutrition:{},targets:{trainingCal:2401,restCal:2200,protein:181},v2History:[]};
test("meal budgets sum exactly to saved targets",()=>{
 for(const meals of [3,4,5,6]){
  const p=flexMealPlan({...base,flexMealPreferences:{meals,pattern:"mixed"}},date);
  assert.equal(p.meals.length,meals);assert.equal(p.meals.reduce((a,m)=>a+m.calories,0),2401);assert.equal(p.meals.reduce((a,m)=>a+m.protein,0),181);
 }
});
test("rest day uses existing rest target",()=>assert.equal(flexMealPlan({...base,nutrition:{[date]:{trainingDay:false}}},date).target,2200));
test("invalid meal preference safely defaults",()=>assert.deepEqual(mealPreferences({meals:99,pattern:"bad"}),{meals:5,pattern:"mixed"}));
test("inconsistent macro target does not produce budget",()=>assert.equal(flexMealPlan({...base,targets:{trainingCal:100,protein:181}},date).valid,false));
test("plant-based choices and saved free-text restrictions remain visible",()=>{
 const p=flexMealPlan({...base,flexProfile:{foodPreferences:"Dairy free"},flexMealPreferences:{meals:5,pattern:"plant-based"}},date);
 assert.equal(p.preferences,"Dairy free");assert.match(p.meals[0].idea,/plant protein/);assert.match(p.note,/not an allergen filter/);
});
const keys=["boxingStance","guardReset","jab","cross","jabCross"];
const workout={id:"boxing",exercises:keys.map(key=>({id:key,motionKey:key,category:"boxing"}))};
const record=(date,completed)=>({date,workoutId:"boxing",exercises:keys.slice(0,3).map(id=>({id,sets:[{completed}]}))});
test("legacy ambiguous sets and skipped rounds do not earn practice credit",()=>{
 const p=flexMartialPlan({...base,v2History:[record(date,undefined),record(date,false)]},[workout],date);
 assert.equal(p.current.title,"Foundation");assert.equal(p.current.drills[0].practiceDays,0);
});
test("same-day repeated practice does not count as separate practice dates",()=>{
 const p=flexMartialPlan({...base,v2History:[record(date,true),record(date,true)]},[workout],date);
 assert.equal(p.current.title,"Foundation");assert.equal(p.current.drills[0].practiceDays,1);
});
test("two recorded dates advance recommended practice focus, not proficiency",()=>{
 const p=flexMartialPlan({...base,v2History:[record("2026-11-27",true),record(date,true)]},[workout],date);
 assert.equal(p.current.title,"Straight-punch fundamentals");assert.match(p.note,/not evidence of technical proficiency/);
});
test("future or unrelated exercise entries cannot advance practice",()=>{
 const p=flexMartialPlan({...base,v2History:[record("2026-12-01",true),{...record(date,true),workoutId:"unknown"}]},[workout],date);
 assert.equal(p.current.drills[0].practiceDays,0);
});
