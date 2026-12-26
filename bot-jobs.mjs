const jobs=new Map();
export function cancelBotJob(key) {
  const job=jobs.get(key);
  if(job){jobs.delete(key);job.abort();}
}
export function hasBotJob(key){return jobs.has(key);}
export function startBotJob(key,work,complete,fail) {
  cancelBotJob(key);
  const controller=new AbortController();
  jobs.set(key,controller);
  Promise.resolve().then(()=>work(controller.signal)).then(result=>{
    if(jobs.get(key)===controller&&!controller.signal.aborted)complete(result);
  }).catch(error=>{
    if(jobs.get(key)===controller&&!controller.signal.aborted)fail(error);
  }).finally(()=>{if(jobs.get(key)===controller)jobs.delete(key);});
}
