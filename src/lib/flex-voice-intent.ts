const smallNumber = "(?:\\d{1,3}(?:\\.\\d)?|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty)";
const numeric = new RegExp("^(?:(?:set|make|change) (?:the )?weight (?:to )?"+smallNumber+"(?: pounds?| lbs?)?|(?:i (?:got|did)|log) "+smallNumber+"(?: reps?)?)$","i");
export function flexVoiceIntent(raw:string):{kind:"command"|"conversation"|"ignore";text:string}{
 const clean=raw.trim().replace(/[.!?]+$/,"").trim();
 const addressed=/^(?:(?:hey|okay|ok)\s+)?(?:flex|coach)\b[\s,.:!?-]*/i;
 const directed=addressed.test(clean), text=clean.replace(addressed,"").trim();
 if(!text)return {kind:"ignore",text};
 if(/^(?:pause(?: workout)?|hold on|wait|stop(?: workout)?|end workout)$/i.test(text))return {kind:"command",text:text.toLowerCase()==="stop"?"stop workout":text};
 if(!directed){
   if(/\b(chest pain|can't breathe|cannot breathe|fainting|dizzy|dizziness|numbness|sharp pain)\b/i.test(text))return {kind:"conversation",text};
   return {kind:"ignore",text};
 }
 if(/^(?:start(?: workout)?|resume(?: workout)?|continue(?: workout)?|begin(?: workout)?|next(?: exercise| step| set| move)?|skip(?: exercise)?|previous(?: exercise| set)?|repeat|say that again|set complete|complete (?:the )?set|finished (?:my|the|this) set|done with (?:my|the|this) set|camera on|camera off|mute coach|unmute coach|show (?:me )?(?:the )?(?:demo|movement)|what(?:'s| is) next)$/i.test(text)||numeric.test(text))return {kind:"command",text};
 return {kind:"conversation",text};
}
