export async function chessComGames(name,month='',request=fetch) {
  if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name)) throw Error('Bitte einen gültigen Chess.com-Benutzernamen eingeben.');
  const headers={'User-Agent':'ChessMaster/1.1 (public game analysis)','Accept':'application/json'};
  async function get(url) {
    let response;
    try {response=await request(url,{headers,signal:AbortSignal.timeout(25000)});}
    catch {throw Error('Chess.com ist gerade nicht erreichbar. Prüfe die Internetverbindung und versuche es erneut.');}
    if(response.status===404) throw Error('Chess.com-Spieler oder Monatsarchiv nicht gefunden.');
    if(response.status===429) throw Error('Chess.com begrenzt gerade die Anfragen. Bitte später erneut versuchen.');
    if(!response.ok) throw Error('Chess.com antwortet mit HTTP '+response.status+'.');
    try {return await response.json();} catch {throw Error('Chess.com hat keine gültigen Spieldaten geliefert.');}
  }
  const base='https://api.chess.com/pub/player/'+name.toLowerCase()+'/games';
  const data=await get(base+'/archives');
  const months=(data.archives||[]).map(u=>u.match(/\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean).reverse();
  if(!months.length) return {months:[],games:[],month:''};
  const selected=month||months[0];
  if(!months.includes(selected)) throw Error('Dieses Monatsarchiv ist nicht verfügbar.');
  const archive=await get(base+'/'+selected);
  const games=(archive.games||[]).filter(g=>g.rules==='chess'&&g.pgn).sort((a,b)=>(b.end_time||0)-(a.end_time||0)).slice(0,100)
    .map(g=>({pgn:g.pgn,white:g.white?.username||'Weiß',black:g.black?.username||'Schwarz',
      whiteRating:g.white?.rating??null,blackRating:g.black?.rating??null,timeClass:g.time_class||null,url:g.url,endTime:g.end_time}));
  return {months,month:selected,games};
}

export async function fetchCloneGames(name,{request=fetch,onStage=()=>{},limit=60}={}) {
  limit=[60,90].includes(limit)?limit:60;
  name=String(name||'').trim();
  if(!/^[a-zA-Z0-9_-]{2,40}$/.test(name))throw Error('Bitte einen gültigen Chess.com-Benutzernamen eingeben.');
  const base='https://api.chess.com/pub/player/'+name.toLowerCase();
  async function get(url) {
    for(let i=0;i<2;i++) {
      let r;try {r=await request(url,{headers:{'User-Agent':'ChessMaster/1.2','Accept':'application/json'},signal:AbortSignal.timeout(25000)});}
      catch {throw Error('Chess.com ist gerade nicht erreichbar.');}
      if(r.status===429&&i===0) {
        const seconds=Math.min(60,Math.max(2,Number(r.headers?.get?.('retry-after'))||5));
        onStage('Chess.com bittet um eine kurze Pause …');
        await new Promise(resolve=>setTimeout(resolve,seconds*1000));continue;
      }
      if(r.status===404)throw Error('Chess.com-Spieler oder Daten nicht gefunden.');
      if(r.status===429)throw Error('Chess.com begrenzt die Anfragen. Bitte später erneut versuchen.');
      if(!r.ok)throw Error('Chess.com antwortet mit HTTP '+r.status+'.');
      return r.json();
    }
  }
  onStage('Öffentliches Profil wird geladen');
  const profile=await get(base);
  onStage('Elo und Partienarchive werden geladen');
  const stats=await get(base+'/stats');
  const archives=await get(base+'/games/archives');
  const months=(archives.archives||[]).map(u=>u.match(/\/(\d{4}\/\d{2})$/)?.[1]).filter(Boolean).reverse();
  const games=[],seen=new Set();
  for(const month of months) {
    onStage('Partien werden gesammelt · '+Math.min(games.length,limit)+' / '+limit);
    const data=await get(base+'/games/'+month);
    for(const g of (data.games||[]).sort((a,b)=>(b.end_time||0)-(a.end_time||0))) {
      if(g.rules!=='chess'||!g.pgn||!g.url||seen.has(g.url))continue;
      const side=g.white?.username?.toLowerCase()===name.toLowerCase()?'w':g.black?.username?.toLowerCase()===name.toLowerCase()?'b':null;
      if(!side)continue;
      seen.add(g.url);
      games.push({url:g.url,pgn:g.pgn,endTime:g.end_time,mode:g.time_class||'unknown',timeControl:g.time_control,
        side,result:(side==='w'?g.white:g.black)?.result,rating:(side==='w'?g.white:g.black)?.rating??null,eco:g.eco});
    }
    if(games.length>=limit)break;
  }
  const ratings=Object.fromEntries(['bullet','blitz','rapid','daily'].map(k=>[k,stats['chess_'+k]?.last?.rating??null]));
  return {profile:{name:profile.username||name,avatar:profile.avatar||null,ratings},games:games.sort((a,b)=>(b.endTime||0)-(a.endTime||0)).slice(0,limit)};
}
