import { useEffect, useState } from 'react';
export function ContinuousRange({value,onCommit}:{value:number;onCommit:(n:number)=>void}) {
  const [draft,setDraft]=useState(value);
  useEffect(()=>setDraft(value),[value]);
  const commit=()=>{if(draft!==value)onCommit(draft);};
  return <label>Continuous C1 · {draft.toFixed(2)} nF
    <input aria-label="Continuous Range" type="range" min={Math.log(2.2)} max={Math.log(47)} step="0.001"
      value={Math.log(draft)} onChange={e=>setDraft(Math.exp(Number(e.target.value)))}
      onPointerUp={commit} onPointerCancel={()=>setDraft(value)} onKeyUp={commit} onBlur={commit} />
    <span className="control-sub">Applied on release · structural transition</span>
  </label>;
}
