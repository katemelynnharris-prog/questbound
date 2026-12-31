/* Annual story and shared real-world milestones. Existing XP campaign is independent. */
const QB_DAWN_YEAR=2027;
const QB_DAWN_ART=['dawnward-awakening.webp','dawnward-wilds.webp','dawnward-kingdom.webp','dawnward-homecoming.webp'];
function qbDawnwardChapterOpen(i,rows){return i===0||Array.from({length:i},(_,j)=>13+j).every(n=>qbDawnwardSlotEarned(n,rows))}
function qbDawnwardArtIndex(rows){let i=0;while(i<3&&qbDawnwardChapterOpen(i+1,rows))i++;return i}
function qbDawnwardChapterArt(i){return `<div class="qb-dawn-chapter-art" aria-hidden="true"><img src="./assets/${QB_DAWN_ART[i]}" alt="" loading="lazy" decoding="async"></div>`}
function qbDawnwardFrameCheck(){const image=new Image();image.onload=()=>document.body.classList.add('qb-dawn-frame-ready');image.src='./assets/dawnward-portrait-frame.webp'}
qbDawnwardFrameCheck();
const QB_DAWN_CHAPTERS=[
 {title:'I · The Awakening',story:'At the edge of the old kingdom, two travelers find an abandoned stronghold. The hearth is cold and the road overgrown, but the land is fertile. They begin with small, steady acts: tending the home, sharpening their skills and laying a foundation.',event:'The hearth is lit. A place once forgotten becomes a home again.'},
 {title:'II · Beyond the Wilds',story:'With the stronghold restored, the pair venture beyond its walls. They cross old roads, practice their craft and gather what the next season will require.',event:'New paths open, and the travelers return with stories, knowledge and resources.'},
 {title:'III · The Rising Kingdom',story:'The work of many months begins to bear fruit. The pair turn their attention to the ambitions that once seemed beyond their reach, building patiently toward something lasting.',event:'The banners rise over a thriving stronghold. The work is becoming a legacy.'},
 {title:'IV · The Homecoming',story:'As the year draws toward its close, the travelers bring their unfinished work to completion. They gather at the hearth to remember the trials they overcame and celebrate what they have built together.',event:'The gates stand open. The kingdom is flourishing, and a new adventure awaits.'}
];
const QB_DAWN_MONTHS=['January','February','March','April','May','June','July','August','September','October','November','December'];
let qbDawnwardRows=null,qbDawnwardError='',qbDawnwardGuild=null,qbDawnwardLoading=false,qbDawnwardBusy=false;
function qbDawnwardMonthlyDone(row){return !!row&&!!String(row.objective||'').trim()&&Number(row.progress)>=Number(row.target)&&Number(row.target)>0}
function qbDawnwardSlotEarned(slot,rows){
 if(slot<=12)return qbDawnwardMonthlyDone(rows.find(r=>r.slot===slot));
 const lo=slot===17?1:(slot-13)*3+1,hi=slot===17?12:lo+2;
 return Array.from({length:hi-lo+1},(_,i)=>lo+i).every(n=>qbDawnwardMonthlyDone(rows.find(r=>r.slot===n)));
}
function qbDawnwardRow(slot,rows){return rows.find(r=>r.slot===slot)||{slot,objective:'',unit:'',owner_label:'Shared',target:1,progress:0,reward:'',redeemed_at:null,revision:0}}
function qbDawnwardTitle(slot){return slot<=12?QB_DAWN_MONTHS[slot-1]:slot<=16?'Chapter '+(slot-12)+' reward':'Annual victory reward'}
async function qbDawnwardLoad(){
 const guild=state.membership?.guild_id;if(!guild)return;
 if(qbDawnwardLoading)return;
 qbDawnwardLoading=true;
 try{
  const {data,error}=await sb.from('dawnward_milestones').select('slot,objective,unit,owner_label,target,progress,reward,redeemed_at,revision').eq('guild_id',guild).eq('campaign_year',QB_DAWN_YEAR).order('slot');
  if(state.membership?.guild_id!==guild)return;
  qbDawnwardGuild=guild;qbDawnwardRows=error?null:data||[];qbDawnwardError=error?'Annual goal storage is not available yet. Existing Questbound features are unaffected.':'';
 }catch(e){if(state.membership?.guild_id===guild){qbDawnwardGuild=guild;qbDawnwardRows=null;qbDawnwardError='Annual goal storage could not be loaded. Try again.'}}
 finally{qbDawnwardLoading=false}
}
const qbDawnwardCampaignLoadBefore=loadAll;
loadAll=async function(){await qbDawnwardCampaignLoadBefore();await qbDawnwardLoad()};
function qbDawnwardTile(slot,rows){
 const r=qbDawnwardRow(slot,rows),earned=qbDawnwardSlotEarned(slot,rows),status=r.redeemed_at?'Redeemed':earned?'Earned':'Locked';
 const configured=slot>12||!!r.objective.trim(),pct=slot<=12&&configured?Math.min(100,Math.max(0,100*Number(r.progress)/Number(r.target))):earned?100:0;
 return `<article class="qb-dawn-milestone"><div class="qb-dawn-milestone-head"><h3>${esc(qbDawnwardTitle(slot))}</h3><span class="qb-dawn-status ${status.toLowerCase()}">${status}</span></div>${slot<=12?`<b>${esc(r.objective||'Choose your goal')}</b><p>${esc(r.owner_label)}${configured?' · '+esc(fmt(r.progress))+' / '+esc(fmt(r.target))+' '+esc(r.unit):''}</p><div class="progress slim" role="progressbar" aria-label="Goal progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><span style="width:${pct}%"></span></div>`:''}<p class="qb-dawn-reward"><b>Reward:</b> ${esc(r.reward||'Not selected yet')}</p>${!r.redeemed_at?`<div class="qb-inline-actions"><button type="button" class="mini ghost" data-dawn-edit="${slot}">${slot<=12?'Edit goal & reward':'Choose reward'}</button>${slot<=12&&configured?`<button type="button" class="mini" data-dawn-progress="${slot}">Log progress</button>`:''}${earned&&r.reward.trim()?`<button type="button" class="mini" data-dawn-redeem="${slot}">Mark redeemed</button>`:''}</div>`:'<p class="fine">Redeemed reward recorded in your campaign.</p>'}</article>`;
}
function qbDawnwardBoard(){
 const rows=qbDawnwardGuild===state.membership?.guild_id?qbDawnwardRows:null;
 if(!rows)return `<section class="card qb-dawn-board"><p class="eyebrow">THE 2027 CAMPAIGN</p><h1>The Dawnward Campaign</h1><p>${esc(qbDawnwardError||'Loading shared goals…')}</p><button type="button" class="ghost" data-dawn-retry>Retry</button></section>`;
 const count=Array.from({length:12},(_,i)=>i+1).filter(n=>qbDawnwardSlotEarned(n,rows)).length;
 return `<section class="card qb-dawn-board"><p class="eyebrow">THE 2027 CAMPAIGN · SHARED ADVENTURE</p><h1>The Dawnward Campaign</h1><p>Build a flourishing stronghold together, one real-life accomplishment at a time.</p><p><b>${count} / 12 monthly goals completed</b></p><div class="progress"><span style="width:${count/12*100}%"></span></div><p class="fine">Set one measurable goal for each month. Goals and reward choices are shared with your guild. Progress is logged manually; it does not award extra XP or alter the existing XP campaign. Completing all three monthly goals earns that chapter's reward and opens the next story.</p></section>${QB_DAWN_CHAPTERS.map((ch,i)=>{const open=qbDawnwardChapterOpen(i,rows),done=qbDawnwardSlotEarned(13+i,rows);return `<section class="card qb-dawn-chapter">${open?qbDawnwardChapterArt(i):''}<p class="eyebrow">${['JAN – MAR','APR – JUN','JUL – SEP','OCT – DEC'][i]} · ${done?'CHAPTER COMPLETE':open?'STORY UNLOCKED':'STORY LOCKED'}</p><h2>${esc(ch.title)}</h2><p>${esc(open?ch.story:'Complete the preceding chapters to reveal this part of the story.')}</p>${done?`<div class="qb-dawn-event"><b>Story event unlocked</b><p>${esc(ch.event)}</p></div>`:''}<div class="qb-dawn-month-grid">${[1,2,3].map(n=>qbDawnwardTile(i*3+n,rows)).join('')}</div>${qbDawnwardTile(13+i,rows)}</section>`}).join('')}<section class="card qb-dawn-chapter"><p class="eyebrow">THE FINAL CELEBRATION</p><h2>Annual victory</h2>${qbDawnwardTile(17,rows)}</section>`;
}
const qbDawnwardChapterDisclosure=new Map();
function qbDawnwardRender(){
 if(typeof qbClearHomeCampaignBackdropV18==='function')qbClearHomeCampaignBackdropV18();screen.classList.remove('qb-riders-quadrant');screen.style.removeProperty('--qb-dawn-current-art');
 screen.innerHTML=qbDawnwardBoard();
 const rows=qbDawnwardGuild===state.membership?.guild_id?qbDawnwardRows:null;
 if(rows){
  const active=qbDawnwardArtIndex(rows);
  [...screen.querySelectorAll('.qb-dawn-chapter')].forEach((section,i)=>{
   const title=section.querySelector('h2')?.textContent||'Annual victory';
   const heading=section.querySelector('.eyebrow')?.textContent||'';
   const details=document.createElement('details');details.className='qb-dawnward-fold qb-dawn-chapter-disclosure';
   details.open=qbDawnwardChapterDisclosure.has(i)?qbDawnwardChapterDisclosure.get(i):i===active;
   const summary=document.createElement('summary');summary.textContent=title;
   if(heading){const status=document.createElement('small');status.textContent=heading;summary.appendChild(status)}
   details.appendChild(summary);section.before(details);details.appendChild(section);
   details.addEventListener('toggle',()=>qbDawnwardChapterDisclosure.set(i,details.open));
  });
 }
 screen.querySelectorAll('.qb-dawn-chapter-art img').forEach(img=>{const fallback=()=>{img.hidden=true};img.addEventListener('error',fallback,{once:true});if(img.complete&&!img.naturalWidth)fallback()});
 qbDawnwardWire();
}
const qbDawnwardBeforeNavItems=navItems;
navItems=function(){return [...qbDawnwardBeforeNavItems(),'Dawnward']};
const qbDawnwardBeforeRender=render;
render=function(){return state.tab==='Dawnward'?qbDawnwardRender():qbDawnwardBeforeRender()};
function qbDawnwardWire(){
 screen.querySelector('[data-dawn-retry]')?.addEventListener('click',async()=>{await qbDawnwardLoad();if(state.tab==='Dawnward')qbDawnwardRender()});
 for(const [attr,mode] of [['edit','edit'],['progress','progress'],['redeem','redeem']])screen.querySelectorAll('[data-dawn-'+attr+']').forEach(b=>b.onclick=()=>qbDawnwardEdit(Number(b.getAttribute('data-dawn-'+attr)),mode));
}
function qbDawnwardEdit(slot,mode){
 if(qbDawnwardGuild!==state.membership?.guild_id||!qbDawnwardRows)return;
 const r=qbDawnwardRow(slot,qbDawnwardRows);if(r.redeemed_at)return;
 if(mode==='redeem'&&(!r.reward.trim()||!qbDawnwardSlotEarned(slot,qbDawnwardRows)))return;
 const fields=mode==='redeem'?`<p>Mark your real-world reward as received: <b>${esc(r.reward)}</b>. This is permanent.</p>`:mode==='progress'?`<label>Current total (${esc(r.unit||'units')})<input id="dawnProgress" type="number" min="0" max="9999999999" step="0.01" value="${Number(r.progress)}"></label><p class="fine">Enter your total progress, not the amount to add.</p>`:`${slot<=12?`<label>Goal<input id="dawnObjective" maxlength="160" value="${esc(r.objective)}" placeholder="Complete 8 strength workouts"></label><label>Who is pursuing it?<select id="dawnOwner">${['Shared','Kate','Drew'].map(n=>`<option ${r.owner_label===n?'selected':''}>${n}</option>`).join('')}</select></label><label>Target<input id="dawnTarget" type="number" min="0.01" max="9999999999" step="0.01" value="${Number(r.target)}"></label><label>Unit<input id="dawnUnit" maxlength="40" value="${esc(r.unit)}" placeholder="workouts, books, dollars"></label>`:''}<label>Real-world reward<input id="dawnReward" maxlength="180" value="${esc(r.reward)}" placeholder="Choose something to celebrate"></label>`;
 qbModal(`<p class="eyebrow">THE DAWNWARD CAMPAIGN</p><h2>${esc(qbDawnwardTitle(slot))}</h2>${fields}<p id="dawnError" role="status" class="fine"></p><button type="button" id="dawnSave">${mode==='redeem'?'Confirm redemption':'Save'}</button><button type="button" class="ghost" data-qb-modal-close>Cancel</button>`);
 const modal=document.querySelector('.qb-modal'),get=id=>modal.querySelector('#'+id),button=get('dawnSave');
 button.onclick=async()=>{
  if(qbDawnwardBusy)return;
  const guild=state.membership?.guild_id;if(guild!==qbDawnwardGuild)return;
  const fail=msg=>{get('dawnError').textContent=msg};
  let patch={};
  if(mode==='redeem')patch.redeemed_at=new Date().toISOString();
  else if(mode==='progress'){const v=get('dawnProgress');if(!v.value||!v.checkValidity())return fail('Enter a valid nonnegative total.');patch.progress=Number(v.value)}
  else{patch.reward=get('dawnReward').value.trim();if(slot<=12){const v=get('dawnTarget');if(!get('dawnObjective').value.trim()||!v.value||!v.checkValidity())return fail('Enter a goal and positive target.');patch={...patch,objective:get('dawnObjective').value.trim(),owner_label:get('dawnOwner').value,target:Number(v.value),unit:get('dawnUnit').value.trim()}}}
  qbDawnwardBusy=true;button.disabled=true;
  try{
   const exists=qbDawnwardRows.some(x=>x.slot===slot);
   const table=sb.from('dawnward_milestones');
   const result=exists?await table.update(patch).eq('guild_id',guild).eq('campaign_year',QB_DAWN_YEAR).eq('slot',slot).eq('revision',r.revision).select('slot').maybeSingle():await table.insert({guild_id:guild,campaign_year:QB_DAWN_YEAR,slot,...patch}).select('slot').single();
   if(result.error)throw result.error;if(!result.data)throw new Error('The goal changed on another device. Reopen it and try again.');
   modal.remove();await qbDawnwardLoad();if(state.tab==='Dawnward')qbDawnwardRender();showToast(mode==='redeem'?'Reward redeemed':'Campaign updated');
  }catch(e){await qbDawnwardLoad();fail(e.message||'Unable to save.');button.disabled=false}finally{qbDawnwardBusy=false}
 };
}
const qbDawnwardBeforeCampaignHome=campaignHome;
campaignHome=function(){
 const original=qbDawnwardBeforeCampaignHome();
 const rows=qbDawnwardGuild===state.membership?.guild_id?qbDawnwardRows:null;
 const count=rows?Array.from({length:12},(_,i)=>i+1).filter(n=>qbDawnwardSlotEarned(n,rows)).length:null;
 const annual=`<div class="qb-dawn-home-callout"><div><p class="eyebrow">2027 · THE DAWNWARD CAMPAIGN</p><b>${count===null?'A new chapter awaits':count+' of 12 monthly goals complete'}</b></div><button type="button" class="mini ghost" data-dawn-open>Story & rewards</button></div>`;
 return original.replace('</section>',annual+'</section>');
};
function qbDawnwardWireOpen(){screen.querySelectorAll('[data-dawn-open]').forEach(b=>b.onclick=()=>qbDawnwardNavigate('Dawnward'))}
const qbDawnwardBeforeStoryHome=renderHome;
renderHome=function(){const r=qbDawnwardBeforeStoryHome();const rows=qbDawnwardGuild===state.membership?.guild_id?qbDawnwardRows:null;screen.style.setProperty('--qb-dawn-current-art',`url('./assets/${QB_DAWN_ART[qbDawnwardArtIndex(rows||[])]}')`);qbDawnwardWireOpen();return r};
const qbDawnwardBeforeStoryGuild=renderGuild;
renderGuild=function(){const r=qbDawnwardBeforeStoryGuild();qbDawnwardWireOpen();return r};
