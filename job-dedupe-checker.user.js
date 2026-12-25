// ==UserScript==
// @name         Sinclair Job Dedupe & Exclusion Checker
// @namespace    sinclair.job.checker
// @version      1.0.1
// @description  JobsDB/OfferToday/CTgoodjobs/LinkedIn: flag already-applied companies, exclusions, salary band, JD language
// @match        https://hk.jobsdb.com/*
// @match        https://www.offertoday.com/*
// @match        https://jobs.ctgoodjobs.hk/*
// @match        https://www.linkedin.com/jobs/*
// @grant        GM_setValue
// @grant        GM_getValue
// @updateURL    https://raw.githubusercontent.com/singnaam/userscripts/main/job-dedupe-checker.user.js
// @downloadURL  https://raw.githubusercontent.com/singnaam/userscripts/main/job-dedupe-checker.user.js
// ==/UserScript==
(function(){'use strict';
const EXCLUDED=['Long Investment','长联','HERITEDGE','XINXI','Fulbright','富昌','盈宝','WeLab','方德','Forthright','EPay','EPayy','Zircon','卓銳','卓睿'];
const APPLIED=['CASH Financial','easyCorp','滙華商業','Central Business Information','Interactive Brokers','Currenxie','KGI','KVB','Everbright','光大','Core Pacific','京華山一','Payoneer','TF International','Bosera','CSOP','Value Partners','Ocorian','CSCI','Guotai Junan','國泰君安','DL Holdings','Apex Group','Grand Capital','大唐資本','ZEDRA','Eddid','艾德','Cinda','信達','Rongtong','融通','Bright Smart','耀才','Emperor Securities','英皇證券','HKICL','Springfield','Kingsway','Chong Hing','創興','KN Group','Ele Bank','HARBRIDGE','Kaiser','Webull','Well Link','BOOM','Total Credit','Sanston','South China Financial','南华','南華'];
const BANK=['Bank','銀行','银行'];
function norm(s){return (s||'').toLowerCase();}
function check(){
 const text=document.body?document.body.innerText:'';
 const title=document.title||'';
 const hay=norm(title+' '+text.slice(0,8000));
 const ex=EXCLUDED.filter(x=>hay.includes(norm(x)));
 const ap=APPLIED.filter(x=>hay.includes(norm(x)));
 const isBank=BANK.some(x=>hay.includes(norm(x)));
 const trad=(text.match(/[證券國際灣環]/g)||[]).length, simp=(text.match(/[证券国际湾环]/g)||[]).length;
 const lang=simp>trad+5?'简体JD':trad>=2?'繁体JD':'英文/混合JD';
 const salary=(text.match(/HK\$\s?[\d,]+K?(?:\s?[-–]\s?(?:HK\$)?[\d,]+K?)?|\$[\d]+K\s?[-–]\s?\$?[\d]+K/i)||['未显示'])[0];
 return {ex,ap,isBank,lang,salary,title};
}
let panel=document.createElement('div');
panel.style.cssText='position:fixed;right:16px;top:90px;z-index:999999;width:300px;background:#0f2a44;color:#fff;border:2px solid #14b8a6;border-radius:12px;padding:12px;font:14px sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.35);box-sizing:border-box';
panel.innerHTML='<div id="sjc-head" style="cursor:move;font-weight:700;display:flex;justify-content:space-between"><span>投递检查 v1.0.1</span><button id="sjc-min">—</button></div><div id="sjc-body"></div><button id="sjc-re" style="margin-top:8px;width:100%;padding:7px;background:#14b8a6;border:0;border-radius:8px;color:#fff;cursor:pointer">重新检查</button>';
document.body.appendChild(panel);
function render(){const r=check();let v='✅ 未发现重复/排除，可以考虑投',c='#22c55e';
 if(r.ex.length){v='⛔ 排除公司：'+r.ex.join(', ');c='#ef4444';}
 else if(r.ap.length){v='⚠️ 可能已投/已联系：'+r.ap.join(', ');c='#f59e0b';}
 document.getElementById('sjc-body').innerHTML='<div style="background:'+c+';padding:8px;border-radius:8px;margin:8px 0;font-weight:700">'+v+'</div><div>JD语言：'+r.lang+'（CV跟JD语言，唔好简体）</div><div>薪资显示：'+r.salary+'</div><div>银行：'+(r.isBank?'系，留意一日一间/唔重复':'唔系/未确认')+'</div><div style="opacity:.8;margin-top:6px">人工带：大公司20-22K，中型22K，蚊型22-23K，上限23K</div>';}
render();
document.getElementById('sjc-re').onclick=render;
document.getElementById('sjc-min').onclick=()=>{const b=document.getElementById('sjc-body');b.style.display=b.style.display==='none'?'block':'none';};
let drag=null;const head=document.getElementById('sjc-head');
head.onmousedown=e=>{drag={x:e.clientX-panel.offsetLeft,y:e.clientY-panel.offsetTop};};
document.onmousemove=e=>{if(drag){panel.style.left=(e.clientX-drag.x)+'px';panel.style.top=(e.clientY-drag.y)+'px';panel.style.right='auto';}};
document.onmouseup=()=>drag=null;
let last=location.href;setInterval(()=>{if(location.href!==last){last=location.href;setTimeout(render,1200);}},800);
})();
