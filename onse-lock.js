/* onse-lock.js : 두 사이트와 검수 화면이 같이 쓰는 잠그기/풀기 (Web Crypto만 사용, 외부 라이브러리 없음) */
var OnseLock=(function(){
 var S=crypto.subtle, te=new TextEncoder();
 function toB64(buf){var u=new Uint8Array(buf),s='';for(var i=0;i<u.length;i+=0x8000)s+=String.fromCharCode.apply(null,u.subarray(i,i+0x8000));return btoa(s)}
 function fromB64(s){var b=atob(s),u=new Uint8Array(b.length);for(var i=0;i<b.length;i++)u[i]=b.charCodeAt(i);return u}
 async function kidOf(spki){var h=new Uint8Array(await S.digest('SHA-256',spki));return Array.from(h.slice(0,8),function(x){return('0'+x.toString(16)).slice(-2)}).join('')}
 // 접수번호·칸 이름·형식을 함께 묶어, 다른 건의 파일과 바꿔치기하면 풀리지 않게 함
 function aad(o){return te.encode(JSON.stringify(['onse',2,o.kid,o.id,o.slot,o.type]))}

 // 고객 화면: bytes(ArrayBuffer)를 파일마다 새 개별키로 잠금. pubB64/kid는 홈페이지 코드에 적힌 공개 열쇠
 async function lock(bytes,meta,pubB64,kid){
  var spki=fromB64(pubB64); if(await kidOf(spki)!==kid) throw new Error('공개 열쇠와 열쇠 번호가 맞지 않습니다');
  var pk=await S.importKey('spki',spki,{name:'RSA-OAEP',hash:'SHA-256'},false,['encrypt']);
  var raw=crypto.getRandomValues(new Uint8Array(32)), iv=crypto.getRandomValues(new Uint8Array(12));
  var o={v:2,alg:'RSA-OAEP-256+A256GCM',kid:kid,id:meta.id,slot:meta.slot,type:meta.type};
  var ak=await S.importKey('raw',raw,'AES-GCM',false,['encrypt']);
  var ct=await S.encrypt({name:'AES-GCM',iv:iv,additionalData:aad(o),tagLength:128},ak,bytes);
  o.k=toB64(await S.encrypt({name:'RSA-OAEP'},pk,raw)); raw.fill(0); o.iv=toB64(iv); o.data=toB64(ct);
  return o;
 }
 // 담당자 화면: 돌려받은 bytes는 화면에만 쓰고 저장하지 않음
 async function unlock(o,priv){
  if(!o||o.v!==2||o.alg!=='RSA-OAEP-256+A256GCM') throw new Error('지원하지 않는 형식입니다');
  var raw=await S.decrypt({name:'RSA-OAEP'},priv,fromB64(o.k));
  var ak=await S.importKey('raw',raw,'AES-GCM',false,['decrypt']);
  return S.decrypt({name:'AES-GCM',iv:fromB64(o.iv),additionalData:aad(o),tagLength:128},ak,fromB64(o.data));
 }
 async function passKey(pass,salt,iter,use){
  var b=await S.importKey('raw',te.encode(pass.normalize('NFC')),'PBKDF2',false,['deriveKey']);
  return S.deriveKey({name:'PBKDF2',hash:'SHA-256',salt:salt,iterations:iter},b,{name:'AES-GCM',length:256},false,use);
 }
 async function sealKey(pkcs8,pass,info){
  var salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12)),iter=600000;
  var ct=await S.encrypt({name:'AES-GCM',iv:iv},await passKey(pass,salt,iter,['encrypt']),pkcs8);
  return {kind:'onse-master-key',v:1,team:info.team,kid:info.kid,made:info.made,iter:iter,salt:toB64(salt),iv:toB64(iv),data:toB64(ct)};
 }
 // 마스터키 한 쌍 만들기. 비밀번호가 다른 키 파일 두 개(담당자 PC용, 복구용)를 돌려줌
 async function makeKey(team,passMain,passBackup){
  var kp=await S.generateKey({name:'RSA-OAEP',modulusLength:3072,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['encrypt','decrypt']);
  var spki=await S.exportKey('spki',kp.publicKey),pk8=new Uint8Array(await S.exportKey('pkcs8',kp.privateKey));
  var info={team:team,kid:await kidOf(spki),made:new Date().toISOString().slice(0,10)};
  var r={pub:toB64(spki),kid:info.kid,main:await sealKey(pk8,passMain,info),backup:await sealKey(pk8,passBackup,info)};
  pk8.fill(0); return r;
 }
 // 키 파일 + 비밀번호 -> 풀기 전용 열쇠(밖으로 꺼낼 수 없음)
 async function openKey(f,pass){
  if(!f||f.kind!=='onse-master-key') throw new Error('마스터키 파일이 아닙니다');
  var pk8;
  try{pk8=await S.decrypt({name:'AES-GCM',iv:fromB64(f.iv)},await passKey(pass,fromB64(f.salt),f.iter,['decrypt']),fromB64(f.data))}
  catch(e){throw new Error('비밀번호가 맞지 않거나 키 파일이 손상되었습니다')}
  return S.importKey('pkcs8',pk8,{name:'RSA-OAEP',hash:'SHA-256'},false,['decrypt']);
 }
 return {lock:lock,unlock:unlock,makeKey:makeKey,openKey:openKey,kidOf:kidOf,fromB64:fromB64,toB64:toB64};
})();