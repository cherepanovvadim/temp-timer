const defaults = [
  'Приседания','Отжимания','Выпады','Планка с поочерёдным подъёмом ног','Супермэн лёжа на животе',
  'Боковая планка — правый бок','Боковая планка — левый бок','Подъёмы на носки перекатом',
  'Тяга резины в выпаде правой рукой','Тяга резины в выпаде левой рукой'
];
const suggestions = [...defaults,'Берпи','Ягодичный мост','Скалолаз','Джампинг-джек','Скручивания','Бег на месте','Лодочка','Обратные отжимания'];
const $ = id => document.getElementById(id);
const els = { setup:$('setupScreen'), timer:$('timerScreen'), finish:$('finishScreen'), list:$('exerciseList'), count:$('exerciseCount'), work:$('workTime'), rest:$('restTime'), rounds:$('rounds'), roundMin:$('roundRestMinutes'), roundSec:$('roundRestSeconds') };
let workout, timeline=[], stageIndex=0, remaining=0, stageDuration=0, ticker=null, paused=false, soundOn=true, audioCtx=null;
const SETTINGS_KEY='temp-workout-settings-v1';
const LIBRARY_KEY='temp-exercise-library-v1';
let exerciseLibrary=loadLibrary();

function loadLibrary(){
  try{const saved=JSON.parse(localStorage.getItem(LIBRARY_KEY));return Array.isArray(saved)&&saved.length?saved:suggestions;}
  catch{return suggestions;}
}
function saveLibrary(){ try{localStorage.setItem(LIBRARY_KEY,JSON.stringify(exerciseLibrary));}catch{} renderLibrary(); }
function renderSuggestions(){ $('exerciseSuggestions').innerHTML=''; exerciseLibrary.forEach(name=>{const option=document.createElement('option');option.value=name;$('exerciseSuggestions').appendChild(option);}); }
function renderLibrary(){
  renderSuggestions(); $('libraryCount').textContent=exerciseLibrary.length; const list=$('libraryList'); list.innerHTML='';
  if(!exerciseLibrary.length){list.innerHTML='<p class="library-empty">Библиотека пока пуста</p>';return;}
  exerciseLibrary.forEach((name,index)=>{const row=document.createElement('div');row.className='library-item';row.innerHTML=`<span>${String(index+1).padStart(2,'0')}</span><strong></strong><button type="button" aria-label="Удалить">×</button>`;row.querySelector('strong').textContent=name;row.querySelector('button').addEventListener('click',()=>{exerciseLibrary.splice(index,1);saveLibrary();});list.appendChild(row);});
}
function openLibrary(){renderLibrary();$('libraryModal').classList.remove('hidden');$('libraryInput').focus();}
function closeLibrary(){$('libraryModal').classList.add('hidden');}

