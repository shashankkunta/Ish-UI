
export interface LocalExecutionResult {
  stdout: string; stderr: string; exitCode: number; executionTimeMs: number;
}
const workerSource = String.raw`
self.onmessage = async ({data}) => {
  const send = self.postMessage.bind(self);
  const lines = []; let size = 0;
  const log = (...args) => {
    if (size >= 16000) return;
    const line = args.map(x => { try { return typeof x === 'string' ? x : JSON.stringify(x) ?? String(x); } catch { return '[unprintable]'; } }).join(' ').slice(0, 16000-size);
    lines.push(line); size += line.length + 1;
  };
  try {
    const fn = new Function('input', 'console', '"use strict";\n' + data.code);
    await fn(data.input, Object.freeze({log, info: log, warn: log, error: log}));
    send({stdout: lines.join('\n'), stderr: '', exitCode: 0});
  } catch (e) { send({stdout: lines.join('\n'), stderr: String(e).slice(0, 2000), exitCode: 1}); }
};`;
export function runIsolatedJavaScript(code: string, input: string, signal: AbortSignal): Promise<LocalExecutionResult> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new Error('Cancelled')); return; }
    if (code.length > 50000 || input.length > 16000) { reject(new Error('Code or input exceeds the local runner limit.')); return; }
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.style.display = 'none';
    const start = performance.now();
    const token = crypto.randomUUID();
    let timer: ReturnType<typeof setTimeout>;
    const cleanup = () => { clearTimeout(timer); window.removeEventListener('message', receive); signal.removeEventListener('abort', abort); frame.remove(); };
    const abort = () => { cleanup(); reject(new Error('Cancelled')); };
    const finish = (stdout: string, stderr: string, exitCode: number) => { cleanup(); resolve({stdout, stderr, exitCode, executionTimeMs: Math.round(performance.now()-start)}); };
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.origin !== 'null' || event.data?.token !== token) return;
      if (event.data.ready === true) { frame.contentWindow?.postMessage({token, code, input}, '*'); return; }
      const r = event.data.result;
      if (typeof r?.stdout === 'string' && typeof r.stderr === 'string' && (r.exitCode === 0 || r.exitCode === 1)) finish(r.stdout.slice(0,16000), r.stderr.slice(0,2000), r.exitCode);
    };
    const script = `const token=${JSON.stringify(token)}; const source=${JSON.stringify(workerSource)};
      addEventListener('message', function receive(e) {
        if(e.source!==parent || e.data?.token!==token) return;
        removeEventListener('message',receive);
        try { const url=URL.createObjectURL(new Blob([source],{type:'text/javascript'})); const w=new Worker(url); URL.revokeObjectURL(url);
          w.onmessage=e=>{w.terminate();parent.postMessage({token,result:e.data},'*');};
          w.onerror=()=>{w.terminate();parent.postMessage({token,result:{stdout:'',stderr:'Worker execution failed',exitCode:1}},'*');};
          w.postMessage({code:e.data.code,input:e.data.input});
        } catch(e) {parent.postMessage({token,result:{stdout:'',stderr:String(e),exitCode:1}},'*');}
      }); parent.postMessage({token,ready:true},'*');`;
    frame.srcdoc = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'"><script>${script}<\/script>`;
    window.addEventListener('message', receive);
    signal.addEventListener('abort', abort, {once:true});
    timer = setTimeout(() => finish('', 'Execution timed out or browser sandbox blocked the runner.', 1), 3000);
    document.body.appendChild(frame);
  });
}
