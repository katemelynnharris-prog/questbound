/* Dawnward housekeeping: the server owns the date-gated schedule reset. */
function qbDawnwardWaitingHousekeeping(q){
 const c=qbCycle(q);return c?.reset_waiting===true&&c?.reset_applied===true&&q.recurrence?.dawnward_housekeeping_reset==='2027-01-01'&&String(q.category||'').toLowerCase()==='home'&&!c.complete&&/^\d{4}-\d{2}-\d{2}$/.test(c.due||'')?c:null;
}
const qbDawnwardQuestRowBeforeReset=questRow;
questRow=function(q,options){
 const html=qbDawnwardQuestRowBeforeReset(q,options),c=qbDawnwardWaitingHousekeeping(q);
 if(!c||typeof html!=='string')return html;
 return html.replace(/>Out of season<\/button>/g,'>Not due yet</button>').replace(/>Not due yet<\/button>/g,`>Next: ${esc(qbWatchShortDate(c.due))}</button>`);
};
function qbDawnwardHousekeepingNotice(){
 const rows=(state.quests||[]).filter(q=>canOwnQuest(q)).map(q=>({q,c:qbDawnwardWaitingHousekeeping(q)})).filter(x=>x.c).sort((a,b)=>a.c.due.localeCompare(b.c.due)||a.q.title.localeCompare(b.q.title));
 if(!rows.length)return '';
 return `<section class="card qb-dawn-reset-notice"><p class="eyebrow">A FRESH START · 2027</p><h2>Housekeeping schedules refreshed</h2><p>${rows.length} routine${rows.length===1?' is':'s are'} waiting for a new due date. Previous completions and rewards remain in your history. No completion or XP has been awarded by this reset.</p><details><summary>View refreshed due dates</summary><ul>${rows.map(({q,c})=>`<li>${esc(q.title)} — ${esc(qbWatchShortDate(c.due))}</li>`).join('')}</ul></details></section>`;
}
const qbDawnwardJournalBeforeReset=renderJournal;
renderJournal=function(){
 const result=qbDawnwardJournalBeforeReset();
 if(state.tab!=='Quest Journal'||screen.querySelector('.qb-dawn-reset-notice'))return result;
 const html=qbDawnwardHousekeepingNotice();if(!html)return result;
 const header=screen.querySelector('.ledger-head');if(header)header.insertAdjacentHTML('afterend',html);else screen.insertAdjacentHTML('afterbegin',html);return result;
};
