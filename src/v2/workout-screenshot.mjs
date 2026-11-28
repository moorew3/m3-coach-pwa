// Strict parser for the supported dark workout-list screenshot layout. Draft only.
export function parseWorkoutScreenshot(header, body, sourceFile="screenshot") {
  const lines=header.split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
  const title=lines.find(s=>/^Workout\s+[A-Za-z0-9]+\s+(Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)$/i.test(s));
  if(!title)throw Error("Unsupported screenshot heading. Review or use extracted JSON.");
  const [,id,day]=title.match(/^Workout\s+([A-Za-z0-9]+)\s+(\w+)$/i);
  const last=lines.find(s=>/^Last performed:/i.test(s));
  const date=last?.match(/^Last performed:\s*([A-Za-z]{3})\s+(\d{1,2}),\s*(\d{4})$/i);
  const months=["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"];
  const month=date?months.indexOf(date[1].toLowerCase())+1:0;
  let lastPerformed=null;
  if(date&&month){const candidate=`${date[3]}-${String(month).padStart(2,"0")}-${date[2].padStart(2,"0")}`;const parsed=new Date(candidate+"T00:00:00Z");if(!Number.isNaN(parsed.valueOf())&&parsed.toISOString().slice(0,10)===candidate)lastPerformed=candidate;}
  const exercises=[];
  for(const line of body.split(/\r?\n/).map(s=>s.trim()).filter(Boolean)){
    const m=line.match(/^(\d{1,2})\s*[x×*]\s*(.+)$/i);
    if(m){
      const label=m[2].trim();
      const equipment=label.match(/\(([^()]*)\)$/);
      const truncated=/\.{2,}|…/.test(label);
      const name=(equipment?label.slice(0,equipment.index):label.split("(")[0]).trim();
      if(!name)throw Error("Exercise name unreadable.");
      exercises.push({id:`${id}-${exercises.length+1}`,source_label:label,exercise:name,equipment:truncated?null:equipment?.[1]??(name.toLowerCase()==="chin up"?"Bodyweight":null),category:null,sets:Number(m[1]),reps:null,weight:null,rest_seconds:null,flags:truncated?["equipment_truncated"]:[]});
    }else if(/^(Chest|Arms|Shoulders|Legs|Back|Core|Cardio|Full Body|Glutes|Abs)$/i.test(line)&&exercises.length&&exercises.at(-1).category===null){
      exercises.at(-1).category=line;
    }else throw Error("Unrecognized screenshot row: "+line.slice(0,120)+". Review the source instead of dropping it.");
  }
  if(!exercises.length||exercises.some(e=>!e.category))throw Error("Some exercise rows or categories could not be read.");
  return {id,name:title,day,last_performed:lastPerformed,last_performed_source:last??null,source_file:sourceFile,exercises};
}
