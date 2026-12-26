import { Chess } from 'chess.js';
import { openings } from './openings.mjs';
const values={p:1,n:3,b:3,r:5,q:9,k:100};
function forkAt(board,square,color) {
  let targets=0;
  for(const row of board.board()) for(const p of row) if(p&&p.color!==color&&values[p.type]>=3 && board.attackers(p.square,color).includes(square)) targets++;
  return targets>=2;
}
export function annotate(history,evaluations) {
  return history.map((m,i)=>{
    const before=evaluations[i],after=evaluations[i+1],sign=m.color==='w'?1:-1;
    const loss=Math.max(0,Math.min(1000,(before.score-after.score)*sign));
    const played=m.from+m.to+(m.promotion||'');
    let best=before.best;try {const t=new Chess(m.before);best=t.move({from:best.slice(0,2),to:best.slice(2,4),promotion:best[4]||'q'}).san;} catch {}
    const next=new Chess(m.after),features=[];
    const pieces=next.board().flat().filter(Boolean);
    const material=pieces.filter(p=>p.type!=='p'&&p.type!=='k').reduce((n,p)=>n+values[p.type],0);
    const phase=material<=14?'Endspiel':i<20?'Eröffnung':'Mittelspiel';
    const enemy=m.color==='w'?'b':'w';
    const offered=values[m.piece]>=3 && m.piece!=='k' && next.isAttacked(m.to,enemy) && !m.captured;
    const brilliance=played===before.best&&offered&&loss<35&&after.score*sign>=-50;
    if(loss>=60) {
      features.push(phase);
      if(history[i+1]?.captured==='q') features.push('Damenschutz');
      if(forkAt(next,m.to,m.color)) features.push('Gabel');
      try {
        const alt=new Chess(m.before),u=before.best;
        const bm=alt.move({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]||'q'});
        if(forkAt(alt,bm.to,m.color)&&!forkAt(next,m.to,m.color)) features.push('Gabel');
        if(bm.san.includes('#')) features.push('Mattchance');
      }catch{}
    }
    const label=brilliance?'Brillant-Kandidat':loss>=250?'Grober Fehler':loss>=120?'Fehler':loss>=60?'Ungenauigkeit':played===before.best?'Bester Zug':loss>=25?'Solide':'Gut';
    return {san:m.san,fen:m.after,before:before.score,after:after.score,best,loss,label,pv:before.pv,phase,features};
  });
}
export function openingName(history,header) {
  if(header?.Opening) return header.Opening;
  const normalize=s=>s.replace(/\d+\.(\.\.)?/g,'').trim().replace(/\s+/g,' ');
  const sequence=history.map(m=>m.san).join(' ');
  let found=null,length=0;
  for(const o of openings) {
    const line=normalize(o.pgn);
    if(line.length>length && (sequence===line||sequence.startsWith(line+' '))) {found=o.name;length=line.length;}
  }
  return found||header?.ECO||'Unbekannt';
}
