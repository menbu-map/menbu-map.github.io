// 初開拓：黒い印の店（まだ麺部の投稿がない店）に最初に写真を載せた人をたたえる。
// だれが初開拓かは受け口が決める（menbu-hatsu ＝一覧、menbu-photo の返事の hatsu ＝いま載せた1枚が初開拓か）。
// 受け口が古い・止まっているときは何も出さず、今までどおり動く。お店の割引や特典ではないので、そう読める言葉は使わない。
(function(){
  var win=document.getElementById("hatsuwin"), DATA=null, asked=null, API="https://uvdodybrxmllldazdtbu.supabase.co/functions/v1/menbu-hatsu", STAMP="cards/hatsu.webp", NEW=8;
  function $(id){ return document.getElementById(id); }
  function pic(src,cls,alt){ var m=el("img",cls); m.src=src; m.alt=alt||""; m.draggable=false; return m; }
  function button(text,cls,fn){ var b=el("button",cls||null,text); b.type="button"; b.addEventListener("click",fn); return b; }
  function md(day){ return String(day||"").replace(/^(\d+)-0?(\d+)-0?(\d+)$/,"$1年$2月$3日"); }
  function today(){ return new Date(Date.now()+9*3600*1000).toISOString().slice(0,10); }
  function isMe(p){ var n=nameKey(myName()); return !!n&&(nameKey(p.name)===n||(p.keys||[]).indexOf(n)>=0); }
  function mine(){ var p=DATA&&DATA.people.filter(isMe)[0]; return p?p.n:0; }

  function load(){
    if(!asked){
      asked=fetch(API).then(function(r){ if(!r.ok){ throw new Error(r.status); } return r.json(); }).then(function(j){
        if(!j||!Array.isArray(j.shops)||!Array.isArray(j.people)){ throw new Error("old"); }
        DATA=j; count(); return true;
      }).catch(function(){ asked=null; return false; });
    }
    return asked;
  }
  function count(){ $("hatsun").textContent=DATA.shops.length; $("homehatsu").hidden=false; }
  // その店を初開拓した人の記録（なければ null）
  function find(x){
    if(!DATA||x.mi>=0){ return null; }
    var k=stampKey(x), n=nameKey(x.name);
    return DATA.shops.filter(function(s){ return s.key===k||(s.alt||[]).indexOf(k)>=0||(nameKey(s.name)===n&&Math.abs(s.la-x.lat)<0.0031&&Math.abs(s.lo-x.lon)<0.0041); })[0]||null;
  }
  function plate(s){ var d=el("div","hplate"), t=el("div"); d.appendChild(pic(STAMP,"st","初開拓")); t.appendChild(el("span",null,"この店を初開拓した人")); t.appendChild(el("b",null,s.who)); t.appendChild(el("span",null,md(s.day))); d.appendChild(t); return d; }

  // 黒い印の店では、写真のボタンを大きくして説明のすぐ下に置く（共有だけで終わらないように）。写真が載ったら元の小さい並びに戻す
  function big(o,on){
    var b=o.button; if((b.className==="hgo")===on){ return; }
    if(on){ b._at=[b.parentNode,b.nextSibling]; b.className="hgo"; o.line.insertAdjacentElement("afterend",b); b.insertAdjacentElement("afterend",o.use.parentNode); }
    else { b.className=""; b._at[0].insertBefore(b,b._at[1]); }
  }
  // 地図の店のカード。黒い印の店には「まだいません」、写真が載った店には初開拓した人を出す
  function card(x,o){
    if(x.mi>=0){ return; }
    if(o.first&&!explored(x)){
      o.line.textContent="初開拓した人は、まだいません。最初に写真を載せると、この店にお名前が残ります。"; o.line.classList.add("hline");
      o.button.textContent="📷 写真を載せて初開拓（＋"+o.points+"ポイント）";
      o.line.hidden=false; big(o,true);
      if(!o.use._hatsu){ o.use._hatsu=1; o.use.textContent="最初の1枚を載せた方は「初開拓」として、お名前・日付・写真が一覧にも出ます。"+o.use.textContent; }
      return;
    }
    big(o,false);
    load().then(function(){
      var s=find(x), p=o.line.parentNode; if(!s||!p||p.querySelector(".hplate")){ return; }
      p.insertBefore(plate(s),o.line);
    });
  }
  // ホームから開く店の詳細
  function detail(at,x,lead){
    if(!at||x.mi>=0){ return; }
    if(lead&&!explored(x)){ at.insertAdjacentElement("afterend",el("p","hnote","初開拓した人は、まだいません。最初に写真を載せると、この店にお名前が残ります。")); return; }
    load().then(function(){ var s=find(x); if(s&&at.isConnected&&!at.parentNode.querySelector(".hplate")){ at.insertAdjacentElement("afterend",plate(s)); } });
  }

  // ---- 載せた直後のお祝い ----
  function won(x,name,shot,points){
    load().then(function(){
      // 受け口の一覧は1分ほど遅れるので、いまの1軒を手元で足しておく
      if(DATA&&!find(x)){
        var p=DATA.people.filter(function(q){ return nameKey(q.name)===nameKey(name)||(q.keys||[]).indexOf(nameKey(name))>=0; })[0];
        if(!p){ p={name:name,keys:[nameKey(name)],n:0}; DATA.people.push(p); }
        p.n++; DATA.people.sort(function(a,b){ return b.n-a.n; });
        DATA.shops.unshift({key:stampKey(x),alt:[],name:x.name,la:x.lat,lo:x.lon,who:p.name,url:shot,day:today()}); count();
      }
      win.textContent="";
      var b=el("div"), h=el("h2",null,"初開拓！"), f=el("div","p"), n=el("p","n"), ul=el("ul"), a=el("li",null,"あなたの初開拓"), c=el("li",null,"ポイント"), ln=el("a","hb w","LINEで知らせる");
      h.id="hwh"; f.appendChild(pic(shot,"f","載せた写真")); f.appendChild(pic(STAMP,"st","初開拓"));
      n.appendChild(el("span",null,x.name)); n.appendChild(document.createTextNode("麺部でいちばん乗りです"));
      if(DATA){ a.appendChild(el("b",null,mine()+"軒")); ul.appendChild(a); }
      c.appendChild(el("b",null,"＋"+(Number(points)||0))); ul.appendChild(c);
      ln.href="https://line.me/R/share?text="+encodeURIComponent("麺部で「"+x.name+"」を初開拓しました！\n"+shareLink(x)+"\n（麺部マップより）"); ln.target="_blank"; ln.rel="noopener"; ln.addEventListener("click",function(){ track("share_line"); });
      [h,f,n,ul,ln,button("地図で朱の印を見る","hb",function(){ win.close(); show(x); })].forEach(function(e){ b.appendChild(e); });
      win.appendChild(b); if(!win.open){ win.showModal(); } win.scrollTop=0;
    });
  }
  // 地図をその店に寄せて、朱がにじむ動きを1回だけ出す
  function show(x){
    closeDetail(); setSheet("peek"); M.focus(x.lat,x.lon);
    var m=$("map"), i=el("div","hink"), r=m.getBoundingClientRect(); i.style.left=r.left+r.width/2+"px"; i.style.top=r.top+r.height/2+"px";
    document.body.appendChild(i); setTimeout(function(){ i.remove(); },1600);
  }

  // ---- 一覧 ----
  function draw(ok){
    var rank=$("hatsurank"), rail=$("hatsunew"), none=$("hatsunone"); rank.textContent=""; rail.textContent="";
    var has=!!(ok&&DATA&&DATA.shops.length); none.hidden=has; $("hatsunewh").hidden=!has;
    none.textContent=ok?"まだ初開拓した人はいません。":"いま一覧を読み込めませんでした。少し待って開き直してください。";
    $("hatsumine").textContent=!ok?"":myName()?"あなたの初開拓："+mine()+"軒":"";
    if(!has){ return; }
    DATA.people.forEach(function(p){
      var li=el("li",isMe(p)?"me":null), d=el("i"); d.setAttribute("aria-hidden","true"); for(var i=0;i<Math.min(p.n,20);i++){ d.appendChild(el("u")); }
      li.appendChild(el("b",null,p.name)); li.appendChild(d); li.appendChild(el("em",null,p.n+"軒")); rank.appendChild(li);
    });
    DATA.shops.slice(0,NEW).forEach(function(s){
      var li=el("li"), b=button("",null,function(){ window.__closePanels(); if(window.__home){ window.__home.hide(); } openFromStamp(s.name,s.la,s.lo); }), f=el("span","p");
      if(s.url){ f.appendChild(pic(s.url,"f")); f.firstChild.loading="lazy"; } f.appendChild(pic(STAMP,"st"));
      b.appendChild(f); b.appendChild(el("b",null,s.name)); b.appendChild(el("span",null,s.who)); b.appendChild(el("span",null,md(s.day))); li.appendChild(b); rail.appendChild(li);
    });
  }
  $("openhatsu").addEventListener("click",function(){ window.__openPanel("hatsupanel"); load().then(draw); });
  $("hatsufind").addEventListener("click",function(){ window.__home.hide(); if(!last){ $("here").click(); } });
  window.__hatsu={card:card,detail:detail,won:won};
  load();
})();
