/* Dawnward navigation and Today layout. Presentation only; retain all canonical actions. */
function qbDawnwardGroups(training, available){
 const definitions=[
  {label:'Today',primary:'Home',tabs:['Home']},
  {label:'Journal',primary:'Quest Journal',tabs:['Quest Journal','Calendar']},
  {label:'Training',primary:training,tabs:[training]},
  {label:'Character',primary:'Character',tabs:['Character']},
  {label:'Campaign',primary:available.includes('Dawnward')?'Dawnward':'Guild',tabs:['Dawnward','Guild','Map','Pastimes','Hall of History']}
 ];
 const known=new Set(definitions.flatMap(g=>g.tabs).concat('Guild Admin'));
 const extras=available.filter(t=>!known.has(t));
 definitions[4].tabs.push(...extras);
 return definitions.map(g=>({...g,tabs:g.tabs.filter(t=>available.includes(t))})).filter(g=>g.tabs.length);
}
function qbDawnwardNavigate(tab){
 if(!navItems().includes(tab))return;
 state.tab=tab;renderNav();renderCampaignStrip();render();window.scrollTo({top:0,behavior:'smooth'});
}
function qbDawnwardNavIcon(label){
 const paths={
 Today:'<path d="M3 10.5 12 3l9 7.5V21h-6v-7H9v7H3z"/>',
 Journal:'<path d="M5 3h14v18H5z M9 3v18 M12 8h4 M12 12h4"/>',
 Training:'<path d="M3 9v6 M6 6v12 M18 6v12 M21 9v6 M6 12h12 M3 12h3 M18 12h3"/>',
 Character:'<circle cx="12" cy="7" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>',
 Campaign:'<path d="M5 21V3 M5 4h15l-3 5 3 5H5"/>'
 };
 return '<svg class="qb-dawnward-nav-icon" aria-hidden="true" focusable="false" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'+(paths[label]||'')+'</svg>';
}
function qbDawnwardButton(tab,label,active,extra=''){
 return `<button type="button" data-qb-dawnward-tab="${esc(tab)}" class="${active?'active ':''}${extra}" ${active?'aria-current="page"':''}>${extra==='qb-dawnward-primary'?qbDawnwardNavIcon(label)+'<span>'+esc(label)+'</span>':esc(label)}</button>`;
}
renderNav=function(){
 const nav=document.getElementById('mainNav');if(!nav)return;
 const focus=document.activeElement?.dataset?.qbDawnwardTab;
 const available=navItems(),groups=qbDawnwardGroups(trainingLabel(),available);
 const active=groups.find(g=>g.tabs.includes(state.tab));
 nav.classList.add('qb-dawnward-nav');nav.classList.remove('qb-nav-more-left','qb-nav-more-right');
 nav.setAttribute('aria-label','Main navigation');
 nav.innerHTML=groups.map(g=>qbDawnwardButton(g.primary,g.label,g===active,'qb-dawnward-primary')).join('')+
 (available.includes('Guild Admin')?`<button type="button" class="qb-dawnward-settings ${state.tab==='Guild Admin'?'active':''}" data-qb-dawnward-tab="Guild Admin" aria-label="Guild settings" title="Guild settings" ${state.tab==='Guild Admin'?'aria-current="page"':''}>⚙</button>`:'');
 const topActions=document.querySelector('#app .topbar-actions');
 let settings=document.getElementById('qbDawnwardMobileSettings');
 if(topActions&&!settings){settings=document.createElement('button');settings.type='button';settings.id='qbDawnwardMobileSettings';settings.className='ghost';settings.setAttribute('aria-label','Guild settings');settings.title='Guild settings';settings.textContent='⚙';topActions.prepend(settings);}
 if(settings){settings.hidden=!available.includes('Guild Admin');settings.onclick=()=>qbDawnwardNavigate('Guild Admin');if(state.tab==='Guild Admin')settings.setAttribute('aria-current','page');else settings.removeAttribute('aria-current');}
 let sub=document.getElementById('qbDawnwardSubnav');
 if(!sub){sub=document.createElement('nav');sub.id='qbDawnwardSubnav';sub.setAttribute('aria-label','Section navigation');nav.after(sub);}
 const labels={'Quest Journal':'Quests',Calendar:'Calendar',Dawnward:'Story & rewards',Guild:'Guild',Map:'Exploration',Pastimes:'Pastimes','Hall of History':'History'};
 sub.hidden=!active||active.tabs.length<2;
 sub.innerHTML=sub.hidden?'':active.tabs.map(t=>qbDawnwardButton(t,labels[t]||t,t===state.tab)).join('');
 for(const el of [nav,sub])el.querySelectorAll('[data-qb-dawnward-tab]').forEach(b=>b.onclick=()=>qbDawnwardNavigate(b.dataset.qbDawnwardTab));
 if(focus)[...nav.querySelectorAll('button'),...sub.querySelectorAll('button')].find(b=>b.dataset.qbDawnwardTab===focus)?.focus({preventScroll:true});
};
function qbDawnwardMark(html,key){
 return typeof html==='string'?html.replace(/<section\b/i,'<section data-qb-dawnward-card="'+key+'"'):html;
}
const qbDawnwardOriginalStreak=streakCard;
streakCard=function(){
 let html=qbDawnwardOriginalStreak();
 const budget=state.budgetWeek;
 if(budget&&Number.isFinite(Number(budget.streak))&&budget.streak!==null){
  html=html.replace('</section>',`<div class="qb-dawnward-budget"><b>${fmt(budget.streak)} week budget streak</b><small>${budget.claimed?'✓ Secured this week':budget.failed?'This week marked failed':'This week in progress'}</small><button type="button" class="mini ghost" data-qb-dawnward-weekly>Weekly budget</button></div></section>`);
 }
 return qbDawnwardMark(html,'streaks');
};
const qbDawnwardOriginalDaily=permanentDailyCard;
permanentDailyCard=function(){return qbDawnwardMark(qbDawnwardOriginalDaily(),'daily')};
const qbDawnwardOriginalWatch=questWatchCard;
questWatchCard=function(){return qbDawnwardMark(qbDawnwardOriginalWatch(),'watch')};
const qbDawnwardOriginalWeekly=weeklyRoadCard;
weeklyRoadCard=function(){return qbDawnwardMark(qbDawnwardOriginalWeekly(),'weekly')};
const qbDawnwardOriginalActivity=activityCard;
activityCard=function(){return qbDawnwardMark(qbDawnwardOriginalActivity(),'activity')};
/* Calm Today: retain live original nodes and callbacks, but show tasks before optional details. */
const qbDawnwardOpenSections=new Map();
function qbDawnwardFold(key,label,nodes,forceOpen=false){
 const present=[...new Set(nodes.filter(Boolean))];if(!present.length)return null;
 const details=document.createElement('details');details.id='qbDawnwardFold-'+key;details.className='qb-dawnward-fold';details.open=forceOpen||!!qbDawnwardOpenSections.get(key);
 const summary=document.createElement('summary');summary.textContent=label;details.appendChild(summary);
 const content=document.createElement('div');content.className='qb-dawnward-fold-content';present.forEach(node=>content.appendChild(node));details.appendChild(content);
 details.addEventListener('toggle',()=>qbDawnwardOpenSections.set(key,details.open));
 return details;
}
const qbDawnwardOriginalHome=renderHome;
renderHome=function(){
 const result=qbDawnwardOriginalHome();if(state.tab!=='Home')return result;
 const select=s=>screen.querySelector(s),card=k=>select('[data-qb-dawnward-card="'+k+'"]');
 const mast=select('.home-mast'),campaign=select('.campaign-home'),players=select('.players-grid'),streaks=card('streaks'),daily=card('daily'),watch=card('watch'),weekly=card('weekly'),focus=select('.qb-focus-card'),activity=card('activity');
 const actions=document.createElement('div');actions.className='qb-dawnward-quick';
 actions.innerHTML=qbDawnwardButton(trainingLabel(),'Get or log a workout',false)+qbDawnwardButton('Quest Journal','All quests',false);
 actions.querySelectorAll('button').forEach(b=>b.onclick=()=>qbDawnwardNavigate(b.dataset.qbDawnwardTab));
 const summary=document.createElement('section');summary.className='qb-dawnward-streak-summary';
 summary.setAttribute('aria-label','Streak summary');
 const grid=streaks?.querySelector('.streak-grid');
 if(grid)summary.appendChild(grid);
 const member=state.trainingPlan?.members?.find(m=>m.user_id===ownUserId());
 const budget=state.budgetWeek;
 const metrics=document.createElement('div');metrics.className='qb-dawnward-streak-metrics';
 if(member){const n=Number(member.workouts??member.visits??0);metrics.innerHTML+=`<span><b>${fmt(member.streak||0)} wk</b> gym streak</span><span><b>${fmt(n)}/2</b> workouts</span>`;}
 if(budget&&Number.isFinite(Number(budget.streak)))metrics.innerHTML+=`<span><b>${fmt(budget.streak)} wk</b> budget streak</span>`;
 if(metrics.children.length)summary.appendChild(metrics);
 const urgent=campaign?.querySelector('#qbClaimCampaign');
 const ordered=[mast,summary.children.length?summary:null,daily,actions,watch].filter(Boolean);
 const selected=[...new Set([mast,streaks,daily,watch,weekly,focus,campaign,players,activity].filter(Boolean))];
 // Detach just the known cards from legacy grid wrappers. All event listeners remain attached.
 selected.forEach(n=>n.remove());
 const leftovers=[...screen.children].filter(n=>!(n.matches('.home-two')&&!n.children.length));
 [...screen.children].forEach(n=>n.remove());
 ordered.forEach(n=>screen.appendChild(n));
 const folds=[
  qbDawnwardFold('weekly','Weekly challenge & budget',[weekly]),
  qbDawnwardFold('focus','Pinned quests',[focus]),
  qbDawnwardFold('streaks','Streak details & gym progress',[streaks]),
  qbDawnwardFold('characters','Characters & XP',[players]),
  qbDawnwardFold('campaign','Campaign progress & rewards',[campaign],!!urgent),
  qbDawnwardFold('other','Guild activity, sidequests & effects',[...leftovers,activity])
 ].filter(Boolean);
 const extras=document.createElement('section');extras.className='qb-dawnward-extras';extras.setAttribute('aria-label','More questbound tools');folds.forEach(n=>extras.appendChild(n));if(folds.length)screen.appendChild(extras);
 // Keep the budget shortcut functional even when its destination is collapsed.
 streaks?.querySelector('[data-qb-dawnward-weekly]')?.addEventListener('click',()=>{const fold=screen.querySelector('#qbDawnwardFold-weekly');if(fold)fold.open=true;weekly?.scrollIntoView({behavior:'smooth',block:'start'})});
 // The artwork belongs in a compact masthead, not behind an entire long dashboard.
 if(typeof qbClearHomeCampaignBackdropV18==='function')qbClearHomeCampaignBackdropV18();
 requestAnimationFrame(()=>{if(state.tab==='Home'&&typeof qbClearHomeCampaignBackdropV18==='function')qbClearHomeCampaignBackdropV18()});
 return result;
};

/* In the journal, show search/filters and the actual list first. Optional panels stay accessible. */
const qbDawnwardJournalBeforeClarity=renderJournal;
renderJournal=function(){
 const result=qbDawnwardJournalBeforeClarity();if(state.tab!=='Quest Journal')return result;
 for(const [key,label,selector] of [['journal-watch','Deadlines & rhythms','.qb-quest-watch,[data-qb-quest-watch],[data-qb-dawnward-card="watch"]'],['journal-focus','Pinned quests & focus board','.qb-focus-card']]){
  const panel=screen.querySelector(selector);if(!panel||panel.closest('.qb-dawnward-fold'))continue;
  const marker=document.createElement('div');panel.before(marker);
  const fold=qbDawnwardFold(key,label,[panel]);if(fold)marker.replaceWith(fold);else marker.remove();
 }
 return result;
};
