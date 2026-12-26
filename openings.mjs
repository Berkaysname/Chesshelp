import { readFileSync } from 'node:fs';
export const openings=['a','b','c','d','e'].flatMap(letter=>
  readFileSync(new URL('./assets/openings-'+letter+'.tsv',import.meta.url),'utf8').trim().split(/\r?\n/).slice(1)
  .map(line=>{const [eco,name,pgn]=line.split('\t');return {eco,name,pgn};}).filter(x=>x.pgn)
);
