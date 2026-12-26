import { Chess } from 'chess.js';
import { db, token, eloChange } from './store.mjs';
const queue=new Map(), listeners=new Map();
const times={blitz:180,rapid:600,classical:1800};
export function subscribe(id,ws) {
  if(!listeners.has(id)) listeners.set(id,new Set());
  listeners.get(id).add(ws);
  ws.on('close',()=>{listeners.get(id)?.delete(ws);if(!listeners.get(id)?.size) {listeners.delete(id);queue.delete(id);}});
}
function notify(id,data) {for(const ws of listeners.get(id)||[]) if(ws.readyState===1) ws.send(JSON.stringify(data));}
function name(id) {return db.prepare('SELECT username FROM users WHERE id=?').get(id)?.username||'Gast';}
function get(id) {const g=db.prepare('SELECT * FROM games WHERE id=?').get(id);if(!g) throw Error('Raum nicht gefunden.');return {...g,s:JSON.parse(g.state)};}
function save(g) {db.prepare('UPDATE games SET white=?,black=?,state=?,status=?,result=? WHERE id=?').run(g.white,g.black,JSON.stringify(g.s),g.status,g.result||null,g.id);}
function view(g,id) {
  const b=new Chess(g.s.fen);
  const clocks={...g.s.clocks};
  if(g.status==='playing') clocks[b.turn()]=Math.max(0,clocks[b.turn()]-(Date.now()-g.s.tick));
  return {id:g.id,status:g.status,result:g.result,white:g.white?name(g.white):null,black:g.black?name(g.black):null,side:g.white===id?'w':g.black===id?'b':null,fen:g.s.fen,moves:g.s.moves,clocks,control:g.s.control,drawOffer:g.s.drawOffer,turn:b.turn()};
}
function broadcast(g) {for(const id of [g.white,g.black].filter(Boolean)) notify(id,{type:'game',game:view(g,id)});}
function finish(g,result,reason) {
  if(g.status!=='playing') return;
  g.status='finished';g.result=result+' · '+reason;
  const w=db.prepare('SELECT online FROM users WHERE id=?').get(g.white).online;
  const b=db.prepare('SELECT online FROM users WHERE id=?').get(g.black).online;
  const score=result==='1-0'?1:result==='0-1'?0:0.5;
  const expected=1/(1+10**((b-w)/400)), change=Math.round(24*(score-expected));
  const col=score===1?'wins':score===0?'losses':'draws', other=score===0?'wins':score===1?'losses':'draws';
  db.prepare('UPDATE users SET online=online+?,online_peak=MAX(online_peak,online+?),'+col+'='+col+'+1 WHERE id=?').run(change,change,g.white);
  db.prepare('UPDATE users SET online=online-?,online_peak=MAX(online_peak,online-?),'+other+'='+other+'+1 WHERE id=?').run(change,change,g.black);
  save(g);broadcast(g);
}
function make(id,control) {
  const code=token().slice(0,8).toUpperCase(), seconds=times[control]||times.rapid;
  const s={fen:new Chess().fen(),moves:[],clocks:{w:seconds*1000,b:seconds*1000},tick:Date.now(),control:control in times?control:'rapid',drawOffer:null};
  db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?)').run(code,id,null,JSON.stringify(s),'waiting',null,Date.now());
  return get(code);
}
export function room(id,action,body={}) {
  if(!db.prepare('SELECT username FROM users WHERE id=?').get(id)?.username) throw Error('Bitte zuerst anmelden.');
  if(action==='create') return view(make(id,body.control),id);
  if(action==='search') {
    const control=body.control in times?body.control:'rapid';
    const match=[...queue].find(([uid,c])=>uid!==id&&c===control);
    if(!match) {queue.set(id,control);return {waiting:true};}
    queue.delete(match[0]);queue.delete(id);const g=make(match[0],control);g.black=id;g.status='playing';g.s.tick=Date.now();save(g);broadcast(g);return view(g,id);
  }
  if(action==='cancel') {queue.delete(id);return {cancelled:true};}
  const g=get(String(body.code||'').toUpperCase());
  if(action==='join') {
    if(g.status==='waiting'&&g.white!==id) {g.black=id;g.status='playing';g.s.tick=Date.now();save(g);broadcast(g);}
    else if(g.white!==id&&g.black!==id) throw Error('Dieser Raum ist bereits belegt.');
    return view(g,id);
  }
  if(g.white!==id&&g.black!==id) throw Error('Kein Zugriff auf diese Partie.');
  if(action==='state') return view(g,id);
  if(g.status!=='playing') throw Error('Die Partie läuft nicht.');
  const b=new Chess(), side=g.white===id?'w':'b';
  for(const san of g.s.moves) b.move(san);
  const now=Date.now(),turn=b.turn();
  g.s.clocks[turn]=Math.max(0,g.s.clocks[turn]-(now-g.s.tick));g.s.tick=now;
  if(!g.s.clocks[turn]) {finish(g,turn==='w'?'0-1':'1-0','Zeit');return view(g,id);}
  if(action==='move') {
    if(turn!==side) throw Error('Du bist nicht am Zug.');
    let m;try {m=b.move({from:body.from,to:body.to,promotion:body.promotion||'q'});} catch {throw Error('Illegaler Zug.');}
    g.s.fen=b.fen();g.s.moves.push(m.san);g.s.drawOffer=null;
    if(b.isCheckmate()) {finish(g,side==='w'?'1-0':'0-1','Matt');return view(g,id);}
    if(b.isGameOver()) {finish(g,'½-½','Remis');return view(g,id);}
  } else if(action==='resign') {finish(g,side==='w'?'0-1':'1-0','Aufgabe');return view(g,id);}
  else if(action==='draw') {
    if(g.s.drawOffer && g.s.drawOffer!==side) {finish(g,'½-½','Remis vereinbart');return view(g,id);}
    g.s.drawOffer=side;
  } else throw Error('Unbekannte Aktion.');
  save(g);broadcast(g);return view(g,id);
}
export function activeGames(id) {
  return db.prepare("SELECT id FROM games WHERE (white=? OR black=?) AND status IN ('waiting','playing') ORDER BY created DESC").all(id,id).map(r=>view(get(r.id),id));
}
setInterval(()=>{
  for(const row of db.prepare("SELECT id FROM games WHERE status='playing'").all()) {
    const g=get(row.id),turn=new Chess(g.s.fen).turn();
    if(g.s.clocks[turn]-(Date.now()-g.s.tick)<=0) {g.s.clocks[turn]=0;finish(g,turn==='w'?'0-1':'1-0','Zeit');}
  }
},1000).unref();
