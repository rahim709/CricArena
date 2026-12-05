// Schedule writes only for a changed draft; never run an idle polling interval.
interface Options {
  sync:()=>Promise<unknown>;
  canSync:()=>boolean;
  onError:(error:unknown)=>void|Promise<void>;
  schedule?:(callback:()=>void,delay:number)=>ReturnType<typeof setTimeout>;
  cancel?:(timer:ReturnType<typeof setTimeout>)=>void;
}
export class BidSyncScheduler {
  private key:string|null=null;
  private timer:ReturnType<typeof setTimeout>|null=null;
  private running=false;
  private enabled=false;
  private failures=0;
  private disposed=false;
  constructor(private options:Options) {}
  private clearTimer() {
    if(this.timer!==null)(this.options.cancel || clearTimeout)(this.timer);
    this.timer=null;
  }
  private plan(delay=100) {
    this.clearTimer();
    if(this.disposed || !this.enabled || !this.key)return;
    this.timer=(this.options.schedule || setTimeout)(()=>{this.timer=null;void this.run();},delay);
  }
  changed(key:string|null) {
    if(this.key===key)return;
    this.key=key;this.failures=0;
    if(key)this.plan();else this.clearTimer();
  }
  setEnabled(enabled:boolean) {
    if(this.enabled===enabled)return;
    this.enabled=enabled;if(enabled)this.plan();else this.clearTimer();
  }
  private async run() {
    if(this.disposed || !this.enabled || !this.key || this.running)return;
    if(!this.options.canSync()){this.plan();return;}
    const key=this.key;this.running=true;
    try {await this.options.sync();this.failures=0;}
    catch(error) {
      this.failures++;
      await this.options.onError(error);
    } finally {
      this.running=false;
      if(this.key && this.enabled && !this.disposed) {
        if(this.key!==key)this.plan();
        else if(this.failures)this.plan(Math.min(1000*2**(this.failures-1),5000));
      }
    }
  }
  dispose() {this.disposed=true;this.clearTimer();}
}
