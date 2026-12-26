import {Chess} from 'chess.js';
import {createHash} from 'node:crypto';
import {db} from './store.mjs';
db.exec(`CREATE TABLE IF NOT EXISTS clone_bot_games(
  bot TEXT NOT NULL,url TEXT NOT NULL,pgn TEXT NOT NULL,side TEXT NOT NULL,mode TEXT,played INTEGER,
  PRIMARY KEY(bot,url));`);
export function saveCloneGames(bot,games){
  const put=db.prepare('INSERT OR REPLACE INTO clone_bot_games VALUES(?,?,?,?,?,?)');
  db.prepare('DELETE FROM clone_bot_games WHERE bot=?').run(bot);
  for(const g of games)put.run(bot,g.url,g.pgn,g.side,g.mode||'unknown',g.endTime||0);
}
function restoreGames(owner,bot,name){
  let rows=db.prepare('SELECT * FROM clone_bot_games WHERE bot=?').all(bot);
  if(rows.length)return rows;
  const recovered=[];
  for(const row of db.prepare('SELECT url,summary FROM clone_cache WHERE owner=?').all(owner)){
    try{
      const cached=JSON.parse(row.summary),b=new Chess();b.loadPgn(cached.pgn,{strict:false});
      const h=b.getHeaders(),side=h.White?.toLowerCase()===name.toLowerCase()?'w':h.Black?.toLowerCase()===name.toLowerCase()?'b':null;
      if(side)recovered.push({url:row.url,pgn:cached.pgn,side,mode:cached.summary?.mode||'unknown',played:0});
    }catch{}
  }
  if(recovered.length){saveCloneGames(bot,recovered.map(g=>({...g,endTime:g.played})));rows=db.prepare('SELECT * FROM clone_bot_games WHERE bot=?').all(bot);}
  return rows;
}
function moveKey(m){
  return createHash('sha256').update(m.before.split(' ').slice(0,4).join(' ')+'|'+m.from+m.to+(m.promotion||'')).digest('hex').slice(0,24);
}
const categories=new Set(['brilliant','great','best','excellent','good','book','inaccuracy','mistake','miss','blunder','tricky']);
export function cloneCategoryGames(owner,bot,category,mode='all',gameUrl=''){
  if(!categories.has(category))throw Error('Unbekannte Zugwertung.');
  const row=db.prepare('SELECT name FROM clone_bots WHERE id=? AND owner=?').get(bot,owner);
  if(!row)throw Error('Bot nicht gefunden.');
  const games=restoreGames(owner,bot,row.name),hits=[];let missing=0,line=null;
  for(const g of games){
    if(mode!=='all'&&g.mode!==mode)continue;
    try{
      const cached=db.prepare('SELECT summary FROM clone_cache WHERE owner=? AND url=? AND version=?').get(owner,g.url,'sf19-lite-style-v1');
      const evaluations=cached?JSON.parse(cached.summary).analysis?.moves:null;
      if(!evaluations){missing++;continue;}
      const b=new Chess();b.loadPgn(g.pgn,{strict:false});
      const h=b.getHeaders(),history=b.history({verbose:true});
      for(let i=0;i<history.length;i++){
        const m=history[i],ev=evaluations[i];
        if(m.color!==g.side||ev?.category!==category)continue;
        hits.push({url:g.url,ply:i+1,san:m.san,number:Number(m.before.split(' ')[5]),color:m.color,
          fen:m.after,loss:ev.loss,white:h.White||'Weiß',black:h.Black||'Schwarz',date:h.Date||'',mode:g.mode,played:g.played});
      }
      if(gameUrl===g.url)line={fens:[history[0]?.before||new Chess().fen(),...history.map(m=>m.after)],moves:history.map(m=>m.san)};
    }catch{missing++;}
  }
  return {hits:hits.sort((a,b)=>b.played-a.played||a.ply-b.ply),missing,line};
}
export function cloneExplorer(owner,bot,key='',gameUrl='',mode='all'){
  const row=db.prepare('SELECT name FROM clone_bots WHERE id=? AND owner=?').get(bot,owner);
  if(!row)throw Error('Bot nicht gefunden.');
  const games=restoreGames(owner,bot,row.name),moves=new Map(),matches=[];
  for(const g of games){
    if(mode!=='all'&&g.mode!==mode)continue;
    try{
      const b=new Chess();b.loadPgn(g.pgn,{strict:false});
      const h=b.getHeaders(),history=b.history({verbose:true});
      const info={url:g.url,white:h.White||'Weiß',black:h.Black||'Schwarz',result:h.Result||'*',
        date:h.Date||'',mode:g.mode,side:g.side,played:g.played};
      let first=null;const seen=new Set();
      for(let i=0;i<history.length;i++){
        const m=history[i];if(m.color!==g.side)continue;
        const id=moveKey(m);
        if(!moves.has(id))moves.set(id,{key:id,san:m.san,number:Number(m.before.split(' ')[5]),color:m.color,fen:m.after,count:0,ply:i+1});
        if(!seen.has(id)){moves.get(id).count++;seen.add(id);}
        if(id===key&&first===null)first=i+1;
      }
      if(first!==null){
        const initial=history[0]?.before||new Chess().fen();
        const match={...info,ply:first};
        if(gameUrl===g.url)match.line={fens:[initial,...history.map(m=>m.after)],moves:history.map(m=>m.san)};
        matches.push(match);
      }
    }catch{}
  }
  if(key)return {games:matches.sort((a,b)=>b.played-a.played)};
  return {moves:[...moves.values()].sort((a,b)=>b.count-a.count||a.ply-b.ply),gameCount:games.length};
}
