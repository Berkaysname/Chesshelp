import { readFileSync } from 'node:fs';
import { Chess } from 'chess.js';
import { db, token, eloChange, publicUser } from './store.mjs';
export const puzzles=JSON.parse(readFileSync(new URL('./puzzles.json',import.meta.url),'utf8'));
const byId=new Map(puzzles.map(p=>[p.id,p]));
let themeIndex={};
if(!process.env.CHESSMASTER_REINDEX) {
  try {themeIndex=JSON.parse(readFileSync(new URL('./theme-index.json',import.meta.url),'utf8'));}catch{}
}
export const themes={
  mateIn1:'Matt in 1',mateIn2:'Matt in 2',mateIn3:'Matt in 3',mateDefense:'Matt verhindern',
  queen:'Dame gewinnen',rook:'Turm gewinnen',hangingPiece:'Figur gewinnen',fork:'Gabel',
  pin:'Fesselung',skewer:'Spieß',discoveredCheck:'Abzugsschach',kingsideAttack:'König angreifen',
  promotion:'Bauernumwandlung',defense:'Beste Verteidigung',doubleAttack:'Doppelangriff',doubleCheck:'Doppelschach',sacrifice:'Opfer',endgame:'Endspiel'
};
function captures(p) {
  const squares={};let rank=8,file=0;
  for(const c of p.fen.split(' ')[0]) {
    if(c==='/') {rank--;file=0;}
    else if(/\d/.test(c)) file+=Number(c);
    else {squares['abcdefgh'[file]+rank]=c.toLowerCase();file++;}
  }
  const out=[];
  p.moves.forEach((m,i)=>{
    const from=m.slice(0,2),to=m.slice(2,4),piece=squares[from];
    if(i%2===1&&squares[to]) out.push(squares[to]);
    delete squares[from];squares[to]=m[4]||piece;
    if(piece==='k'&&Math.abs(from.charCodeAt(0)-to.charCodeAt(0))===2) {
      const kingSide=to[0]==='g',r=from[1],rf=(kingSide?'h':'a')+r,rt=(kingSide?'f':'d')+r;
      squares[rt]=squares[rf];delete squares[rf];
    }
  });
  return out;
}
export function matches(p,t) {
  if(!t||t==='all') return true;
  if((t==='mateDefense'||t==='discoveredCheck')&&!process.env.CHESSMASTER_REINDEX)
    return !!themeIndex[p.id]?.includes(t);
  if(t==='queen'||t==='rook') {
    return captures(p).includes(t==='queen'?'q':'r');
  }
  if(t==='discoveredCheck') {
    if(!p.themes.includes('discoveredAttack')) return false;
    try {
      const b=new Chess(p.fen);
      for(let i=0;i<p.moves.length;i++) {
        const m=p.moves[i],move=b.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});
        if(i%2===1&&b.isCheck()) {
          const king=b.board().flat().find(x=>x?.type==='k'&&x.color===b.turn());
          if(king&&b.attackers(king.square,move.color).some(s=>s!==move.to)) return true;
        }
      }
    }catch{}
    return false;
  }
  if(t==='doubleAttack') return p.themes.includes('fork')||p.themes.includes('discoveredAttack');
  if(t==='mateDefense') {
    if(!p.themes.includes('defensiveMove')) return false;
    try {
      const b=new Chess(p.fen),m=p.moves[0];b.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});
      if(b.isCheck()) return false;
      const f=b.fen().split(' ');f[1]=f[1]==='w'?'b':'w';f[3]='-';
      const threat=new Chess(f.join(' '));
      return threat.moves({verbose:true}).some(m=>{threat.move(m);const mate=threat.isCheckmate();threat.undo();return mate;});
    }catch{return false;}
  }
  if(t==='defense'||t==='defensiveMove') return p.themes.includes('defensiveMove');
  return p.themes.includes(t);
}
const themePools=new Map();
function pool(theme) {
  if(!theme||theme==='all') return puzzles;
  if(!themePools.has(theme)) themePools.set(theme,puzzles.filter(p=>matches(p,theme)));
  return themePools.get(theme);
}
function play(b,m) {return b.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});}
function boardAt(p,ply) {const b=new Chess(p.fen);for(let i=0;i<ply;i++) play(b,p.moves[i]);return b;}
export function hint(user,id) {
  const a=db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=? AND status=\'active\'').get(id,user.id);
  if(!a) throw Error('Keine aktive Aufgabe.');
  db.prepare('UPDATE attempts SET hinted=1 WHERE id=?').run(id);
  return {square:byId.get(a.puzzle).moves[a.ply].slice(0,2)};
}
export function newPuzzle(user,theme='all',mode='training',opening='') {
  if(mode==='daily'&&db.prepare("SELECT id FROM attempts WHERE user_id=? AND mode='daily' AND started>=? AND status IN ('solved','failed')").get(user.id,Math.floor(Date.now()/86400000)*86400000))
    throw Error('Du hast das heutige Tagesrätsel bereits abgeschlossen.');
  if(mode==='rush') {
    const run=db.prepare('SELECT * FROM rush_runs WHERE user_id=?').get(user.id);
    if(!run?.active||Date.now()-run.started>=180000) throw Error('Die Rush-Runde ist beendet.');
  }
  if(theme!=='all' && !(theme in themes)) throw Error('Unbekanntes Thema.');
  let candidates=pool(theme);
  let recommendation=null;
  if(mode==='training'&&theme==='all'&&Math.random()<0.35) {
    const counts={};
    for(const row of db.prepare('SELECT result FROM analyses WHERE user_id=? ORDER BY created DESC LIMIT 8').all(user.id)) {
      for(const m of JSON.parse(row.result).moves) for(const f of m.features||[]) counts[f]=(counts[f]||0)+1;
    }
    const focus=Object.entries(counts).filter(([f])=>['Gabel','Damenschutz','Mattchance','Endspiel'].includes(f)).sort((a,b)=>b[1]-a[1])[0]?.[0];
    if(focus) {
      recommendation={Gabel:'fork',Damenschutz:'defense',Mattchance:'mateIn1',Endspiel:'endgame'}[focus];
      candidates=pool(recommendation);
    }
  }
  if(mode==='opening') {
    const tag=String(opening).split(':')[0].trim().replaceAll(' ','_');
    candidates=candidates.filter(p=>p.opening?.split(' ').includes(tag));
  }
  if(!candidates.length) throw Error('Für dieses Thema sind keine Aufgaben vorhanden.');
  if(mode==='daily') {
    const day=Math.floor(Date.now()/86400000);
    candidates=[puzzles.filter(p=>p.themes.includes('mateIn2')&&p.rating>1200&&p.rating<1700)[day%puzzles.filter(p=>p.themes.includes('mateIn2')&&p.rating>1200&&p.rating<1700).length]];
  }
  const recent=new Set(db.prepare('SELECT puzzle FROM attempts WHERE user_id=? ORDER BY started DESC LIMIT 12').all(user.id).map(x=>x.puzzle));
  const recentResults=db.prepare("SELECT status FROM attempts WHERE user_id=? AND status IN ('solved','failed') ORDER BY started DESC LIMIT 10").all(user.id);
  const rate=recentResults.length?recentResults.filter(x=>x.status==='solved').length/recentResults.length:0.65;
  const adjustment=recentResults.length>=5?Math.round((rate-0.65)*250):0;
  const target=mode==='daily'?1500:Math.max(650,user.rating+adjustment);
  let best=[],distance=Infinity;
  // Sample the pool, preferring nearby ratings and avoiding recent tasks.
  for(let i=0;i<Math.min(350,candidates.length*2);i++) {
    const p=candidates[Math.floor(Math.random()*candidates.length)];
    const d=Math.abs(p.rating-target)+Math.random()*180+(recent.has(p.id)&&mode!=='daily'?10000:0);
    if(d<distance) {best=[p];distance=d;}
  }
  const p=best[0]; if(!p) throw Error('Keine Aufgabe verfügbar.');
  db.prepare("UPDATE attempts SET status='abandoned' WHERE user_id=? AND status='active'").run(user.id);
  const id=token();db.prepare('INSERT INTO attempts(id,user_id,puzzle,mode,started) VALUES(?,?,?,?,?)').run(id,user.id,p.id,mode,Date.now());
  return {id,puzzleId:p.id,fen:boardAt(p,1).fen(),rating:p.rating,mode,theme,recommendation,source:p.url,status:'active',ply:1};
}
export function dailyStats(id) {
  const start=Math.floor(Date.now()/86400000)*86400000;
  const a=db.prepare("SELECT COUNT(*) total,COALESCE(SUM(status='solved'),0) solved,MIN(CASE WHEN status='solved' THEN duration END) fastest FROM attempts WHERE mode='daily' AND started>=? AND status IN ('solved','failed')").get(start);
  const own=db.prepare("SELECT status FROM attempts WHERE user_id=? AND mode='daily' AND started>=? AND status IN ('solved','failed') LIMIT 1").get(id,start);
  return {total:a.total,solved:a.solved,fastest:a.fastest,own:own?.status||null};
}
export function insights(id) {
  const rows=db.prepare("SELECT puzzle,status FROM attempts WHERE user_id=? AND status IN ('solved','failed')").all(id);
  const counts={};
  for(const row of rows) {
    const p=byId.get(row.puzzle);if(!p)continue;
    for(const t of p.themes) if(t in themes) {
      counts[t]??={total:0,failed:0};counts[t].total++;if(row.status==='failed')counts[t].failed++;
    }
  }
  const analyses=db.prepare('SELECT result FROM analyses WHERE user_id=?').all(id).map(a=>JSON.parse(a.result));
  const mistakes={};
  for(const a of analyses) for(const m of a.moves) for(const f of new Set(m.features||[])) mistakes[f]=(mistakes[f]||0)+1;
  return {themes:Object.entries(counts).map(([key,v])=>({key,label:themes[key],...v})).sort((a,b)=>b.total-a.total),
    mistakes,
    analyses:analyses.length,average:analyses.length?Math.round(analyses.reduce((s,a)=>s+a.accuracy,0)/analyses.length):null,
    best:analyses.length?Math.max(...analyses.map(a=>a.accuracy)):null,
    blunders:analyses.reduce((s,a)=>s+a.moves.filter(m=>m.label==='Grober Fehler').length,0)};
}
export function submitMove(user,id,from,to,promotion='q') {
  const a=db.prepare('SELECT * FROM attempts WHERE id=? AND user_id=?').get(id,user.id);
  if(!a||a.status!=='active') throw Error('Diese Aufgabe ist nicht mehr aktiv.');
  if(a.mode==='rush') {
    const run=db.prepare('SELECT * FROM rush_runs WHERE user_id=?').get(user.id);
    if(!run?.active||Date.now()-run.started>=180000) throw Error('Die Rush-Runde ist beendet.');
  }
  const p=byId.get(a.puzzle), b=boardAt(p,a.ply);
  let m;try {m=b.move({from,to,promotion});} catch {throw Error('Dieser Zug ist nicht legal.');}
  const uci=from+to+(m.promotion||'');
  const correct=uci===p.moves[a.ply] || (p.themes.includes('mateIn1')&&b.isCheckmate());
  let ply=a.ply,status='active',delta=0;
  if(!correct) status='failed';
  else {ply++;if(ply<p.moves.length) {play(b,p.moves[ply]);ply++;} if(ply>=p.moves.length || b.isCheckmate()) status='solved';}
  if(status!=='active') {
    const current=db.prepare('SELECT rating FROM users WHERE id=?').get(user.id).rating;
    delta=a.mode==='daily'?0:eloChange(current,p.rating,status==='solved');
    if(a.hinted&&delta>0) delta=Math.floor(delta/2);
    const rating=Math.max(100,current+delta);delta=rating-current;
    db.prepare('UPDATE users SET rating=?, peak=MAX(peak,?) WHERE id=?').run(rating,rating,user.id);
    if(a.mode==='rush') {
      if(status==='solved') {
        db.prepare('UPDATE rush_runs SET score=score+1 WHERE user_id=?').run(user.id);
        db.prepare('UPDATE users SET rush=MAX(rush,(SELECT score FROM rush_runs WHERE user_id=?)) WHERE id=?').run(user.id,user.id);
      } else db.prepare('UPDATE rush_runs SET active=0 WHERE user_id=?').run(user.id);
    }
  }
  db.prepare('UPDATE attempts SET ply=?,status=?,delta=?,duration=? WHERE id=?').run(ply,status,delta,status==='active'?null:Date.now()-a.started,id);
  let solution=null;
  if(status!=='active') {
    const s=new Chess(p.fen);play(s,p.moves[0]);solution=[];
    for(const move of p.moves.slice(1)) solution.push(play(s,move).san);
  }
  return {status,correct,fen:status==='failed'?boardAt(p,a.ply).fen():b.fen(),ply,delta,solution,themes:p.themes,user:publicUser(user.id)};
}
