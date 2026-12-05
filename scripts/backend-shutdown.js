// Close upgraded connections before waiting for the HTTP server to drain.
export function installShutdown(server,runtime,{signals=process,exit=code=>process.exit(code),timeoutMs=5000}={}) {
  let stopping=false;
  const shutdown=()=>{
    if(stopping)return;
    stopping=true;
    const deadline=setTimeout(()=>exit(1),timeoutMs);deadline.unref?.();
    const drained=new Promise(resolve=>server.close(resolve));
    void (async()=>{
      let code=0;
      try{await runtime.close();await drained;}catch{code=1;}
      clearTimeout(deadline);exit(code);
    })();
  };
  signals.on('SIGTERM',shutdown);signals.on('SIGINT',shutdown);
  return shutdown;
}
