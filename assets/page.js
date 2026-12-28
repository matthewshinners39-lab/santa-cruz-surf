// Small additions to the page itself: the credit line under the title and the hour slider beside the view
(()=>{const $=id=>document.getElementById(id),hr=$('hr'),rng=$('rng');if(!hr)return;
 const send=()=>{rng.value=hr.value;rng.dispatchEvent(new Event('input'))};hr.addEventListener('input',send);$('hrnow').addEventListener('click',()=>$('now').click());
 const wind={offshore:'offshore',onshore:'onshore','cross-shore':'cross-shore',light:'light'};
 addEventListener('surf',()=>{const s=window.SURF,h=s.here;hr.min=s.first;hr.max=s.n-1;hr.value=Math.round(s.cur);$('hrl').textContent=s.live?'Right now':s.when;$('hrnow').hidden=s.live;
  $('cast').innerHTML=`<span>with <b>${h.sh.toFixed(0)} ft ${s.swellFrom} swell</b></span> <span>and <b>${Math.round(h.ws)} mph ${wind[h.wk]} wind</b></span>`})})();
