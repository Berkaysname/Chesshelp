import {Chess} from 'chess.js';
import {withEngine} from './engine.mjs';
import {annotate,openingName,playerReport} from './analysis.mjs';
import {db,token} from './store.mjs';
export async function analyzeGame(pgn,progress=()=>{},{ms=220,viewer=null}={}) {
  const board=new Chess();
  try {board.loadPgn(String(pgn||''),{strict:false});} catch(e) {throw Error('PGN konnte nicht gelesen werden: '+e.message.slice(0,120));}
  const history=board.history({verbose:true});
  if(!history.length||history.length>600) throw Error('Bitte eine PGN-Partie mit 1–600 Halbzügen importieren.');
  const positions=[history[0].before,...history.map(m=>m.after)];
  const evaluations=await withEngine(async search=>{
    const out=[];
    for(let i=0;i<positions.length;i++) {
      const fen=positions[i],b=new Chess(fen);
      if(b.isGameOver()) out.push({score:b.isCheckmate()?(b.turn()==='w'?-10000:10000):0,best:null,pv:[]});
      else {
        const r=await search(fen,{ms,multiPv:2});
        if(!r.type) throw Error('Stockfish hat keine Bewertung geliefert. Bitte erneut versuchen.');
        const score=r.type==='mate'?(r.value>0?10000:-10000):r.value;
        const sign=b.turn()==='w'?1:-1,alt=r.lines?.[2];
        const alternative=alt?(alt.type==='mate'?(alt.value>0?10000:-10000):alt.value)*sign:null;
        out.push({score:score*sign,alternative,best:r.line?.split(' ')[1],pv:r.pv||[]});
      }
      progress(Math.round((i+1)/positions.length*100));
    }
    return out;
  },{analysis:true});
  const moves=annotate(history,evaluations);
  const accuracy=Math.round(moves.reduce((n,m)=>n+Math.max(0,100-m.loss*0.4),0)/moves.length);
  return {moves,accuracy,initial:positions[0],opening:openingName(history,board.header()),engine:'Stockfish 19 Lite WASM',
    player:playerReport(history,moves,board.header(),viewer)};
}
const jobs=new Map(),queue=[];
let running=0;
function pump() {
  while(running<2&&queue.length) {
    const job=queue.shift();running++;job.status='running';
    analyzeGame(job.pgn,p=>job.progress=p,{viewer:job.viewer}).then(result=>{
      if(job.save) db.prepare('INSERT INTO analyses(user_id,pgn,result,created) VALUES(?,?,?,?)').run(job.user,job.pgn,JSON.stringify(result),Date.now());
      job.result=result;job.status='done';
    }).catch(e=>{job.status='error';job.error=e.message;}).finally(()=>{job.pgn=null;running--;pump();});
  }
}
export function startAnalysis(user,pgn,save,viewer=null) {
  if([...jobs.values()].some(j=>j.user===user&&(j.status==='queued'||j.status==='running'))) throw Error('Es läuft bereits eine Analyse. Bitte warte auf ihren Abschluss.');
  const job={id:token(),user,pgn:String(pgn||''),viewer,save:!!save,status:'queued',progress:0,created:Date.now()};
  jobs.set(job.id,job);queue.push(job);pump();return {id:job.id};
}
export function analysisStatus(user,id) {
  const j=jobs.get(id);if(!j||j.user!==user) throw Error('Analyseauftrag nicht gefunden.');
  return {status:j.status,progress:j.progress,result:j.result,error:j.error};
}
setInterval(()=>{
  for(const [id,j] of jobs) if(Date.now()-j.created>3600000&&['done','error'].includes(j.status)) jobs.delete(id);
},600000).unref();
