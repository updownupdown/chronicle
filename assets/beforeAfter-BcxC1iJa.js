import{a as e,d as t,m as n}from"./index-DsJE5Uir.js";import{t as r}from"./art-CZ-G3Sqt.js";import{b as i,d as a,u as o,w as s}from"./catalog-DuOg2zZz.js";import{M as c,N as l,c as u,l as d,r as f,s as p}from"./kit-CLKWpH89.js";function m(e){return Math.max(25,Math.round(700/(1+e*.35)))}function h(e,t,n){let r=m(t),i=f.filter(t=>!n.has(t.id)&&t.year!==e.year&&Math.abs(t.year-e.year)<=r),a=i.length>=3?i:f.filter(t=>!n.has(t.id)&&t.year!==e.year);return a[Math.floor(Math.random()*a.length)]}function g(e,t,i=``){return`<button type="button" class="ba-card ${i}"${t?` data-learn="${e.id}"`:``} aria-label="${n(e.title)}${t?`, ${n(o(e))}`:``}">
    <span class="ba-art">${r(e,{alt:!1})}</span><span class="photo-fade"></span>
    <span class="ba-text">${t?`<span class="ba-date">${n(o(e))}</span>`:``}<span class="ba-name">${n(e.title)}</span></span>
  </button>`}function _(r){let o=u(r,`Before or after`),m,_,v=0,y=new Set,b=[],x=()=>{let t=Math.max(e(`beforeafter`).best,v);o.head.setProgress(`${v} in a row`,Math.min(1,v/Math.max(t,1)),v),o.head.node.querySelector(`.progress-right`).textContent=t?`Best ${t}`:``},S=()=>{v=0,b=[],y=new Set,m=i(f.filter(e=>e.tier===1))[0]??f[0],y.add(m.id),C()},C=()=>{_=h(m,v,y),y.add(_.id),x(),o.body.innerHTML=`
      <div class="ask-area ba-h">
        <div class="ba-new fade-in">${g(_,!1)}</div>
        <p class="game-q">Earlier or later than <strong>${n(m.title)}</strong>?</p>
        <div class="thumb-zone">
          <div class="ba-line">
            <div class="ba-side is-earlier"><span class="ba-side-label">${t(`chevronLeft`,18)}Earlier</span><div class="ba-drop"></div></div>
            <div class="ba-anchor">${g(m,!0)}</div>
            <div class="ba-side is-later"><span class="ba-side-label">Later${t(`chevronRight`,18)}</span><div class="ba-drop"></div></div>
          </div>
        </div>
      </div>
      <div class="learn-slot"></div>`,r.actions.set([{label:`Earlier`,icon:`chevronLeft`,primary:!0,onClick:()=>w(!0)},{label:`Later`,icon:`chevronRight`,primary:!0,onClick:()=>w(!1)}])},w=e=>{let t=_.year<m.year,n=e===t,i=s(_.year,m.year);b.push({item:_,ok:n,note:`${a(i)} ${t?`before`:`after`} ${m.title}`}),o.body.querySelector(`.ba-new`).classList.add(`is-gone`);let u=o.body.querySelector(t?`.is-earlier .ba-drop`:`.is-later .ba-drop`);u.innerHTML=g(_,!0,n?`is-right`:`is-wrong`),u.firstElementChild?.classList.add(`fade-in`),c(o.body,l(n?`right`:`wrong`,n?`Right, ${t?`earlier`:`later`}`:`Not quite, it came ${t?`earlier`:`later`}`,`${a(i)} apart`)),o.body.querySelector(`.learn-slot`).append(d([_,m])),n?(v++,x(),r.actions.set([{label:`Next card`,icon:`arrowRight`,dark:!0,onClick:()=>{m=_,C(),window.scrollTo({top:0,behavior:`smooth`})}}])):r.actions.set([{label:`See how you did`,icon:`arrowRight`,dark:!0,onClick:()=>p(r,o,{gameId:`beforeafter`,score:v,caption:v===1?`card in a row`:`cards in a row`,rows:b,onAgain:S})}])};return S(),{}}export{_ as mountBeforeAfter};