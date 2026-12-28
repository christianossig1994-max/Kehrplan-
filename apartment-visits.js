// The current visit is stored on the appointment. Follow-ups still belong to the house.
let apartmentHouse=null;
let apartmentMode='present';
let apartmentExpanded=false;

function apartmentChecks(h){
  const record=h.apartmentChecks;
  return record&&record.house===houseKey(h)&&record.units?record.units:{};
}
function apartmentCounts(h){
  const values=Object.values(apartmentChecks(h));
  return {present:values.filter(v=>v==='present').length,absent:values.filter(v=>v==='absent').length};
}
function apartmentFollowupId(h,unit){
  return JSON.stringify([houseKey(h),'Wohnungsbesuch',String(h.id??h.date),unit]);
}
function markApartment(h,unit,mode){
  if(!['present','absent'].includes(mode))return;
  const units={...apartmentChecks(h)};
  const next=units[unit]===mode?null:mode;
  if(next)units[unit]=next;else delete units[unit];
  h.apartmentChecks={house:houseKey(h),units};
  data.followups??={};
  const id=apartmentFollowupId(h,unit);
  if(next==='absent'){
    data.followups[id]={name:h.street+' '+h.nr,street:h.street,nr:h.nr,unit,state:'open',
      text:'Nicht angetroffen',original:'Wohnungsbesuch am '+h.date+': '+unit,
      matrixVisit:true};
  }else if(data.followups[id]?.state==='open'){
    // Reversing this visit's absence does not complete unrelated outstanding work.
    data.followups[id].state='ignored';
  }
  save();
}
function apartmentStatusText(h){
  const c=apartmentCounts(h);
  return c.present||c.absent?c.present+' angetroffen · '+c.absent+' nicht da':'';
}
function openApartmentVisits(h){
  apartmentHouse=h;
  apartmentMode='present';
  apartmentExpanded=Object.keys(apartmentChecks(h)).some(u=>rank(u)>5&&rank(u)<99);
  $('apartmentTitle').textContent=h.street+' '+h.nr;
  $('apartmentDate').textContent=label(h.date);
  $('apartmentSaved').textContent='';
  renderApartmentVisits();
  $('apartmentDialog').showModal();
}
function chooseApartmentMode(mode){
  apartmentMode=mode;
  renderApartmentVisits();
}
function renderApartmentVisits(){
  const h=apartmentHouse;
  if(!h)return;
  const selected=apartmentChecks(h);
  const c=apartmentCounts(h);
  $('apartmentPresentMode').setAttribute('aria-pressed',String(apartmentMode==='present'));
  $('apartmentAbsentMode').setAttribute('aria-pressed',String(apartmentMode==='absent'));
  $('apartmentPresentMode').classList.toggle('modeActive',apartmentMode==='present');
  $('apartmentAbsentMode').classList.toggle('modeActive',apartmentMode==='absent');
  $('apartmentCount').textContent=c.present+' angetroffen · '+c.absent+' nicht da';
  const root=$('apartmentGrid');
  root.replaceChildren();
  const header=el('div','','apartmentRow apartmentHeader');
  header.append(el('span','Etage'),...['Links','Mitte','Rechts','Ohne'].map(t=>el('span',t)));
  root.append(header);
  for(const n of [99,...(apartmentExpanded?[12,11,10,9,8,7,6]:[]),5,4,3,2,1,0]){
    const row=el('div','','apartmentRow');
    row.append(el('strong',n===0?'EG':n===99?'DG':n+'. OG'));
    for(const side of quickSides){
      const unit=quickUnit(n,side),state=selected[unit]||'neutral';
      const glyph=state==='present'?'✓':state==='absent'?'✕':'–';
      const b=btn(glyph,()=>{
        markApartment(h,unit,apartmentMode);
        $('apartmentSaved').textContent=$('status').textContent;
        renderApartmentVisits();
        render();
      });
      b.className='apartmentCell '+state;
      b.setAttribute('aria-label',unit+' – '+(state==='present'?'angetroffen':state==='absent'?'nicht angetroffen':'offen'));
      b.setAttribute('aria-pressed',String(state!=='neutral'));
      row.append(b);
    }
    root.append(row);
  }
  $('apartmentExpand').textContent=apartmentExpanded?'Weniger Etagen':'Weitere Etagen';
}
