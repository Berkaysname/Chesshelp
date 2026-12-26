import { Chess } from 'chess.js';
import { db, token, eloChange } from './store.mjs';
import { withEngine } from './engine.mjs';
db.exec(`CREATE TABLE IF NOT EXISTS computer_games(id TEXT PRIMARY KEY,user_id INTEGER,state TEXT,status TEXT,result TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS computer_ratings(user_id INTEGER PRIMARY KEY,rating INTEGER DEFAULT 400);`);
const levels=[400,600,900,1200,1500,1800,2200,2600];
function board(s) {const b=new Chess();for(const m of s.moves)b.move(m);return b;}
function persist(g) {db.prepare('UPDATE computer_games SET state=?,status=?,result=? WHERE id=?').run(JSON.stringify(g.s),g.status,g.result||null,g.id);}
function finish(g,result) {
  g.status='finished';g.result=result;
  const score=result==='Sieg'?1:result==='Remis'?0.5:0;
  db.prepare('INSERT OR IGNORE INTO computer_ratings(user_id) VALUES(?)').run(g.user_id);
  const rating=db.prepare('SELECT rating FROM computer_ratings WHERE user_id=?').get(g.user_id).rating;
  const expected=1/(1+10**((g.s.level-rating)/400));
  db.prepare('UPDATE computer_ratings SET rating=MAX(100,rating+?) WHERE user_id=?').run(Math.round(24*(score-expected)),g.user_id);
  persist(g);
}
async function reply(g,b) {
  const start=Date.now();
  const r=await withEngine(search=>search(b.fen(),{ms:g.s.think,elo:g.s.level}));
  const m=r.line?.split(' ')[1];if(!m||m==='(none)')throw Error('Kein Engine-Zug verfügbar.');
  const c=b.turn();b.move({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});g.s.moves=b.history();
  g.s.clocks[c]=Math.max(0,g.s.clocks[c]-(Date.now()-start));g.s.tick=Date.now();
}
function view(g) {const b=board(g.s);return {id:g.id,fen:b.fen(),moves:g.s.moves,side:g.s.side,status:g.status,result:g.result,clocks:g.s.clocks,turn:b.turn(),tick:g.s.tick};}
const pending=new Set();
export async function computer(user,action,body) {
  if(pending.has(user.id)) throw Error('Stockfish berechnet noch den Zug.');
  pending.add(user.id);
  try {return await runComputer(user,action,body);} finally {pending.delete(user.id);}
}
async function runComputer(user,action,body) {
  if(action==='start') {
    const level=levels.includes(body.level)?body.level:1200,side=body.side==='b'?'b':'w';
    const seconds=[300,600,1800].includes(body.seconds)?body.seconds:600;
    const s={level,side,think:[200,350,1000].includes(body.think)?body.think:350,moves:[],clocks:{w:seconds*1000,b:seconds*1000},tick:Date.now()};
    const g={id:token(),user_id:user.id,s,status:'playing'};
    if(side==='b') await reply(g,new Chess());
    db.prepare('INSERT INTO computer_games VALUES(?,?,?,?,?,?)').run(g.id,user.id,JSON.stringify(s),g.status,null,Date.now());
    return view(g);
  }
  const row=db.prepare('SELECT * FROM computer_games WHERE id=? AND user_id=?').get(body.id,user.id);
  if(!row||row.status!=='playing') throw Error('Keine aktive Computerpartie.');
  const g={...row,s:JSON.parse(row.state)},b=board(g.s);
  if(action==='resign') {finish(g,'Niederlage');return view(g);}
  if(action!=='move'||b.turn()!==g.s.side) throw Error('Du bist nicht am Zug.');
  const c=b.turn();g.s.clocks[c]=Math.max(0,g.s.clocks[c]-(Date.now()-g.s.tick));
  if(!g.s.clocks[c]) {finish(g,'Niederlage');return view(g);}
  try {b.move({from:body.from,to:body.to,promotion:body.promotion||'q'});}catch{throw Error('Illegaler Zug.');}
  g.s.moves=b.history();
  if(b.isCheckmate()) finish(g,'Sieg');
  else if(b.isGameOver()) finish(g,'Remis');
  else {
    await reply(g,b);
    if(b.isCheckmate()) finish(g,'Niederlage');
    else if(b.isGameOver()) finish(g,'Remis');
    else if(!g.s.clocks[b.turn()]) finish(g,'Niederlage');
    else persist(g);
  }
  return view(g);
}
