// 使われ方の集計（Googleアナリティクス4）。
// ・「使ってよい」を押した人だけ数える。押すまでは、Googleのタグを読み込まず、Cookieも置かない。
//   LINEの決まり（LIFFアプリ開発ガイドライン）で、Cookieなどで利用者を数えるには同意が要るため。
// ・送るのは、開いた画面の名前・押したボタンの種類・どの入口から開いたかだけ。
//   お名前、LINEのID、店の名前、検索した言葉、ひとこと、写真、現在地、URLの後ろの部分（?… や #…）は渡さない。
// ・GA_ID が空のあいだは何もしない（確認の帯も出さない）。ここで失敗しても地図は動く。
(function(){
  var GA_ID="G-RDD6SLRWJL";
  var SITE="https://menbu-map.github.io", KEY="menbu_ga", OFF="ga-disable-"+GA_ID;
  // 画面の名前。上にあるものほど手前に出る画面
  var SCREENS=[["welcome","はじめての案内"],["homelook","写真を大きく見る"],["homeshop","店の詳細"],["profdlg","プロフィール"],["shoppanel","SHOP"],["infopanel","このマップについて"],["aipanel","麺AI"],["hatsuwin","初開拓のお祝い"],["hatsupanel","初開拓"],["stamppanel","巡礼"],["eventpanel","予定"],["pointpanel","ポイント"],["pollpanel","日程調整"],["detail","地図の店のカード"],["home","ホーム"]];
  // 画面として数えるものは、押したボタンとしては二重に数えない
  var SKIP={visit:1,stamps:1,points:1};
  var started=false, now="", timer=0, bar=null, wait=0;
  function $(id){ return document.getElementById(id); }
  function quiet(f){ return function(){ try{ return f.apply(this,arguments); }catch(e){} }; }
  function answer(){ try{ return localStorage.getItem(KEY)||""; }catch(e){ return "0"; } } // 答えを覚えられないブラウザでは数えない
  function remember(v){ try{ localStorage.setItem(KEY,v); return localStorage.getItem(KEY)===v; }catch(e){ return false; } }

  // どの入口から開いたか。開発用・審査用は数えない
  var kind=typeof LIFF_KIND==="string"?LIFF_KIND:"";
  var inLine=!!kind||/ Line\//i.test(navigator.userAgent)||/[?&]liff\.state=/.test(location.search);
  var ENTRY=kind==="mini"?["miniapp","公開のミニアプリ"]:inLine?["line","LINE（今の入口）"]:["web","ふつうのブラウザ"];
  if(!GA_ID||location.origin!==SITE||kind==="dev"||kind==="review"){ return; }

  function gtag(){ window.dataLayer.push(arguments); }
  function screenNow(){
    for(var i=0;i<SCREENS.length;i++){ var n=$(SCREENS[i][0]); if(n&&(n.tagName==="DIALOG"?n.open:!n.hidden)){ return SCREENS[i]; } }
    return ["map","地図"];
  }
  // どの記録にも、いまの画面と入口を必ず付ける（Google側の設定に頼らず、本物のURLが入らないようにする）
  function where(){
    for(var i=0,t="地図";i<SCREENS.length;i++){ if(SCREENS[i][0]===now){ t=SCREENS[i][1]; } }
    return {page_location:SITE+"/"+now,page_title:now?t:"麺部マップ",page_referrer:SITE+"/",content_group:ENTRY[1]};
  }
  // 画面が変わったら1回送る。アドレスは本物のURLではなく、画面の名前だけでつくる
  var see=quiet(function(){
    if(!started||answer()!=="1"){ return; }
    var s=screenNow(); if(s[0]===now){ return; }
    // 開いてすぐは、ホームが出る前の地図が見えているだけのことがある。最大5秒ほど待ってから地図と数える
    if(!now&&s[0]==="map"&&wait<5){ wait++; later(1000); return; }
    now=s[0];
    gtag("set",where());
    gtag("event","page_view",where());
  });
  function later(ms){ clearTimeout(timer); timer=setTimeout(see,ms); }

  function start(){
    if(started){ now=""; later(0); return; }
    // ログインの途中の値がURLに残っているときは、念のため数えない
    if(/(access_token|id_token|code|state)=/.test(location.search.replace(/liff\.state=/g,"")+location.hash)){ return; }
    started=true;
    window.dataLayer=window.dataLayer||[];
    gtag("consent","default",{ad_storage:"denied",ad_user_data:"denied",ad_personalization:"denied",analytics_storage:"granted"});
    gtag("js",new Date());
    var c={send_page_view:false,page_location:SITE+"/",page_referrer:SITE+"/",page_title:"麺部マップ",content_group:ENTRY[1],
      allow_google_signals:false,allow_ad_personalization_signals:false,cookie_domain:"menbu-map.github.io",cookie_expires:31536000,cookie_flags:"SameSite=Lax;Secure"};
    if(ENTRY[0]!=="web"){ c.campaign_source=ENTRY[0]; c.campaign_medium="line"; }
    gtag("set",{page_location:c.page_location,page_referrer:c.page_referrer,page_title:c.page_title,content_group:c.content_group});
    gtag("config",GA_ID,c);
    var s=document.createElement("script"); s.async=true; s.src="https://www.googletagmanager.com/gtag/js?id="+GA_ID; s.referrerPolicy="origin";
    document.head.appendChild(s);
    var seen=new MutationObserver(function(){ later(400); });
    SCREENS.forEach(function(x){ var n=$(x[0]); if(n){ seen.observe(n,{attributes:true,attributeFilter:["hidden","open"]}); } });
    later(1500); // ホームが出そろうのを待ってから、最初の画面を数える
  }
  // LINEの中では、LINEのログインの処理が終わって、URLから途中の値が消えてから始める
  function begin(){
    if(!inLine){ start(); return; }
    var n=0, t=setInterval(quiet(function(){
      if(window.liff&&liff.ready){ clearInterval(t); liff.ready.then(quiet(start)); }
      else if(++n>100){ clearInterval(t); }
    }),200);
  }
  function stop(){
    window[OFF]=true;
    document.cookie.split(";").forEach(function(c){ var k=c.split("=")[0].trim(); if(/^_ga/.test(k)){ ["","; domain=menbu-map.github.io"].forEach(function(d){ document.cookie=k+"=; path=/; max-age=0"+d; }); } });
  }

  // 押したボタンの種類。index.html と home.js の track() に相乗りする（種類の名前だけで、中身は渡さない）
  if(typeof window.track==="function"){
    var base=window.track;
    window.track=function(ev){ base.apply(this,arguments); quiet(function(){ if(started&&answer()==="1"&&!SKIP[ev]&&/^[a-z_]{1,30}$/.test(ev)){ gtag("event",ev,where()); } })(); };
  }

  // ---- 確認の帯と、あとから変えるボタン ----
  function choose(v){
    if(bar){ bar.remove(); bar=null; }
    if(!remember(v)){ return; }
    if(v==="1"){ window[OFF]=false; begin(); } else { stop(); }
    label();
  }
  function label(){
    var b=$("gachange"), t=$("ganow"); if(!b||!t){ return; }
    var on=answer()==="1"; t.textContent=on?"いま：使ってよい":"いま：使わない"; b.textContent=on?"使わないに変える":"使ってよいに変える"; b.parentNode.hidden=false;
  }
  function ask(){
    if(bar||answer()){ return; }
    var w=$("welcome"); if(w&&!w.hidden){ return; }
    bar=document.createElement("section"); bar.id="gabar"; bar.setAttribute("aria-label","使われ方の集計の確認");
    bar.innerHTML='<p><b>使われ方を数えてもよいですか？</b>よりよくするため、開いた画面と押したボタンの種類を、CookieでGoogleアナリティクスに送ります。お名前・LINEのID・現在地は送りません。<a href="privacy.html#ga">くわしく</a></p><div><button type="button" data-v="0">使わない</button><button type="button" data-v="1">使ってよい</button></div>';
    Array.prototype.forEach.call(bar.querySelectorAll("button"),function(b){ b.addEventListener("click",quiet(function(){ choose(b.getAttribute("data-v")); })); });
    document.body.appendChild(bar);
  }
  quiet(function(){
    var css=document.createElement("style");
    css.textContent="#gabar{position:fixed;left:8px;right:8px;bottom:calc(66px + env(safe-area-inset-bottom));z-index:1350;max-width:520px;margin:0 auto;background:#fff;color:#141414;border:2px solid #141414;border-radius:12px;padding:12px 14px;box-shadow:0 4px 18px rgba(0,0,0,.3);font-size:14px;line-height:1.6}#gabar p{margin:0}#gabar b{display:block;font-size:15px}#gabar a{color:inherit;white-space:nowrap}#gabar div{display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px}#gabar button{font:inherit;font-size:15px;font-weight:700;min-height:44px;border:2px solid #141414;border-radius:8px;background:#fff;color:#141414;cursor:pointer}";
    document.head.appendChild(css);
    var b=$("gachange"); if(b){ b.addEventListener("click",quiet(function(){ choose(answer()==="1"?"0":"1"); })); label(); }
    if(answer()==="1"){ begin(); return; }
    if(answer()){ return; }
    var w=$("welcome"); if(w&&!w.hidden){ new MutationObserver(quiet(function(m,o){ if(w.hidden){ o.disconnect(); setTimeout(quiet(ask),1500); } })).observe(w,{attributes:true,attributeFilter:["hidden"]}); }
    else{ setTimeout(quiet(ask),1500); }
  })();
})();
