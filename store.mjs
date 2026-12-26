import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { randomBytes, scryptSync, timingSafeEqual, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const dir=fileURLToPath(new URL('./data/',import.meta.url));
mkdirSync(dir,{recursive:true});
export const db=new DatabaseSync(process.env.CHESSMASTER_TEST==='1'?':memory:':dir+'chessmaster.sqlite');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE, password TEXT, rating INTEGER DEFAULT 400, peak INTEGER DEFAULT 400, online INTEGER DEFAULT 1200, online_peak INTEGER DEFAULT 1200, wins INTEGER DEFAULT 0, losses INTEGER DEFAULT 0, draws INTEGER DEFAULT 0, rush INTEGER DEFAULT 0, created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER, expires INTEGER);
CREATE TABLE IF NOT EXISTS attempts(id TEXT PRIMARY KEY,user_id INTEGER,puzzle TEXT,ply INTEGER DEFAULT 1,status TEXT DEFAULT 'active',mode TEXT,started INTEGER,delta INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,white INTEGER,black INTEGER,state TEXT,status TEXT,result TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS analyses(id INTEGER PRIMARY KEY,user_id INTEGER,pgn TEXT,result TEXT,created INTEGER);
`);
try {db.exec('ALTER TABLE attempts ADD COLUMN hinted INTEGER DEFAULT 0');} catch {}
try {db.exec('ALTER TABLE attempts ADD COLUMN duration INTEGER');} catch {}
export const token=()=>randomBytes(24).toString('hex');
const hash=s=>createHash('sha256').update(s).digest('hex');
export function newSession(userId) {
  const t=token(); db.prepare('INSERT INTO sessions VALUES(?,?,?)').run(hash(t),userId,Date.now()+30*86400000);return t;
}
export function sessionUser(t) {
  if(!t) return null;
  return db.prepare('SELECT users.* FROM sessions JOIN users ON users.id=sessions.user_id WHERE token=? AND expires>?').get(hash(t),Date.now())||null;
}
export function guest() {
  const id=Number(db.prepare('INSERT INTO users DEFAULT VALUES').run().lastInsertRowid);
  return {user:db.prepare('SELECT * FROM users WHERE id=?').get(id),token:newSession(id)};
}
export function passwordHash(p) {
  const salt=token(); return salt+':'+scryptSync(p,salt,64).toString('hex');
}
export function passwordMatches(p,stored) {
  if(!stored) return false;
  const [salt,key]=stored.split(':'); const a=Buffer.from(key,'hex'), b=scryptSync(p,salt,64);
  return a.length===b.length && timingSafeEqual(a,b);
}
export function publicUser(id) {
  const u=db.prepare('SELECT * FROM users WHERE id=?').get(id);
  const stats=db.prepare("SELECT COUNT(*) total, COALESCE(SUM(status='solved'),0) solved, COALESCE(SUM(status='failed'),0) failed FROM attempts WHERE user_id=? AND status IN ('solved','failed')").get(id);
  const history=db.prepare("SELECT puzzle,status,delta,started,mode FROM attempts WHERE user_id=? AND status IN ('solved','failed') ORDER BY started DESC LIMIT 200").all(id);
  let aiRating=400;try {aiRating=db.prepare('SELECT rating FROM computer_ratings WHERE user_id=?').get(id)?.rating||400;}catch{}
  return {id:u.id,name:u.username||'Gast',guest:!u.username,rating:u.rating,peak:u.peak,online:u.online,onlinePeak:u.online_peak,aiRating,wins:u.wins,losses:u.losses,draws:u.draws,rush:u.rush,...stats,history};
}
export function eloChange(player,puzzle,success) {
  const expected=1/(1+10**((puzzle-player)/400));
  return success?Math.max(1,Math.round(32*(1-expected))):-Math.max(1,Math.round(32*expected));
}
