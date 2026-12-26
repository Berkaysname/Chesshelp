import {Chess} from 'chess.js';
import {fetchCloneGames} from './chesscom.mjs';
import {analyzeGame} from './analyze-job.mjs';
import {db,token} from './store.mjs';
const jobs=new Map();
export function startRecentAnalysis(owner,name,limit){
  name=String(name||'').trim();
  if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name))throw Error('Bitte einen gültigen Chess.com-Benutzernamen eingeben.');
  if(![60,90].includes(limit))throw Error('Bitte 60 oder 90 Partien auswählen.');
  if([...jobs.values()].some(j=>j.owner===owner&&['fetching','running'].includes(j.status)))throw Error('Es läuft bereits eine Sammelanalyse.');
  const j={id:token(),owner,name,limit,status:'fetching',stage:'Partien werden geladen',total:0,completed:0,failed:0,results:[],progress:0,created:Date.now()};
  jobs.set(j.id,j);
  (async()=>{
    try{
      const data=await fetchCloneGames(name,{limit,onStage:s=>j.stage=s});
      if(!data.games.length)throw Error('Keine öffentlichen Standardpartien gefunden.');
      j.total=data.games.length;j.status='running';j.stage='Stockfish analysiert die Partien';
      let cursor=0;
      async function worker(){
        while(cursor<data.games.length){
          const g=data.games[cursor++];
          try{
            const b=new Chess();b.loadPgn(g.pgn,{strict:false});
            const h=b.getHeaders(),viewer={name:data.profile.name,rating:g.rating};
            const result=await analyzeGame(g.pgn,()=>{},{ms:75,viewer});
            const source={url:g.url,white:h.White||'Weiß',black:h.Black||'Schwarz',date:h.Date||'',side:g.side,played:g.endTime||0};
            result.source=source;
            const saved=db.prepare('INSERT INTO analyses(user_id,pgn,result,created) VALUES(?,?,?,?)').run(owner,g.pgn,JSON.stringify(result),Date.now());
            const hits=result.moves.flatMap((m,index)=>m.color===g.side?[{index,san:m.san,category:m.category}]:[]);
            j.results.push({id:Number(saved.lastInsertRowid),...source,hits});
          }catch{j.failed++;}
          j.completed++;j.progress=Math.round(j.completed/j.total*100);
        }
      }
      await Promise.all([worker(),worker()]);
      j.results.sort((a,b)=>b.played-a.played);j.status='done';j.stage='Sammelanalyse abgeschlossen';
    }catch(e){j.status='error';j.error=e.message;}
  })();
  return {id:j.id};
}
export function recentStatus(owner,id){
  const j=jobs.get(id);if(!j||j.owner!==owner)throw Error('Sammelanalyse nicht gefunden.');
  const {status,stage,total,completed,failed,results,progress,error,name}=j;
  return {status,stage,total,completed,failed,results:status==='done'?results:[],progress,error,name};
}
export function savedAnalysis(owner,id){
  const row=db.prepare('SELECT result FROM analyses WHERE id=? AND user_id=?').get(Number(id),owner);
  if(!row)throw Error('Analyse nicht gefunden.');
  return JSON.parse(row.result);
}
setInterval(()=>{for(const [id,j] of jobs)if(Date.now()-j.created>86400000&&['done','error'].includes(j.status))jobs.delete(id);},3600000).unref();
