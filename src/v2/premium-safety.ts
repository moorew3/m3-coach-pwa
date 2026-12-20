/** Local safety gate. No medical diagnosis or motion inference. */
export function safetyConcern(message: string): boolean {
  return /\b(?:pain|hurts?|hurting|injur\w*|numb\w*|dizz\w*|faint\w*|swelling|chest pressure|breathless|shortness of breath|cannot breathe|can['’]t breathe)\b/i.test(message);
}

export function movementPermission(
  clearance: "restricted" | "cleared",
  personalized: boolean,
  personalizedValid: boolean,
  safetyHold: boolean,
): boolean {
  if (safetyHold) return false;
  return personalized ? personalizedValid : clearance === "cleared";
}

export const SAFETY_HOLD_KEY = "m3-flex:v2:symptom-hold:v1";
