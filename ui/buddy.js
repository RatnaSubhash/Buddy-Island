// Draws Buddy: a dark shape seen only by its edge light and glowing eyes.
const me={who:'Eclipse',shade:'Night',eye:'Moonlight',shape:'Round',extra:'None',name:'Buddy'};
/* body path, eye height, half distance between eyes, top, half width */
const W={Eclipse:['M60 18a42 42 0 100 84 42 42 0 000-84z',59,14,18,42],
Cat:['M23 46C22 34 24 22 27 15c1-3 4-3 6-1l15 14q12-3 24 0l15-14c2-2 5-2 6 1 3 7 5 19 4 31 5 8 6 16 5 24-3 21-20 32-42 32S21 91 18 70c-1-8 0-16 5-24z',66,16,26,41],
Bunny:['M40 47C31 30 28 5 38 3c11-2 15 21 16 36q6-1 12 0C67 24 71 1 82 3c10 2 7 27-2 44 13 6 20 17 20 30 0 18-17 28-40 28S20 95 20 77c0-13 7-24 20-30z',75,15,39,40],
Ember:['M66 5c-1 20 33 32 33 65 0 22-16 35-39 35S21 92 21 70c0-19 13-26 20-36 1 6 3 9 7 11C47 28 55 14 66 5z',72,14,34,39],
Cloud:['M34 97C10 97 6 69 25 63c-1-20 18-31 32-22 12-15 40-7 39 17 19 7 15 39-9 39z',69,14,39,45]};
const shade={Night:'#1b1b22',Midnight:'#14223c',Plum:'#311a35',Moss:'#162b24',Copper:'#3b2217',Smoke:'#3d3d47'};
const eye={Moonlight:'#f5f2ea',Candle:'#ffd9a0',Rose:'#f3bccb',Mint:'#bfe8d6',Sky:'#b9d8f5',Lilac:'#d3c6f7'};
const extras=['None','Headphones','Bow','Sprout','Beanie','Halo','Glasses','Star'];
let uid=0;
function buddy(m,z,o={}){const p={...me,...o,...(m=='music'?{extra:'Headphones'}:{})},[d,y,g,t,w]=W[p.who],i='b'+(++uid),k=z<44,E=eye[p.eye],B=shade[p.shade],r=(k?10:7.6)*(m=='ask'?1.18:1),gx=k?g+2:g;
 const one=x=>m=='done'?`<path d="M${x-r} ${y+3}q${r} ${-r*1.5} ${r*2} 0" fill="none" stroke="${E}" stroke-width="${k?6:4.2}" stroke-linecap="round"/>`:m=='sleep'?`<path d="M${x-r} ${y}q${r} ${r*.9} ${r*2} 0" fill="none" stroke="${E}" stroke-width="${k?5:3.4}" stroke-linecap="round"/>`:
  `<g class="lid">${m=='sad'?`<path d="M${-r} 0h${r*2}a${r} ${r} 0 01${-r*2} 0z" transform="translate(${x} ${y-r*.2}) rotate(${x<60?-24:24})" fill="${E}" stroke="${E}" stroke-width="1.5" stroke-linejoin="round"/>`:p.shape=='Tall'?`<rect x="${x-r*.68}" y="${y-r*1.2}" width="${r*1.36}" height="${r*2.4}" rx="${r*.68}" fill="${E}"/>`:p.shape=='Sleepy'||m=='work'||m=='tired'?`<path d="M${x-r} ${y+(m=='tired'?r*.25:-r*.3)}h${r*2}a${r} ${m=='tired'?r*.62:r} 0 01${-r*2} 0z" fill="${E}" stroke="${E}" stroke-width="1.500" stroke-linejoin="round"/>`:`<circle cx="${x}" cy="${y}" r="${r}" fill="${E}"/>`}</g>`;
 const ex={None:'',Headphones:`<path d="M${60-w} ${y}A${w} ${y-t} 0 01${60+w} ${y}" fill="none" stroke="#34343d" stroke-width="5"/><path d="M${60-w} ${y}A${w} ${y-t} 0 01${60+w} ${y}" fill="none" stroke="#fff" stroke-opacity=".35" stroke-width="1"/>${[60-w-6,60+w-6].map(x=>`<rect x="${x}" y="${y-11}" width="12" height="24" rx="6" fill="#26262e" stroke="var(--a)" stroke-opacity=".7"/>`).join('')}`,
  Halo:`<ellipse cx="60" cy="${t-9}" rx="21" ry="5.500" fill="none" stroke="${E}" stroke-width="5" opacity=".5" filter="url(#${i}f)"/><ellipse cx="60" cy="${t-9}" rx="21" ry="5.500" fill="none" stroke="${E}" stroke-width="2"/>`,
  Bow:`<g transform="translate(${60+w*.42} ${t+(p.who=='Bunny'?6:8)}) rotate(14)"><path d="M0 0C-8-13-19-10-17 0-19 10-8 13 0 0zM0 0C8-13 19-10 17 0 19 10 8 13 0 0z" fill="#5d1a2e" stroke="${E}" stroke-opacity=".6" stroke-width="1.200"/><circle r="4.200" fill="#7d2840" stroke="${E}" stroke-opacity=".6"/></g>`,
  Sprout:`<g transform="translate(60 ${t+3})" fill="none" stroke-linecap="round"><path d="M0 0Q-1-8 1-13" stroke="#6f9b7c" stroke-width="2.500"/><path d="M1-12C-3-22-14-22-17-18-14-10-6-9 1-12zM1-12C4-23 14-25 18-21 16-12 9-9 1-12z" fill="#2c5440" stroke="#8fbf9f" stroke-width="1.200"/></g>`,
  Beanie:`<g><path d="M${60-w*.72} ${t+15}C${60-w*.7} ${t-13} ${60+w*.7} ${t-13} ${60+w*.72} ${t+15}z" fill="#3d1f2c" stroke="${E}" stroke-opacity=".35"/><rect x="${60-w*.8}" y="${t+9}" width="${w*1.6}" height="11" rx="5.500" fill="#59303f" stroke="${E}" stroke-opacity=".35"/><circle cx="60" cy="${t-9}" r="6.500" fill="#8b6573"/></g>`,
  Glasses:`<g fill="#ffffff0d" stroke="#d9d6d0" stroke-width="2">${[60-g,60+g].map(x=>`<circle cx="${x}" cy="${y}" r="12.500"/>`).join('')}</g>`,
  Star:`<path transform="translate(${60+w-10} ${t+8})" d="M0-11Q1.500-1.500 11 0 1.500 1.500 0 11-1.500 1.500-11 0-1.500-1.500 0-11z" fill="${E}"/>`}[p.extra];
 return `<svg class="bd ${k?'':'bob'}" width="${z}" height="${z}" viewBox="0 0 120 120" aria-hidden="true"><defs>
<radialGradient id="${i}b" cx=".36" cy=".16" r="1"><stop stop-color="${B}"/><stop offset=".55" stop-color="${B}" stop-opacity=".45"/><stop offset="1" stop-color="${B}" stop-opacity=".12"/></radialGradient>
<linearGradient id="${i}r" x1=".15" y1="0" x2=".7" y2=".85"><stop stop-color="${E}" stop-opacity=".95"/><stop offset=".4" stop-color="${E}" stop-opacity=".28"/><stop offset=".8" stop-color="${E}" stop-opacity="${k?.2:.04}"/></linearGradient>
<linearGradient id="${i}u" x1=".5" y1="1" x2=".45" y2=".35"><stop stop-color="var(--a)" stop-opacity=".48"/><stop offset="1" stop-color="var(--a)" stop-opacity="0"/></linearGradient>
<filter id="${i}f" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="5"/></filter><clipPath id="${i}c"><path d="${d}"/></clipPath></defs>
<path d="${d}" fill="none" stroke="url(#${i}r)" stroke-width="${p.who=='Eclipse'?9:5}" filter="url(#${i}f)" opacity="${p.who=='Eclipse'?.9:.55}"/>
<path d="${d}" fill="#050506"/><path d="${d}" fill="url(#${i}b)"/>
<g clip-path="url(#${i}c)"><path d="${d}" fill="none" stroke="url(#${i}u)" stroke-width="16" filter="url(#${i}f)"/><path d="${d}" fill="none" stroke="url(#${i}r)" stroke-width="9" filter="url(#${i}f)" opacity=".7"/></g>
<path d="${d}" fill="none" stroke="url(#${i}r)" stroke-width="${k?3.4:1.5}"/>${p.extra=='Headphones'?ex:''}
<g class="${m=='work'?'scan':'pup'}"><g opacity=".6" filter="url(#${i}f)">${[60-gx,60+gx].map(x=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${E}"/>`).join('')}</g>${one(60-gx)}${one(60+gx)}</g>${p.extra!='Headphones'?ex:''}${m=='music'&&!k?`<path d="M96 24v-15l11-3v14M96 24a4 4 0 11-8 0 4 4 0 018 0zM107 20a4 4 0 11-8 0 4 4 0 018 0z" fill="none" stroke="${E}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" opacity=".85"/>`:''}${k||z<80?'':Array.from({length:window.grown||0},(_,n)=>{const v=-2.3+n*.42;return `<circle cx="${60+59*Math.cos(v)}" cy="${62+59*Math.sin(v)}" r="1.9" fill="${E}" opacity=".85"/>`}).join('')}</svg>`}
