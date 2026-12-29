/* onse-mask.js : 두 사이트가 같이 쓰는 '서류 가리기' (보안 보완 2단계, 2026-12-29)
   - 사진이나 PDF를 쪽마다 그림으로 바꿔 보여 주고, 손님이 검은 상자로 주민등록번호 뒷자리 등을 가립니다.
   - 보내는 것은 상자를 칠한 새 JPEG뿐입니다. 원본 파일, 원본 파일 이름, 사진 정보(위치 등)는 보내지 않습니다.
   - 쪽마다가 아니라 서류마다 둘 중 하나를 골라야 끝납니다: '가렸습니다'(상자가 하나 이상 있어야 고를 수 있음) / '번호가 없습니다'.
   - 글자 읽기(OCR)는 하지 않습니다. 담당자가 검수 화면에서 한 번 더 봅니다.
   - PDF는 저장소에 넣은 pdf.js(vendor/pdfjs)로만 엽니다. 외부 주소에서 불러오지 않습니다.
   쓰는 법:
     const m = await OnseMask.open(상자를 넣을 div, file, {kind:'doc'|'id-r'|'id-d', onChange:fn, pdfBase:'vendor/pdfjs/'});
     m.choice()  -> 'masked' | 'none' | ''      m.boxCount() -> 상자 수
     const r = await m.result();  // {mask:'masked'|'none', pages:[Blob(image/jpeg), ...]}
     m.destroy();
*/
var OnseMask=(function(){
 var MAX_SIDE=2000, MAX_PAGES=10, Q=0.85;
 var DEF={'id-r':[0.40,0.28,0.34,0.13],'id-d':[0.40,0.44,0.34,0.12],'doc':[0.30,0.30,0.40,0.08]};
 var pdfLib=null;
 function el(t,a,txt){var e=document.createElement(t);if(a)for(var k in a)e.setAttribute(k,a[k]);if(txt!=null)e.textContent=txt;return e}
 function loadImg(file){return new Promise(function(ok,no){var u=URL.createObjectURL(file),im=new Image();
  im.onload=function(){ok(im)};im.onerror=function(){URL.revokeObjectURL(u);no(new Error('사진을 읽지 못했습니다. 다른 사진으로 해 주세요.'))};im.src=u})}
 function toCanvas(src,w,h){var k=Math.min(1,MAX_SIDE/Math.max(w,h)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*k));c.height=Math.max(1,Math.round(h*k));
  var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.drawImage(src,0,0,c.width,c.height);return c}
 async function pdfPages(file,base){
  if(!pdfLib){pdfLib=await import(base+'pdf.min.mjs');pdfLib.GlobalWorkerOptions.workerSrc=base+'pdf.worker.min.mjs'}
  var doc;
  try{doc=await pdfLib.getDocument({data:new Uint8Array(await file.arrayBuffer()),cMapUrl:base+'cmaps/',cMapPacked:true,standardFontDataUrl:base+'standard_fonts/',isEvalSupported:false}).promise}
  catch(e){throw new Error(e&&e.name==='PasswordException'?'암호가 걸린 PDF는 올릴 수 없습니다. 화면을 사진으로 찍어 올려 주세요.':'이 PDF를 열지 못했습니다. 화면을 사진으로 찍어 올려 주세요.')}
  if(doc.numPages>MAX_PAGES){throw new Error('PDF가 '+doc.numPages+'쪽입니다. '+MAX_PAGES+'쪽까지만 올릴 수 있어요. 필요한 쪽만 사진으로 찍어 올려 주세요.')}
  var out=[];
  for(var i=1;i<=doc.numPages;i++){var p=await doc.getPage(i),v0=p.getViewport({scale:1}),s=Math.min(2.5,MAX_SIDE/Math.max(v0.width,v0.height)),v=p.getViewport({scale:s});
   var c=document.createElement('canvas');c.width=Math.round(v.width);c.height=Math.round(v.height);var g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
   await p.render({canvasContext:g,viewport:v}).promise;out.push(c)}
  doc.destroy();return out}
 function isPdf(f){return f.type==='application/pdf'||/\.pdf$/i.test(f.name||'')}

 async function open(box,file,opt){
  opt=opt||{};var kind=opt.kind||'doc',base=new URL(opt.pdfBase||'vendor/pdfjs/',location.href).href,onChange=opt.onChange||function(){};
  box.innerHTML='';var wait=el('p',{'class':'note'},'서류를 여는 중입니다…');box.appendChild(wait);
  var srcs;
  if(isPdf(file))srcs=await pdfPages(file,base);
  else{if(!/^image\//.test(file.type||'image/'))throw new Error('사진이나 PDF만 올릴 수 있습니다.');var im=await loadImg(file);srcs=[toCanvas(im,im.naturalWidth||im.width,im.naturalHeight||im.height)];URL.revokeObjectURL(im.src)}
  box.removeChild(wait);
  var pages=srcs.map(function(src,pi){
   var wrap=el('div',{'class':'om-page'});if(srcs.length>1)wrap.appendChild(el('p',{'class':'note'},(pi+1)+'쪽 / '+srcs.length+'쪽'));
   var cv=el('canvas',{'class':'om-cv'});cv.style.width='100%';cv.style.touchAction='none';cv.style.display='block';cv.style.border='1px solid #c9bfa9';cv.style.borderRadius='6px';
   var row=el('div',{'class':'row'}),add=el('button',{type:'button','class':'sec'},'검은 상자 넣기'),del=el('button',{type:'button','class':'sec'},'고른 상자 지우기');
   row.appendChild(add);row.appendChild(del);wrap.appendChild(cv);wrap.appendChild(row);box.appendChild(wrap);
   var P={src:src,cv:cv,boxes:(kind!=='doc'&&pi===0)?[DEF[kind].slice()]:[],sel:0,drag:null};
   function draw(){var r=cv.getBoundingClientRect(),s=window.devicePixelRatio||1,W=r.width||300,H=W*src.height/src.width;cv.style.height=H+'px';cv.width=Math.round(W*s);cv.height=Math.round(H*s);
    var g=cv.getContext('2d');g.setTransform(s,0,0,s,0,0);g.drawImage(src,0,0,W,H);
    P.boxes.forEach(function(b,i){g.fillStyle='#000';g.fillRect(b[0]*W,b[1]*H,b[2]*W,b[3]*H);if(i===P.sel){g.strokeStyle='#d6a443';g.lineWidth=2;g.strokeRect(b[0]*W,b[1]*H,b[2]*W,b[3]*H);g.fillStyle='#d6a443';g.fillRect((b[0]+b[2])*W-14,(b[1]+b[3])*H-14,18,18)}})}
   function pos(e){var r=cv.getBoundingClientRect();return[(e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height,r.width,r.height]}
   cv.addEventListener('pointerdown',function(e){var q=pos(e),x=q[0],y=q[1],W=q[2],H=q[3];P.drag=null;
    for(var i=P.boxes.length-1;i>=0;i--){var b=P.boxes[i],hx=(b[0]+b[2])*W,hy=(b[1]+b[3])*H;
     if(Math.abs(x*W-hx)<24&&Math.abs(y*H-hy)<24){P.sel=i;P.drag={m:'size',x:x,y:y,b:b.slice()};break}
     if(x>=b[0]&&x<=b[0]+b[2]&&y>=b[1]&&y<=b[1]+b[3]){P.sel=i;P.drag={m:'move',x:x,y:y,b:b.slice()};break}}
    if(P.drag){cv.setPointerCapture(e.pointerId);touched()}draw()});
   cv.addEventListener('pointermove',function(e){if(!P.drag)return;var q=pos(e),b=P.boxes[P.sel],dx=q[0]-P.drag.x,dy=q[1]-P.drag.y;
    if(P.drag.m==='move'){b[0]=Math.min(Math.max(P.drag.b[0]+dx,0),1-b[2]);b[1]=Math.min(Math.max(P.drag.b[1]+dy,0),1-b[3])}
    else{b[2]=Math.min(Math.max(P.drag.b[2]+dx,0.03),1-b[0]);b[3]=Math.min(Math.max(P.drag.b[3]+dy,0.02),1-b[1])}draw()});
   ['pointerup','pointercancel'].forEach(function(t){cv.addEventListener(t,function(){P.drag=null})});
   add.onclick=function(){var d=DEF[kind==='doc'?'doc':kind],last=P.boxes[P.sel];P.boxes.push(last?[Math.min(last[0]+0.04,0.6),Math.min(last[1]+last[3]+0.03,0.9),last[2],last[3]]:d.slice());P.sel=P.boxes.length-1;touched();draw()};
   del.onclick=function(){if(P.boxes.length){P.boxes.splice(P.sel,1);P.sel=Math.max(0,P.boxes.length-1);touched();draw()}};
   P.draw=draw;return P});
  // 둘 중 하나 고르기
  var ch=el('div',{'class':'om-choice'}),nm='om'+Math.random().toString(36).slice(2);
  var r1=el('input',{type:'radio',name:nm,id:nm+'a'}),l1=el('label',{'for':nm+'a'},'주민등록번호(뒷자리)를 검은 상자로 가렸습니다');
  var r2=el('input',{type:'radio',name:nm,id:nm+'b'}),l2=el('label',{'for':nm+'b'},'이 서류에는 주민등록번호가 없습니다');
  var d1=el('div',{'class':'chk'}),d2=el('div',{'class':'chk'});d1.appendChild(r1);d1.appendChild(l1);d2.appendChild(r2);d2.appendChild(l2);ch.appendChild(d1);ch.appendChild(d2);
  var hint=el('p',{'class':'note'});ch.appendChild(hint);box.appendChild(ch);
  function count(){return pages.reduce(function(n,p){return n+p.boxes.length},0)}
  function touched(){r1.checked=false;r2.checked=false;sync()}
  function sync(){var n=count();r1.disabled=n<1;hint.textContent=n<1?'번호가 보이면 \'검은 상자 넣기\'로 가린 뒤 위 칸을 골라 주세요.':'상자를 옮기거나 크기를 바꾸면 다시 골라 주세요.';onChange()}
  r1.onchange=r2.onchange=function(){onChange()};
  function redraw(){pages.forEach(function(p){p.draw()})}
  window.addEventListener('resize',redraw);redraw();sync();
  return{
   choice:function(){return r1.checked&&count()>0?'masked':r2.checked?'none':''},
   boxCount:count,pageCount:function(){return pages.length},
   result:async function(){var c=this.choice();if(!c)throw new Error('가렸는지, 번호가 없는지 골라 주세요.');
    var out=[];for(var i=0;i<pages.length;i++){var p=pages[i],s=p.src,c2=document.createElement('canvas');c2.width=s.width;c2.height=s.height;var g=c2.getContext('2d');
     g.drawImage(s,0,0);g.fillStyle='#000';p.boxes.forEach(function(b){g.fillRect(Math.floor(b[0]*s.width)-2,Math.floor(b[1]*s.height)-2,Math.ceil(b[2]*s.width)+4,Math.ceil(b[3]*s.height)+4)});
     out.push(await new Promise(function(ok,no){c2.toBlob(function(x){x?ok(x):no(new Error('그림 변환 실패'))},'image/jpeg',Q)}))}
    return{mask:c,pages:out}},
   destroy:function(){window.removeEventListener('resize',redraw);pages.forEach(function(p){p.src.width=0;p.cv.width=0});box.innerHTML=''}
  }}
 return{open:open,MAX_PAGES:MAX_PAGES};
})();
