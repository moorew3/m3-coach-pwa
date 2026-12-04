/** Pure V2 voice router. Full phrases only; incidental speech must not mutate training. */
export function flexVoiceIntent(raw: string): {kind:"command"|"conversation"|"ignore";text:string} {
 const clean=raw.trim().replace(/[.!?]+$/,"").trim();
 const directed=/^(?:(?:hey|okay|ok)\s+)?flex\b[\s,.:!?-]*/i.test(clean);
 const text=clean.replace(/^(?:(?:hey|okay|ok)\s+)?flex\b[\s,.:!?-]*/i,"").trim();
 if(!text)return {kind:"ignore",text};
 if(/^(?:pause(?: workout)?|hold on|stop workout|end workout|finish workout|stop|wait)$/i.test(text))return {kind:"command",text:text.toLowerCase()==="stop"?"stop workout":text};
 if(!directed)return {kind:"ignore",text};
 if(/^(?:start(?: workout)?|resume(?: workout)?|continue(?: workout)?|begin(?: workout)?|next(?: exercise| set| step)?|skip(?: exercise)?|previous(?: exercise| set)?|repeat|say that again|set done|done|complete set|finished set|camera on|camera off|mute coach|unmute coach|show demo|what(?:'s| is) next)$/i.test(text))return {kind:"command",text};
 // Numeric changes must be direct commands, not questions or incidental numbers.
 if(/^(?:set|change|make) (?:the )?weight (?:to )?\d{1,3}(?:\.\d)?(?: pounds?| lbs?)?$/i.test(text) ||
    /^(?:i (?:got|did)|log) \d{1,3}(?: reps?)?$/i.test(text))return {kind:"command",text};
 return {kind:"conversation",text};
}
