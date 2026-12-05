import {createRequire} from 'node:module';
import {publicSnapshot} from './actions.js';
const require=createRequire(import.meta.url);
const {WebSocketServer,WebSocket}=require('ws');

// Database-backed fan-out works across backend instances. Sockets expose only public data.
export class AuctionSocketHub {
  constructor(db,store,{debounceMs=75,heartbeatMs=20000,lifetimeMs=process.env.VERCEL?55000:0,WebSocketServerImpl=WebSocketServer}={}) {
    this.db=db;this.store=store;this.debounceMs=debounceMs;this.heartbeatMs=heartbeatMs;this.lifetimeMs=lifetimeMs;
    this.clients=new Map();this.source=null;this.starting=null;this.reading=null;this.queued=false;
    this.changeTimer=null;this.scheduleTimer=null;this.heartbeat=null;this.cached=null;this.closed=false;
    this.wss=new WebSocketServerImpl({noServer:true,maxPayload:1024,perMessageDeflate:false,handleProtocols:protocols=>protocols.has('cricarena.v1')?'cricarena.v1':false});
  }
  upgrade(request,socket,head) {
    let path;try{path=new URL(request.url,'http://backend.local').pathname;}catch{socket.destroy();return;}
    if(path!=='/api/auction/socket' || this.closed){socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');return;}
    const origin=request.headers.origin;
    if(origin) {
      try {if(!['http:','https:'].includes(new URL(origin).protocol))throw Error('Invalid origin');}
      catch {socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');return;}
    }
    this.wss.handleUpgrade(request,socket,head,client=>{void this.add(client);});
  }
  async add(socket) {
    if(this.closed){socket.close(1012,'Server restarting');return;}
    const record={alive:true,last:null,timer:null};
    this.clients.set(socket,record);
    if(this.lifetimeMs>0)record.timer=setTimeout(()=>socket.close(1001,'Reconnect for the latest auction'),this.lifetimeMs);
    socket.on('pong',()=>{record.alive=true;});
    socket.on('message',()=>socket.close(1008,'Public auction sockets are read-only'));
    socket.on('error',()=>socket.terminate());
    socket.once('close',()=>{
      clearTimeout(record.timer);this.clients.delete(socket);
      if(!this.clients.size)void this.stopWatcher();
    });
    if(!this.heartbeat)this.heartbeat=setInterval(()=>{
      for(const [client,item] of this.clients) {
        if(!item.alive){client.terminate();continue;}
        item.alive=false;client.ping();
      }
    },this.heartbeatMs);
    try {
      await this.startWatcher();
      if(this.clients.has(socket)&&this.cached)this.send(socket,record,this.cached);
    } catch {this.fail();}
  }
  async startWatcher() {
    if(this.source)return;
    if(this.starting)return this.starting;
    this.starting=(async()=>{
      // Resume from before the first snapshot so writes during startup are not missed.
      const hello=typeof this.db.command==='function'?await this.db.command({hello:1}):null;
      if(this.closed || !this.clients.size)return;
      const options={maxAwaitTimeMS:1000};
      const operationTime=hello?.operationTime || hello?.$clusterTime?.clusterTime;
      if(operationTime)options.startAtOperationTime=operationTime;
      const source=this.db.watch([{$match:{'ns.coll':{$in:['auctions','players','teams']},operationType:{$in:['insert','update','replace','delete']}}}],options);
      this.source=source;
      source.on('change',()=>this.changed());
      source.on('error',error=>{if(this.source===source){console.error('Auction database change stream failed:',error?.code || error?.name || 'Unknown error');this.fail();}});
      source.on('close',()=>{if(this.source===source)this.fail();});
      await this.refresh();
    })().finally(()=>{this.starting=null;});
    return this.starting;
  }
  changed() {
    if(this.closed || !this.clients.size || this.changeTimer)return;
    this.changeTimer=setTimeout(()=>{this.changeTimer=null;void this.refresh().catch(()=>this.fail());},this.debounceMs);
  }
  refresh() {
    if(this.reading){this.queued=true;return this.reading;}
    this.reading=(async()=>{
      do {
        this.queued=false;
        if(this.closed || !this.clients.size)return;
        const snapshot=publicSnapshot(await this.store.read());
        const payload=JSON.stringify({type:'snapshot',data:snapshot});
        this.cached=payload;
        for(const [socket,record] of this.clients)this.send(socket,record,payload);
        clearTimeout(this.scheduleTimer);this.scheduleTimer=null;
        if(snapshot.publication.status==='UPCOMING' && snapshot.publication.startsAt) {
          const wait=Date.parse(snapshot.publication.startsAt)-Date.now();
          if(Number.isFinite(wait))this.scheduleTimer=setTimeout(()=>{void this.refresh().catch(()=>this.fail());},Math.max(1,Math.min(wait,2147483647)));
        }
      } while(this.queued);
    })().finally(()=>{this.reading=null;});
    return this.reading;
  }
  send(socket,record,payload) {
    if(socket.readyState!==WebSocket.OPEN || record.last===payload)return;
    if(socket.bufferedAmount>1024*1024){socket.close(1013,'Reconnect to catch up');return;}
    record.last=payload;socket.send(payload);
  }
  fail() {
    for(const socket of this.clients.keys())socket.close(1013,'Auction connection unavailable. Reconnecting is safe.');
    void this.stopWatcher();
  }
  async stopWatcher() {
    clearTimeout(this.changeTimer);clearTimeout(this.scheduleTimer);clearInterval(this.heartbeat);
    this.changeTimer=null;this.scheduleTimer=null;this.heartbeat=null;this.cached=null;
    const source=this.source;this.source=null;
    if(source){try{await source.close();}catch{/* Reconnecting clients resync from MongoDB. */}}
  }
  async close() {
    this.closed=true;
    for(const [socket,record] of this.clients){clearTimeout(record.timer);socket.close(1001,'Server restarting');}
    this.clients.clear();await this.stopWatcher();await this.reading?.catch(()=>{});
    this.wss.close();
  }
}
