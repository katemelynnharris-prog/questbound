/* Private shared reading shelf. */
let qbReadingLoading=null,qbReadingError='',qbReadingOpen=false,qbReadingBusy=false,qbReadingSections=[];
async function qbLoadReading(){if(qbReadingLoading)return qbReadingLoading;qbReadingLoading=(async()=>{const {data,error}=await sb.rpc('read_aloud_state');if(error||!data){qbReadingError='Could not load your reading shelf.';throw error||Error(qbReadingError)}state.readingAloud=data;qbReadingError='';return data})().finally(()=>{qbReadingLoading=null});return qbReadingLoading}
const qbLoadBeforeReading=loadAll;loadAll=async function(){await qbLoadBeforeReading();try{await qbLoadReading()}catch(e){console.warn('Reading shelf unavailable',e)}};
function qbReadingBook(b,s){const details=b.series?`${esc(b.series)}${b.order?' · Book '+b.order:''}`:'';return `<article class="qb-reading-book"><h3>${esc(b.title)}</h3>${b.author?`<p class="fine">${esc(b.author)}</p>`:''}${details?`<p class="fine">${details}</p>`:''}${b.status==='finished'?`<p class="fine">Finished ${esc(new Intl.DateTimeFormat('en-US',{timeZone:currentTimeZone()}).format(new Date(b.finished_at)))} · Completion reward recorded</p><button class="ghost mini" data-reading-action="reopen" data-book="${b.id}">Read Again</button>`:`${b.status==='reading'?`<form data-bookmark-form="${b.id}"><label for="bookmark-${b.id}">Where we left off</label><input id="bookmark-${b.id}" maxlength="500" value="${esc(b.bookmark)}" placeholder="Chapter 8, page 124…"><button class="ghost mini" type="submit">Save Bookmark</button></form>`:b.bookmark?`<p>${esc(b.bookmark)}</p>`:''}<div class="qb-inline-actions"><button data-reading-action="${b.status==='reading'?'finish':'start'}" data-book="${b.id}">${b.status==='reading'?'Finish Book':'Start Reading'}</button>${b.status==='reading'?`<button class="ghost mini" data-reading-action="queue" data-book="${b.id}">Move to Up Next</button>`:''}</div>${b.reward_claimed?'<p class="fine">Already rewarded; reading again will not award another completion bonus.</p>':''}`}<button class="ghost mini" data-reading-action="archive" data-book="${b.id}">Archive</button></article>`}
function qbReadingCard(){const s=state.readingAloud;if(!s)return `<details class="card qb-reading-shelf"><summary>📖 Reading Aloud</summary><p>${qbReadingError?esc(qbReadingError):'Loading your reading shelf…'}</p>${qbReadingError?'<button id="qbReadingRetry">Try Again</button>':''}</details>`;const books=s.books||[],reading=books.filter(b=>b.status==='reading'),queued=books.filter(b=>b.status==='queued'),finished=books.filter(b=>b.status==='finished');return `<details class="card qb-reading-shelf" ${qbReadingOpen?'open':''}><summary><span>📖 Reading Aloud</span><small>${reading.length} reading · ${finished.length} finished</small></summary><div class="qb-reading-content"><p>Your shared shelf and bookmark. Finishing a book rewards both of you: base +${s.xp_each} XP each and +${s.campaign_xp} Campaign XP. Game bonuses apply automatically; no separate Finish a book claim is needed.</p><section><h2>Currently Reading</h2>${reading.map(b=>qbReadingBook(b,s)).join('')||'<p class="fine">Start a book from Up Next when you’re ready.</p>'}</section><details class="qb-reading-up-next" open><summary>Up Next · ${queued.length}</summary><p class="fine">Series appear in book order. Start the next unread title when you’re ready.</p>${queued.map(b=>qbReadingBook(b,s)).join('')||'<p class="fine">Your next shared adventure starts here.</p>'}</details><details class="qb-reading-add"><summary>Add a Book</summary><form id="qbReadingAddForm"><label for="qbReadingTitle">Book title</label><input id="qbReadingTitle" maxlength="200" required><label for="qbReadingAuthor">Author · optional</label><input id="qbReadingAuthor" maxlength="160"><div class="qb-reading-series-fields"><label>Series · optional<input id="qbReadingSeries" maxlength="120" placeholder="Series name" list="qbReadingSeriesNames"></label><label>Book number<input id="qbReadingOrder" type="number" min="1" max="1000" step="1" placeholder="1"></label></div><datalist id="qbReadingSeriesNames">${[...new Set(books.map(b=>b.series).filter(Boolean))].map(x=>`<option value="${esc(x)}"></option>`).join('')}</datalist><button type="submit">Add to Up Next</button></form></details><details class="qb-reading-finished"><summary>Finished Together · ${finished.length}</summary>${finished.sort((a,b)=>new Date(b.finished_at)-new Date(a.finished_at)).map(b=>qbReadingBook(b,s)).join('')||'<p class="fine">Finished books stay in your shared history.</p>'}</details></div></details>`}
async function qbReadingAction(action,extra={}){if(qbReadingBusy)return;qbReadingBusy=true;qbReadingSections=[...screen.querySelectorAll('.qb-reading-shelf details[open]')].map(d=>d.className);screen.querySelectorAll('.qb-reading-shelf button,.qb-modal[data-reading-modal] button').forEach(b=>b.disabled=true);try{const {data,error}=await sb.rpc('read_aloud_action',{p_action:action,...extra});if(error)throw error;state.readingAloud=data;qbReadingOpen=true;document.querySelector('.qb-modal[data-reading-modal]')?.remove();if(action==='add')state.readingDraft={};if(action==='bookmark')delete state.readingBookmarks?.[extra.p_book_id];showToast(action==='finish'?(data.reward?'Book finished—shared rewards awarded!':'Book finished. Completion reward was already earned.'):'Reading shelf updated.');if(action==='finish')await qbReloadCore();else qbRefreshPastimes()}catch(e){alert(e.message);document.querySelector('.qb-modal[data-reading-modal]')?.remove();await qbLoadReading().catch(()=>{});qbRefreshPastimes()}finally{qbReadingBusy=false}}
function qbWireReading(){const panel=screen.querySelector('.qb-reading-shelf');if(!panel)return;panel.addEventListener('toggle',()=>{qbReadingOpen=panel.open});const retry=panel.querySelector('#qbReadingRetry');if(retry){retry.onclick=()=>{qbReadingError='';state.readingAloud=null;qbRefreshPastimes()};return}if(!state.readingAloud)return;panel.querySelectorAll('details').forEach(d=>{d.open=qbReadingSections.includes(d.className)||(!qbReadingSections.length&&d.className==='qb-reading-up-next')});for(const [id,key] of [['qbReadingTitle','title'],['qbReadingAuthor','author'],['qbReadingSeries','series'],['qbReadingOrder','order']]){const el=panel.querySelector('#'+id);el.value=state.readingDraft?.[key]||'';el.oninput=()=>{(state.readingDraft||={})[key]=el.value}}panel.querySelector('#qbReadingAddForm').onsubmit=e=>{e.preventDefault();qbReadingAction('add',{p_title:panel.querySelector('#qbReadingTitle').value,p_author:panel.querySelector('#qbReadingAuthor').value,p_series:panel.querySelector('#qbReadingSeries').value,p_order:Number(panel.querySelector('#qbReadingOrder').value)||null})};panel.querySelectorAll('[data-bookmark-form]').forEach(f=>{const id=f.dataset.bookmarkForm,b=state.readingAloud.books.find(x=>x.id===id),input=f.querySelector('input');input.value=state.readingBookmarks?.[id]??b.bookmark;input.oninput=()=>{(state.readingBookmarks||={})[id]=input.value};f.onsubmit=e=>{e.preventDefault();qbReadingAction('bookmark',{p_book_id:id,p_version:b.version,p_bookmark:input.value})}});panel.querySelectorAll('[data-reading-action]').forEach(btn=>btn.onclick=()=>{const b=state.readingAloud.books.find(x=>x.id===btn.dataset.book),a=btn.dataset.readingAction,params={p_book_id:b.id,p_version:b.version};if(a!=='finish'&&a!=='archive')return qbReadingAction(a,params);qbModal(`<h2>${a==='finish'?'Finished reading':'Archive'} ${esc(b.title)}?</h2><p>${a==='archive'?'This removes the book from your shelf and keeps its reward record. Adding the same title and author restores it.':b.reward_claimed?'This book has already earned its completion reward.':`Both of you receive the Finish a book reward. Base: ${state.readingAloud.xp_each} XP each + ${state.readingAloud.campaign_xp} Campaign XP, with applicable bonuses. Do not also claim it in the journal.`}</p><button id="qbReadingConfirm">${a==='finish'?'Finish Book':'Archive Book'}</button><button class="ghost" data-qb-modal-close>Cancel</button>`);document.querySelector('.qb-modal').dataset.readingModal='true';document.querySelector('#qbReadingConfirm').onclick=()=>qbReadingAction(a,params)})}


