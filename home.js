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
  var DOT=[], tag=-1, tick=0, near=!window.IntersectionObserver;
  var LIST=[], ALL=null, PIC={}, cards=[], pos=1, playing=!still.matches, seen=true, timer=0, idle=0, raf=0, rail=$("rail");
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
  // 点の地図：点の近くを押すと店名の札、札を押すと店の詳細、それ以外は地図へ
  $("homemapbox").addEventListener("click",function(e){
    var b=e.target.closest("button"), r=$("homedots").getBoundingClientRect(), f=r.width/190, hit=-1, d=20;
    if(b&&b.id==="homepop"){ track("home_card"); var x=DOT[tag]; window.__openShop({name:x.name,lat:x.la,lon:x.lo,mi:matchMenbu(x.name,x.la,x.lo)}); return; }
    if(!b&&f){ DOT.forEach(function(p,i){ var q=Math.hypot(e.clientX-r.left-p.x*f,e.clientY-r.top-(p.y+5)*f); if(q<d){ d=q; hit=i; } }); }
    if(hit>=0){ name(hit); wait(7000); return; }
    track("home_map"); hideHome();
  });
  Array.prototype.forEach.call(home.querySelectorAll("[data-to]"),function(b){ b.addEventListener("click",function(){ if(b.dataset.to==="map"){ track("home_map"); hideHome(); } else { $(b.dataset.to).click(); } }); });
  // ---- 下のタブ（全画面で共通） ----
  var tabs=$("tabs");
  function closePanels(){ if(window.__closePanels){ window.__closePanels(); } }
  $("hometop").addEventListener("click",function(){
    var there=!home.hidden&&$("stamppanel").hidden&&$("eventpanel").hidden&&$("aipanel").hidden;
    closePanels(); showHome(); if(there){ home.scrollTo({top:0,behavior:still.matches?"auto":"smooth"}); }
  });
  Array.prototype.forEach.call(tabs.querySelectorAll("[data-to]"),function(b){ b.addEventListener("click",function(){
    var to=b.dataset.to;
    if(to==="map"){ closePanels(); if(!home.hidden){ track("home_map"); hideHome(); } }
    else if(to!=="aiopen"||$("aipanel").hidden){ $(to).click(); }
  }); });
  // いまいる画面のタブに色を付ける。どこから開いても合うように、画面の表示そのものを見る
  function mark(){
    var at=!$("stamppanel").hidden||!$("hatsupanel").hidden?"openstamp":!$("eventpanel").hidden||!$("pollpanel").hidden?"openevent":!$("aipanel").hidden?"aiopen":!home.hidden?"home":"map";
    Array.prototype.forEach.call(tabs.querySelectorAll("button"),function(b){ if((b.dataset.to||"home")===at){ b.setAttribute("aria-current","page"); } else { b.removeAttribute("aria-current"); } });
  }
  var seen=new MutationObserver(mark);
  [home,$("stamppanel"),$("hatsupanel"),$("eventpanel"),$("pollpanel"),$("aipanel")].forEach(function(n){ seen.observe(n,{attributes:true,attributeFilter:["hidden"]}); });
  mark();

  // ---- 並べる店を決める ----
  function pick(shops,photos,max){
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
    return a.slice(0,max||MAX);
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
    DOT=[]; pick(shops,PIC,shops.length).forEach(function(x){ if(x.la>=42.99&&x.la<=43.16&&x.lo>=141.24&&x.lo<=141.43){ DOT.push({x:(x.lo-141.24)*1000,y:(168-(x.la-42.99)*1000)*0.92,name:x.name,la:x.la,lo:x.lo}); } });
    $("homedots").innerHTML=DOT.map(function(p){ return '<circle cx="'+p.x.toFixed(1)+'" cy="'+p.y.toFixed(1)+'" r="1.9" fill="#e8472f"/>'; }).join("")+[["札幌駅",79,111,5,"start"],["すすきの",65.5,113,5,"start"],["麻生",118.5,99,5,"start"],["琴似",91.7,66.5,-4,"end"]].map(function(t){ return '<text x="'+(t[2]+t[3])+'" y="'+((168-t[1])*0.92+2.6).toFixed(1)+'" text-anchor="'+t[4]+'">'+t[0]+"</text>"; }).join("");
    $("homecount").textContent="行った"+shops.length+"軒のうち、札幌の周りは"+DOT.length+"軒";
  }
  // 点が店だと分かるように、店名の札を1つずつ出す
  function name(i){
    var p=DOT[i], b=$("homepop"), w=$("homedm").clientWidth, f=w/190, x=p.x*f, y=(p.y+5)*f, dn=y<64; tag=i;
    b.hidden=true; b.innerHTML="<span>"+esc(p.name)+"</span>"+ic('<path d="M9 5l7 7-7 7"/>'); b.setAttribute("aria-label",p.name+"の詳細を見る"); b.hidden=false;
    var l=Math.max(8,Math.min(w-8-b.offsetWidth,x-b.offsetWidth/2));
    b.style.left=l+"px"; b.style.top=(dn?y+16:y-60)+"px"; b.style.setProperty("--t",Math.max(20,Math.min(b.offsetWidth-20,x-l))+"px"); b.classList.toggle("dn",dn);
    $("homehit").style.left=x+"px"; $("homehit").style.top=y+"px"; $("homehit").hidden=false;
  }
  function next(){
    if(!DOT.length||home.hidden||document.hidden||dlg.open||!near){ return; }
    if(tag>=0&&(!playing||document.activeElement===$("homepop"))){ return; }
    var far=DOT.map(function(p,i){ return i; }).filter(function(i){ return i!==tag&&(tag<0||Math.hypot(DOT[i].x-DOT[tag].x,DOT[i].y-DOT[tag].y)>30); });
    if(far.length){ name(far[Math.floor(Math.random()*far.length)]); }
  }
  function wait(ms){ clearTimeout(tick); tick=setTimeout(function(){ next(); wait(3200); },ms); }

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
  rail.addEventListener("click",function(e){ var c=e.target.closest(".card"); if(c){ track("home_card"); shop(LIST[+c.dataset.x]); } });
  $("homenext").addEventListener("click",function(){ go(pos+1); });
  $("homeprev").addEventListener("click",function(){ go(pos-1); });
  $("homeplay").addEventListener("click",function(){ playing=!playing; label(); arm(); });
  document.addEventListener("visibilitychange",arm);
  if(window.IntersectionObserver){ new IntersectionObserver(function(e){ seen=e[0].isIntersecting; arm(); },{threshold:0.3}).observe(rail); }
  if(window.IntersectionObserver){ new IntersectionObserver(function(e){ near=e[0].isIntersecting; if(near&&tag<0){ next(); } },{threshold:0.3}).observe($("homedm")); }
  if(window.ResizeObserver){ new ResizeObserver(function(){ if(tag>=0&&!home.hidden){ name(tag); } }).observe($("homedm")); }
  if(window.ResizeObserver){ new ResizeObserver(function(){ if(cards.length&&!home.hidden){ rail.scrollTo({left:at(pos),behavior:"instant"}); } }).observe(rail); }

  // ---- 店の詳細 ----
  // 写真とひとことは麺部の投稿（?photos=1）、評価・営業時間・口コミはGoogle（地図がGoogleのときだけ。地図のカードと同じ読み込みを使い回す）
  var view=$("homelook"), now=null, PT_ANY=2, PT_TOP=4;
  function ic(d){ return '<svg class="ic" viewBox="0 0 24 24" aria-hidden="true">'+d+"</svg>"; }
  var IC={ok:ic('<path d="M4.5 12.5l5 5L19.5 7"/>'),way:ic('<path d="M12 21c4.5-5 6.5-8 6.5-11a6.5 6.5 0 1 0-13 0c0 3 2 6 6.5 11z"/><circle cx="12" cy="10" r="2.2"/>'),save:ic('<path d="M6.5 4h11v16L12 15.5 6.5 20z"/>'),cam:ic('<path d="M4 8h3.5L9 5.5h6L16.5 8H20v11H4z"/><circle cx="12" cy="13.3" r="3.3"/>'),send:ic('<path d="M12 15V4M8 7.5 12 3.5l4 4M5.5 12v8h13v-8"/>'),x:ic('<path d="M5.5 5.5l13 13M18.5 5.5l-13 13"/>'),time:ic('<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5.3l3.5 2"/>'),star:ic('<path d="M12 4l2.4 5.2 5.6.6-4.2 3.8 1.2 5.6-5-2.9-5 2.9 1.2-5.6L4 9.8l5.6-.6z"/>'),map:ic('<path d="M4 6.5 9.5 4l5 2.5L20 4v13.5L14.5 20l-5-2.5L4 20zM9.5 4v13.5M14.5 6.5V20"/>'),flag:ic('<path d="M6 21V4h12l-2.5 4L18 12H6"/>')};
  var OWN=/^https:\/\/uvdodybrxmllldazdtbu\.supabase\.co\/storage\/v1\/object\/public\/menbu-photos\//;
  function sub(x){ for(var i=0;i<MENBU.length;i++){ if(MENBU[i][0]===x){ return [String(AREA_TXT[i]||"").replace(/（.*$/,""),MENBU[i][1]].filter(Boolean).join("・"); } } return ""; }
  // 地図で選んだ店（name,lat,lon,mi）を、ホームのカードと同じ形にする
  function fromMap(s){
    var k=stampKey(s), hit=(ALL||[]).filter(function(q){ return q.key===k||(q.alt||[]).indexOf(k)>=0; })[0], p=PIC[k]||null, x={key:k,name:s.mi>=0?MENBU[s.mi][0]:s.name,la:s.lat,lo:s.lon,n:hit?hit.n:0,p:p,ph:!!(hit&&hit.ph)||explored(s)};
    x.sub=(p&&p.sub)||(s.mi>=0?sub(x.name):""); x.look=p||sample(x,{}); return x;
  }
  window.__openShop=function(s){ shop(LIST.filter(function(q){ return q.key===stampKey(s); })[0]||fromMap(s)); };

  function shop(x){
    now=x;
    var known=x.la!=null, s={name:x.name,lat:x.la,lon:x.lo,mi:known?matchMenbu(x.name,x.la,x.lo):-1}, k=known?stampKey(s):x.key;
    var shots=[], gshot=null, lead=!x.p&&!x.ph, way=known?"https://www.google.com/maps/dir/?api=1&destination="+x.la+","+x.lo:"";
    function all(q){ return Array.prototype.slice.call(dlg.querySelectorAll(q)); }
    function here(){ return now===x&&dlg.open; }
    function wentOn(){ return !!STAMPS.went[k]; }
    var sendTo=known?"https://line.me/R/share?text="+encodeURIComponent(x.name+"\n"+shareLink(s)+"\n（麺部マップより）"):"";
    function pills(small){
      if(!known){ return '<button type="button" class="s-pl s-go" data-map>'+IC.map+"地図で探す</button>"; }
      return '<button type="button" class="s-pl s-go" data-went>'+IC.ok+"<span></span></button>"+'<a class="s-pl" data-way href="'+esc(way)+'" target="_blank" rel="noopener">'+IC.way+"経路</a>"+'<button type="button" class="s-pl'+(small?" s-sq":"")+'" data-photo aria-label="写真を載せる">'+IC.cam+(small?"":"写真を載せる")+'</button><a class="s-pl'+(small?" s-sq":"")+'" data-line aria-label="LINEで送る" href="'+esc(sendTo)+'" target="_blank" rel="noopener">'+IC.send+(small?"":"LINEで送る")+"</a>";
    }
    dlg.innerHTML='<div class="s-hd" id="hshd"><h2 id="hsn"'+(x.name.length>8?' class="long"':"")+">"+brush(x.name)+"</h2>"+(known?'<button type="button" class="s-ci" id="hswant" aria-label="行きたい">'+IC.save+"</button>":"")+'<button type="button" class="s-ci" id="hsx" aria-label="閉じる">'+IC.x+'</button></div><div class="s-meta">'+(x.n?'<p class="s-who"><b>'+Number(x.n)+"</b>人が巡礼</p>":ALL?'<p class="s-who">まだだれも巡礼していない店</p>':"")+(x.sub?"<p>"+esc(x.sub)+"</p>":"")+'<p class="s-gl" id="hsgl" hidden></p></div><div class="s-pls" id="hspls">'+pills(false)+'</div><div class="s-nud" id="hsnud" role="status" hidden></div><div class="s-mo" id="hsmo" tabindex="0" role="group" aria-label="写真とひとこと" style="--g:'+hex(x.look.g,"#d9d0c0")+";--i:"+hex(x.look.i,"#141414")+'"></div><div class="s-tb" role="tablist">'+["お店","口コミ","写真"].map(function(t,i){ return '<button type="button" role="tab" id="hst'+i+'" aria-controls="hsp'+i+'" aria-selected="'+!i+'"'+(i?' tabindex="-1"':"")+">"+t+"</button>"; }).join("")+'</div><div class="s-pn" id="hsp0" role="tabpanel" aria-labelledby="hst0"></div><div class="s-pn" id="hsp1" role="tabpanel" aria-labelledby="hst1" hidden><h3>麺部のひとこと</h3><div id="hsown"></div><h3>Googleの口コミ</h3><div id="hsgo"></div></div><div class="s-pn" id="hsp2" role="tabpanel" aria-labelledby="hst2" hidden><div class="s-gr" id="hsgr"></div></div><div class="s-bt" id="hsbt">'+pills(true)+"</div>";
    ["hsp1","hsp2"].forEach(function(i){ $(i).style.setProperty("--g",hex(x.look.g,"#d9d0c0")); $(i).style.setProperty("--i",hex(x.look.i,"#141414")); });

    // 写真。投稿があれば投稿（新しい順）、なければイメージの絵
    function pics(){
      var a=x.p?[{src:x.look.img,tag:"",cap:x.name}]:[];
      a=a.concat(shots); if(gshot){ a.push(gshot); }
      return a.length&&(a[0]!==gshot)?a:[{src:x.look.img,tag:"イメージ",cap:x.name+"（イメージ）",draw:1}].concat(gshot?[gshot]:[]);
    }
    function tile(p,i,z,c){
      var b=el("button","s-ti"+(c?" "+c:"")); b.type="button"; b.setAttribute("aria-label","写真を大きく見る");
      var m=el("img","s-p"); m.alt=""; m.draggable=false; m.loading="lazy"; m.src=p.src; if(p.draw){ m.style.transform="scale("+(z||1)+")"; m.style.transformOrigin="50% 36%"; } b.appendChild(m);
      if(p.tag&&!z){ b.appendChild(el("span","s-tg",p.tag)); }
      if(p.draw&&!z&&lead){ b.insertAdjacentHTML("beforeend",STAMP); }
      b.addEventListener("click",function(){ big(x,pics(),i); }); return b;
    }
    function addTile(){
      var b=el("button","s-ti s-add"+(lead?" s-hot":"")); b.type="button"; b.innerHTML=IC.cam+"<span>"+(lead?"最初の1枚を載せる<br>＋"+PT_TOP+"ポイント":"写真を追加")+"</span>";
      b.addEventListener("click",post); return b;
    }
    function col(c,a){ var d=el("div",c); a.forEach(function(n){ d.appendChild(n); }); return d; }
    function drawPics(){
      var a=pics(), mo=$("hsmo"), gr=$("hsgr"), i=1; mo.textContent=""; gr.textContent="";
      mo.appendChild(col("s-big",[tile(a[0],0)]));
      if(lead){ mo.appendChild(col("s-st"+(known?"":" s-one"),(known?[addTile()]:[]).concat([a[1]?tile(a[1],1):tile(a[0],0,1.9)]))); }
      if(a[0].txt){ mo.appendChild(col("s-qt s-only",[el("p",a[0].txt.length>30?"s-small":"",a[0].txt)])); }
      while(!lead&&i<a.length){
        if(a[i].txt){ mo.appendChild(col("s-qt",[tile(a[i],i),el("p",null,a[i].txt)])); i++; }
        else if(a[i+1]&&!a[i+1].txt){ mo.appendChild(col("s-st",[tile(a[i],i),tile(a[i+1],i+1)])); i+=2; }
        else { mo.appendChild(col("s-big",[tile(a[i],i)])); i++; }
      }
      if(lead){ mo.appendChild(col("s-qt s-only",[el("p",null,"行った人の、最初のひとことを待っています")])); }
      else if(known){ mo.appendChild(col("s-st s-one",[addTile()])); }
      a.forEach(function(p,n){ gr.appendChild(tile(p,n,0,n?"":"s-tall")); }); if(known){ gr.insertBefore(addTile(),gr.children[1]||null); }
      var own=$("hsown"); own.textContent="";
      if(!shots.length){ own.appendChild(el("p","s-pm",lead?"まだひとことがありません。写真と一緒に、最初のひとことをどうぞ。":"読み込んでいます…")); }
      shots.forEach(function(p){
        var d=el("div","s-kc"), by=el("div","s-by"), t=el("span"); by.appendChild(el("i",null,String(p.who||"麺").charAt(0))); t.appendChild(el("b",null,p.who)); t.appendChild(el("small",null,p.day)); by.appendChild(t); d.appendChild(by);
        if(p.txt){ d.appendChild(el("p",null,p.txt)); }
        d.appendChild(col("s-kp s-one",[tile(p,a.indexOf(p))])); own.appendChild(d);
      });
    }
    function row(icon,text,href,fn){
      var r=el(href?"a":fn?"button":"div","s-rw"); r.innerHTML=icon; r.appendChild(el("span",null,text));
      if(href){ r.href=href; r.target="_blank"; r.rel="noopener"; } if(fn){ r.type="button"; r.style.width="100%"; r.style.textAlign="left"; r.addEventListener("click",fn); } return r;
    }
    function toMap(){ dlg.close(); openMap(x); return $("detail"); }
    function post(){ track("home_photo"); var bx=toMap(); if(bx&&bx._photo){ bx._photo(); } }
    function drawInfo(p){
      var d=$("hsp0"); d.textContent="";
      if(p&&p.formattedAddress){ d.appendChild(row(IC.way,p.formattedAddress.replace(/^日本、\s*/,""),way)); }
      var h=p&&p.regularOpeningHours&&p.regularOpeningHours.weekdayDescriptions;
      if(h&&h.length===7){
        var r=row(IC.time,""), ul=el("ul","s-hr"), t=(new Date(Date.now()+9*3600*1000).getUTCDay()+6)%7; r.querySelector("span").remove();
        h.forEach(function(v,i){ var li=el("li",null,v+(i===t?"（今日）":"")); if(i===t){ li.style.fontWeight="700"; } ul.appendChild(li); }); r.appendChild(ul); d.appendChild(r);
      }
      d.appendChild(row(IC.map,known?"麺部マップで場所を見る":"地図で探す","",toMap));
      if(known){ d.appendChild(row(IC.flag,"情報がちがうときは地図から知らせる","",toMap)); }
    }
    function drawGoogle(p,msg){
      var d=$("hsgo"), gq="https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(x.name+" "+((s.mi>=0&&AREA_TXT[s.mi])||"北海道")), f=el("p","s-gm"), a=el("a",null,"Googleマップで見る"); d.textContent="";
      if(msg){ d.appendChild(el("p","s-pm",msg)); }
      ((p&&p.reviews)||[]).slice(0,3).forEach(function(r){
        var c=el("div","s-kc"), by=el("div","s-by"), t=el("span"), b=el("b"), n=attrLink(r.authorAttribution); by.appendChild(el("i",null,"G")); if(n){ b.appendChild(n); } t.appendChild(b); t.appendChild(el("small",null,(r.rating?"★"+r.rating+"　":"")+(r.relativePublishTimeDescription||""))); by.appendChild(t); c.appendChild(by);
        var v=String(r.text||""); if(v){ c.appendChild(el("p",null,v.length>220?v.slice(0,220)+"…":v)); } d.appendChild(c);
      });
      a.href=(p&&/^https:/.test(p.googleMapsURI||"")&&p.googleMapsURI)||gq; a.target="_blank"; a.rel="noopener"; f.appendChild(a); if(p){ f.appendChild(el("span",null,"Google Maps")); } d.appendChild(f);
    }
    drawPics(); drawInfo(null);
    if(x.ph||x.p){ json(API_NEAR+"?photos=1&key="+encodeURIComponent(k)).then(function(j){
      if(!here()){ return; }
      shots=((j&&j.photos)||[]).filter(function(p){ return OWN.test(p.url||""); }).map(function(p){ return {src:p.url,who:String(p.name||""),day:String(p.created_at||"").slice(0,10).replace(/-/g,"/"),txt:String(p.comment||"").trim(),cap:x.name+"・"+String(p.name||"")}; });
      drawPics(); if(!shots.length){ $("hsown").textContent=""; $("hsown").appendChild(el("p","s-pm","まだひとことがありません。")); }
    }).catch(function(){ if(here()){ $("hsown").textContent=""; $("hsown").appendChild(el("p","s-pm","写真を読み込めませんでした。少し待ってもう一度お試しください。")); } }); }
    if(known&&M.kind==="google"){
      drawGoogle(null,"読み込んでいます…");
      placeOf(s).then(function(p){
        if(!here()){ return; }
        if(p==="none"){ drawGoogle(null,"Googleマップでこの店が見つかりませんでした。"); return; }
        var far=p.location&&dist(x.la,x.lo,p.location.lat(),p.location.lng())>800, g=$("hsgl"), yen={INEXPENSIVE:"￥",MODERATE:"￥￥",EXPENSIVE:"￥￥￥",VERY_EXPENSIVE:"￥￥￥￥"}[p.priceLevel];
        if(p.rating){ g.textContent="★ "+p.rating.toFixed(1)+"（"+Number(p.userRatingCount||0).toLocaleString("ja-JP")+"件）"+(yen?"・"+yen:"")+"　Google Maps"; g.hidden=false; }
        var f=(p.photos||[])[0]; if(f){ var au=(f.authorAttributions||[])[0]; gshot={src:f.getURI({maxWidth:480,maxHeight:360}),tag:"Google："+((au&&au.displayName)||"投稿者"),cap:"Google：",by:au}; }
        drawPics(); drawInfo(p); drawGoogle(p,far?"地図の印から離れた店が見つかりました。別の店の情報かもしれません。":(p.reviews||[]).length?"":"口コミはまだありません。");
      }).catch(function(){ if(here()){ drawGoogle(null,"口コミを表示できませんでした。今日の表示回数の上限に達したかもしれません。"); } });
    } else { drawGoogle(null,"口コミはGoogleマップで見られます。"); }

    // 押す所
    function marks(){
      all("[data-went]").forEach(function(b){ b.setAttribute("aria-pressed",String(wentOn())); b.querySelector("span").textContent=wentOn()?"行った":"行った！"; });
      if(known){ $("hswant").setAttribute("aria-pressed",String(!!STAMPS.want[k])); $("hswant").hidden=wentOn(); }
    }
    function nud(t,b,fn){ var n=$("hsnud"); n.textContent=t; n.hidden=!t; (b||[]).forEach(function(v,i){ var e=el("button",null,v); e.type="button"; e.addEventListener("click",fn[i]); n.appendChild(e); }); if(t){ dlg.scrollTop=0; } }
    all("[data-went]").forEach(function(b){ b.addEventListener("click",function(){
      if(wentOn()){ delete STAMPS.went[k]; saveStamps(); syncVisit(k,false); marks(); nud("「行った」を取り消しました。"); return; }
      var sent=markWent(s), shot="写真を載せる（＋"+(lead?PT_TOP:PT_ANY)+"）"; marks();
      if(!myName()){ nud("行った記録をつけました。お名前を入れると＋1ポイントになります。",["お名前を入れる",shot],[function(){ var bx=toMap(); if(bx&&bx._nudge){ bx._nudge(null); } },post]); return; }
      nud("巡礼おつかれさまでした。",[shot],[post]);
      Promise.resolve(sent).then(function(ok){ if(here()&&wentOn()){ nud(ok?"巡礼おつかれさまでした。＋1ポイントです。":"行った記録をこのスマホにつけました。ポイントは送れませんでした。",[shot],[post]); } });
    }); });
    all("[data-photo]").forEach(function(b){ b.addEventListener("click",post); });
    all("[data-map]").forEach(function(b){ b.addEventListener("click",toMap); });
    all("[data-way]").forEach(function(b){ b.addEventListener("click",function(){ track("route"); }); });
    all("[data-line]").forEach(function(b){ b.addEventListener("click",function(){ track("share_line"); }); });
    if(known){ $("hswant").addEventListener("click",function(){ if(STAMPS.want[k]){ delete STAMPS.want[k]; } else { STAMPS.want[k]={n:x.name,la:x.la,lo:x.lo,t:Date.now()}; track("want"); } saveStamps(); marks(); }); }
    $("hsx").addEventListener("click",function(){ dlg.close(); });
    var tabs=all("[role=tab]");
    function tab(i,f){ tabs.forEach(function(t,n){ t.setAttribute("aria-selected",String(n===i)); t.tabIndex=n===i?0:-1; $("hsp"+n).hidden=n!==i; }); if(f){ tabs[i].focus({preventScroll:true}); } var y=$("hsp"+i).offsetTop-122; if(dlg.scrollTop>y){ dlg.scrollTop=y; } }
    tabs.forEach(function(t,i){ t.addEventListener("click",function(){ tab(i); }); t.addEventListener("keydown",function(e){ var d={ArrowRight:1,ArrowLeft:-1}[e.key]; if(d){ tab((i+d+3)%3,true); } }); });
    if(window.IntersectionObserver){ new IntersectionObserver(function(e){ var b=$("hsbt"); if(b){ b.classList.toggle("on",!e[0].isIntersecting); } },{root:dlg,rootMargin:"-72px 0px 0px 0px"}).observe($("hspls")); }
    // 見出しを下へ引くと閉じる
    var y0=null, hd=$("hshd");
    hd.addEventListener("pointerdown",function(e){ if(!e.target.closest("button")){ y0=e.clientY; if(hd.setPointerCapture){ hd.setPointerCapture(e.pointerId); } } });
    hd.addEventListener("pointermove",function(e){ if(y0!==null){ dlg.style.transform="translateY("+Math.max(0,e.clientY-y0)+"px)"; } });
    ["pointerup","pointercancel"].forEach(function(t){ hd.addEventListener(t,function(e){ if(y0===null){ return; } var d=e.clientY-y0; y0=null; dlg.style.transform=""; if(d>90&&t==="pointerup"){ dlg.close(); } }); });
    if(known&&window.__hatsu){ window.__hatsu.detail(dlg.querySelector(".s-meta"),s,lead); }
    marks(); if(!dlg.open){ dlg.showModal(); } dlg.scrollTop=0; arm();
  }
  // 写真を大きく見る。横に送ると次の写真
  function big(x,a,i){
    view.textContent=""; var bk=el("img","s-bk"), vr=el("div","s-vr"), cp=el("div","s-cp"), who=el("span"), num=el("span"), c=el("button","s-ci"); bk.alt=""; vr.tabIndex=0; vr.setAttribute("aria-label","写真を横に送る");
    a.forEach(function(p){ var d=el("div"), f=el("span"), m=el("img","s-p"); m.src=p.src; m.alt=p.cap||""; if(!p.draw){ m.style.objectFit="contain"; } f.appendChild(m); d.appendChild(f); vr.appendChild(d); });
    c.type="button"; c.id="hlx"; c.setAttribute("aria-label","写真を閉じる"); c.innerHTML=IC.x; cp.appendChild(who); cp.appendChild(num); [bk,vr,c,cp].forEach(function(n){ view.appendChild(n); });
    function show(){ var n=Math.max(0,Math.min(a.length-1,Math.round(vr.scrollLeft/(vr.clientWidth||1)))), p=a[n]; bk.src=p.src; who.textContent=p.cap||""; if(p.by){ var l=attrLink(p.by); if(l){ who.appendChild(l); } } num.textContent=(n+1)+"／"+a.length; }
    vr.addEventListener("scroll",show,{passive:true}); [c,vr].forEach(function(n){ n.addEventListener("click",function(){ view.close(); }); });
    view.showModal(); vr.scrollLeft=i*vr.clientWidth; show();
  }
  dlg.addEventListener("close",arm); dlg.addEventListener("click",function(e){ if(e.target===dlg){ dlg.close(); } });

  // ---- 読み込む。読めないときは今までどおり地図の画面のまま ----
  function json(u){ return fetch(u).then(function(r){ if(!r.ok){ throw new Error(r.status); } return r.json(); }); }
  var linked=/^#(s=|shop)/.test(location.hash);
  Promise.all([json(API_NEAR+"?top=1"),json("cards/cards.json").catch(function(){ return {}; })]).then(function(v){
    var shops=(v[0]&&v[0].shops)||[]; ALL=shops; PIC=v[1]||{}; LIST=pick(shops,v[1]||{}); if(!LIST.length){ return; }
    build(); dots(shops); wait(600); $("gohome").hidden=false; document.querySelector(".bar").classList.add("hashome"); label();
    if(!linked&&!window.__touchedMap){ showHome(); rail.scrollTo({left:at(1),behavior:"instant"}); arm(); }
  }).catch(function(){});
  // 読み込む前に地図を触り始めた人の画面は、途中で切り替えない
  ["map","sheet","find"].forEach(function(id){ $(id).addEventListener("pointerdown",function(){ window.__touchedMap=true; },{once:true,capture:true}); });
  document.getElementById("wgo").addEventListener("click",function(){ window.__touchedMap=true; hideHome(); });
})();
