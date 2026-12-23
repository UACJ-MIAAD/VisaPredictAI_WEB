import type {VisaPanelRow} from "../../lib/data/panel-core";

/** Sorted rows of one series with the absent calendar months filled in, written
 * independently of the component so the two can disagree. */
export function continuous(rows:VisaPanelRow[]):VisaPanelRow[]{
  const sorted=[...rows].sort((a,b)=>a.bulletinMonth.localeCompare(b.bulletinMonth));
  const out:VisaPanelRow[]=[];
  for(const row of sorted){
    while(out.length){
      const next=new Date(out.at(-1)!.bulletinMonth+"-01T00:00:00Z");next.setUTCMonth(next.getUTCMonth()+1);
      const month=next.toISOString().slice(0,7);
      if(month>=row.bulletinMonth)break;
      out.push({...row,bulletinMonth:month,status:"MISSING",priorityDate:null,daysSinceBase:null,movement:null});
    }
    out.push(row);
  }
  return out;
}

export const observation=(r:VisaPanelRow|undefined,en=false)=>!r?(en?"No observation":"Sin observación")
  :r.status==="C"?"Current":r.status==="U"?(en?"Unavailable":"No disponible")
  :r.status==="MISSING"?(en?"No record":"Sin registro"):r.priorityDate??(en?"No observation":"Sin observación");