/* Move the already-wired trackers into one place without rebuilding forms on tab changes. */
let qbEntertainmentView='books';
function qbMountEntertainmentShelf(){
 const books=screen.querySelector('.qb-reading-shelf'),movies=screen.querySelector('.qb-movie-night');
 if(!books||!movies)return;
 const shows=movies.querySelector('.qb-tv-checklist');
 const shelf=document.createElement('section');
 shelf.className='card qb-entertainment';
 shelf.innerHTML='<p class="eyebrow">GUILD PASTIMES</p><h2>Books, Movies &amp; Shows</h2><div class="qb-entertainment-nav" role="group" aria-label="Choose a tracker"><button type="button" data-shelf="books" aria-controls="qbShelfBooks">Books</button><button type="button" data-shelf="movies" aria-controls="qbShelfMovies">Movies</button><button type="button" data-shelf="shows" aria-controls="qbShelfShows">Shows</button></div><div id="qbShelfBooks"></div><div id="qbShelfMovies"></div><div id="qbShelfShows"></div>';
 movies.before(shelf);
 const panels={books:shelf.querySelector('#qbShelfBooks'),movies:shelf.querySelector('#qbShelfMovies'),shows:shelf.querySelector('#qbShelfShows')};
 panels.books.append(books);panels.movies.append(movies);
 if(shows){
   panels.shows.append(shows);
   const form=shows.querySelector('form');
   if(form){const add=document.createElement('details');add.className='qb-shelf-add-show';add.innerHTML='<summary>Add a Show</summary>';form.before(add);add.append(form);}
 }else panels.shows.innerHTML='<p>Show tracking loads with Movie Night. Open Movies to check its status.</p>';
 const buttons=[...shelf.querySelectorAll('[data-shelf]')];
 function select(view){
  qbEntertainmentView=view;
  for(const [key,panel] of Object.entries(panels))panel.hidden=key!==view;
  for(const button of buttons){const active=button.dataset.shelf===view;button.setAttribute('aria-pressed',String(active));button.classList.toggle('ghost',!active);}
  books.open=true;movies.open=true;if(shows)shows.open=true;
 }
 buttons.forEach(button=>button.addEventListener('click',()=>select(button.dataset.shelf)));
 select(qbEntertainmentView);
}

