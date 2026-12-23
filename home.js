// トップ（ホーム）：巡礼の多い店が流れるカード
// 人数は受け口（menbu-ask ?top=1）、写真は確認済みで加工したものだけを cards/cards.json から読む。
// cards.json の形：{"店の目印":{"img":"cards/ファイル名.webp","g":"地の色","i":"文字の色","sub":"ひとこと（任意）"}}
(function(){
  var home=document.getElementById("home"), dlg=document.getElementById("homeshop"), $=function(id){ return document.getElementById(id); };
  var MAX=8, WAIT=4500, still=window.matchMedia("(prefers-reduced-motion:reduce)");
  // 加工した写真がまだない店に出すイメージの絵。店の一杯の種類に近いものを選び、なければ順に使う
  var IMG={kara:["#d9d0c0","#141414",/辛|赤|担々|台湾/],tsukemiso:["#2a2b2d","#fff",/味噌つけ/],tsuke:["#bcc4b6","#141414",/つけ/],misob:["#c9942f","#141414",/味噌|みそ/],yaki:["#d8d3cb","#141414",/醤油|正油|しょうゆ|しょう油/],shio:["#93b0b2","#141414",/塩|白湯|鶏/],miso:["#2f4d66","#fff"],ajitama:["#7d2517","#fff"]};
  var TURN=["miso","yaki","ajitama","shio","tsuke","kara","misob","tsukemiso"];
  function sample(x,used){
    // そばやうどんの店にラーメンの絵を出すと別の店に見えるので、空の丼にする
    if(/蕎麦|うどん|そうめん|パスタ|きしめん/.test(x.name+x.sub)||x.sub==="そば"){ return {img:"cards/img-empty.webp",g:"#d9d0c0",i:"#141414"}; }
    var t=x.name+" "+x.sub, k=TURN.filter(function(k){ return IMG[k][2]&&IMG[k][2].test(t)&&!used[k]; }).sort(function(a,b){ return Object.keys(IMG).indexOf(a)-Object.keys(IMG).indexOf(b); })[0]||TURN.filter(function(k){ return !used[k]; })[0]||TURN[0];
    used[k]=1; return {img:"cards/img-"+k+".webp",g:IMG[k][0],i:IMG[k][1]};
  }
  var STAMP='<img class="stamp" src="cards/stamp.webp" alt="写真求む" width="288" height="288" draggable="false">';
  var LIST=[], cards=[], pos=1, playing=!still.matches, seen=true, timer=0, idle=0, raf=0, rail=$("rail");
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return "&#"+c.charCodeAt(0)+";"; }); }
  // 筆の書体の英数字は読みにくい（1が7に見える）ので、英数字だけ本文の書体にする
  function brush(t){ return esc(t).replace(/&#\d+;|[A-Za-z0-9０-９()]+/g,function(m){ return m.charAt(0)==="&"?m:'<span class="la">'+m+"</span>"; }); }
  function hex(v,d){ return /^#[0-9a-f]{3,6}$/i.test(v||"")?v:d; }
  function wave(n,w,a,y){ var d="M0 "+y; for(var i=0;i<n;i++){ d+="q"+w/2+" "+(i%2?a:-a)+" "+w+" 0"; } return d; }

  // ---- 地図の画面との行き来 ----
  function showHome(){ if(!LIST.length){ return; } home.hidden=false; moveHere(); arm(); }
  function hideHome(){ home.hidden=true; clearTimeout(timer); moveHere(); if(typeof M!=="undefined"&&M.resize){ M.resize(); } }
  // 「いま○○にいますか？」は、いま見えている画面のほうに出す
  function moveHere(){ var b=$("herebar"); if(home.hidden){ document.querySelector(".ov").appendChild(b); } else { $("homehere").appendChild(b); } }
  $("herebar").addEventListener("click",function(e){ if(e.target.classList.contains("hgo")){ hideHome(); } },true);
  function openMap(x){
    hideHome();
    if(!x){ return; }
    if(x.la!=null){ openFromStamp(x.name,x.la,x.lo); return; }
    $("q").value=x.name; $("go").click(); // 場所の分からない店は、店名で探す
  }
  window.__home={show:showHome,hide:hideHome};
  $("gohome").addEventListener("click",showHome);
  $("homefind").addEventListener("click",function(){ hideHome(); $("q").focus(); });
  $("homemap").addEventListener("click",function(){ track("home_map"); hideHome(); });
  Array.prototype.forEach.call(home.querySelectorAll("[data-to]"),function(b){ b.addEventListener("click",function(){ if(b.dataset.to==="map"){ track("home_map"); hideHome(); } else { $(b.dataset.to).click(); } }); });
  $("hometop").addEventListener("click",function(){ home.scrollTo({top:0,behavior:still.matches?"auto":"smooth"}); });

  // ---- 並べる店を決める ----
  function pick(shops,photos){
    var a=shops.map(function(s){
      var key=[s.key].concat(s.alt||[]).filter(function(k){ return photos[k]; })[0], p=key?photos[key]:null, x={key:s.key,name:s.name,n:s.n,la:s.la,lo:s.lo,p:p,ph:!!s.ph,sub:(p&&p.sub)||""};
      if(/^m:/.test(s.key)){
        for(var i=0;i<MENBU.length;i++){ if(MENBU[i][0]===s.name){
          var sd=SEEDS.filter(function(q){ return q[0]===i; })[0]; if(sd){ x.la=sd[1]; x.lo=sd[2]; }
          x.sub=x.sub||[String(AREA_TXT[i]||"").replace(/（.*$/,""),MENBU[i][1]].filter(Boolean).join("・"); break;
        } }
      }
      return x;
    });
    // 人数の多い順。同じ人数なら、加工した写真のある店、写真の投稿がある店、の順（その中は受け口の順＝新しい順）
    a=a.map(function(x,i){ x.o=i; return x; }).sort(function(p,q){ return q.n-p.n||(q.p?2:q.ph?1:0)-(p.p?2:p.ph?1:0)||p.o-q.o; });
    return a.slice(0,MAX);
  }
  function build(){
    var N=LIST.length, used={}, order=[N-1]; LIST.forEach(function(x,i){ order.push(i); x.look=x.p||sample(x,used); }); order.push(0,1%N);
    rail.innerHTML=order.map(function(k,p){
      var x=LIST[k], copy=p<1||p>N;
      return '<button type="button" class="card" data-x="'+k+'" style="--g:'+hex(x.look.g,"#d9d0c0")+";--i:"+hex(x.look.i,"#141414")+'"'+(copy?' tabindex="-1" aria-hidden="true"':"")+'><img src="'+esc(x.look.img)+'" alt="" width="720" height="1080"'+(p>2?' loading="lazy"':"")+' decoding="async" draggable="false"><span class="n"><b>'+Number(x.n)+"</b>人が巡礼</span>"+(x.p?"":'<span class="im">イメージ</span>')+(x.p||x.ph?"":STAMP)+'<span class="t"><strong>'+brush(x.name)+"</strong>"+(x.sub?"<span>"+esc(x.sub)+"</span>":"")+"</span></button>";
    }).join("");
    cards=Array.prototype.slice.call(rail.children);
    Array.prototype.forEach.call(home.querySelectorAll(".men path"),function(p){ p.setAttribute("d",wave(16,10,9,10)); p.setAttribute("pathLength",N); });
    $("men").setAttribute("stroke-dasharray",N+" "+N*3);
    $("homewv").innerHTML=[30,75,120,165,210,255].map(function(y){ return '<path d="'+wave(16,150,52,y)+'"/>'; }).join("");
  }
  function dots(shops){
    var P=[]; shops.forEach(function(s){ var la=s.la, lo=s.lo; if(la==null){ LIST.concat(pick(shops,{})).some(function(x){ if(x.key===s.key&&x.la!=null){ la=x.la; lo=x.lo; return true; } return false; }); } if(la>=42.99&&la<=43.16&&lo>=141.24&&lo<=141.43){ P.push([(lo-141.24)*1000,(168-(la-42.99)*1000)*0.92]); } });
    $("homedots").innerHTML=P.map(function(p){ return '<circle cx="'+p[0].toFixed(1)+'" cy="'+p[1].toFixed(1)+'" r="1.9" fill="#e8472f"/>'; }).join("")+[["札幌駅",79,111,5,"start"],["すすきの",65.5,113,5,"start"],["麻生",118.5,99,5,"start"],["琴似",91.7,66.5,-4,"end"]].map(function(t){ return '<text x="'+(t[2]+t[3])+'" y="'+((168-t[1])*0.92+2.6).toFixed(1)+'" text-anchor="'+t[4]+'">'+t[0]+"</text>"; }).join("");
    $("homecount").textContent="行った店は全部で"+shops.length+"軒。札幌の周りの"+P.length+"軒を点で並べました";
  }

  // ---- 流す ----
  function at(p){ return cards[p].offsetLeft-cards[0].offsetLeft; }
  function real(){ var N=LIST.length; return ((pos-1)%N+N)%N; }
  function running(){ return playing&&seen&&!home.hidden&&!document.hidden&&!dlg.open&&LIST.length>1; }
  function bar(run){
    var m=$("men"), N=LIST.length, i=real(); m.style.transition="none"; m.style.strokeDashoffset=run?N-i:N-1-i;
    if(run){ m.getBoundingClientRect(); m.style.transition="stroke-dashoffset "+WAIT+"ms linear"; m.style.strokeDashoffset=N-1-i; }
  }
  function arm(){ clearTimeout(timer); if(!cards.length){ return; } var r=running(); bar(r); if(r){ timer=setTimeout(function(){ go(pos+1); },WAIT); } }
  function label(){
    $("homenum").textContent=(real()+1)+"／"+LIST.length;
    $("homeplay").innerHTML=playing?'<svg viewBox="0 0 24 24"><path fill="currentColor" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg>':'<svg viewBox="0 0 24 24"><path fill="currentColor" d="M8 4.5 19.5 12 8 19.5z"/></svg>';
    $("homeplay").setAttribute("aria-label",playing?"一時停止":"自動で流す");
  }
  function go(p){ pos=Math.max(0,Math.min(cards.length-2,p)); clearTimeout(timer); rail.scrollTo({left:at(pos),behavior:still.matches?"auto":"smooth"}); label(); settle(); }
  // 前に1枚・後ろに2枚ある写しの位置で止まったら、本物の位置へ静かに移す
  function settle(){
    clearTimeout(idle);
    idle=setTimeout(function(){
      if(!cards.length||home.hidden){ return; }
      var x=rail.scrollLeft, b=0; cards.forEach(function(c,i){ if(Math.abs(at(i)-x)<Math.abs(at(b)-x)){ b=i; } }); pos=b;
      var r=real()+1; if(r!==pos){ pos=r; rail.scrollTo({left:at(pos),behavior:"instant"}); }
      label(); if(!playing){ $("homesay").textContent=LIST[real()].name+"、"+LIST[real()].n+"人が巡礼"; } arm();
    },still.matches?60:180);
  }
  rail.addEventListener("scroll",function(){
    clearTimeout(timer); settle();
    if(!raf){ raf=requestAnimationFrame(function(){ raf=0; if(!still.matches){ home.querySelector(".waves").style.transform="translateX("+(-120-rail.scrollLeft*0.12)+"px)"; } }); }
  },{passive:true});
  rail.addEventListener("pointerdown",function(){ clearTimeout(timer); });
  ["pointerup","pointercancel"].forEach(function(t){ rail.addEventListener(t,settle); });
  rail.addEventListener("keydown",function(e){ var d={ArrowRight:1,ArrowLeft:-1}[e.key]; if(d){ e.preventDefault(); go(pos+d); } });
  rail.addEventListener("click",function(e){ var c=e.target.closest(".card"); if(c){ shop(LIST[+c.dataset.x]); } });
  $("homenext").addEventListener("click",function(){ go(pos+1); });
  $("homeprev").addEventListener("click",function(){ go(pos-1); });
  $("homeplay").addEventListener("click",function(){ playing=!playing; label(); arm(); });
  document.addEventListener("visibilitychange",arm);
  if(window.IntersectionObserver){ new IntersectionObserver(function(e){ seen=e[0].isIntersecting; arm(); },{threshold:0.3}).observe(rail); }
  if(window.ResizeObserver){ new ResizeObserver(function(){ if(cards.length&&!home.hidden){ rail.scrollTo({left:at(pos),behavior:"instant"}); } }).observe(rail); }

  // ---- 店の詳細 ----
  function shop(x){
    track("home_card");
    var known=x.la!=null, s={name:x.name,lat:x.la,lon:x.lo,mi:known?matchMenbu(x.name,x.la,x.lo):-1}, k=known?stampKey(s):x.key, went=!!STAMPS.went[k], want=!!STAMPS.want[k];
    dlg.innerHTML='<button type="button" class="x" id="hsx" aria-label="閉じる"><svg class="ic" viewBox="0 0 24 24"><path d="M5 5l14 14M19 5 5 19"/></svg></button><img class="pic" src="'+esc(x.look.img)+'" alt="">'+(x.p||x.ph?"":STAMP)+'<div class="in"><p class="who">'+Number(x.n)+'人が巡礼</p><h2 id="hsn">'+brush(x.name)+"</h2>"+(x.sub?"<p>"+esc(x.sub)+"</p>":"")+(x.p?"":x.ph?"<p>一杯の絵はイメージです。投稿された写真は「地図とくわしい情報」で見られます。</p>":"<p>一杯の絵はイメージです。行った方、最初の1枚をお願いします。</p>")+'<div class="act">'+(known?'<button type="button" class="go" id="hswent" '+(went?"disabled":"")+">"+(went?"✓ 行った":"行った！")+'</button>'+(went?"":'<button type="button" id="hswant" aria-pressed="'+want+'">行きたい</button>'):"")+(known&&!x.p&&!x.ph?'<button type="button" class="ph" id="hsphoto">最初の1枚を載せる（＋4ポイント）</button>':"")+'<button type="button" id="hsmore">地図とくわしい情報</button></div></div>';
    $("hsx").addEventListener("click",function(){ dlg.close(); });
    $("hsmore").addEventListener("click",function(){ dlg.close(); openMap(x); });
    if(known){
      // 「行った」は今の記録のしかたのまま。名前の入力や写真の案内も、今の店のカードで続ける
      if($("hsphoto")){ $("hsphoto").addEventListener("click",function(){ track("home_photo"); dlg.close(); openMap(x); var bx=$("detail"); if(bx&&bx._photo){ bx._photo(); } }); }
      $("hswent").addEventListener("click",function(){ var sent=markWent(s); dlg.close(); openMap(x); var bx=$("detail"); if(bx&&bx._nudge){ bx._nudge(sent); } });
      if(!went){ $("hswant").addEventListener("click",function(){ if(STAMPS.want[k]){ delete STAMPS.want[k]; } else { STAMPS.want[k]={n:x.name,la:x.la,lo:x.lo,t:Date.now()}; track("want"); } saveStamps(); this.setAttribute("aria-pressed",String(!!STAMPS.want[k])); }); }
    }
    if(!dlg.open){ dlg.showModal(); } dlg.scrollTop=0; arm();
  }
  dlg.addEventListener("close",arm); dlg.addEventListener("click",function(e){ if(e.target===dlg){ dlg.close(); } });

  // ---- 読み込む。読めないときは今までどおり地図の画面のまま ----
  function json(u){ return fetch(u).then(function(r){ if(!r.ok){ throw new Error(r.status); } return r.json(); }); }
  var linked=/^#(s=|shop)/.test(location.hash);
  Promise.all([json(API_NEAR+"?top=1"),json("cards/cards.json").catch(function(){ return {}; })]).then(function(v){
    var shops=(v[0]&&v[0].shops)||[]; LIST=pick(shops,v[1]||{}); if(!LIST.length){ return; }
    build(); dots(shops); $("gohome").hidden=false; document.querySelector(".bar").classList.add("hashome"); label();
    if(!linked&&!window.__touchedMap){ showHome(); rail.scrollTo({left:at(1),behavior:"instant"}); arm(); }
  }).catch(function(){});
  // 読み込む前に地図を触り始めた人の画面は、途中で切り替えない
  ["map","sheet","find"].forEach(function(id){ $(id).addEventListener("pointerdown",function(){ window.__touchedMap=true; },{once:true,capture:true}); });
  document.getElementById("wgo").addEventListener("click",function(){ window.__touchedMap=true; hideHome(); });
})();
