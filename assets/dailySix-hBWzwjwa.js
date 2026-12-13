import{S as e,n as t,u as n}from"./catalog-DuOg2zZz.js";import{d as r,i,m as a,n as o,o as s,r as c}from"./index-DsJE5Uir.js";import{t as l}from"./art-CZ-G3Sqt.js";import{c as u,l as d,p as f,r as p}from"./kit-CLKWpH89.js";function m(){let t=o(),n=p.filter(e=>e.tier<=2),r=e(n.length>=60?n:p,t),i=f(r,6,25);return i.length===6?i:f(r,6,1)}function h(f){let p=u(f,`Daily six`),h=[],g=[],_=()=>{let n=c();if(p.root.dataset.day=n.date,h=m(),n.done&&n.order.length===6&&n.order.every(e=>t[e])){g=n.order.map(e=>t[e]),T(n.marks);return}let r=e(h,o()+7);for(let t=1;t<6&&r.every((e,t)=>t===0||r[t-1].year>=e.year);t++)r=e(h,o()+7+t);g=r,b()},v=(e,t)=>`${e.title}, place ${t+1} of 6. Drag, or use the arrow keys, to move it.`,y=(e,t)=>`<li class="six-row-item" data-id="${e.id}" tabindex="0" aria-label="${a(v(e,t))}">
      <span class="six-thumb">${l(e,{alt:!1})}</span>
      <span class="six-name">${a(e.title)}</span>
      <span class="six-grip" aria-hidden="true"><i></i><i></i><i></i></span>
    </li>`,b=()=>{p.head.setProgress(new Date().toLocaleDateString(void 0,{month:`long`,day:`numeric`}),0,0),p.head.node.querySelector(`.progress-right`).textContent=``,p.body.innerHTML=`
      <div class="ask-area">
        <h2 class="game-q">Put them in order, newest on top.</h2>
        <p class="game-hint">Hold a row and drag it to move it.</p>
        <div class="thumb-zone">
          <ol class="six-list" aria-label="Your order, newest on top">${g.map(y).join(``)}</ol>
        </div>
      </div>`,C(p.body.querySelector(`.six-list`)),f.actions.set([{label:`Check order`,primary:!0,onClick:w}])},x=e=>{let n=[...e.querySelectorAll(`.six-row-item`)];g=n.map(e=>t[e.dataset.id]),n.forEach((e,t)=>e.setAttribute(`aria-label`,v(g[t],t)))},S=(e,t,n)=>{let r=[...e.querySelectorAll(`.six-row-item`)],i=new Map(r.map(e=>[e,e.getBoundingClientRect().top]));t();for(let e of r){if(e===n)continue;let t=(i.get(e)??0)-e.getBoundingClientRect().top;Math.abs(t)>.5&&e.animate([{transform:`translateY(${t}px)`},{transform:`none`}],{duration:180,easing:`cubic-bezier(0.2,0.8,0.2,1)`})}},C=e=>{let t=null;e.addEventListener(`pointerdown`,e=>{let n=e.target.closest(`.six-row-item`);n&&(e.preventDefault(),n.setPointerCapture(e.pointerId),t={li:n,id:e.pointerId,startY:e.clientY,base:0,dy:0},n.classList.add(`is-dragging`))}),e.addEventListener(`pointermove`,n=>{if(!t||n.pointerId!==t.id)return;let r=t,i=r.li,a=i.getBoundingClientRect().height,o=n.clientY-r.startY-r.base,s=i.previousElementSibling,c=i.nextElementSibling;if(s&&o<-a/2||c&&o>a/2){i.style.transform=``;let t=i.getBoundingClientRect().top;S(e,()=>o<0?e.insertBefore(i,s):e.insertBefore(c,i),i),r.base+=i.getBoundingClientRect().top-t}r.dy=n.clientY-r.startY-r.base,i.style.transform=`translateY(${r.dy}px)`});let n=n=>{if(!t||n.pointerId!==t.id)return;let{li:r,dy:i}=t;t=null,r.classList.remove(`is-dragging`),r.style.transform=``,Math.abs(i)>.5&&r.animate([{transform:`translateY(${i}px)`},{transform:`none`}],{duration:160,easing:`cubic-bezier(0.2,0.8,0.2,1)`}),x(e)};e.addEventListener(`pointerup`,n),e.addEventListener(`pointercancel`,n),e.addEventListener(`keydown`,t=>{let n=t.target.closest(`.six-row-item`);if(!n||t.key!==`ArrowUp`&&t.key!==`ArrowDown`)return;t.preventDefault();let r=t.key===`ArrowUp`?n.previousElementSibling:n.nextElementSibling;r&&(S(e,()=>t.key===`ArrowUp`?e.insertBefore(n,r):e.insertBefore(r,n)),n.focus(),x(e))})},w=()=>{let e=[...g].sort((e,t)=>t.year-e.year),t=g.map((t,n)=>+(t.year===e[n].year)),n=t.reduce((e,t)=>e+t,0);i(n,t,g.map(e=>e.id)),s(`six`,n),T(t)},T=e=>{p.head.hide();let t=[...g].sort((e,t)=>t.year-e.year),i=e.filter(Boolean).length;p.body.innerHTML=`
      <div class="six-result fade-in">
        <div class="summary-head">
          <div class="summary-score">${i} of 6</div>
          <p class="muted">in the right place</p>
        </div>
        <h3 class="game-sub">The right order, newest on top</h3>
        <ol class="six-answer">
          ${t.map(t=>{let i=g.indexOf(t),o=!!e[i];return`<li><button type="button" class="six-row ${o?`is-right`:`is-wrong`}" data-learn="${t.id}">
                <span class="six-thumb">${l(t,{alt:!1})}</span>
                <span class="six-row-text"><span class="six-name">${a(t.title)}</span><span class="six-year">${a(n(t))}${o?``:` · you put it ${i+1}`}</span></span>
                ${r(o?`check`:`cross`,18)}</button></li>`}).join(``)}
        </ol>
        <p class="muted six-next">A new six comes tomorrow.</p>
      </div>`,p.body.append(d(t)),f.actions.set(null)};return _(),{onShow:()=>{c().date!==p.root.dataset.day&&_()}}}export{h as mountDailySix,m as todaysSix};