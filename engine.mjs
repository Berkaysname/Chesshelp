import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const executable=fileURLToPath(new URL('./node_modules/stockfish/src/stockfish-17.1-lite-single-03e3232.js',import.meta.url));

export async function withEngine(fn) {
  const proc=spawn(process.execPath,[executable],{stdio:['pipe','pipe','pipe'],windowsHide:true});
  let buffer='', waiter=null, closed=false;
  const fail=(e)=>{closed=true;if(waiter){clearTimeout(waiter.timer);waiter.reject(e);waiter=null;}};
  proc.on('error',fail); proc.on('exit',()=>fail(Error('Engine wurde beendet.')));
  proc.stdout.on('data',chunk=>{
    buffer+=chunk.toString();
    const lines=buffer.split(/\r?\n/); buffer=lines.pop();
    for(const line of lines) if(waiter) {
      if(line.startsWith('info ') && line.includes(' score ')) {
        const score=line.match(/score (cp|mate) (-?\d+)/), pv=line.match(/ pv (.+)/);
        if(score && pv) waiter.info={type:score[1],value:Number(score[2]),pv:pv[1].split(' ')};
      }
      if(waiter.done(line)) {const w=waiter;waiter=null;clearTimeout(w.timer);w.resolve({line,...w.info});}
    }
  });
  const send=(cmd,done,timeout=20000)=>new Promise((resolve,reject)=>{
    if(closed || waiter) return reject(Error('Engine nicht verfügbar.'));
    const timer=setTimeout(()=>{waiter=null;proc.kill();reject(Error('Zeitüberschreitung der Engine.'));},timeout);
    waiter={resolve,reject,done,timer,info:{}};proc.stdin.write(cmd+'\n');
  });
  try {
    await send('uci',l=>l==='uciok');
    await send('isready',l=>l==='readyok');
    const search=async(fen,{ms=180,elo=null}={})=>{
      proc.stdin.write('setoption name Skill Level value '+(elo&&elo<1320?Math.max(0,Math.round((elo-400)/920*5)):20)+'\n');
      proc.stdin.write('setoption name UCI_LimitStrength value '+(elo>=1320?'true':'false')+'\n');
      if(elo>=1320) proc.stdin.write('setoption name UCI_Elo value '+Math.max(1320,Math.min(3190,elo))+'\n');
      return send('position fen '+fen+'\ngo movetime '+ms,l=>l.startsWith('bestmove '));
    };
    return await fn(search);
  } finally {proc.kill();}
}
