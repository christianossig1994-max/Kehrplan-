// Visit status and additional tasks belong to the appointment.
// The visible columns are remembered separately for each house.
let apartmentHouse=null;
let apartmentMode='present';
let apartmentExpanded=false;
const apartmentTaskLabels={defect:'Mangel',acceptance:'Abnahme fällig'};
const apartmentModeButtons={present:'apartmentPresentMode',absent:'apartmentAbsentMode',defect:'apartmentDefectMode',acceptance:'apartmentAcceptanceMode'};

function apartmentRecord(h){
  const record=h.apartmentChecks;
  return record&&record.house===houseKey(h)?record:{house:houseKey(h),units:{},tasks:{}};
}
function apartmentChecks(h){return apartmentRecord(h).units||{};}
function apartmentTasks(h){return apartmentRecord(h).tasks||{};}
function apartmentMarkedUnits(h){return [...new Set([...Object.keys(apartmentChecks(h)),...Object.keys(apartmentTasks(h))])];}
function apartmentCounts(h){
  const values=Object.values(apartmentChecks(h));
  const tasks=Object.values(apartmentTasks(h));
  return {present:values.filter(v=>v==='present').length,absent:values.filter(v=>v==='absent').length,
    defect:tasks.filter(t=>t.defect).length,acceptance:tasks.filter(t=>t.acceptance).length};
}
function apartmentLayout(h){
  const k=houseKey(h);
  const known=data.items.filter(x=>houseKey(x)===k).flatMap(apartmentMarkedUnits);
  const saved=data.apartmentLayouts?.[k]||{};
  function hasSide(s){return known.some(u=>u.endsWith(' '+s));}
  return {middle:saved.middle??hasSide('mittig'),single:saved.single??known.some(u=>!/(?: links| mittig| rechts)$/.test(u))};
}
function apartmentSetColumn(name,visible){
  if(!apartmentHouse||!['middle','single'].includes(name))return;
  data.apartmentLayouts??={};
  data.apartmentLayouts[houseKey(apartmentHouse)]={...apartmentLayout(apartmentHouse),[name]:Boolean(visible)};
  save();renderApartmentVisits();
}
function apartmentFollowupId(h,unit,task){
  const key=[houseKey(h),'Wohnungsbesuch',String(h.id??h.date),unit];
  if(task)key.push(task);
  return JSON.stringify(key);
}
function apartmentUpdateFollowup(h,unit,task,open,text){
  data.followups??={};
  const id=apartmentFollowupId(h,unit,task);
  if(open){
    data.followups[id]={name:h.street+' '+h.nr,street:h.street,nr:h.nr,unit,state:'open',
      text,original:'Wohnungsbesuch am '+h.date+': '+unit+' – '+text,matrixVisit:true};
  }else if(data.followups[id]?.state==='open'){
    data.followups[id].state='ignored';
  }
}
function markApartment(h,unit,mode){
  const units={...apartmentChecks(h)},tasks={...apartmentTasks(h)};
  if(['present','absent'].includes(mode)){
    const next=units[unit]===mode?null:mode;
    if(next)units[unit]=next;else delete units[unit];
    apartmentUpdateFollowup(h,unit,null,next==='absent','Nicht angetroffen');
  }else if(Object.hasOwn(apartmentTaskLabels,mode)){
    const selected={...tasks[unit]};
    if(selected[mode])delete selected[mode];else selected[mode]=true;
    if(Object.keys(selected).length)tasks[unit]=selected;else delete tasks[unit];
    apartmentUpdateFollowup(h,unit,mode,Boolean(selected[mode]),apartmentTaskLabels[mode]);
  }else return;
  h.apartmentChecks={house:houseKey(h),units,tasks};
  save();
}
function apartmentStatusText(h){
  const c=apartmentCounts(h),parts=[];
  if(c.present||c.absent)parts.push(c.present+' angetroffen',c.absent+' nicht da');
  if(c.defect)parts.push(c.defect+' '+(c.defect===1?'Mangel':'Mängel'));
  if(c.acceptance)parts.push(c.acceptance+' Abnahme'+(c.acceptance!==1?'n':''));
  return parts.join(' · ');
}
function openApartmentVisits(h){
  apartmentHouse=h;
  apartmentMode='present';
  apartmentExpanded=apartmentMarkedUnits(h).some(u=>rank(u)>5&&rank(u)<99);
  $('apartmentTitle').textContent=h.street+' '+h.nr;
  $('apartmentDate').textContent=label(h.date);
  $('apartmentSaved').textContent='';
  renderApartmentVisits();
  $('apartmentDialog').showModal();
}
function chooseApartmentMode(mode){
  if(!Object.hasOwn(apartmentModeButtons,mode))return;
  apartmentMode=mode;renderApartmentVisits();
}
function renderApartmentVisits(){
  const h=apartmentHouse;if(!h)return;
  const selected=apartmentChecks(h),tasks=apartmentTasks(h),layout=apartmentLayout(h);
  for(const [mode,id] of Object.entries(apartmentModeButtons)){
    const active=mode===apartmentMode,b=$(id);
    b.setAttribute('aria-pressed',String(active));b.classList.toggle('modeActive',active);
  }
  $('apartmentMiddle').checked=layout.middle;
  $('apartmentSingle').checked=layout.single;
  const sides=[['links','Links'],...(layout.middle?[['mittig','Mitte']]:[]),['rechts','Rechts'],...(layout.single?[['','Ohne']]:[])];
  const hidden=apartmentMarkedUnits(h).filter(u=>(!layout.middle&&u.endsWith(' mittig'))||(!layout.single&&!/(?: links| mittig| rechts)$/.test(u)));
  $('apartmentHidden').textContent=hidden.length?hidden.length+' gespeicherte Wohnungsmarkierung(en) in ausgeblendeten Spalten.':'';
  $('apartmentCount').textContent=apartmentStatusText(h)||'Noch keine Wohnungen markiert';
  const root=$('apartmentGrid');root.style.setProperty('--apartment-cols',String(sides.length));root.replaceChildren();
  const header=el('div','','apartmentRow apartmentHeader');header.append(el('span','Etage'),...sides.map(x=>el('span',x[1])));root.append(header);
  for(const n of [99,...(apartmentExpanded?[12,11,10,9,8,7,6]:[]),5,4,3,2,1,0]){
    const row=el('div','','apartmentRow');row.append(el('strong',n===0?'EG':n===99?'DG':n+'. OG'));
    for(const [side] of sides){
      const unit=quickUnit(n,side),state=selected[unit]||'neutral',flags=tasks[unit]||{};
      const glyph=state==='present'?'✓':state==='absent'?'✕':'–';
      const b=btn('',()=>{
        markApartment(h,unit,apartmentMode);
        $('apartmentSaved').textContent=$('status').textContent;
        renderApartmentVisits();render();
      });
      b.className='apartmentCell '+state;
      b.append(el('span',glyph,'apartmentGlyph'));
      if(flags.defect||flags.acceptance){
        const tags=el('span','','apartmentFlags');
        if(flags.defect)tags.append(el('span','M','apartmentFlag defect'));
        if(flags.acceptance)tags.append(el('span','A','apartmentFlag acceptance'));
        b.append(tags);
      }
      const descriptions=[state==='present'?'angetroffen / erledigt':state==='absent'?'nicht angetroffen':'offen'];
      if(flags.defect)descriptions.push('Mangel');if(flags.acceptance)descriptions.push('Abnahme fällig');
      b.setAttribute('aria-label',unit+' – '+descriptions.join(', '));
      b.setAttribute('aria-pressed',String(apartmentMode==='present'||apartmentMode==='absent'?state===apartmentMode:Boolean(flags[apartmentMode])));
      row.append(b);
    }
    root.append(row);
  }
  $('apartmentExpand').textContent=apartmentExpanded?'Weniger Etagen':'Weitere Etagen';
}
