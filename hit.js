/* 홈페이지 방문 세기 (2026-12-26, 성과표 '어디서 끊겼나') · 세무법인 온세 체납권익 지원팀
   한 번 방문(브라우저 창 하나)에 한 번만, 날짜·들어온 길(유튜브·네이버 같은 사이트 이름)·첫 화면 이름만 보냅니다.
   이름·연락처·IP·기기 정보·쿠키는 보내지도 남기지도 않습니다. 두 번 세지 않으려고 창을 닫으면 지워지는 표시(sessionStorage) 하나만 씁니다.
   링크에 ?from=youtube / ?from=blog 를 붙이면 그 길로 셉니다(유튜브 앱처럼 들어온 곳을 알려 주지 않는 경우 대비). */
(function(){try{
 if(/^(localhost|127\.|\[::1\])/.test(location.hostname)||sessionStorage.getItem('onse_hit'))return;
 var EP=(window.ONSE&&ONSE.ENDPOINT)||'https://script.google.com/macros/s/AKfycbxWqzn7IfM-wLsXyzuTsP4nKhjQ7_3QkrEh8Y9DWvSslfpdp4EmrYtYD2kFTGzlB4HSjg/exec';
 var f=(new URLSearchParams(location.search).get('from')||'').toLowerCase(),r='';
 try{r=document.referrer?new URL(document.referrer).hostname:''}catch(e){}
 var s=f=='youtube'||f=='yt'?'유튜브':f=='blog'?'블로그':f=='naver'?'네이버':
  /youtube\.com|youtu\.be/.test(r)?'유튜브':/blog\.naver|m\.blog\.naver/.test(r)?'블로그':/naver/.test(r)?'네이버':/google\./.test(r)?'구글':/daum|kakao/.test(r)?'카카오·다음':
  r&&r!=location.hostname?'다른 사이트':'직접';
 var p=(location.pathname.split('/').pop()||'index.html').slice(0,40);
 sessionStorage.setItem('onse_hit','1');
 fetch(EP,{method:'POST',keepalive:true,headers:{'Content-Type':'text/plain;charset=utf-8'},body:JSON.stringify({act:'hit',s:s,p:p})}).catch(function(){});
}catch(e){}})();
