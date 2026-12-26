import {Chess} from 'chess.js';
export function createPremoveQueue(){
  let value=null;
  return {
    set(move){value=move;},
    peek(){return value;},
    take(){const move=value;value=null;return move;}
  };
}
export function premoveTargets(board,from,side) {
  const p=board.get(from);
  if(!p||p.color!==side)return [];
  const x=from.charCodeAt(0)-97,y=Number(from[1])-1,out=[];
  const square=(a,b)=>a>=0&&a<8&&b>=0&&b<8?String.fromCharCode(97+a)+(b+1):null;
  const add=(a,b)=>{const s=square(a,b);if(s&&board.get(s)?.color!==side)out.push(s);return s;};
  if(p.type==='p'){
    const d=side==='w'?1:-1,one=square(x,y+d);
    if(one&&!board.get(one)){add(x,y+d);if(y===(side==='w'?1:6)&&!board.get(square(x,y+2*d)))add(x,y+2*d);}
    for(const dx of [-1,1])add(x+dx,y+d);
  } else if(p.type==='n'){
    for(const [a,b] of [[1,2],[2,1],[-1,2],[-2,1],[1,-2],[2,-1],[-1,-2],[-2,-1]])add(x+a,y+b);
  } else {
    const dirs=p.type==='b'?[[1,1],[1,-1],[-1,1],[-1,-1]]:p.type==='r'?[[1,0],[-1,0],[0,1],[0,-1]]:[[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]];
    for(const [a,b] of dirs)for(let i=1;i<=(p.type==='k'?1:7);i++){
      const s=add(x+a*i,y+b*i);if(!s||board.get(s))break;
    }
    const rank=side==='w'?'1':'8',rights=board.fen().split(' ')[2];
    if(p.type==='k'&&from==='e'+rank)for(const [right,rook,path,to] of [
      [side==='w'?'K':'k','h',['f','g'],'g'],[side==='w'?'Q':'q','a',['b','c','d'],'c']
    ])if(rights.includes(right)&&board.get(rook+rank)?.type==='r'&&path.every(f=>!board.get(f+rank)))out.push(to+rank);
  }
  return [...new Set(out)];
}
export function legalPremove(fen,side,move) {
  if(!move)return null;
  try {
    const b=new Chess(fen);
    if(b.turn()!==side)return null;
    const m=b.move({from:move.from,to:move.to,promotion:move.promotion||'q'});
    return {fen:b.fen(),move:m};
  }catch{return null;}
}