function createExercise(value='') {
  const row=document.createElement('div'); row.className='exercise-row';
  row.innerHTML=`<input type="text" list="exerciseSuggestions" value="${value}" placeholder="Название упражнения" required><button class="remove-exercise" type="button" aria-label="Удалить">×</button>`;
  row.querySelector('input').addEventListener('input',updateSummary);
  row.querySelector('button').addEventListener('click',()=>{ if(els.list.children.length>1){ row.remove(); els.count.value=els.list.children.length; updateSummary(); }});
  els.list.appendChild(row);
}
function syncCount() {
  let n=Math.max(1,Math.min(30,+els.count.value||1)); els.count.value=n;
  while(els.list.children.length<n) createExercise(defaults[els.list.children.length]||'');
  while(els.list.children.length>n) els.list.lastElementChild.remove();
  updateSummary();
}
function readWorkout() {
  return { exercises:[...els.list.querySelectorAll('input')].map((x,i)=>x.value.trim()||`Упражнение ${i+1}`), work:+els.work.value||5, rest:+els.rest.value||0, rounds:+els.rounds.value||1, roundRest:(+els.roundMin.value||0)*60+(+els.roundSec.value||0) };
}
function updateSummary(){ const w=readWorkout(); const active=w.exercises.length*w.rounds; const seconds=active*w.work+(active-w.rounds)*w.rest+(w.rounds-1)*w.roundRest; $('totalTime').textContent=format(seconds); $('totalExercises').textContent=active; saveSettings(w); }
function saveSettings(w){ try{localStorage.setItem(SETTINGS_KEY,JSON.stringify(w));}catch{} }
function loadSettings(){
  try{
    const w=JSON.parse(localStorage.getItem(SETTINGS_KEY)); if(!w?.exercises?.length)return false;
    els.list.innerHTML=''; w.exercises.forEach(createExercise); els.count.value=w.exercises.length;
    els.work.value=w.work; els.rest.value=w.rest; els.rounds.value=w.rounds; els.roundMin.value=Math.floor(w.roundRest/60); els.roundSec.value=w.roundRest%60; return true;
  }catch{return false;}
}
function format(s){ s=Math.max(0,Math.round(s)); return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`; }

function buildTimeline(w){
  const stages=[{type:'prepare',duration:10,name:w.exercises[0],round:0,index:0,seq:0}]; let seq=0;
  for(let r=0;r<w.rounds;r++) for(let i=0;i<w.exercises.length;i++){
    stages.push({type:'work',duration:w.work,name:w.exercises[i],round:r,index:i,seq}); seq++;
    if(i<w.exercises.length-1 && w.rest>0) stages.push({type:'rest',duration:w.rest,name:w.exercises[i],next:w.exercises[i+1],round:r,index:i,seq:seq-1});
    if(i===w.exercises.length-1 && r<w.rounds-1 && w.roundRest>0) stages.push({type:'roundRest',duration:w.roundRest,name:w.exercises[i],next:w.exercises[0],round:r,index:i,seq:seq-1});
  }
  return stages;
}
function begin(){
  workout=readWorkout(); timeline=buildTimeline(workout); stageIndex=0; paused=false;
  els.setup.classList.add('hidden'); els.finish.classList.add('hidden'); els.timer.classList.remove('hidden');
  startStage();
}
function startStage(){
  clearInterval(ticker); if(stageIndex>=timeline.length){complete();return;}
  const s=timeline[stageIndex]; remaining=s.duration; stageDuration=s.duration; updateTimer(true);
  if(s.type==='prepare') speak(`Приготовьтесь. ${s.name}`);
  else if(s.type==='work'){ beep(880,.18); speak('Начали'); }
  else if(s.type==='rest') speak(`Отдых. Далее ${s.next}`);
  else speak(`Отдых между кругами. Далее ${s.next}`);
  ticker=setInterval(tick,1000);
}
function tick(){ if(paused)return; remaining--; updateTimer(); if(remaining<=0){ stageIndex++; startStage(); } }
function updateTimer(first=false){
  const s=timeline[stageIndex]; if(!s)return;
  const isWork=s.type==='work', isRest=s.type==='rest'||s.type==='roundRest';
  if(!first && remaining>0){
    if(isRest && remaining===10) speak(`Приготовьтесь. ${s.next}`);
    if((s.type==='prepare'||isRest) && remaining<=3){ beep(remaining===1?1050:720,.12); speak(String(remaining)); }
  }
  $('phaseBadge').className=`phase-badge ${isWork?'work':isRest?'rest':'prepare'}`;
  $('phaseBadge').textContent=isWork?'РАБОТА':s.type==='prepare'?'ПРИГОТОВЬТЕСЬ':s.type==='roundRest'?'ОТДЫХ МЕЖДУ КРУГАМИ':'ОТДЫХ';
  $('phaseHint').textContent=isWork?'Сейчас выполняем':s.type==='prepare'?'Следующее упражнение':isRest?'Восстанавливаемся':'';
  $('currentExercise').textContent=isRest?(s.next?`Далее: ${s.next}`:'Отдых'):s.name;
  $('timeValue').textContent=remaining; $('timerRing').classList.toggle('rest',isRest);
  $('ringProgress').style.strokeDashoffset=729*(1-remaining/stageDuration);
  $('roundLabel').textContent=`Круг ${s.round+1} / ${workout.rounds}`;
  const nextWork=timeline.slice(stageIndex+1).find(x=>x.type==='work'); $('nextExercise').textContent=nextWork?.name||'Финиш';
  const completed=timeline.slice(0,stageIndex).filter(x=>x.type==='work').length;
  const total=workout.exercises.length*workout.rounds; $('exercisePosition').textContent=`${Math.min(s.seq+1,total)} / ${total}`; $('exerciseProgress').style.width=`${completed/total*100}%`;
  const left=remaining+timeline.slice(stageIndex+1).reduce((a,x)=>a+x.duration,0); $('elapsedLabel').textContent=`Осталось ${format(left)}`;
}
function speak(text){ if(!soundOn||!('speechSynthesis'in window))return; const u=new SpeechSynthesisUtterance(text); u.lang='ru-RU'; u.rate=.98; const voices=window.speechSynthesis.getVoices(); u.voice=voices.find(v=>v.lang.startsWith('ru'))||null; window.speechSynthesis.speak(u); }
function beep(freq=700,duration=.12){ if(!soundOn)return; try{ audioCtx ||= new (window.AudioContext||window.webkitAudioContext)(); const o=audioCtx.createOscillator(),g=audioCtx.createGain(); o.frequency.value=freq; o.type='sine'; g.gain.setValueAtTime(.0001,audioCtx.currentTime); g.gain.exponentialRampToValueAtTime(.25,audioCtx.currentTime+.015); g.gain.exponentialRampToValueAtTime(.0001,audioCtx.currentTime+duration); o.connect(g).connect(audioCtx.destination); o.start(); o.stop(audioCtx.currentTime+duration+.02); }catch{} }
function complete(){ clearInterval(ticker); window.speechSynthesis?.cancel(); els.timer.classList.add('hidden'); els.finish.classList.remove('hidden'); $('finishSummary').textContent=`${workout.exercises.length*workout.rounds} упражнений · ${workout.rounds} ${plural(workout.rounds,'круг','круга','кругов')}`; speak('Тренировка завершена. Отличная работа!'); }
function plural(n,a,b,c){return n%10===1&&n%100!==11?a:[2,3,4].includes(n%10)&&![12,13,14].includes(n%100)?b:c;}
function stopToSetup(){ clearInterval(ticker); window.speechSynthesis?.cancel(); els.timer.classList.add('hidden'); els.finish.classList.add('hidden'); els.setup.classList.remove('hidden'); }

els.count.addEventListener('change',syncCount); $('addExercise').addEventListener('click',()=>{createExercise('');els.count.value=els.list.children.length;updateSummary();});
[els.work,els.rest,els.rounds,els.roundMin,els.roundSec].forEach(x=>x.addEventListener('input',updateSummary));
$('workoutForm').addEventListener('submit',e=>{e.preventDefault();begin();});
$('pauseButton').addEventListener('click',()=>{paused=!paused;$('pauseButton').querySelector('.pause-text').textContent=paused?'Продолжить':'Пауза';$('pauseButton').querySelector('.pause-icon').textContent=paused?'▶':'Ⅱ'; if(paused)window.speechSynthesis?.pause();else window.speechSynthesis?.resume();});
$('skipButton').addEventListener('click',()=>{stageIndex++;startStage();}); $('prevButton').addEventListener('click',()=>{stageIndex=Math.max(0,stageIndex-1);startStage();});
$('backButton').addEventListener('click',stopToSetup); $('editButton').addEventListener('click',stopToSetup); $('restartButton').addEventListener('click',begin);
$('soundToggle').addEventListener('click',()=>{soundOn=!soundOn; $('soundToggle').style.opacity=soundOn?'1':'.4'; $('soundToggle').title=soundOn?'Звук включён':'Звук выключен'; if(!soundOn)window.speechSynthesis?.cancel(); else {beep();speak('Звук включён');}});
$('openLibrary').addEventListener('click',openLibrary); $('closeLibrary').addEventListener('click',closeLibrary); document.querySelector('[data-close-library]').addEventListener('click',closeLibrary);
$('libraryForm').addEventListener('submit',event=>{event.preventDefault();const input=$('libraryInput'),name=input.value.trim();if(!name)return;if(!exerciseLibrary.some(item=>item.toLocaleLowerCase('ru')===name.toLocaleLowerCase('ru'))){exerciseLibrary.push(name);saveLibrary();}input.value='';input.focus();});
document.addEventListener('keydown',event=>{if(event.key==='Escape')closeLibrary();});
if(!loadSettings()) defaults.forEach(createExercise); updateSummary();
renderSuggestions();
if('serviceWorker' in navigator) window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js'));
