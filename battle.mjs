import { Chess } from 'chess.js';
import { db, token } from './store.mjs';
import { puzzles } from './puzzles.mjs';
db.exec(`CREATE TABLE IF NOT EXISTS battles(id TEXT PRIMARY KEY, white INTEGER, black INTEGER, state TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS rush_runs(user_id INTEGER PRIMARY KEY, started INTEGER, score INTEGER, active INTEGER);`);
const pool=puzzles.filter(p=>p.rating>=800&&p.rating<=1600&&p.moves.length>=2);
const pick=()=>pool[Math.floor(Math.random()*pool.length)].id;
const map=new Map(puzzles.map(p=>[p.id,p]));
function pos(p,ply) {const b=new Chess(p.fen);for(const m of p.moves.slice(0,ply))b.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});return b;}
export function battle(user,body) {
  if(!user.username) throw Error('Bitte zuerst anmelden.');
  const action=body.action;
  if(action==='create') {
    const id=token().slice(0,8).toUpperCase(),s={round:1,puzzle:pick(),points:[0,0],plies:[1,1],blocked:[false,false],deadline:0};
    db.prepare('INSERT INTO battles VALUES(?,?,?,?,?)').run(id,user.id,null,JSON.stringify(s),'waiting');
    return {id,status:'waiting',fen:pos(map.get(s.puzzle),1).fen(),round:1,scores:[]};
  }
  const g=db.prepare('SELECT * FROM battles WHERE id=?').get(String(body.code||'').toUpperCase());
  if(!g) throw Error('Battle nicht gefunden.');
  const s=JSON.parse(g.state);let side=g.white===user.id?0:g.black===user.id?1:-1;
  if(action==='join'&&side<0&&g.status==='waiting') {
    g.black=user.id;side=1;g.status='playing';s.deadline=Date.now()+60000;
  }
  if(side<0) throw Error('Du bist nicht Teilnehmer dieses Battles.');
  function advance() {
    if(s.round>=5) {g.status='finished';return;}
    s.round++;s.puzzle=pick();s.plies=[1,1];s.blocked=[false,false];s.deadline=Date.now()+60000;
  }
  if(g.status==='playing'&&Date.now()>s.deadline) advance();
  if(action==='move') {
    if(g.status!=='playing'||s.blocked[side]) throw Error('Diese Runde ist beendet.');
    const p=map.get(s.puzzle),b=pos(p,s.plies[side]);
    let m;try{m=b.move({from:body.from,to:body.to,promotion:body.promotion||'q'});}catch{throw Error('Illegaler Zug.');}
    if(body.from+body.to+(m.promotion||'')!==p.moves[s.plies[side]] && !(p.themes.includes('mateIn1')&&b.isCheckmate())) s.blocked[side]=true;
    else {
      s.plies[side]++;
      if(s.plies[side]<p.moves.length) {s.plies[side]++;} 
      if(s.plies[side]>=p.moves.length||b.isCheckmate()) {s.points[side]++;advance();}
    }
    if(s.blocked.every(Boolean)) advance();
  }
  db.prepare('UPDATE battles SET black=?,state=?,status=? WHERE id=?').run(g.black,JSON.stringify(s),g.status,g.id);
  const name=id=>id?db.prepare('SELECT username FROM users WHERE id=?').get(id).username:'Wartet';
  return {id:g.id,status:g.status,round:s.round,fen:pos(map.get(s.puzzle),s.plies[side]).fen(),blocked:s.blocked[side],scores:[{name:name(g.white),points:s.points[0]},{name:name(g.black),points:s.points[1]}]};
}
