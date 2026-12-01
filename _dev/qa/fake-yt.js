// QA helper: fake YT IFrame API (real YouTube is blocked in the QA sandbox). Paste into page console before first play.
(()=>{ if(window.__fakeYT) return; const F={bad:new Set(),calls:[],speed:1,inst:null};
class Player{ constructor(host,o){ F.inst=this; this.o=o; this.ev=o.events||{}; this.vid=o.videoId; this.t=0; this.d=0; this.state=-1; this.vol=100; this.muted=false;
 const el=document.getElementById(host); const d=document.createElement('div'); d.id=host; d.className='fake-yt'; d.style.cssText='width:100%;height:100%;background:#123;color:#fff;font:12px sans-serif'; d.textContent='FAKE YT'; el.replaceWith(d);
 setTimeout(()=>{ this.ev.onReady&&this.ev.onReady({target:this}); this._start(this.vid, o.playerVars&&o.playerVars.start||0); },50);
 this.iv=setInterval(()=>{ if(this.state===1){ this.t+=0.1*F.speed; if(this.t>=this.d){ this.t=this.d; this._set(0);} } },100); }
 _set(s){ this.state=s; this.ev.onStateChange&&this.ev.onStateChange({data:s,target:this}); }
 _start(id,st){ this.vid=id; this.t=st||0; F.calls.push(['load',id]); if(F.bad.has(id)){ setTimeout(()=>this.ev.onError&&this.ev.onError({data:150,target:this}),30); return;} this.d=F.dur||30; this._set(3); setTimeout(()=>this._set(1),60); }
 loadVideoById(a){ this._start(a.videoId||a, a.startSeconds); } playVideo(){ F.calls.push(['play']); this._set(1);} pauseVideo(){ F.calls.push(['pause']); this._set(2);} seekTo(s){ F.calls.push(['seek',s]); this.t=s;}
 getCurrentTime(){return this.t;} getDuration(){return this.d;} setVolume(v){F.calls.push(['vol',v]); this.vol=v;} mute(){F.calls.push(['mute']);this.muted=true;} unMute(){F.calls.push(['unmute']);this.muted=false;} getPlayerState(){return this.state;} }
window.YT={Player,PlayerState:{ENDED:0,PLAYING:1,PAUSED:2,BUFFERING:3}}; window.__fakeYT=F; })();