const qbNavBeforePastimes=navItems;
navItems=function(){const items=qbNavBeforePastimes();return items.flatMap(item=>item==='Guild'?[item,'Pastimes']:[item]);};
function qbRefreshPastimes(){if(state.tab==='Pastimes')qbRenderPastimes();}
function qbRenderPastimes(){
 screen.innerHTML=qbMovieNightCard()+qbReadingCard();
 qbWireMovieNight();qbWireReading();qbMountEntertainmentShelf();
 qbEnsureMovieNight();
 if(!state.readingAloud&&!qbReadingLoading&&!qbReadingError)qbLoadReading().catch(()=>{}).finally(qbRefreshPastimes);
}
const qbRenderBeforePastimes=render;
render=function(){return state.tab==='Pastimes'?qbRenderPastimes():qbRenderBeforePastimes();};

let qbBookshelfYear,qbBookshelfRequest=0;
function qbMountPersonalBookshelf(){
 if(selectedCharacter().uid!==ownUserId())return;
 const hero=screen.querySelector('.qb-character-hero');
 if(!hero)return;
 const year=qbBookshelfYear||Number(localDate().slice(0,4));
 const card=document.createElement('section');
 card.className='card qb-personal-bookshelf';
 card.innerHTML=`<p class="eyebrow">PERSONAL LIBRARY</p><div class="qb-shelf-heading"><h2>${year} Bookshelf</h2><label>Year <input type="number" min="1900" max="2200" value="${year}"></label></div><div class="qb-shelf-content" aria-live="polite"><p>Loading your books…</p></div><details><summary>Add finished books</summary><form><label>One title per line<textarea rows="3" maxlength="20500" required placeholder="Paste a reading list or add one title"></textarea></label><button>Add to shelf</button></form></details>`;
 hero.after(card);
 const content=card.querySelector('.qb-shelf-content'), form=card.querySelector('form'), field=form.querySelector('textarea');
 async function loadShelf(extra={}){
   const request=++qbBookshelfRequest;
   try{
     const {data,error}=await sb.rpc('personal_bookshelf',{p_year:year,...extra});
     if(error)throw error;
     if(!card.isConnected||request!==qbBookshelfRequest)return;
     const colors=['wine','pine','navy','umber','plum'];
     content.innerHTML=data.length?`<p class="fine">${data.length} finished</p><div class="qb-book-spines">${data.map((book,i)=>`<button type="button" class="qb-book-spine ${colors[i%colors.length]}" data-shelf-book="${i}" title="${esc(book.title)}"><span>${esc(book.title)}</span></button>`).join('')}</div>`:'<p>No books on this shelf yet. Add your first finished title below.</p>';
     content.querySelectorAll('[data-shelf-book]').forEach(btn=>btn.onclick=()=>{
       const book=data[Number(btn.dataset.shelfBook)];
       qbModal(`<p class="eyebrow">${year} BOOKSHELF</p><h2>${esc(book.title)}</h2><button class="ghost" data-qb-modal-close>Close</button> <button class="ghost" id="qbRemoveShelfBook">Remove from shelf</button>`);
       document.querySelector('#qbRemoveShelfBook').onclick=()=>{if(confirm('Remove this book from your shelf?')){document.querySelector('.qb-modal')?.remove();loadShelf({p_remove:book.id});}};
     });
     if(extra.p_titles)field.value='';
   }catch(error){if(card.isConnected&&request===qbBookshelfRequest){if(extra.p_titles||extra.p_remove)alert(error.message);else content.innerHTML='<p>Could not load the bookshelf. <button type="button" class="ghost mini">Retry</button></p>';content.querySelector('p button')?.addEventListener('click',()=>loadShelf());}}
 }
 card.querySelector('input').onchange=e=>{if(e.target.checkValidity()&&e.target.value){qbBookshelfYear=Number(e.target.value);renderCharacter();}};
 form.onsubmit=async e=>{e.preventDefault();if(!field.value.trim())return;const button=form.querySelector('button');button.disabled=true;try{await loadShelf({p_titles:field.value});}finally{button.disabled=false;}};
 loadShelf();
}
const qbCharacterBeforeBookshelf=renderCharacter;
renderCharacter=function(){const result=qbCharacterBeforeBookshelf();qbMountPersonalBookshelf();return result;};
