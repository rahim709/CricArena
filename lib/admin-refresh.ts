import type {AuctionSnapshot,PublicSnapshot} from './types.ts';
export class AdminRefresh {
  private wanted=-1;
  private running=false;
  private wake=false;
  private stopped=false;
  private retry:ReturnType<typeof setTimeout>|null=null;
  private failures=0;
  constructor(private options:{version:()=>number;blocked:()=>boolean;load:()=>Promise<AuctionSnapshot>;accept:(snapshot:AuctionSnapshot)=>void;error:(cause:unknown)=>void}){}
  receive(snapshot:Pick<PublicSnapshot,'version'>){
    if(snapshot.version<=this.options.version())return;
    this.wanted=Math.max(this.wanted,snapshot.version);void this.resume();
  }
  async resume(){
    if(this.running){this.wake=true;return;}
    if(this.stopped || this.options.blocked() || this.wanted<=this.options.version())return;
    if(this.retry!==null){clearTimeout(this.retry);this.retry=null;}
    this.running=true;this.wake=false;
    try{
      const snapshot=await this.options.load();
      if(this.stopped)return;
      if(!this.options.blocked() && snapshot.version>=this.options.version())this.options.accept(snapshot);
      this.failures=0;
    }catch(cause){this.failures++;if(!this.stopped)this.options.error(cause);}
    finally{
      this.running=false;
      if(this.wake){this.wake=false;void this.resume();}
      else if(!this.stopped && !this.options.blocked() && this.wanted>this.options.version()){
        // A failed or lagging read must not wait indefinitely for another socket event.
        this.retry=setTimeout(()=>{this.retry=null;void this.resume();},Math.min(250*2**Math.min(this.failures,5),5000));
      }
    }
  }
  stop(){this.stopped=true;if(this.retry!==null)clearTimeout(this.retry);this.retry=null;}
}
