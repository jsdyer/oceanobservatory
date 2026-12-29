import {months, coordinate, stateURL, format} from './atlas-model.mjs';

const get = key => document.getElementById('layer-' + key);
const {sites,periods} = JSON.parse(get('data').textContent);
const ids = Object.keys(sites);
const site=get('site'), depth=get('depth'), years=get('years'), a=get('a'), b=get('b');
const query = new URLSearchParams(location.search);
const presets = {scotia:[3,8,100], beaufort:[3,8,500], tofino:[3,9,100],
  labrador:[2,8,100], breton:[2,8,100]};
const text = (tag, value) => {
  const node = document.createElement(tag);
  node.textContent=value;
  return node;
};

function choose(id) {
  site.value=id;
  [a.value,b.value,depth.value]=presets[id];
}
function fill() {
  const point=sites[site.value], level=Number(depth.value);
  const period=periods[years.selectedIndex], data=point.series[period.code];
  const sample=(m,z)=>data[z][m-1];
  const url=(month,z)=>stateURL({point, month, depth:z, field:0,
    start:0, end:Math.max(1,years.selectedIndex)})+'#memory';
  const units=new Intl.NumberFormat('en-CA',{minimumFractionDigits:1,maximumFractionDigits:1});
  const gap=m=>{
    const x=sample(m,0), y=sample(m,level);
    return x===null || y===null ? null : y-x;
  };
  const line=(m,z,delta)=>{
    const value=sample(m,z);
    const row=text(value===null?'span':'a','');
    if(value!==null) {
      row.href=url(m,z);
      row.title='See '+months[m]+' at '+z+' m on the map';
    }
    row.className='level';
    if(delta)row.classList.add((z===0? -delta:delta)>0?'warm':'cool');
    row.append(text('span',z===0?'Surface':z+' m down'),
      text('strong',value===null?'No data':units.format(value/1000)+' °C'));
    return row;
  };
  const first=Number(a.value), second=Number(b.value);
  for (const [key,m,other] of [['a',first,second],['b',second,first]]) {
    for(const option of get(key).options) option.disabled=Number(option.value)===other;
    const d=gap(m);
    const word=d>0?'warmer':'cooler';
    const amount=Math.abs(d)<50?'under 0.1':units.format(Math.abs(d)/1000);
    const label=d===null?'No comparison':d===0?'No change':amount+'°C '+word;
    document.getElementById('profile-'+key).replaceChildren(
      line(m,0,d),line(m,level,d),text('b',label));
  }
  const d=gap(first), e=gap(second);
  get('head').textContent=d===null || e===null ? 'Some layers have no estimate'
    : d*e<0 ? 'The warmer layer switches'
    : d>0 && e>0 ? 'Warmer below in both months'
    : d<0 && e<0 ? 'Cooler below in both months' : 'Compare the two layers';
  get('location').textContent=point.name+' · '+coordinate(point)+'. Select a month above to compare its surface and deeper water.';
  get('caption').textContent=period.label+' · monthly means in °C';
  get('rows').replaceChildren(...months.slice(1).map((name,index)=>{
    const m=index+1;
    const tr=text('tr',''), heading=text('th',''), download=text('a',name);
    download.href=period.sources[index];
    heading.scope='row';
    heading.append(download);
    tr.append(heading);
    for (const z of [0,100,500]) {
      const x=sample(m,z);
      const cell=text('td','');
      const link=text(x===null?'span':'a',format(x));
      if(x!==null)link.href=url(m,z);
      cell.append(link);
      tr.append(cell);
    }
    return tr;
  }));
  get('link').href='?'+new URLSearchParams({layers:site.value,below:level,months:first+'-'+second,period:period.code})+'#layers';
}
for(const key of ids)site.add(new Option(sites[key].name,key));
for(const picker of [a,b])months.slice(1).forEach((label,i)=>picker.add(new Option(label,i+1)));
for(const p of periods)years.add(new Option(p.label,p.code));
choose(ids.includes(query.get('layers'))?query.get('layers'):ids[0]);
const [first,second]=(query.get('months')||'').split('-').map(Number);
if([first,second].every(x=>Number.isInteger(x)&&x>=1&&x<=12)&&first!==second) {
  a.value=first;
  b.value=second;
}
if(['100','500'].includes(query.get('below')))depth.value=query.get('below');
years.value=periods.find(p=>p.code===query.get('period'))?.code || periods.at(-1).code;
function update(){
  fill();
  history.replaceState(null,'',get('link').href);
}
for(const picker of [site,depth,years,a,b])picker.addEventListener('change',update);
get('next').onclick=()=>{
  choose(ids[(site.selectedIndex+1)%ids.length]);
  update();
};
fill();
get('static').hidden=true;
get('view').hidden=false;
