import {setTimeout as sleep} from 'node:timers/promises';
import {startBotJob,cancelBotJob,hasBotJob} from './bot-jobs.mjs';
import {Chess} from 'chess.js';
import {db,token} from './store.mjs';
import {fetchCloneGames} from './chesscom.mjs';
import {analyzeGame} from './analyze-job.mjs';
import {withEngine} from './engine.mjs';
import {openingName} from './analysis.mjs';
import {saveCloneGames} from './clone-explorer.mjs';

db.exec(`CREATE TABLE IF NOT EXISTS clone_bots(id TEXT PRIMARY KEY,owner INTEGER,name TEXT,profile TEXT,created INTEGER,updated INTEGER,UNIQUE(owner,name));
CREATE TABLE IF NOT EXISTS clone_cache(owner INTEGER,url TEXT,version TEXT,summary TEXT,PRIMARY KEY(owner,url,version));
CREATE TABLE IF NOT EXISTS clone_games(id TEXT PRIMARY KEY,owner INTEGER,bot TEXT,state TEXT,status TEXT,result TEXT);
`);
const version='sf19-lite-style-v1';
const modes=['bullet','blitz','rapid','daily','unknown'];
const vals={p:1,n:3,b:3,r:5,q:9,k:0};
const key=fen=>fen.split(' ').slice(0,4).join(' ');
const phase=b=>b.board().flat().filter(p=>p&&p.type!=='p'&&p.type!=='k').reduce((n,p)=>n+vals[p.type],0)<=14?'end':Number(b.fen().split(' ')[5])<=10?'opening':'middle';
const uci=m=>m.from+m.to+(m.promotion||'');
const forward=(sq,c)=>c==='w'?Number(sq[1]):9-Number(sq[1]);
function traits(b,m) {
  const enemy=m.color==='w'?'b':'w';
  return {
    attack:!!m.san.includes('+')||m.san.includes('#')||(m.piece!=='k'&&forward(m.to,m.color)>=5&&['c','d','e','f'].includes(m.to[0])),
    check:/[+#]/.test(m.san),capture:!!m.captured,pawnTrade:m.piece==='p'&&m.captured==='p',
    exchange:!!m.captured&&m.piece!=='k'&&Math.abs(vals[m.piece]-vals[m.captured])<=2,
    develop:m.piece!=='p'&&m.piece!=='k'&&forward(m.from,m.color)===1&&forward(m.to,m.color)>1,
    castle:m.san.startsWith('O-O'),center:['d4','e4','d5','e5'].includes(m.to),
    advance:forward(m.to,m.color)>forward(m.from,m.color),
    pawnCenter:m.piece==='p'&&['c','d','e','f'].includes(m.to[0]),
    pawnWing:m.piece==='p'&&['a','b','g','h'].includes(m.to[0]),
    activity:m.piece!=='p'&&m.piece!=='k'&&forward(m.to,m.color)>forward(m.from,m.color),
    retreat:forward(m.to,m.color)<forward(m.from,m.color),
    defend:b.isCheck()&&(m.piece==='k'||!!m.captured||m.san.includes('+')),
    exposed: m.piece!=='k'&&vals[m.piece]>=3&&b.isAttacked(m.to,enemy)&&!m.captured
  };
}
function material(b,side) {return b.board().flat().filter(Boolean).reduce((n,p)=>n+(p.color===side?1:-1)*vals[p.type],0);}
function endType(b) {
  const p=b.board().flat().filter(x=>x&&x.type!=='k'),types=new Set(p.map(x=>x.type).filter(x=>x!=='p'));
  return !types.size?'Bauernendspiel':types.size===1?({r:'Turmendspiel',b:'Läuferendspiel',n:'Springerendspiel',q:'Damenendspiel'})[[...types][0]]:'Gemischtes Endspiel';
}
export function summarizeCloneGame(g,a) {
  const b=new Chess();b.loadPgn(g.pgn,{strict:false});
  const h=b.history({verbose:true}),rows=[],book={},opening=openingName(h.slice(0,12),b.header());
  const comments=new Map(b.getComments().map(c=>[c.fen,c.comment]));
  const base=Number(String(g.timeControl||'').split('+')[0])||0;
  const endTypes=new Set();
  for(let i=0;i<h.length;i++) {
    const m=h[i];if(m.color!==g.side)continue;
    const pos=new Chess(m.before),stage=phase(pos),chosen=traits(pos,m),options=pos.moves({verbose:true});
    const availability={};
    for(const opt of options)for(const [k,v] of Object.entries(traits(pos,opt)))if(v)availability[k]=(availability[k]||0)+1/options.length;
    const ev=a.moves[i];if(!ev)continue;
    const after=new Chess(m.after),reply=h[i+1],traded=!!m.captured&&reply?.to===m.to&&!!reply.captured;
    const clock=comments.get(m.after)?.match(/\[%clk\s+(\d+):(\d+):(\d+(?:\.\d+)?)\]/);
    const seconds=clock?Number(clock[1])*3600+Number(clock[2])*60+Number(clock[3]):null;
    const end=stage==='end'?endType(pos):null;if(end)endTypes.add(end);
    rows.push({stage,traits:chosen,availability,loss:ev.loss,category:ev.category,trade:traded,
      material:material(pos,g.side),endType:end,lowTime:seconds===null?null:seconds<Math.max(10,base*.1)});
    if(i<16) {const k=key(m.before);book[k]??={};book[k][uci(m)]=(book[k][uci(m)]||0)+1;}
  }
  return {mode:modes.includes(g.mode)?g.mode:'unknown',side:g.side,result:g.result,rating:g.rating??null,opening,book,rows,endTypes:[...endTypes]};
}
function aggregate(summaries) {
  const rows=summaries.flatMap(s=>s.rows),n=rows.length,counts={},book={},features={},endings={},endResults={},openings={},errors={},losses={},timedLosses={low:[],normal:[]};
  let lossSum=0,quality=0,trades=0,earlyTrades=0,endCount=0,endQuality=0;
  for(const s of summaries) {
    const k=s.side+'|'+s.opening;
    openings[k]??={name:s.opening,side:s.side,games:0,wins:0,draws:0,losses:0};
    const o=openings[k];o.games++;if(s.result==='win')o.wins++;else if(['agreed','repetition','stalemate','insufficient','50move','timevsinsufficient'].includes(s.result))o.draws++;else o.losses++;
    for(const type of s.endTypes||[]) {
      endResults[type]??={games:0,wins:0,draws:0,losses:0};
      const e=endResults[type];e.games++;
      if(s.result==='win')e.wins++;else if(['agreed','repetition','stalemate','insufficient','50move','timevsinsufficient'].includes(s.result))e.draws++;else e.losses++;
    }
    for(const [pos,moves] of Object.entries(s.book)) {book[pos]??={};for(const [u,c] of Object.entries(moves))book[pos][u]=(book[pos][u]||0)+c;}
  }
  for(const r of rows) {
    counts[r.category]=(counts[r.category]||0)+1;lossSum+=r.loss;quality+=Math.max(0,100-r.loss*.4);
    if(r.trade){trades++;if(r.stage==='opening')earlyTrades++;}
    if(r.stage==='end'){endCount++;endQuality+=Math.max(0,100-r.loss*.4);endings[r.endType]=(endings[r.endType]||0)+1;}
    for(const [k,v] of Object.entries(r.traits)) {
      features[k]??={chosen:0,available:0};features[k].chosen+=Number(v);features[k].available+=r.availability[k]||0;
    }
    const bucket=r.stage+'|'+(r.material>1?'ahead':r.material< -1?'behind':'equal');
    losses[bucket]??=[];losses[bucket].push(r.loss);
    if(r.lowTime!==null)timedLosses[r.lowTime?'low':'normal'].push(r.loss);
    errors[r.category]=(errors[r.category]||0)+1;
  }
  const weights={};
  for(const [k,v] of Object.entries(features)) {
    const observed=(v.chosen+4)/(n+8),available=(v.available+4)/(n+8);
    weights[k]=Math.max(-2,Math.min(2,Math.log(observed/(1-observed))-Math.log(available/(1-available))));
  }
  const grouped={},conditionalWeights={};
  for(const r of rows) {
    const bucket=r.stage+'|'+(r.material>1?'ahead':r.material< -1?'behind':'equal');
    grouped[bucket]??=[];grouped[bucket].push(r);
  }
  for(const [bucket,group] of Object.entries(grouped)) {
    if(group.length<12)continue;
    conditionalWeights[bucket]={};
    for(const k of Object.keys(weights)) {
      const observed=(group.reduce((n,r)=>n+Number(!!r.traits[k]),0)+6)/(group.length+12);
      const available=(group.reduce((n,r)=>n+(r.availability[k]||0),0)+6)/(group.length+12);
      const local=Math.log(observed/(1-observed))-Math.log(available/(1-available));
      conditionalWeights[bucket][k]=Math.max(-2,Math.min(2,.7*local+.3*weights[k]));
    }
  }
  const pct=k=>n?Math.round(100*(features[k]?.chosen||0)/n):null;
  const ratings=summaries.map(s=>s.rating).filter(x=>Number.isFinite(x)&&x>0);
  return {games:summaries.length,plies:n,referenceRating:ratings.length?Math.round(ratings.reduce((a,b)=>a+b,0)/ratings.length):null,
    counts,errors,averageLoss:n?Math.round(lossSum/n):null,quality:n?Math.round(quality/n):null,
    metrics:{attack:pct('attack'),defense:pct('defend'),risk:n?Math.round(rows.filter(r=>r.loss>=100||r.traits.exposed).length*100/n):null,
      exchanges:n?Math.round(trades*100/n):null,earlyExchanges:earlyTrades,development:pct('develop'),castling:pct('castle'),
      endQuality:endCount?Math.round(endQuality/endCount):null,endPlies:endCount,
      timedPlies:rows.filter(r=>r.lowTime!==null).length,lowTimeErrors:rows.filter(r=>r.lowTime&&r.loss>=100).length,
      pawnCenter:pct('pawnCenter'),activity:pct('activity')},
    openings:Object.values(openings).sort((a,b)=>b.games-a.games),endings,endResults,weights,conditionalWeights,losses,timedLosses,book};
}
export function buildProfile(summaries,identity) {
  const all=aggregate(summaries),byMode={};
  for(const mode of modes) {const subset=summaries.filter(s=>s.mode===mode);if(subset.length)byMode[mode]=aggregate(subset);}
  return {...identity,all,byMode,version};
}
function weighted(items,weight,random=Math.random) {
  const ws=items.map(x=>Math.max(0,weight(x))),total=ws.reduce((a,b)=>a+b,0);
  if(!total)return items[0];let t=random()*total;
  for(let i=0;i<items.length;i++){t-=ws[i];if(t<=0)return items[i];}return items.at(-1);
}
export function chooseCloneMove(b,profile,mode,lines,random=Math.random,clockRatio=null) {
  const style=profile.byMode[mode]?.games>=5?profile.byMode[mode]:profile.all;
  const legal=b.moves({verbose:true}),byU=new Map(legal.map(m=>[uci(m),m])),book=style.book[key(b.fen())];
  if(book) {
    const known=Object.entries(book).filter(([u])=>byU.has(u));
    if(known.length)return byU.get(weighted(known,x=>x[1],random)[0]);
  }
  const candidates=Object.values(lines||{}).map(l=>({m:byU.get(l.pv?.[0]),score:l.type==='mate'?(l.value>0?10000:-10000):l.value})).filter(x=>x.m&&Number.isFinite(x.score));
  if(!candidates.length)return null;
  const best=Math.max(...candidates.map(x=>x.score)),stage=phase(b),mat=material(b,b.turn()),bucket=stage+'|'+(mat>1?'ahead':mat< -1?'behind':'equal');
  const timed=clockRatio===null?null:style.timedLosses?.[clockRatio<.1?'low':'normal'];
  const losses=timed?.length>=10?timed:style.losses[bucket]?.length?style.losses[bucket]:Object.values(style.losses).flat();
  const target=losses.length?losses[Math.floor(random()*losses.length)]:0;
  const weights=style.conditionalWeights?.[bucket]||style.weights;
  return weighted(candidates,x=>{
    const f=traits(b,x.m),bias=Object.entries(f).reduce((s,[k,v])=>s+(v?(weights[k]||0):0),0);
    return Math.exp(Math.max(-6,Math.min(6,bias*.55-Math.abs((best-x.score)-target)/75)));
  },random).m;
}

const jobs=new Map(),queue=[];let running=false;
function publicProfile(p) {
  const traitNames={attack:'Angriff',check:'Schachgebote',exchange:'Tausch',develop:'Entwicklung',castle:'Rochade',
    center:'Zentrum',pawnCenter:'Zentrale Bauernzüge',activity:'Figurenaktivität',retreat:'Rückzüge',defend:'Schachabwehr'};
  const clean=s=>s?{games:s.games,plies:s.plies,referenceRating:s.referenceRating??null,counts:s.counts,averageLoss:s.averageLoss,quality:s.quality,
    tendencies:Object.entries(s.weights||{}).filter(([k,v])=>traitNames[k]&&v>0.15).sort((a,b)=>b[1]-a[1]).slice(0,3).map(([k])=>traitNames[k]),
    metrics:s.metrics,openings:s.openings.slice(0,20),endings:s.endings,endResults:s.endResults}:null;
  return {name:p.name,avatar:p.avatar,ratings:p.ratings,all:clean(p.all),
    byMode:Object.fromEntries(Object.entries(p.byMode).map(([k,v])=>[k,clean(v)]))};
}
function botView(row) {
  return {id:row.id,updated:row.updated,...publicProfile(JSON.parse(row.profile))};
}
export function cloneLibrary(owner) {
  return db.prepare('SELECT * FROM clone_bots WHERE owner=? ORDER BY updated DESC').all(owner).map(botView);
}
function pump() {
  if(running||!queue.length)return;
  running=true;const j=queue.shift();
  (async()=>{
    try {
      j.status='running';
      const {profile,games}=await fetchCloneGames(j.name,{onStage:s=>j.stage=s});
      j.total=games.length;
      if(!games.length)throw Error('Keine öffentlichen Standardpartien gefunden.');
      const summaries=[];
      for(let i=0;i<games.length;i++) {
        const g=games[i];j.stage='Partien werden analysiert';j.completed=i;j.percent=0;
        const cached=db.prepare('SELECT summary FROM clone_cache WHERE owner=? AND url=? AND version=?').get(j.owner,g.url,version);
        if(cached&&JSON.parse(cached.summary).summary.side===g.side) {summaries.push(JSON.parse(cached.summary).summary);}
        else {
          const analysis=await analyzeGame(g.pgn,p=>j.percent=p,{ms:75});
          const summary=summarizeCloneGame(g,analysis);
          db.prepare('INSERT OR REPLACE INTO clone_cache VALUES(?,?,?,?)').run(j.owner,g.url,version,JSON.stringify({summary,pgn:g.pgn,analysis}));
          summaries.push(summary);
        }
        j.completed=i+1;j.percent=100;
        await new Promise(resolve=>setImmediate(resolve));
      }
      j.stage='Spielprofil wird berechnet';
      const p=buildProfile(summaries,profile),old=db.prepare('SELECT id FROM clone_bots WHERE owner=? AND name=? COLLATE NOCASE').get(j.owner,profile.name);
      const id=old?.id||token(),now=Date.now();
      if(old)db.prepare('UPDATE clone_bots SET profile=?,updated=? WHERE id=?').run(JSON.stringify(p),now,id);
      else db.prepare('INSERT INTO clone_bots VALUES(?,?,?,?,?,?)').run(id,j.owner,profile.name,JSON.stringify(p),now,now);
      saveCloneGames(id,games);
      j.botId=id;j.status='done';j.stage='Bot erstellt';j.percent=100;
    }catch(e){j.status='error';j.error=e.message;}
    finally {running=false;pump();}
  })();
}
export function startClone(owner,name) {
  if([...jobs.values()].some(j=>j.owner===owner&&['queued','running'].includes(j.status)))throw Error('Es läuft bereits eine Spieleranalyse.');
  name=String(name||'').trim();if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name))throw Error('Bitte einen gültigen Chess.com-Benutzernamen eingeben.');
  const j={id:token(),owner,name,status:'queued',stage:'Wartet auf Analyse',completed:0,total:0,percent:0,created:Date.now()};
  jobs.set(j.id,j);queue.push(j);pump();return {id:j.id};
}
export function cloneStatus(owner,id) {
  const j=jobs.get(id);if(!j||j.owner!==owner)throw Error('Spieleranalyse nicht gefunden.');
  const {status,stage,completed,total,percent,error,botId}=j;return {status,stage,completed,total,percent,error,botId};
}
setInterval(()=>{for(const [id,j] of jobs)if(Date.now()-j.created>86400000&&['done','error'].includes(j.status))jobs.delete(id);},3600000).unref();

