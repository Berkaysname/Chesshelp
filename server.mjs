import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { WebSocketServer } from 'ws';
import { Chess } from 'chess.js';
import { db, guest, sessionUser, newSession, passwordHash, passwordMatches, publicUser, token } from './store.mjs';
import { newPuzzle, submitMove, themes, puzzles, hint, insights, dailyStats } from './puzzles.mjs';
import { room, subscribe, activeGames } from './multiplayer.mjs';
import { withEngine } from './engine.mjs';
import { battle } from './battle.mjs';
import { annotate, openingName } from './analysis.mjs';
import { computer } from './computer.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const production=process.argv.includes('--production');
const vite=production?null:await (await import('vite')).createServer({server:{middlewareMode:true},appType:'spa'});
const cookie=(res,t)=>res.setHeader('Set-Cookie','cm_session='+t+'; HttpOnly; SameSite=Lax; Path=/; Max-Age=2592000'+(process.env.HTTPS==='1'?'; Secure':''));
const getToken=req=>/(?:^|;\s*)cm_session=([a-f0-9]+)/.exec(req.headers.cookie||'')?.[1];
function json(res,status,data) {res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store'});res.end(JSON.stringify(data));}
async function body(req) {
  let s='';for await(const chunk of req) {s+=chunk;if(s.length>1000000) throw Error('Eingabe zu groß.');}
  return s?JSON.parse(s):{};
}
const uci=m=>({from:m.slice(0,2),to:m.slice(2,4),promotion:m[4]||'q'});
function score(info) {return info.type==='mate'?(info.value>0?10000:-10000):info.value||0;}
function requireAccount(u) {if(!u.username) throw Error('Bitte registriere dich oder melde dich an.');}
const authAttempts=new Map();
async function api(req,res,url) {
  let user=sessionUser(getToken(req));
  if(!user) {const g=guest();user=g.user;cookie(res,g.token);}
  if(req.method==='POST' && req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) throw Error('Ungültiger Ursprung.');
  const b=req.method==='POST'?await body(req):{};
  const route=url.pathname;
  if(route==='/api/me' && req.method==='GET') return json(res,200,{user:publicUser(user.id),themes,puzzleCount:puzzles.length});
  if(route==='/api/register' && req.method==='POST') {
    const name=String(b.name||'').trim(),pass=String(b.password||'');
    if(!/^[a-zA-Z0-9_]{3,24}$/.test(name)||pass.length<8||pass.length>128) throw Error('Name: 3–24 Buchstaben, Zahlen oder _. Passwort: 8–128 Zeichen.');
    if(db.prepare('SELECT id FROM users WHERE username=?').get(name)) throw Error('Dieser Name ist bereits vergeben.');
    const id=user.username?Number(db.prepare('INSERT INTO users(username,password) VALUES(?,?)').run(name,passwordHash(pass)).lastInsertRowid):user.id;
    if(!user.username) db.prepare('UPDATE users SET username=?,password=? WHERE id=?').run(name,passwordHash(pass),id);
    cookie(res,newSession(id));return json(res,200,{user:publicUser(id)});
  }
  if(route==='/api/login' && req.method==='POST') {
    const ip=req.socket.remoteAddress, now=Date.now(), hits=(authAttempts.get(ip)||[]).filter(t=>now-t<60000);
    if(hits.length>=12) throw Error('Bitte versuche es in einer Minute erneut.');
    hits.push(now);authAttempts.set(ip,hits);
    const u=db.prepare('SELECT * FROM users WHERE username=?').get(String(b.name||'').slice(0,24));
    if(!u||!passwordMatches(String(b.password||'').slice(0,128),u.password)) throw Error('Anmeldedaten stimmen nicht.');
    authAttempts.delete(ip);cookie(res,newSession(u.id));return json(res,200,{user:publicUser(u.id)});
  }
  if(route==='/api/logout' && req.method==='POST') {
    db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
    const g=guest();cookie(res,g.token);return json(res,200,{user:publicUser(g.user.id)});
  }
  if(route==='/api/puzzle' && req.method==='POST') return json(res,200,newPuzzle(user,b.theme||'all',b.mode||'training',b.opening));
  if(route==='/api/insights' && req.method==='GET') return json(res,200,insights(user.id));
  if(route==='/api/daily' && req.method==='GET') return json(res,200,dailyStats(user.id));
  if(route==='/api/move' && req.method==='POST') return json(res,200,submitMove(user,b.id,b.from,b.to,b.promotion));
  if(route==='/api/hint' && req.method==='POST') return json(res,200,hint(user,b.id));
  if(route==='/api/battle' && req.method==='POST') return json(res,200,battle(user,b));
  if(route==='/api/computer' && req.method==='POST') return json(res,200,await computer(user,b.action,b));
  if(route==='/api/rush/start' && req.method==='POST') {
    db.prepare('INSERT OR REPLACE INTO rush_runs VALUES(?,?,0,1)').run(user.id,Date.now());
    return json(res,200,{started:Date.now()});
  }
  if(route==='/api/ranking' && req.method==='GET') {
    const online=url.searchParams.get('type')==='online';
    const rows=db.prepare('SELECT id,username name,rating,peak,online,online_peak FROM users WHERE username IS NOT NULL ORDER BY '+(online?'online':'rating')+' DESC LIMIT 100').all();
    return json(res,200,{rows:rows.map((r,i)=>({...r,solved:db.prepare("SELECT COUNT(*) n FROM attempts WHERE user_id=? AND status='solved'").get(r.id).n,rank:i+1}))});
  }
  if(route==='/api/room' && req.method==='POST') return json(res,200,room(user.id,b.action,b));
  if(route==='/api/active' && req.method==='GET') return json(res,200,{games:activeGames(user.id)});
  if(route==='/api/player' && req.method==='GET') {
    const p=db.prepare('SELECT username name,online,online_peak,wins,losses,draws FROM users WHERE username=?').get(url.searchParams.get('name')||'');
    if(!p) throw Error('Spieler nicht gefunden.');
    return json(res,200,p);
  }
  if(route==='/api/games' && req.method==='GET') {
    const rows=db.prepare("SELECT id,white,black,state,result,created FROM games WHERE (white=? OR black=?) AND status='finished' ORDER BY created DESC LIMIT 50").all(user.id,user.id);
    const analyses=db.prepare('SELECT id,pgn,result,created FROM analyses WHERE user_id=? ORDER BY created DESC LIMIT 30').all(user.id);
    return json(res,200,{games:rows.map(g=>({id:g.id,result:g.result,moves:JSON.parse(g.state).moves,created:g.created})),analyses:analyses.map(a=>({id:a.id,pgn:a.pgn,result:JSON.parse(a.result),created:a.created}))});
  }
  if(route==='/api/engine' && req.method==='POST') {
    const board=new Chess(String(b.fen||'')), levels=[400,600,900,1200,1500,1800,2200,2600], target=levels.includes(b.elo)?b.elo:1200;
    const result=await withEngine(search=>search(board.fen(),{ms:Math.min(1500,Math.max(150,Number(b.ms)||350)),elo:target}));
    return json(res,200,{...result,move:result.line?.split(' ')[1]});
  }
  if(route==='/api/analyze' && req.method==='POST') {
    const board=new Chess();board.loadPgn(String(b.pgn||''),{strict:false});
    const history=board.history({verbose:true});if(!history.length||history.length>160) throw Error('Bitte eine PGN-Partie mit 1–160 Halbzügen importieren.');
    const positions=[history[0].before,...history.map(m=>m.after)];
    const evaluations=await withEngine(async search=>{
      const out=[];
      for(const fen of positions) {const r=await search(fen,{ms:120});out.push({score:score(r)*(new Chess(fen).turn()==='w'?1:-1),best:r.line?.split(' ')[1],pv:r.pv||[]});}
      return out;
    });
    const moves=annotate(history,evaluations);
    const accuracy=Math.round(moves.reduce((n,m)=>n+Math.max(0,100-m.loss*0.4),0)/moves.length);
    const result={moves,accuracy,initial:positions[0],opening:openingName(history,board.header())};
    if(b.save) db.prepare('INSERT INTO analyses(user_id,pgn,result,created) VALUES(?,?,?,?)').run(user.id,String(b.pgn),JSON.stringify(result),Date.now());
    return json(res,200,result);
  }
  if(route==='/api/chesscom' && req.method==='GET') {
    const name=url.searchParams.get('name')||'';if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name)) throw Error('Ungültiger Chess.com-Name.');
    const r=await fetch('https://api.chess.com/pub/player/'+encodeURIComponent(name)+'/games/archives',{headers:{'User-Agent':'ChessMaster/1.0'},signal:AbortSignal.timeout(15000)});
    if(!r.ok) throw Error('Chess.com ist nicht erreichbar oder der Spieler wurde nicht gefunden.');
    const archives=(await r.json()).archives;if(!archives?.length) throw Error('Keine öffentlichen Partien gefunden.');
    const last=await fetch(archives.at(-1),{headers:{'User-Agent':'ChessMaster/1.0'},signal:AbortSignal.timeout(15000)});
    if(!last.ok) throw Error('Partien konnten nicht geladen werden.');
    const games=(await last.json()).games.filter(g=>g.rules==='chess'&&g.pgn).slice(-30).reverse();
    return json(res,200,{games:games.map(g=>({pgn:g.pgn,white:g.white.username,black:g.black.username,url:g.url}))});
  }
  if(route==='/api/openings' && req.method==='GET') {
    const {openings}=await import('./openings.mjs');return json(res,200,{openings});
  }
  throw Error('Unbekannter Endpunkt.');
}
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.wasm':'application/wasm'};
const server=http.createServer(async(req,res)=>{
  try {
    const url=new URL(req.url,'http://localhost');
    if(url.pathname.startsWith('/api/')) return await api(req,res,url);
    if(vite) return vite.middlewares(req,res);
    let file=path.resolve(root,'dist','.'+decodeURIComponent(url.pathname));
    const dist=path.resolve(root,'dist');
    if(!file.startsWith(dist+path.sep) && file!==dist) {res.writeHead(403);return res.end();}
    try {if(!(await stat(file)).isFile()) file=path.join(dist,'index.html');} catch {file=path.join(dist,'index.html');}
    res.writeHead(200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream'});res.end(await readFile(file));
  } catch(e) {if(!res.headersSent) json(res,400,{error:e.message||'Anfrage fehlgeschlagen.'});else res.end();}
});
const wss=new WebSocketServer({noServer:true});
server.on('upgrade',(req,socket,head)=>{
  if(req.url!=='/live') return;
  const user=sessionUser(getToken(req));
  if(!user || (req.headers.origin&&new URL(req.headers.origin).host!==req.headers.host)) return socket.destroy();
  wss.handleUpgrade(req,socket,head,ws=>{subscribe(user.id,ws);wss.emit('connection',ws,req);});
});
const port=Number(process.env.PORT)||5173;
server.listen(port,process.env.HOST||'127.0.0.1',()=>console.log('ChessMaster läuft auf http://localhost:'+port));
