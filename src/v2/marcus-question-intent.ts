import type { TrainerPart } from "./marcus-trainer-audio";

// Narrow intent rules: recorded general instructions must never replace
// dynamic rep counts, medical warnings, camera feedback or injury-specific advice.
export function marcusQuestionPart(question: string): TrainerPart | undefined {
  const q = question.toLowerCase().trim().replace(/^(?:(?:hey|okay|ok)\s+)?flex\b[,.:!?\s-]*/,"").replace(/[?.!]+$/,"").trim();
  if (/\b(?:pain|hurt|hurts|injur\w*|numb\w*|dizzy|faint\w*|can't|cannot|not|breathless|shortness|heavy|weight|reps?|sets?|rest|camera)\b/.test(q)) return undefined;
  if (/^(?:how (?:do|should) i (?:breathe|inhale|exhale)(?: during (?:this|the exercise))?|when (?:do|should) i (?:breathe|inhale|exhale)|explain (?:the )?breathing|breathing cues)$/.test(q)) return "breathing";
  if (/^(?:how (?:do|should) i (?:set up|get into position|position myself)(?: for (?:this|the exercise))?|show me (?:the )?setup|explain (?:the )?setup|setup instructions)$/.test(q)) return "setup";
  if (/^(?:how (?:do|should) i (?:move|perform the movement)|explain (?:the )?movement|movement cues|show me (?:the )?movement)$/.test(q)) return "movement";
  if (/^(?:how (?:do|should) i (?:do|perform) (?:this|the exercise)|explain (?:this|the) exercise|show me (?:the technique|how to do this))$/.test(q)) return "full";
  return undefined;
}
