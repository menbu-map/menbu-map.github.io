// @ts-nocheck
// 麺部マップの「初開拓」の一覧（黒い印だった店に、最初に写真を載せた人）。読むだけで、何も書かない。
// 返すもの：{shops:[{key,alt,name,la,lo,who,url,day}（新しい順）],people:[{name,keys,n}（多い順）]}。1分おきに作り直す。
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

var SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
var SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
var ORIGIN_RE = /^https:\/\/menbu-map\.github\.io$/i;
var PHOTO_OWN_RE=/^https:\/\/uvdodybrxmllldazdtbu\.supabase\.co\/storage\/v1\/object\/public\/menbu-photos\//;
var CACHE = null, CACHE_AT = 0;

function reply(origin,code,obj){ return new Response(obj==null?null:JSON.stringify(obj),{status:code,headers:{"access-control-allow-origin":origin&&ORIGIN_RE.test(origin)?origin:"https://menbu-map.github.io","vary":"Origin","access-control-allow-headers":"content-type","access-control-allow-methods":"GET, OPTIONS","content-type":"application/json; charset=utf-8","cache-control":"no-store"}}); }
async function rows(path){
  var r=await fetch(SUPABASE_URL+"/rest/v1/"+path,{headers:{apikey:SERVICE_KEY,Authorization:"Bearer "+SERVICE_KEY}});
  if(!r.ok){ throw new Error(path.split("?")[0]+" "+r.status); } return await r.json();
}
// ここから2つは menbu-ask と同じもの（名前のそろえ方・同じLINEの名前のまとめ方）
function nameKey(s){ return String(s==null?"":s).normalize("NFKC").toLowerCase().replace(/[\s\u3000\u30fb\uff65]/g,""); }
function joinNames(groups){
  var parent={};
  function root(k){ while(parent[k]&&parent[k]!==k){ k=parent[k]; } return k; }
  groups.forEach(function(g){ var a=root(g[0]); parent[a]=a; g.slice(1).forEach(function(k){ var b=root(k); if(b!==a){ parent[b]=a; } }); });
  return root;
}
// 対象は目印が "p:" の店だけ（"m:" は LINE で上がった店で、もとから朱）。店ごとに番号のいちばん小さい写真の人にするので、同時に送られても1人に決まる。
// 写真を消したときは、次に古い写真の人に移る。同じ名前で場所がほぼ同じ（約300m以内）の店は1軒
function countFirsts(photos,root){
  var shops=[], who={}, order=[];
  photos.slice().sort(function(a,b){ return a.id-b.id; }).forEach(function(x){
    var t=/^p:(.+)@(-?\d+\.\d+),(-?\d+\.\d+)$/.exec(x.shop_key||""), k0=nameKey(x.name); if(!t||!k0){ return; }
    var la=Number(t[2]), lo=Number(t[3]), y=shops.find(function(o){ return nameKey(o.name)===nameKey(t[1])&&Math.abs(o.la-la)<0.0031&&Math.abs(o.lo-lo)<0.0041; });
    if(y){ if(y.key!==x.shop_key&&y.alt.indexOf(x.shop_key)<0){ y.alt.push(x.shop_key); } return; }
    var k=root(k0), p=who[k]; if(!p){ p=who[k]={name:x.name,keys:{},n:0}; order.push(p); }
    p.n++; p.keys[k0]=1;
    shops.push({key:x.shop_key,alt:[],name:t[1],la:la,lo:lo,who:p,url:PHOTO_OWN_RE.test(x.url||"")?x.url:"",day:new Date(Date.parse(x.created_at)+9*3600*1000).toISOString().slice(0,10)});
  });
  return {shops:shops.reverse().map(function(s){ s.who=s.who.name; return s; }),people:order.map(function(p){ return {name:p.name,keys:Object.keys(p.keys),n:p.n}; }).sort(function(a,b){ return b.n-a.n; })};
}
async function list(){
  if(CACHE&&Date.now()-CACHE_AT<60000){ return CACHE; }
  var photos=await rows("menbu_photos?select=id,name,shop_key,url,created_at&order=id.asc&limit=5000"), links=[];
  try{ links=await rows("menbu_line_links?select=names"); }catch(e){}
  CACHE=countFirsts(photos,joinNames(links.map(function(x){ return (x.names||[]).map(nameKey).filter(Boolean); }).filter(function(a){ return a.length>1; }))); CACHE_AT=Date.now();
  return CACHE;
}
Deno.serve(async function(req){
  var origin=req.headers.get("origin");
  if(req.method==="OPTIONS"){ return reply(origin,204,null); }
  if(req.method!=="GET"){ return reply(origin,405,{error:"method"}); }
  if(!origin||!ORIGIN_RE.test(origin)){ return reply(origin,403,{error:"origin"}); }
  try{ return reply(origin,200,await list()); }catch(e){ console.error("menbu-hatsu",String((e&&e.message)||e)); return reply(origin,502,{error:"upstream"}); }
});
