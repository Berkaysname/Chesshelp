import { Chess } from 'chess.js';
import { readFileSync } from 'node:fs';
import { catalog } from './course-catalog.mjs';
import { openings } from './openings.mjs';
import { db } from './store.mjs';

const puzzles=JSON.parse(readFileSync(new URL('./puzzles.json',import.meta.url),'utf8'));
const names={k:'König',q:'Dame',r:'Turm',b:'Läufer',n:'Springer',p:'Bauer'};
const squares=[...'abcdefgh'].flatMap(f=>Array.from({length:8},(_,i)=>f+(i+1)));
const uci=m=>m.from+m.to+(m.promotion||'');
const move=(b,s)=>b.move({from:s.slice(0,2),to:s.slice(2,4),promotion:s[4]||'q'});
function shuffled(a,seed) {
  a=[...a];let x=seed+1;
  for(let i=a.length-1;i>0;i--){x=(Math.imul(x,1664525)+1013904223)>>>0;const j=x%(i+1);[a[i],a[j]]=[a[j],a[i]];}
  return a;
}
const geometryCache=new Map();
function geometry(type,kind) {
  const key=type+kind;if(geometryCache.has(key))return geometryCache.get(key);
  const out=[],seen=new Set();
  outer: for(const from of shuffled(squares,42)) for(const [wk,bk] of [['a1','h8'],['h1','a8'],['c1','f8'],['e1','h8'],['d4','h8']]) {
    const white=type==='k'?from:wk;
    if(white===bk||from===bk||(type!=='k'&&from===wk))continue;
    for(const target of kind==='capture'?shuffled(squares,73):[null]) {
      if(target&&(target===white||target===bk||target===from))continue;
      try {
        const b=new Chess();b.clear();b.put({type:'k',color:'w'},white);b.put({type:'k',color:'b'},bk);
        if(type!=='k'&&!b.put({type,color:'w'},from))continue;
        if(target&&!b.put({type:'p',color:'b'},target))continue;
        if(b.isAttacked(bk,'w'))continue;
        for(const m of b.moves({square:from,verbose:true})) {
          if(kind==='capture'&&!m.captured||kind==='diag'&&Math.abs(m.from.charCodeAt(0)-m.to.charCodeAt(0))!==Math.abs(+m.from[1]-+m.to[1])||
            kind==='long'&&Math.max(Math.abs(m.from.charCodeAt(0)-m.to.charCodeAt(0)),Math.abs(+m.from[1]-+m.to[1]))<3)continue;
          const fen=b.fen(),u=uci(m),sig=fen+u;if(seen.has(sig))continue;seen.add(sig);
          out.push({fen,u,source:'Legale Übungsstellung',rating:400});
          if(out.length>=250)break outer;
        }
      }catch{}
    }
  }
  geometryCache.set(key,out);return out;
}
function sources(selector,seed) {
  if(selector.startsWith('g:')) {const [,p,k]=selector.split(':');return shuffled(geometry(p,k),seed);}
  if(selector.startsWith('o:')) {
    const rows=openings.filter(o=>o.name.startsWith(selector.slice(2))),out=[];
    for(const o of shuffled(rows,seed)) {
      try {
        const b=new Chess();b.loadPgn(o.pgn);
        const hist=b.history({verbose:true});
        for(let i=hist.length-1;i>=Math.max(1,hist.length-3);i--) {
          const m=hist[i];out.push({fen:m.before,u:uci(m),source:o.name,rating:400});
        }
      }catch{}
    }
    return out;
  }
  const tags=selector.split('&'),rows=puzzles.filter(p=>tags.every(t=>p.themes.includes(t)));
  const sorted=[...rows].sort((a,b)=>a.rating-b.rating),bands=Array.from({length:5},()=>[]);
  sorted.forEach((p,i)=>bands[Math.min(4,Math.floor(i*5/sorted.length))].push(p));
  const mixed=bands.map((band,i)=>shuffled(band,seed+i));
  const ordered=[];
  for(let i=0;i<Math.max(...mixed.map(x=>x.length));i++)for(const band of mixed)if(band[i])ordered.push(band[i]);
  return ordered.map(p=>({p,source:'Lichess · '+p.id,rating:p.rating}));
}
function makeTask(raw,topic,seed) {
  let fen=raw.fen,u=raw.u;
  if(raw.p) {const b=new Chess(raw.p.fen);move(b,raw.p.moves[0]);fen=b.fen();u=raw.p.moves[1];}
  const b=new Chess(fen),m=move(b,u),after=b.fen();
  const from=u.slice(0,2),to=u.slice(2,4);
  const choices=[from,...shuffled(squares.filter(s=>s!==from),seed).slice(0,3)];
  const sourceOptions=shuffled(choices,seed+7);
  const pieceOptions=shuffled(Object.values(names),seed+11);
  const questions=[
    {question:'Welche Figur wurde gezogen?',options:pieceOptions,correct:pieceOptions.indexOf(names[m.piece])},
    {question:'Auf welchem Feld landet die Figur?',options:shuffled([to,...shuffled(squares.filter(s=>s!==to),seed+3).slice(0,3)],seed+4)},
    {question:'Wurde mit diesem Zug eine Figur geschlagen?',options:['Ja','Nein'],correct:m.captured?0:1},
    {question:'Gibt die neue Stellung Schach?',options:['Ja','Nein'],correct:b.isCheck()?0:1},
    {question:'Welche Seite ist jetzt am Zug?',options:['Weiß','Schwarz'],correct:b.turn()==='w'?0:1}
  ];
  questions[1].correct=questions[1].options.indexOf(to);
  const quiz=shuffled(questions,seed+21).slice(0,2);
  return {fen,after,u,source:raw.source,from,options:sourceOptions,quiz,explanation:topic.text, san:m.san};
}
db.exec(`
CREATE TABLE IF NOT EXISTS course_tasks(id INTEGER PRIMARY KEY,section INTEGER,topic INTEGER,variant INTEGER,difficulty INTEGER,payload TEXT);
CREATE TABLE IF NOT EXISTS course_progress(user_id INTEGER PRIMARY KEY,completed INTEGER DEFAULT 0,rating INTEGER DEFAULT 400,peak INTEGER DEFAULT 400,correct INTEGER DEFAULT 0,wrong INTEGER DEFAULT 0,step INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS course_orders(user_id INTEGER,group_id INTEGER,ordering TEXT,PRIMARY KEY(user_id,group_id));
CREATE TABLE IF NOT EXISTS course_done(user_id INTEGER,task_id INTEGER,created INTEGER,PRIMARY KEY(user_id,task_id));
CREATE TABLE IF NOT EXISTS course_events(user_id INTEGER,task_id INTEGER,step INTEGER,answer TEXT,correct INTEGER,delta INTEGER,created INTEGER,PRIMARY KEY(user_id,task_id,step,answer));
CREATE TABLE IF NOT EXISTS course_replay(user_id INTEGER,task_id INTEGER,step INTEGER,PRIMARY KEY(user_id,task_id));
`);
try {db.exec('ALTER TABLE course_done ADD COLUMN perfect INTEGER DEFAULT 0');}catch{}
function seedTasks() {
  const existing=db.prepare('SELECT payload FROM course_tasks').all();
  if(existing.length===1000) {
    const signatures=new Set(existing.map(r=>{const t=JSON.parse(r.payload);return t.fen+'|'+t.u;}));
    if(signatures.size===1000||db.prepare('SELECT COUNT(*) n FROM course_events').get().n>0)return;
  }
  const globalSeen=new Set();
  const insert=db.prepare('INSERT OR REPLACE INTO course_tasks VALUES(?,?,?,?,?,?)');
  db.exec('BEGIN');
  try {
    catalog.forEach((section,si)=>section.topics.forEach((topic,ti)=>{
      const group=si*10+ti, pool=sources(topic.selector,group+100),chosen=[],seen=new Set();
      for(const raw of pool) {
        try {
          const task=makeTask(raw,topic,group*10+chosen.length);
          const sig=task.fen+'|'+task.u;if(seen.has(sig)||globalSeen.has(sig))continue;
          seen.add(sig);globalSeen.add(sig);chosen.push({task,rating:raw.rating});
          if(chosen.length===10)break;
        }catch{}
      }
      if(chosen.length<10)throw Error('Zu wenige geprüfte Aufgaben für '+topic.name+' ('+chosen.length+')');
      chosen.sort((a,b)=>a.rating-b.rating);
      chosen.forEach(({task},v)=>{
        const difficulty=Math.floor(v/2)+1;
        insert.run(group*10+v,si,ti,v,difficulty,JSON.stringify(task));
      });
    }));
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
}
seedTasks();
const init=id=>db.prepare('INSERT OR IGNORE INTO course_progress(user_id) VALUES(?)').run(id);
const progress=id=>db.prepare('SELECT * FROM course_progress WHERE user_id=?').get(id);
function orderFor(id,group) {
  let row=db.prepare('SELECT ordering FROM course_orders WHERE user_id=? AND group_id=?').get(id,group);
  if(row)return JSON.parse(row.ordering);
  const p=progress(id),recent=db.prepare('SELECT correct FROM course_events WHERE user_id=? AND step IN (1,2,3) ORDER BY created DESC LIMIT 20').all(id);
  const rate=recent.length?recent.filter(x=>x.correct).length/recent.length:0.65;
  const target=Math.max(1,Math.min(5,1+(p.rating-400)/80+(rate-.65)*2));
  const order=Array.from({length:10},(_,i)=>i).sort((a,b)=>Math.abs(Math.floor(a/2)+1-target)-Math.abs(Math.floor(b/2)+1-target)||a-b).map(v=>group*10+v);
  db.prepare('INSERT INTO course_orders VALUES(?,?,?)').run(id,group,JSON.stringify(order));return order;
}
function current(id,p) {return p.completed>=1000?null:orderFor(id,Math.floor(p.completed/10))[p.completed%10];}
export function courseOverview(id) {
  init(id);const p=progress(id),now=current(id,p);
  const done=new Set(db.prepare('SELECT task_id FROM course_done WHERE user_id=?').all(id).map(r=>r.task_id));
  const groups=catalog.map((s,si)=>({name:s.name,topics:s.topics.map((t,ti)=>{
    const g=si*10+ti,order=g<=Math.floor(p.completed/10)?orderFor(id,g):Array.from({length:10},(_,v)=>g*10+v);
    return {name:t.name,tasks:order.map(task=>({id:task,status:done.has(task)?'done':task===now?'current':'locked'}))};
  })}));
  const records=db.prepare('SELECT task_id,created,perfect FROM course_done WHERE user_id=? ORDER BY created,task_id').all(id);
  const days=new Set(records.map(r=>Math.floor(r.created/86400000))),today=Math.floor(Date.now()/86400000);
  let streak=0,day=days.has(today)?today:today-1;while(days.has(day)){streak++;day--;}
  let run=0,best=0;for(const r of records){run=r.perfect?run+1:0;best=Math.max(best,run);}
  const badges=catalog.map((s,i)=>({name:s.name,earned:records.filter(r=>Math.floor(r.task_id/100)===i).length===100}));
  return {rating:p.rating,peak:p.peak,completed:p.completed,correct:p.correct,wrong:p.wrong,current:now,groups,
    stars:records.filter(r=>r.perfect).length,streak,bestPerfectRun:best,badges};
}
function loadTask(id) {
  if(!Number.isInteger(id)||id<0||id>=1000)throw Error('Unbekannte Aufgabe.');
  return db.prepare('SELECT * FROM course_tasks WHERE id=?').get(id);
}
function publicTask(row,step,replay) {
  const t=JSON.parse(row.payload);
  return {id:row.id,name:catalog[row.section].topics[row.topic].name,section:catalog[row.section].name,difficulty:row.difficulty,step,replay,
    explanation:t.explanation,source:t.source,fen:step===3?t.after:t.fen,
    hint:['Betrachte den Beispielzug.','Vergleiche die Zugbewegung mit den Figuren auf dem Brett.',
      'Achte auf die Zugbewegung der Figur und freie Zielfelder.','Prüfe Figur und Zielfeld auf dem Brett nach dem Zug.'][step],
    ...(step===1?{options:t.options,target:t.u.slice(2,4)}:{}),
    ...(step===3?{quiz:t.quiz.map(({question,options})=>({question,options}))}:{}),
    ...(step===0?{preview:t.after,san:t.san}:{})};
}
export function courseOpen(id,taskId) {
  init(id);const p=progress(id),row=loadTask(taskId),done=!!db.prepare('SELECT 1 FROM course_done WHERE user_id=? AND task_id=?').get(id,taskId);
  if(!done&&current(id,p)!==taskId)throw Error('Diese Aufgabe ist noch gesperrt.');
  if(done)db.prepare('INSERT OR REPLACE INTO course_replay VALUES(?,?,0)').run(id,taskId);
  return publicTask(row,done?0:p.step,done);
}
export function courseAnswer(id,taskId,step,answer) {
  init(id);const row=loadTask(taskId),t=JSON.parse(row.payload),p=progress(id);
  const replay=!!db.prepare('SELECT 1 FROM course_done WHERE user_id=? AND task_id=?').get(id,taskId);
  const actual=replay?db.prepare('SELECT step FROM course_replay WHERE user_id=? AND task_id=?').get(id,taskId)?.step:p.step;
  if((!replay&&current(id,p)!==taskId)||actual===undefined)throw Error('Aufgabe ist nicht aktiv.');
  if(step!==actual) return {duplicate:true,task:publicTask(row,actual,replay),delta:0};
  let correct=false,normalized;
  if(step===0){correct=true;normalized='continue';}
  else if(step===1){if(!t.options.includes(answer))throw Error('Ungültige Auswahl.');normalized=answer;correct=answer===t.from;}
  else if(step===2){
    if(typeof answer!=='string'||!/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(answer))throw Error('Ungültiger Zug.');
    const b=new Chess(t.fen);try{const m=move(b,answer);normalized=uci(m);}catch{throw Error('Der Zug ist nicht legal.');}
    correct=normalized===t.u;
  } else if(step===3) {
    if(!Array.isArray(answer)||answer.length!==t.quiz.length||answer.some((v,i)=>!Number.isInteger(v)||v<0||v>=t.quiz[i].options.length))throw Error('Bitte beantworte beide Fragen.');
    normalized=JSON.stringify(answer);correct=t.quiz.every((q,i)=>q.correct===answer[i]);
  } else throw Error('Ungültiger Schritt.');
  let delta=0,duplicate=false;
  db.exec('BEGIN');
  try {
    if(replay) {
      if(correct) {
        if(step===3)db.prepare('DELETE FROM course_replay WHERE user_id=? AND task_id=?').run(id,taskId);
        else db.prepare('UPDATE course_replay SET step=? WHERE user_id=? AND task_id=?').run(step+1,id,taskId);
      }
    } else {
      const existing=db.prepare('SELECT 1 FROM course_events WHERE user_id=? AND task_id=? AND step=? AND answer=?').get(id,taskId,step,normalized);
      duplicate=!!existing;
      if(!existing) {
        const amount=row.difficulty>=4?2:1;
        if(!correct)delta=-Math.min(p.rating,amount);
        else if(step===3)delta=amount;
        db.prepare('INSERT INTO course_events VALUES(?,?,?,?,?,?,?)').run(id,taskId,step,normalized,Number(correct),delta,Date.now());
        if(!correct)db.prepare('UPDATE course_progress SET rating=rating+?,wrong=wrong+1 WHERE user_id=?').run(delta,id);
        else if(step===3) {
          const mistakes=db.prepare('SELECT COUNT(*) n FROM course_events WHERE user_id=? AND task_id=? AND correct=0').get(id,taskId).n;
          db.prepare('INSERT INTO course_done(user_id,task_id,created,perfect) VALUES(?,?,?,?)').run(id,taskId,Date.now(),Number(mistakes===0));
          db.prepare('UPDATE course_progress SET rating=rating+?,peak=MAX(peak,rating+?),correct=correct+1,completed=completed+1,step=0 WHERE user_id=?').run(delta,delta,id);
        } else db.prepare('UPDATE course_progress SET step=step+1 WHERE user_id=?').run(id);
      }
    }
    db.exec('COMMIT');
  }catch(e){db.exec('ROLLBACK');throw e;}
  const finished=correct&&step===3;
  return {correct,duplicate,delta,finished,task:finished?null:publicTask(row,correct?step+1:step,replay),rating:progress(id).rating};
}
