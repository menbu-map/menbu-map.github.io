// ランキングの名前から開くプロフィール（受け口は menbu-profile）
// 見るのはだれでも。写真と答えを変えられるのは、LINEのログインで確かめた本人だけ（確かめるのは受け口）。
(function(){
  var API="https://uvdodybrxmllldazdtbu.supabase.co/functions/v1/menbu-profile", OWN="https://uvdodybrxmllldazdtbu.supabase.co/storage/v1/object/public/menbu-photos/";
  var dlg=document.getElementById("profdlg"), W=720, H=900, MAX_BYTES=290*1024, MAX_FILE=25e6;
  var Q=["好きなスープは？","麺のかたさは？","必ず頼むトッピングは？","忘れられない一杯は？","次に行きたい店は？","ひとこと"];
  var FACES={}, who=null, data=null, seq=0, edit=null;
  function $(s){ return dlg.querySelector(s); }
  function esc(s){ return String(s==null?"":s).replace(/[&<>"']/g,function(c){ return "&#"+c.charCodeAt(0)+";"; }); }
  // 筆の書体の英数字は読みにくいので、英数字だけ本文の書体にする（home.js と同じ）
  function brush(t){ return esc(t).replace(/&#\d+;|[A-Za-z0-9０-９()]+/g,function(m){ return m.charAt(0)==="&"?m:'<span class="la">'+m+"</span>"; }); }
  function own(u){ return typeof u==="string"&&u.indexOf(OWN)===0?u:""; } // よその画像は出さない
  function waves(rows,n,w,a,y,g){ var s=""; for(var r=0;r<rows;r++){ var d="M0 "+(y+r*g); for(var i=0;i<n;i++){ d+="q"+w/2+" "+(i%2?a:-a)+" "+w+" 0"; } s+='<path d="'+d+'"/>'; } return s; }
  function initial(name){ return '<div class="pno" aria-hidden="true"><svg viewBox="0 0 200 110" preserveAspectRatio="none">'+waves(4,4,50,18,22,24)+"</svg><span>"+brush(Array.from(String(name).trim())[0]||"麺")+"</span></div>"; }
  function face(url,name,alt){ return own(url)?'<img src="'+esc(url)+'" alt="'+(alt?esc(name)+"さんの写真":"")+'">':initial(name); }
  // 読めなかった写真は、お名前の1文字に戻す
  function guard(box,name){ var i=box.querySelector("img"); if(i){ i.addEventListener("error",function(){ box.innerHTML=initial(name); }); } }

  // ---- ランキングの小さな写真 ----
  function faceOf(p){ var ks=[nameKey(p.name)].concat(p.keys||[]), i; for(i=0;i<ks.length;i++){ if(FACES[ks[i]]){ return FACES[ks[i]]; } } return ""; }
  window.__face=function(p){ var s=document.createElement("span"); s.className="pface"; s.__p=p; paint(s); return s; };
  function paint(s){ s.innerHTML=face(faceOf(s.__p),s.__p.name); guard(s,s.__p.name); }
  function repaint(){ Array.prototype.forEach.call(document.querySelectorAll("#pointlist .pface"),paint); }
  function loadFaces(){ fetch(API+"?faces=1").then(function(r){ return r.json(); }).then(function(j){ if(j&&j.faces){ FACES=j.faces; repaint(); } }).catch(function(){}); }
  document.getElementById("openpoints").addEventListener("click",loadFaces);

  // ---- LINEの確かめ ----
  // トークンはページでは信じない（受け口がLINEに聞く）。ここでは、書き始める前に期限切れを知らせるためだけに見る
  function token(){ try{ var t=window.liff&&liff.getIDToken&&liff.getIDToken(), d=t&&liff.getDecodedIDToken&&liff.getDecodedIDToken(); return t&&d&&d.exp*1000>Date.now()+30000?t:""; }catch(e){ return ""; } }
  function inLine(){ return !!window.liff||/ Line\//i.test(navigator.userAgent); }
  function post(o){ o.idToken=token(); return fetch(API,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(o)}).then(function(r){ return r.json().catch(function(){ return {}; }).then(function(j){ if(!r.ok){ throw new Error(j.error||String(r.status)); } return j; }); }); }
  var SAY={token:"LINEの確認が切れました。一度閉じて、LINEから開き直してください。",taken:"このお名前は、別のLINEの方が使っています。ご本人のときは、運営にお知らせください。",locked:"今は変更できません。運営にお問い合わせください。",cap:"今日はここまでです。明日もう一度お試しください。",image:"この写真は使えませんでした。別の写真を選んでください。",name:"先に「巡礼」でお名前を入れてください。"};
  function say(e){ return SAY[e&&e.message]||"うまくいきませんでした。電波のよい所で、もう一度お試しください。"; }

  // ---- 見る画面 ----
  function open(p){
    who=p; data=null; edit=null; var n=++seq; show(); if(!dlg.open){ dlg.showModal(); } dlg.scrollTop=0;
    fetch(API+"?name="+encodeURIComponent(p.name)).then(function(r){ if(!r.ok){ throw new Error(); } return r.json(); }).then(function(j){ if(n!==seq){ return; } data=j; if(!edit){ show(); } })
      .catch(function(){ if(n===seq){ data={error:1}; if(!edit){ show(); } } });
  }
  window.__openProfile=open;
  function num(v,u){ return typeof v==="number"?v+"<small>"+u+"</small>":""; }
  function show(){
    var d=data||{}, a=(d.answers||[]).slice(0,Q.length), qa=Q.map(function(q,i){ return a[i]?"<div><dt>"+q+"</dt><dd>"+esc(a[i])+"</dd></div>":""; }).join("");
    var shots=(d.shots||[]).filter(function(s){ return own(s.url); }), pic=data?d.photo:faceOf(who), mine="";
    if(who.me&&data&&!d.error){
      mine=d.hidden?'<p class="hint" role="status">運営が内容を確かめているため、写真と答えを隠しています。</p>'
        :token()?'<button type="button" class="btn" data-edit><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 20l1-4L16 5l3 3L8 19z"/></svg>'+(d.photo||qa?"編集する":"写真と質問を入れる")+"</button>"
        :'<p class="hint">'+(inLine()?"写真と質問を入れるときは、一度閉じて、LINEから開き直してください。":'写真と質問は、<a href="https://liff.line.me/2013338562-LCTIPg2w">LINEから開く</a>と入れられます。')+"</p>";
    }
    dlg.innerHTML='<div class="hero"><svg class="wv" viewBox="0 0 1100 330" aria-hidden="true">'+waves(6,10,110,34,40,50)+'</svg><header><p>プロフィール</p><button type="button" class="x" data-x aria-label="閉じる"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></header><h2>'+brush(who.name)+'</h2><div class="two"><div class="pic">'+face(pic,who.name,true)+"</div><dl><div><dt>ランキング</dt><dd>"+num(who.rank,"位")+"</dd></div><div><dt>麺部ポイント</dt><dd>"+num(who.points,"pt")+"</dd></div><div><dt>行った店</dt><dd>"+num(d.shops,"軒")+"</dd></div><div><dt>載せた写真</dt><dd>"+num(d.photos,"枚")+"</dd></div></dl></div>"+mine+'</div><div class="pbody">'
      +(d.error?'<p class="empty" role="status">今は読み込めません。電波のよい所で、もう一度開いてください。</p>':!data?'<p class="empty" role="status">読み込んでいます…</p>'
        :(qa?'<dl class="qa">'+qa+"</dl>":'<p class="empty">'+(who.me?"質問に答えると、ここに載ります。":"まだ質問に答えていません。")+"</p>")
        +(shots.length?'<h3>載せた写真</h3><div class="rail" tabindex="0" role="region" aria-label="載せた写真">'+shots.map(function(s){ return '<figure><img src="'+esc(s.url)+'" alt="" loading="lazy"><figcaption>'+esc(s.shop)+"</figcaption></figure>"; }).join("")+"</div>":"")
        +(!who.me&&(d.photo||qa)&&token()?'<div class="tell"><button type="button" data-tell>写真や答えを運営に知らせる</button></div>':""))+"</div>";
    guard($(".pic"),who.name);
  }
  function tell(){
    var t=$(".tell");
    t.innerHTML='<div class="ask"><p>写真と答えをいったん隠して、運営に知らせますか？</p><div><button type="button" class="btn" data-no>やめる</button><button type="button" class="btn go" data-yes>知らせる</button></div></div>'; t.querySelector("[data-no]").focus();
  }
  function report(){
    var n=seq, b=$("[data-yes]"); b.disabled=true;
    post({action:"report",name:who.name}).then(function(j){
      if(n!==seq){ return; }
      if(j.hidden){ data.photo=""; data.answers=[]; loadFaces(); show(); }
      $(".pbody").insertAdjacentHTML("beforeend",'<p class="tell" role="status">'+(j.hidden?"知らせました。運営が確かめるまで、写真と答えを隠します。":"知らせを受け取りました。運営が一度確かめた内容のため、表示は変わりません。")+"</p>");
    }).catch(function(e){ if(n===seq){ $(".tell").textContent=say(e); } });
  }

  // ---- 編集 ----
  // 写真は、このスマホの中で 720×900 のJPEGに描き直してから送る。撮影場所などの情報はこの時点で残らない（受け口でも落とす）
  function openEdit(){
    var d=data; edit={im:null,z:1,x:0,y:0,change:false,drag:null};
    dlg.innerHTML='<div class="pedit"><header><h2 id="peh">プロフィールを編集</h2><button type="button" class="x" data-back aria-label="もどる"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5l14 14M19 5L5 19"/></svg></button></header><div class="pic crop"><div data-now></div><canvas width="'+W+'" height="'+H+'" role="img" aria-label="写真の見え方。指で動かせます" hidden></canvas></div><label class="zoom" hidden>大きさ<input type="range" min="1" max="3" step=".01" value="1"></label><p class="msg" role="status"></p><div class="pb"><button type="button" class="btn" data-pick>写真を選ぶ</button><button type="button" class="btn" data-off>写真を外す</button></div><input type="file" accept="image/*" hidden><p class="sm">顔でなくてもOK。好きな一杯、ペット、イラストなど。ほかの人が写った写真は控えてください。撮影場所などの情報は消して保存します。</p><p class="sm">写真と答えは、麺部マップを開いた人に見えます。いつでも変えたり外したりできます。</p><h3>質問</h3><p class="sm">書いたものだけが載ります。</p>'
      +Q.map(function(q,i){ return '<label class="f">'+q+'<input type="text" maxlength="40" autocomplete="off" value="'+esc((d.answers||[])[i])+'"></label>'; }).join("")+'<div class="psave"><button type="button" class="btn go" data-save>保存する</button></div></div>';
    dlg.scrollTop=0; edit.photo=d.photo||""; look();
    var c=$(".crop"), z=$(".zoom input"), f=$("input[type=file]");
    z.addEventListener("input",function(){ var n=Number(z.value); edit.x*=n/edit.z; edit.y*=n/edit.z; edit.z=n; draw(); });
    f.addEventListener("change",function(){ var g=f.files[0]; f.value=""; if(g){ choose(g); } });
    c.addEventListener("pointerdown",function(e){ if(edit.im){ edit.drag=[e.clientX,e.clientY]; try{ c.setPointerCapture(e.pointerId); }catch(x){} } });
    c.addEventListener("pointermove",function(e){ if(!edit||!edit.drag){ return; } var r=W/(c.clientWidth||W); edit.x+=(e.clientX-edit.drag[0])*r; edit.y+=(e.clientY-edit.drag[1])*r; edit.drag=[e.clientX,e.clientY]; draw(); });
    ["pointerup","pointercancel"].forEach(function(t){ c.addEventListener(t,function(){ if(edit){ edit.drag=null; } }); });
  }
  function look(){
    var on=!!edit.im, n=$("[data-now]"); $("canvas").hidden=!on; $(".zoom").hidden=!on; n.hidden=on;
    if(!on){ n.innerHTML=edit.photo?'<img src="'+esc(edit.photo)+'" alt="今の写真" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">':initial(who.name); }
    $("[data-off]").hidden=!on&&!edit.photo; $("[data-pick]").textContent=on||edit.photo?"別の写真にする":"写真を選ぶ";
  }
  function msg(t){ var m=$(".msg"); if(m){ m.textContent=t; } }
  function choose(f){
    var me=edit; if(!/^image\//.test(f.type||"image/")||f.size>MAX_FILE){ msg("25MBまでの写真を選んでください。"); return; }
    var u=URL.createObjectURL(f), g=new Image();
    g.onload=function(){ if(edit!==me){ URL.revokeObjectURL(u); return; } me.im=g; me.z=1; me.x=me.y=0; me.change=true; $(".zoom input").value=1; look(); draw(); URL.revokeObjectURL(u); msg("指で動かして、位置を合わせられます。"); };
    g.onerror=function(){ URL.revokeObjectURL(u); if(edit===me){ msg(SAY.image); } };
    g.src=u;
  }
  function draw(){
    var c=$("canvas").getContext("2d"), g=edit.im, iw=g.naturalWidth, ih=g.naturalHeight, k=Math.max(W/iw,H/ih)*edit.z, w=iw*k, h=ih*k, mx=(w-W)/2, my=(h-H)/2;
    edit.x=Math.min(mx,Math.max(-mx,edit.x)); edit.y=Math.min(my,Math.max(-my,edit.y));
    c.fillStyle="#fff"; c.fillRect(0,0,W,H); c.drawImage(g,(W-w)/2+edit.x,(H-h)/2+edit.y,w,h);
  }
  function jpeg(){ var c=$("canvas"), q=[.85,.72,.6,.45], i, s; for(i=0;i<q.length;i++){ s=c.toDataURL("image/jpeg",q[i]); if(/^data:image\/jpeg/.test(s)&&(s.length-23)*.75<=MAX_BYTES){ return s; } } return ""; }
  function save(){
    var b=$("[data-save]"), n=seq, name=who.name, o={action:"save",name:typeof myName==="function"&&myName()||name,dev:typeof devId==="function"?devId():"",answers:Array.prototype.map.call(dlg.querySelectorAll("label.f input"),function(i){ return i.value.trim(); })};
    if(edit.change){ o.photo=edit.im?jpeg():""; if(edit.im&&!o.photo){ msg(SAY.image); return; } }
    b.disabled=true; b.textContent="保存しています…";
    post(o).then(function(j){ if(n!==seq){ return; } data.photo=j.photo; data.answers=j.answers; data.hidden=!!j.hidden; edit=null; loadFaces(); show(); dlg.scrollTop=0; })
      .catch(function(e){ if(n!==seq||!edit){ return; } b.disabled=false; b.textContent="保存する"; msg(say(e)); $(".msg").scrollIntoView({block:"center"}); });
  }
  dlg.addEventListener("click",function(e){
    if(e.target===dlg&&!edit){ dlg.close(); return; } // 外側を押したら閉じる。書いている途中は閉じない
    var b=e.target.closest("button"); if(!b){ return; }
    var h=function(k){ return b.hasAttribute("data-"+k); };
    if(h("x")){ dlg.close(); } else if(h("edit")){ openEdit(); } else if(h("tell")){ tell(); } else if(h("no")){ show(); } else if(h("yes")){ report(); }
    else if(h("back")){ edit=null; show(); } else if(h("pick")){ $("input[type=file]").click(); } else if(h("save")){ save(); }
    else if(h("off")){ edit.im=null; edit.photo=""; edit.change=true; look(); msg("保存すると、写真が外れます。"); }
  });
  dlg.addEventListener("cancel",function(e){ if(edit){ e.preventDefault(); edit=null; show(); } });
  dlg.addEventListener("close",function(){ seq++; edit=null; dlg.innerHTML=""; });
  // ランキングは profile.js より先に読まれることがあるので、開いているときは作り直す
  if(!document.getElementById("pointpanel").hidden&&window.__loadPoints){ window.__loadPoints(); loadFaces(); }
})();
