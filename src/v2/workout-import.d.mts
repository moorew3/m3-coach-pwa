export type ImportedExercise = {id:string;exercise:string;source_label:string;equipment?:string|null;category?:string|null;sets:number;reps:unknown;weight:unknown;rest_seconds:number|null;flags?:unknown};
export type ImportedWorkout = {id:string;name:string;day?:string;last_performed?:string|null;exercises:ImportedExercise[]};
export type ImportedDraft = {source:{schema:string;workouts:ImportedWorkout[]};exercises:number;sets:number;workouts:number;status:"draft";paidGeneration:false;playable:false};
export function validateImport(input:unknown):ImportedDraft;
export function mediaCandidateKey(e:ImportedExercise):string|null;