const controls={bullet:60,blitz:180,rapid:600,classic:1800};
function boardOf(s){const b=new Chess();for(const m of s.moves)b.move(m);return b;}
function view(g){const b=boardOf(g.s);return {id:g.id,fen:b.fen(),moves:g.s.moves,side:g.s.side,turn:b.turn(),clocks:g.s.clocks,tick:g.s.tick,status:g.status,result:g.result,mode:g.s.mode,rating:g.s.rating??null,fast:!!g.s.fast};}
function save(g){db.prepare('UPDATE clone_games SET state=?,status=?,result=? WHERE id=?').run(JSON.stringify(g.s),g.status,g.result||null,g.id);}
function finish(g,result){g.status='finished';g.result=result;save(g);}
function schedule(g){
  startBotJob('clone:'+g.id,async signal=>{
    const row=db.prepare('SELECT profile FROM clone_bots WHERE id=? AND owner=?').get(g.bot,g.owner);
    if(!row)throw Error('Bot-Profil fehlt.');
    const p=JSON.parse(row.profile),b=boardOf(g.s),start=Date.now();
    const normal={bullet:250,blitz:450,rapid:750,classic:1000};
    const ms=g.s.fast?Math.min(normal[g.s.mode],180):normal[g.s.mode];
    const wait=g.s.fast?550+Math.random()*350:(g.s.mode==='bullet'?900:1700)+Math.random()*900;
    const [r]=await Promise.all([
      withEngine(search=>search(b.fen(),{ms,multiPv:6}),{analysis:true,signal}),
      sleep(wait,undefined,{signal})
    ]);
    const fallback=r.line?.split(' ')[1],ratio=g.s.clocks[b.turn()]/(controls[g.s.mode]*1000);
    const m=chooseCloneMove(b,p,g.s.mode,r.lines,Math.random,ratio)||b.moves({verbose:true}).find(x=>uci(x)===fallback);
    if(!m)throw Error('Kein legaler Bot-Zug verfügbar.');
    const side=b.turn();b.move(m);g.s.moves=b.history();g.s.clocks[side]=Math.max(0,g.s.clocks[side]-(Date.now()-start));g.s.tick=Date.now();
    return {b,side};
  },({b,side})=>{
    if(b.isCheckmate()||!g.s.clocks[side])finish(g,'Niederlage');
    else if(b.isGameOver())finish(g,'Remis');
    else {g.status='playing';save(g);}
  },()=>{g.status='error';g.result='Bot-Berechnung fehlgeschlagen. Bitte neu starten.';save(g);});
}
export async function clonePlay(owner,action,body){
  if(action==='start'){
    const row=db.prepare('SELECT * FROM clone_bots WHERE id=? AND owner=?').get(body.botId,owner);
    if(!row)throw Error('Bot nicht gefunden.');
    const mode=Object.hasOwn(controls,body.mode)?body.mode:'rapid',side=body.side==='b'?'b':'w',seconds=controls[mode];
    const profile=JSON.parse(row.profile),style=profile.byMode[mode]?.games>=5?profile.byMode[mode]:profile.all;
    const rating=style.referenceRating??profile.ratings?.[mode]??null;
    const g={id:token(),owner,bot:row.id,status:side==='b'?'thinking':'playing',s:{mode,side,rating,fast:body.fast===true,moves:[],clocks:{w:seconds*1000,b:seconds*1000},tick:Date.now()}};
    db.prepare('INSERT INTO clone_games VALUES(?,?,?,?,?,?)').run(g.id,owner,row.id,JSON.stringify(g.s),g.status,null);
    if(g.status==='thinking')schedule(g);
    return view(g);
  }
  const row=db.prepare('SELECT * FROM clone_games WHERE id=? AND owner=?').get(body.id,owner);
  if(!row)throw Error('Bot-Partie nicht gefunden.');
  const g={...row,s:JSON.parse(row.state)},b=boardOf(g.s),key='clone:'+g.id;
  if(action==='state'){if(g.status==='thinking'&&!hasBotJob(key))schedule(g);return view(g);}
  if(['cancel','resign'].includes(action)&&!['playing','thinking'].includes(g.status))return view(g);
  if(!['playing','thinking'].includes(g.status))throw Error('Keine aktive Bot-Partie.');
  if(action==='cancel'){cancelBotJob(key);g.status='cancelled';save(g);return view(g);}
  if(action==='resign'){cancelBotJob(key);finish(g,'Niederlage');return view(g);}
  if(action!=='move'||g.status!=='playing'||b.turn()!==g.s.side)throw Error('Du bist nicht am Zug.');
  if(typeof body.fast==='boolean')g.s.fast=body.fast;
  const side=b.turn(),remaining=Math.max(0,g.s.clocks[side]-(Date.now()-g.s.tick));
  if(!remaining){g.s.clocks[side]=0;finish(g,'Niederlage auf Zeit');return view(g);}
  try{b.move({from:body.from,to:body.to,promotion:body.promotion||'q'});}catch{throw Error('Illegaler Zug.');}
  g.s.clocks[side]=remaining;g.s.moves=b.history();g.s.tick=Date.now();
  if(b.isCheckmate())finish(g,'Sieg');
  else if(b.isGameOver())finish(g,'Remis');
  else {g.status='thinking';save(g);schedule(g);}
  return view(g);
}
