// @ts-nocheck
// 麺部マップの写真投稿。ページで縮めた写真（JPEG/PNG/WebP）を公開バケット menbu-photos に預かり、
// 表 menbu_photos に記録して麺部ポイントを1つ付ける。麺AIなどの受け口 menbu-ask とは分けてある。
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

var SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
var SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
var ORIGIN_RE = /^https:\/\/menbu-map\.github\.io$/i;
var BUCKET = "menbu-photos";
var MAX_BYTES = 600*1024; // 1枚の上限（ページ側で長辺1280pxに縮めるので通常は200〜300KB）
var PHOTO_IP_CAP = 10;    // 同じ相手からの写真投稿は1日10件まで（menbu-ask と同じ）
var PHOTO_PT = 2;         // 写真1枚のポイント（「行った」は1ポイント）
var FIRST_BONUS = 2;      // その店の最初の1枚のボーナス
var KEYS_CACHE = null, KEYS_AT = 0;

function cors(origin){
  return {"access-control-allow-origin":origin&&ORIGIN_RE.test(origin)?origin:"https://menbu-map.github.io","vary":"Origin","access-control-allow-headers":"authorization, x-client-info, apikey, content-type","access-control-allow-methods":"GET, POST, OPTIONS","content-type":"application/json; charset=utf-8","cache-control":"no-store"};
}
function reply(origin,code,obj){ return new Response(JSON.stringify(obj),{status:code,headers:cors(origin)}); }
function rest(path,init){
  init=init||{}; init.headers=Object.assign({apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"content-type":"application/json"},init.headers||{});
  return fetch(SUPABASE_URL+"/rest/v1/"+path,init);
}
function clean(s,n){ return String(s==null?"":s).replace(/[\u0000-\u001f\u007f<>]/g," ").trim().slice(0,n); }
// 同じ相手かどうかの目印（接続元を伏せ字にしたもの。menbu-ask と同じ作り方）
async function clientKey(req){
  var ip=req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||String(req.headers.get("x-forwarded-for")||"").split(",").pop().trim()||"unknown";
  var buf=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+"|"+SERVICE_KEY.slice(-16)));
  return Array.from(new Uint8Array(buf)).slice(0,12).map(function(b){ return b.toString(16).padStart(2,"0"); }).join("");
}
async function pointAward(name,source,ref,pt){
  try{ await rest("menbu_points?on_conflict=name,source,ref",{method:"POST",headers:{Prefer:"resolution=ignore-duplicates"},body:JSON.stringify({name:name,source:source,ref:ref,points:pt||1})}); }catch(e){}
}
// data:image/...;base64,... を取り出し、先頭のバイトで画像の種類を確かめる
function decodeImage(data){
  var m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+\/=]+)$/.exec(String(data||""));
  if(!m||m[2].length>MAX_BYTES*1.4){ return null; }
  var bin; try{ bin=atob(m[2]); }catch(e){ return null; }
  if(bin.length<200||bin.length>MAX_BYTES){ return null; }
  var b=new Uint8Array(bin.length); for(var i=0;i<bin.length;i++){ b[i]=bin.charCodeAt(i); }
  var ext="";
  if(b[0]===0xFF&&b[1]===0xD8&&b[2]===0xFF){ ext="jpg"; }
  else if(b[0]===0x89&&b[1]===0x50&&b[2]===0x4E&&b[3]===0x47){ ext="png"; }
  else if(b[0]===0x52&&b[1]===0x49&&b[2]===0x46&&b[3]===0x46&&b[8]===0x57&&b[9]===0x45&&b[10]===0x42&&b[11]===0x50){ ext="webp"; }
  if(!ext){ return null; }
  return {bytes:b,ext:ext,type:ext==="jpg"?"image/jpeg":"image/"+ext};
}
// 目印 "p:店名@緯度,経度" どうしが同じ店か（同じ名前で約300m以内。地図の取り方で目印が少しずれるため。menbu-hatsu の countFirsts と同じ決め方）
function nameKey(s){ return String(s==null?"":s).normalize("NFKC").toLowerCase().replace(/[\s\u3000\u30fb\uff65]/g,""); }
function sameShop(a,b){
  var re=/^p:(.+)@(-?\d+\.\d+),(-?\d+\.\d+)$/, x=re.exec(a||""), y=re.exec(b||"");
  return !!x&&!!y&&nameKey(x[1])===nameKey(y[1])&&Math.abs(x[2]-y[2])<0.0031&&Math.abs(x[3]-y[3])<0.0041;
}
async function store(img){
  var d=new Date(Date.now()+9*3600*1000).toISOString().slice(0,7).replace("-","");
  var path=d+"/"+crypto.randomUUID()+"."+img.ext;
  var r=await fetch(SUPABASE_URL+"/storage/v1/object/"+BUCKET+"/"+path,{method:"POST",headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY,"content-type":img.type,"cache-control":"max-age=31536000"},body:img.bytes});
  if(!r.ok){ console.error("store",r.status,await r.text()); return ""; }
  return SUPABASE_URL+"/storage/v1/object/public/"+BUCKET+"/"+path;
}
Deno.serve(async function(req){
  var origin=req.headers.get("origin");
  if(req.method==="OPTIONS"){ return new Response(null,{status:204,headers:cors(origin)}); }
  if(req.method==="GET"){
    // 写真が投稿されたことのある店の目印の一覧（ページが「未開拓」を外すのに使う）。名前や写真のURLは返さない
    if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
    try{
      if(!KEYS_CACHE||Date.now()-KEYS_AT>60000){
        var kr=await rest("menbu_photos?select=shop_key&limit=5000");
        if(!kr.ok){ return reply(origin,502,{error:"upstream"}); }
        var seen={}; (await kr.json()).forEach(function(x){ if(x&&x.shop_key){ seen[x.shop_key]=1; } });
        KEYS_CACHE=Object.keys(seen); KEYS_AT=Date.now();
      }
      return reply(origin,200,{keys:KEYS_CACHE});
    }catch(e){ console.error("menbu-photo keys",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
  }
  if(req.method!=="POST"){ return reply(origin,405,{error:"method"}); }
  if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
  try{
    var body; try{ body=await req.json(); }catch(e){ return reply(origin,400,{error:"bad"}); }
    var name=clean(body.name,30), shopKey=clean(body.shopKey,120), shopName=clean(body.shopName,60), comment=clean(body.comment,100);
    if(!name||!shopKey||!shopName){ return reply(origin,400,{error:"bad"}); }
    var img=decodeImage(body.image);
    if(!img){ return reply(origin,400,{error:"image"}); }
    var ih=await clientKey(req), since=new Date(Date.now()-24*3600*1000).toISOString();
    var cr=await rest("menbu_photos?ip_hash=eq."+ih+"&created_at=gte."+encodeURIComponent(since)+"&select=id");
    var recent=cr.ok?await cr.json():[];
    if(recent.length>=PHOTO_IP_CAP){ return reply(origin,429,{error:"cap"}); }
    var url=await store(img);
    if(!url){ return reply(origin,502,{error:"store"}); }
    var ir=await rest("menbu_photos",{method:"POST",headers:{Prefer:"return=representation"},body:JSON.stringify({name:name,shop_key:shopKey,shop_name:shopName,url:url,comment:comment,ip_hash:ih})});
    if(!ir.ok){ return reply(origin,502,{error:"save"}); }
    var row=(await ir.json())[0]||{};
    // その店の最初の1枚か。保存したあとに、自分より小さい番号の写真があるかで決める（同時に送られても1人になる）
    var before=null;
    if(row.id!=null){ try{ var fr=await rest("menbu_photos?id=lt."+row.id+"&select=shop_key&order=id.desc&limit=5000"); if(fr.ok){ before=await fr.json(); } }catch(e){} }
    var first=!!before&&!before.some(function(x){ return x.shop_key===shopKey; });
    // 初開拓：もとは黒い印だった店（目印が "p:"）で、同じ店の写真がまだ1枚もなかったとき
    var hatsu=first&&/^p:/.test(shopKey)&&!before.some(function(x){ return sameShop(x.shop_key,shopKey); });
    var pts=0;
    if(row.id!=null){ await pointAward(name,"photo",String(row.id),PHOTO_PT); pts+=PHOTO_PT; }
    if(first){ await pointAward(name,"photofirst",shopKey,FIRST_BONUS); pts+=FIRST_BONUS; }
    KEYS_CACHE=null;
    return reply(origin,200,{ok:true,points:pts,first:first,hatsu:hatsu});
  }catch(e){
    console.error("menbu-photo",String((e&&e.message)||e));
    return reply(origin,502,{error:"upstream"});
  }
});
