import React,{Component,useEffect,useLayoutEffect,useMemo,useRef,useState}from'react';import{createRoot}from'react-dom/client';import{ArrowDown,ArrowLeft,ArrowUp,ChevronDown,ChevronLeft,ChevronRight,ExternalLink,Landmark,Map,Search,Settings2,Users,X}from'lucide-react';import'./style.css';import{auth,db,enableLocalAuth,loginWithEmail,logout,onAuthStateChanged,doc,onSnapshot,setDoc,serverTimestamp}from'./firebase.js';const PRINT_CSS=`@media print{@page{size:landscape;margin:5mm}*{-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;color-adjust:exact!important}.print-actions,header,.roadmap-side{display:none!important}body{background:#fff!important}.app,main,.content,.scroll{height:auto!important;max-height:none!important;overflow:visible!important;max-width:none!important}.content{width:100%!important}}`;if(typeof document!=='undefined'&&!document.getElementById('roadmap-print-style')){let st=document.createElement('style');st.id='roadmap-print-style';st.textContent=PRINT_CSS;document.head.appendChild(st)}
const DAY=86400000,DONE=['Closed Complete','Closed Incomplete','Closed Skipped'],DEF={periodMode:'FY',startFY:(()=>{let d=new Date();return (d.getMonth()>=8?d.getFullYear()+1:d.getFullYear())%100})(),fyCount:1,calendarYear:2026,start:'2026-06-01',end:'2027-08-31',doneOnly:false,hideClosed:false,doneDefaultOpen:false,statusOrder:['Work in Progress','Pending','Open','Demand','Enhancement','Idea','Closed Complete','Closed Incomplete','Closed Skipped'],colors:{'Work in Progress':'#659376','Pending':'#bf80db','Open':'#769dbd','Demand':'#ddcf59','Enhancement':'#8dc7e1','Idea':'#817bd5','Closed Complete':'#aaa67a','Closed Incomplete':'#bb8d88','Closed Skipped':'#999da1'}};
const safeJSON=(key,fallback)=>{try{let v=localStorage.getItem(key);return v?JSON.parse(v):fallback}catch{return fallback}};
const dt=s=>s?new Date(String(s).slice(0,10)+'T00:00:00'):null,parts=s=>String(s||'').split(',').map(x=>x.trim()).filter(Boolean),closed=s=>String(s).startsWith('Closed');const nativeToPillar=r=>r?.pillar===r?.origin||(r?.pillar==='IAS & SI'&&['IAS','SI'].includes(r?.origin));const dark=(h,n=.22)=>{if(!/^#[0-9a-f]{6}$/i.test(h))return h;let x=parseInt(h.slice(1),16);return`rgb(${Math.round((x>>16)*(1-n))},${Math.round((x>>8&255)*(1-n))},${Math.round((x&255)*(1-n))})`};

class AppErrorBoundary extends Component{constructor(p){super(p);this.state={error:null}}static getDerivedStateFromError(error){return{error}}componentDidCatch(error,info){console.error('Roadmap Studio runtime error',error,info)}render(){if(this.state.error)return <div className="runtime-error"><h1>Roadmap Studio hit a runtime error</h1><p>{String(this.state.error?.message||this.state.error)}</p><button onClick={()=>{localStorage.removeItem('rm-v08');localStorage.removeItem('rm-v08-views');location.reload()}}>Reset saved view settings and reload</button></div>;return this.props.children}}

const riskInfo=r=>{if(DONE.includes(r.status))return null;let now=new Date(),a=dt(r.start),b=dt(r.end);now=new Date(now.getFullYear(),now.getMonth(),now.getDate());if(b&&b<now)return{kind:'overdue',days:Math.max(1,Math.floor((now-b)/DAY)),label:'Risk Past Due'};if(r.type!=='Project'||!a||!b||b<=a||now<=a)return null;let progress=Math.max(0,Math.min(100,Number(r.progress)||0)),progressDate=new Date(a.getTime()+(b-a)*(progress/100)),days=Math.floor((now-progressDate)/DAY);return days>30?{kind:'behind',days,label:'Possible Risk - Schedule'}:null};const isAtRisk=r=>!!riskInfo(r);
const NNL_SCHEMA=2,NNL_KEY='rm-nnl-order-v1',defaultBucket=st=>st==='Work in Progress'?'Now':(st==='Open'||st==='Pending')?'Next':(st==='Demand'||st==='Enhancement'||st==='Idea')?'Later':null;
function App(){const initialURL=new URLSearchParams(location.search),initialPublished=initialURL.get('published')==='1',initialDirectorEdit=initialURL.get('edit')==='1',initialViewType=initialURL.get('view')||'pillar',initialName=initialURL.get('name')||'All',initialDisplay=initialURL.get('display')||'timeline',initialMode=initialURL.get('mode')||'FY';const[data,setData]=useState({items:[],sourceCount:0,expandedCount:0}),[published]=useState(initialPublished),[directorEdit]=useState(initialPublished&&initialDirectorEdit),[authReady,setAuthReady]=useState(initialPublished),[user,setUser]=useState(null),[home,setHome]=useState(!initialPublished),[space,setSpace]=useState(initialViewType),[view,setView]=useState(initialName),[q,setQ]=useState(''),[selected,setSelected]=useState(null),[settings,setSettings]=useState(false),[loadError,setLoadError]=useState(''),[roadmapStatus,setRoadmapStatus]=useState(null),[statusOpen,setStatusOpen]=useState(false),[doneOpen,setDoneOpen]=useState({}),[futureOpen,setFutureOpen]=useState(false),[sideCollapsed,setSideCollapsed]=useState(false),[dashboardFilter,setDashboardFilter]=useState(null),[swimlane,setSwimlane]=useState(()=>initialPublished&&initialDisplay==='swimlane'?(initialURL.get('board')==='pm'?{type:'pm'}:{type:'pillar',pillar:initialName}):null),[swimMode,setSwimMode]=useState(initialMode),[nnl,setNnl]=useState(()=>initialPublished&&initialDisplay==='nnl'),[nnlPillar,setNnlPillar]=useState(()=>initialPublished&&initialDisplay==='nnl'?initialName:null),[cfg,setCfg]=useState(()=>{let old=safeJSON('rm-v10',null)??safeJSON('rm-v08',{});return {...DEF,...old,colors:{...DEF.colors,...(old.colors||{}),Demand:(!old.colors?.Demand||old.colors.Demand==='#aca674')?DEF.colors.Demand:old.colors.Demand},statusOrder:Array.isArray(old.statusOrder)?old.statusOrder:DEF.statusOrder}}),[overrides,setOverrides]=useState(()=>safeJSON('rm-v10-views',safeJSON('rm-v08-views',{}))),[configSync,setConfigSync]=useState('Loading shared settings…'),[showOtherTL,setShowOtherTL]=useState(true);useEffect(()=>{if(published)return;let stop=()=>{};enableLocalAuth().catch(console.error).finally(()=>{stop=onAuthStateChanged(auth,u=>{setUser(u);setAuthReady(true)})});return()=>stop()},[published]);useEffect(()=>{
 const cfgRef=doc(db,'roadmapStudio','globalSettings'),viewsRef=doc(db,'roadmapStudio','viewOverrides');
 let cfgSeen=false,viewsSeen=false;
 const ready=()=>{if(cfgSeen&&viewsSeen)setConfigSync('Shared · Saved')};
 const stopCfg=onSnapshot(cfgRef,snap=>{
  cfgSeen=true;
  if(snap.exists()){
   const remote=snap.data()?.config||{};
   const merged={...DEF,...remote,colors:{...DEF.colors,...(remote.colors||{})},statusOrder:Array.isArray(remote.statusOrder)?remote.statusOrder:DEF.statusOrder};
   setCfg(merged);localStorage.setItem('rm-v10',JSON.stringify(merged));ready();
  }else if(user){
   setConfigSync('Migrating global settings…');
   setDoc(cfgRef,{config:cfg,updatedAt:serverTimestamp(),updatedBy:user.email||'admin'}).catch(err=>{console.error('Global settings migration failed',err);setConfigSync('Shared settings failed')});
  }else ready();
 },err=>{console.error('Global settings listener failed',err);setConfigSync('Shared settings failed')});
 const stopViews=onSnapshot(viewsRef,snap=>{
  viewsSeen=true;
  if(snap.exists()){
   const remote=snap.data()?.overrides||{};setOverrides(remote);localStorage.setItem('rm-v10-views',JSON.stringify(remote));ready();
  }else if(user){
   setConfigSync('Migrating view settings…');
   setDoc(viewsRef,{overrides,updatedAt:serverTimestamp(),updatedBy:user.email||'admin'}).catch(err=>{console.error('View settings migration failed',err);setConfigSync('Shared settings failed')});
  }else ready();
 },err=>{console.error('View settings listener failed',err);setConfigSync('Shared settings failed')});
 return()=>{stopCfg();stopViews()};
},[user]);
useEffect(()=>{fetch(`${import.meta.env.BASE_URL}roadmap_data.json`).then(r=>{if(!r.ok)throw new Error(`Data file failed: ${r.status}`);return r.json()}).then(setData).catch(e=>setLoadError(e.message));fetch(`${import.meta.env.BASE_URL}roadmap_status.json`,{cache:'no-store'}).then(r=>r.ok?r.json():null).then(x=>x&&setRoadmapStatus(x)).catch(()=>{})},[]);const fld=space==='pillar'?'pillar':space==='fc'?'fc':'campus',viewKey=`${space}:${view}`,eff={...cfg,...(overrides[viewKey]||{})};const range=()=>{if(eff.periodMode==='CY')return[`${eff.calendarYear}-01-01`,`${eff.calendarYear}-12-31`];if(eff.periodMode==='FY'){let y=2000+Number(eff.startFY);return[`${y-1}-09-01`,`${y+Number(eff.fyCount)-1}-08-31`]}return[eff.start,eff.end]};const [rangeStart,rangeEnd]=range();const views=useMemo(()=>[...new Set(data.items.flatMap(r=>fld==='pillar'?[r.pillar]:parts(r[fld])).filter(Boolean))].sort(),[data,fld]);const visible=useMemo(()=>{let rows=data.items.filter(r=>{if(space==='campus'&&r.pillar==='SWIS')return false;let ms=fld==='pillar'?[r.pillar]:parts(r[fld]),match=view==='All'||ms.includes(view);if(dashboardFilter){match=true;if(dashboardFilter==='Work in Progress')match=r.status==='Work in Progress';else if(dashboardFilter==='At Risk')match=isAtRisk(r);else if(dashboardFilter==='Demands')match=r.status==='Demand';else if(dashboardFilter==='Enhancements')match=r.status==='Enhancement';else if(dashboardFilter==='Ideas')match=r.status==='Idea';else if(dashboardFilter==='Closed')match=DONE.includes(r.status)}return match&&`${r.title} ${r.number} ${r.origin}`.toLowerCase().includes(q.toLowerCase())});if(space==='fc'||space==='campus'){let seen=new Set();rows=rows.filter(r=>!seen.has(r.number)&&seen.add(r.number))}return rows.sort((a,b)=>(a.start||'9999').localeCompare(b.start||'9999')||a.number.localeCompare(b.number))},[data,space,fld,view,q,dashboardFilter]);const start=dt(rangeStart),end=dt(rangeEnd),span=Math.max(1,(end-start)/DAY),months=[];for(let d=new Date(start.getFullYear(),start.getMonth(),1);d<=end;d=new Date(d.getFullYear(),d.getMonth()+1,1))months.push(new Date(d));const pos=r=>{let a=dt(r.start),b=dt(r.end);if(!a||!b)return null;let l=(a-start)/DAY,z=(b-start)/DAY;if(z<0||l>span)return null;return{left:`${Math.max(0,l)/span*100}%`,width:`${Math.max(.35,(Math.min(span,z)-Math.max(0,l)+1)/span*100)}%`}};const inWindow=r=>{let a=dt(r.start),b=dt(r.end);return a&&b&&b>=start&&a<=end};const shown=visible.filter(r=>showOtherTL||space!=='pillar'||dashboardFilter||nativeToPillar(r));const future=shown.filter(r=>dt(r.start)&&dt(r.start)>end);const display=shown.filter(r=>inWindow(r)&&(!eff.doneOnly||DONE.includes(r.status))&&(!eff.hideClosed||!DONE.includes(r.status)));const fy=d=>d?`FY${String((d.getMonth()>=8?d.getFullYear()+1:d.getFullYear())%100).padStart(2,'0')}`:'';const futureFYs=future.reduce((a,r)=>{let k=fy(dt(r.start));a[k]=(a[k]||0)+1;return a},{});const categories=useMemo(()=>{let m={};display.forEach(r=>{let category,subgroup=r.status;if(dashboardFilter==='FC Overview')category=r.fc||'Unassigned FC';else if(dashboardFilter==='Campus Overview')category=parts(r.campus)[0]||'Unassigned Campus';else if(dashboardFilter==='Work in Progress'){category=r.pillar;subgroup=parts(r.campus)[0]||'Unassigned Campus'}else if(dashboardFilter)category=r.pillar;else if(space==='pillar')category=view==='SWIS'?(parts(r.campus)[0]||'Unassigned Campus'):(view==='IAS & SI'?(r.origin==='B&CS'&&r.category==='SI'?'SI':r.origin):(view==='OTIS'?(r.category||r.pillar):r.pillar));else if(space==='fc')category=parts(r.campus)[0]||'Unassigned Campus';else category=r.pillar;(m[category]??={});(m[category][subgroup]??=[]).push(r)});return m},[display,space,view,dashboardFilter]);const categoryWidth=Math.min(120,Math.max(64,...Object.keys(categories).map(x=>Math.ceil(String(x).length*8+24))));const stateWidth=Math.min(190,Math.max(96,...Object.values(categories).flatMap(group=>Object.keys(group)).map(x=>Math.ceil(String(x).length*8+24))));const order=o=>[...eff.statusOrder,...Object.keys(o).filter(x=>!eff.statusOrder.includes(x))].filter(x=>o[x]?.length&&!DONE.includes(x));const today=(new Date()-start)/DAY/span*100;const counts=useMemo(()=>data.items.reduce((a,r)=>{a[r.pillar]=(a[r.pillar]||0)+1;return a},{}),[data]);const stats={rows:data.expandedCount,wip:data.items.filter(x=>x.status==='Work in Progress').length,risk:data.items.filter(isAtRisk).length,d:data.items.filter(x=>x.status==='Demand').length,e:data.items.filter(x=>x.status==='Enhancement').length,i:data.items.filter(x=>x.status==='Idea').length,closed:data.items.filter(x=>DONE.includes(x.status)).length};const go=s=>{setSwimlane(null);setSpace(s);setView('All');setDashboardFilter(s==='pillar'?'Roadmap Projects':s==='fc'?'FC Overview':'Campus Overview');setHome(false)},openMetric=f=>{setSwimlane(null);setSpace('pillar');setView('All');setDashboardFilter(f);setHome(false)},save=async(x,scope)=>{setConfigSync('Saving…');try{if(scope==='Current view'){let n={...overrides,[viewKey]:x};setOverrides(n);localStorage.setItem('rm-v10-views',JSON.stringify(n));await setDoc(doc(db,'roadmapStudio','viewOverrides'),{overrides:n,updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.email||'admin'},{merge:true})}else{setCfg(x);localStorage.setItem('rm-v10',JSON.stringify(x));await setDoc(doc(db,'roadmapStudio','globalSettings'),{config:x,updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.email||'admin'},{merge:true})}setConfigSync('Shared · Saved');setSettings(false)}catch(err){console.error('Shared settings save failed',err);setConfigSync('Save failed')}};const publishedURL=(display='timeline',mode='FY')=>{let u=new URL(location.href);u.search='';u.searchParams.set('view',space);u.searchParams.set('name',view);u.searchParams.set('display',display);if(display==='swimlane')u.searchParams.set('mode',mode);u.searchParams.set('published','1');return u.toString()},copyPublished=async(display='timeline',mode='FY')=>{let url=publishedURL(display,mode);try{await navigator.clipboard.writeText(url);alert('Published view link copied.')}catch{prompt('Copy published view link',url)}},copyNNLLink=async(p,editable=false)=>{let u=new URL(location.href);u.search='';u.searchParams.set('view','pillar');u.searchParams.set('name',p);u.searchParams.set('display','nnl');u.searchParams.set('published','1');if(editable)u.searchParams.set('edit','1');let url=u.toString(),label=editable?'Director edit link':'Published view link';try{await navigator.clipboard.writeText(url);alert(label+' copied.')}catch{prompt('Copy '+label.toLowerCase(),url)}},printPDF=()=>window.print();
const swim=(st,rows)=><div className="swim" style={{gridTemplateColumns:`${stateWidth}px 1fr`}} key={st}><div className="state" style={{background:eff.colors[st]||'#aab5bd',left:(space==='pillar'&&!dashboardFilter&&view!=='OTIS'&&view!=='IAS & SI'&&view!=='SWIS')?0:categoryWidth}}><b>{st}</b><small>{rows.length} lines</small></div><div>{rows.map(r=>{let p=pos(r),c=dashboardFilter==='Work in Progress'?eff.colors['Work in Progress']:(eff.colors[st]||'#7895a6');return <div className="row" key={r.id} onClick={()=>setSelected(r)}><div className="grid">{months.map((_,i)=><i key={i} style={{left:`${i/months.length*100}%`}}/>)}{today>=0&&today<=100&&<i className="today" style={{left:`${today}%`}}/>}</div><div className="base"></div>{p?<><div className="rowlabel" style={{left:p.left}}><strong style={{fontWeight:nativeToPillar(r)?700:400,color:nativeToPillar(r)?undefined:'#5f707b'}}>{r.title}{r.originSuffix&&<em> {r.originSuffix}</em>}</strong><span>{r.number}{r.type==='Project'&&` (${r.progress}%)`}{space==='pillar'&&riskInfo(r)&&<em style={{marginLeft:7,padding:'2px 6px',border:riskInfo(r).kind==='overdue'?'1px solid #d59a65':'1px solid #cbd5dc',borderRadius:999,color:riskInfo(r).kind==='overdue'?'#9b5427':'#667784',background:riskInfo(r).kind==='overdue'?'#fff7ed':'#f3f5f6',fontStyle:'normal',fontSize:9}}>{riskInfo(r).label}</em>}</span></div><div className={`bar ${dt(r.start)<start?'clipped-left':''}`} style={{...p,background:c}}><i style={{width:`${Math.min(100,r.progress)}%`,background:dark(c)}}/>{dt(r.start)<start&&<span aria-hidden="true" style={{position:'absolute',zIndex:7,left:0,top:0,bottom:0,width:20,pointerEvents:'none',background:'linear-gradient(90deg, rgba(20,24,28,.64) 0%, rgba(20,24,28,.30) 45%, rgba(20,24,28,0) 100%)'}}/>}</div></>:<span className="unscheduled">{r.title} • {r.number} • Unscheduled</span>}</div>})}</div></div>;const statusTime=roadmapStatus?.lastSuccessfulRefresh?new Date(roadmapStatus.lastSuccessfulRefresh):null,statusLabel=statusTime&&!Number.isNaN(statusTime.getTime())?statusTime.toLocaleString('en-US',{month:'2-digit',day:'2-digit',hour:'numeric',minute:'2-digit'}).replace(',',''):'Waiting for status';if(!published&&!authReady)return <AuthLoading/>;if(!published&&!user)return <LoginScreen/>;return <><header style={{position:'relative',height:96,minHeight:96}}><div style={{display:'flex',alignItems:'center',gap:10}}><button className="brand" onClick={()=>{if(!published)setHome(true)}} aria-label="Roadmap Studio home" style={{padding:0,overflow:'hidden',background:'transparent',width:76,height:76,border:0,borderRadius:14,flex:'0 0 76px'}}><img src={`${import.meta.env.BASE_URL}Roadmap%20Icon.png`} alt="Roadmap Studio" style={{width:'76px',height:'76px',objectFit:'cover',display:'block',borderRadius:14}}/></button><div><b style={{display:'block',fontSize:28,lineHeight:1.05}}>Roadmap Studio</b><small style={{display:'block',fontSize:13,marginTop:4}}>Privacy-safe ServiceNow portfolio</small></div></div><div aria-label="The University of Texas System" style={{position:'absolute',left:'50%',top:'50%',transform:'translate(-50%,-50%)',display:'flex',alignItems:'center',justifyContent:'center',pointerEvents:'none'}}><img src={`${import.meta.env.BASE_URL}uts-seal-only.png`} alt="The University of Texas System seal" style={{width:'76px',height:'76px',objectFit:'contain',display:'block'}}/></div>{!published&&<><span className={`config-sync ${configSync==='Save failed'||configSync==='Shared settings failed'?'is-error':''}`}>{configSync}</span><div className="auth-user"><span>{user?.email}</span><button onClick={()=>logout()}>Sign out</button></div><button className="settings" onClick={()=>setSettings(true)}><Settings2 size={16}/>Options/Settings</button></>}</header>{home?<main>{loadError&&<div className="fatal"><b>Roadmap data could not load.</b><span>{loadError}</span></div>}<div className="hero"><div><h1>SIS Portfolio Overview</h1><p>{data.sourceCount} source records expanded to {data.expandedCount} roadmap lines.</p></div><div style={{display:'flex',gap:4,alignItems:'center',flexWrap:'wrap'}}><button type="button" onClick={()=>setStatusOpen(true)} title="Open data refresh details" style={{border:'1px solid #dce9df',borderRadius:999,padding:'3px 7px',background:'#f7fbf8',color:'#61806a',fontSize:9,fontWeight:400,lineHeight:1.1,opacity:.82,cursor:'pointer'}}>● {roadmapStatus?`Refresh ${statusTime.toLocaleDateString('en-US',{month:'2-digit',day:'2-digit'})} ${statusTime.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}`:'Refresh'}</button><button type="button" onClick={()=>setStatusOpen(true)} title="New ServiceNow records in the latest successful refresh" style={{border:'1px solid #dce9df',borderRadius:999,padding:'3px 7px',background:'#f2faf4',color:'#4f7b5b',fontSize:9,fontWeight:400,lineHeight:1.1,cursor:'pointer'}}>New: {roadmapStatus?.changes?.new??0}</button><button type="button" onClick={()=>setStatusOpen(true)} title="Updated ServiceNow records in the latest successful refresh" style={{border:'1px solid #eadfae',borderRadius:999,padding:'3px 7px',background:'#fff9df',color:'#8a7428',fontSize:9,fontWeight:400,lineHeight:1.1,cursor:'pointer'}}>Updated: {roadmapStatus?.changes?.updated??0}</button><button type="button" onClick={()=>setStatusOpen(true)} title="Deleted ServiceNow records in the latest successful refresh" style={{border:'1px solid #efd0d0',borderRadius:999,padding:'3px 7px',background:'#fff3f3',color:'#a55b5b',fontSize:9,fontWeight:400,lineHeight:1.1,cursor:'pointer'}}>Deleted: {roadmapStatus?.changes?.deleted??0}</button></div></div><nav><button onClick={()=>go('pillar')}><Map size={16}/>Roadmaps</button><button onClick={()=>go('fc')}><Users size={16}/>FC Portfolios</button><button onClick={()=>go('campus')}><Landmark size={16}/>Campus Portfolios</button></nav><div className="cards">{[['Roadmap Projects',stats.rows],['Work in Progress',stats.wip],['At Risk',stats.risk],['Demands',stats.d],['Enhancements',stats.e],['Ideas',stats.i],['Closed',stats.closed]].map(([a,b])=><button className="metric" key={a} onClick={()=>openMetric(a)}><small>{a}</small><strong>{b}</strong></button>)}</div><section className="panel"><h2>Published Pillar Roadmaps</h2><div className="views">{Object.entries(counts).sort().map(([p,n])=><button key={p} onClick={()=>{setSwimlane(null);setDashboardFilter(null);setSpace('pillar');setView(p);setHome(false)}}><span>{p} <small>({n})</small></span><ChevronRight size={15}/></button>)}</div></section><section className="panel"><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:12,marginBottom:10}}><h2 style={{margin:0}}>Published Pillar Swimlanes</h2><button onClick={()=>{setSwimlane({type:'pm'});setHome(false)}} style={{border:'1px solid #c7d3dc',background:'#f7f9fb',borderRadius:7,padding:'8px 12px',cursor:'pointer',fontWeight:600}}>By Project Manager</button></div><div className="views">{Object.entries(counts).sort().map(([p,n])=><button key={`swim-${p}`} onClick={()=>{setSwimMode('FY');setSwimlane({type:'pillar',pillar:p});setHome(false)}}><span>{p}</span><ChevronRight size={15}/></button>)}</div></section><section className="panel"><h2>Now / Next / Later</h2><p style={{margin:'0 0 12px',color:'#657887',fontSize:12}}>A confidence-horizon view (Now / Next / Later) built from status, grouped by pillar.</p><button onClick={()=>{setNnl(true);setHome(false)}} style={{border:'1px solid #c7d3dc',background:'#f7f9fb',borderRadius:7,padding:'10px 16px',cursor:'pointer',fontWeight:600,color:'#294f68'}}>Open Now / Next / Later</button></section></main>:nnl?<NowNextLaterBoard data={data.items} cfg={cfg} pillars={Object.keys(counts).sort()} initialPillar={nnlPillar} back={()=>{setNnl(false);setHome(true)}} open={setSelected} published={published} directorEdit={directorEdit} copyLink={copyNNLLink}/>:swimlane?<SwimlaneBoard data={data.items} cfg={cfg} board={swimlane} mode={swimMode} setMode={setSwimMode} back={()=>{setSwimlane(null);setHome(true)}} open={setSelected} published={published} copyLink={()=>{let u=new URL(location.href);u.search='';u.searchParams.set('view','pillar');u.searchParams.set('name',swimlane?.type==='pillar'?swimlane.pillar:'All');u.searchParams.set('display','swimlane');u.searchParams.set('mode',swimMode);if(swimlane?.type==='pm')u.searchParams.set('board','pm');u.searchParams.set('published','1');navigator.clipboard.writeText(u.toString()).then(()=>alert('Published view link copied.')).catch(()=>prompt('Copy published view link',u.toString()))}} printPDF={printPDF}/>:<div className={`app ${sideCollapsed?'side-collapsed':''}`} style={published?{display:'block',width:'100%',minWidth:0}:undefined}>{!published&&<aside className="roadmap-side"><button onClick={()=>setHome(true)}>{sideCollapsed&&<ArrowLeft size={15}/>}Dashboard</button><h4>{dashboardFilter?'All-pillar roadmap':space==='pillar'?'Pillar roadmaps':space==='fc'?'FC portfolios':'Campus portfolios'}</h4><button className="side-toggle" aria-label={sideCollapsed?'Open navigation':'Close navigation'} onClick={()=>setSideCollapsed(!sideCollapsed)}>{sideCollapsed?<ChevronRight size={15}/>:<ChevronLeft size={15}/>}</button>{views.map(v=><button className={v===view&&!dashboardFilter?'active':''} onClick={()=>{setDashboardFilter(null);setView(v)}} key={v}>{v}</button>)}</aside>}<section className="content" style={published?{display:'block',width:'100%',maxWidth:'none',gridColumn:'1 / -1'}:undefined}><div className="toolbar"><div><b>{dashboardFilter||view}</b><small>{display.length} lines • {rangeStart} → {rangeEnd} • Category → State → start date • Cascade{space==='campus'?' • SWIS excluded':''}</small></div><div className="print-actions" style={{display:'flex',gap:7,alignItems:'center'}}>{space==='pillar'&&!dashboardFilter&&<div style={{display:'flex',alignItems:'center',gap:8,fontSize:11,color:'#526b7a',fontWeight:600,whiteSpace:'nowrap'}}><span>Other-pillar projects</span><button type="button" className={`toggle ${showOtherTL?'on':''}`} onClick={()=>setShowOtherTL(v=>!v)} aria-pressed={showOtherTL} title="Show or hide projects owned by other pillars"><i/></button></div>}<label><Search size={15}/><input value={q} onChange={e=>setQ(e.target.value)} placeholder="Search title or number"/></label>{view!=='All'&&<button onClick={()=>copyPublished('timeline')} style={{border:'1px solid #cbd5dc',background:'#fff',borderRadius:7,padding:'7px 10px',cursor:'pointer',fontSize:11}}>{published?'Copy Link':'Copy Published Link'}</button>}{view!=='All'&&<button onClick={printPDF} style={{border:'1px solid #cbd5dc',background:'#fff',borderRadius:7,padding:'7px 10px',cursor:'pointer',fontSize:11}}>PDF</button>}</div></div>{future.length>0&&<div className="future"><button onClick={()=>setFutureOpen(!futureOpen)}>{futureOpen?<ChevronDown size={15}/>:<ChevronRight size={15}/>} {future.length} projects fall outside this view in future FYs <strong>{Object.entries(futureFYs).map(([k,n])=>`${k} (${n})`).join(', ')}</strong></button>{futureOpen&&<div>{future.map(r=><span key={r.id}>{r.title} • {r.number} • {fy(dt(r.start))}</span>)}</div>}</div>}<div className="scroll"><div className="timeline fit-timeline" style={{'--month-count':months.length}}><div className="months-head" style={{gridTemplateColumns:(space==='pillar'&&!dashboardFilter&&view!=='OTIS'&&view!=='IAS & SI'&&view!=='SWIS')?`${stateWidth}px 1fr`:`${categoryWidth+stateWidth}px 1fr`}}><div></div><section>{months.map((m,i)=><span key={i}>{m.toLocaleDateString('en-US',{month:'short',year:m.getMonth()===0?'numeric':undefined})}</span>)}</section></div>{Object.entries(categories).sort().map(([cat,sts])=><div className={`category ${space==='pillar'&&!dashboardFilter&&view!=='OTIS'&&view!=='IAS & SI'&&view!=='SWIS'?'single-category':''}`} style={(space==='pillar'&&!dashboardFilter&&view!=='OTIS'&&view!=='IAS & SI'&&view!=='SWIS')?undefined:{gridTemplateColumns:`${categoryWidth}px 1fr`}} key={cat}><h3><span>{cat}</span></h3>{order(sts).map(st=>swim(st,sts[st]))}{DONE.some(st=>sts[st]?.length)&&<><button className="donehead" onClick={()=>setDoneOpen({...doneOpen,[cat]:!(doneOpen[cat]??eff.doneDefaultOpen)})}>{(doneOpen[cat]??eff.doneDefaultOpen)?<ChevronDown size={15}/>:<ChevronRight size={15}/>} DONE <small>({DONE.reduce((n,st)=>n+(sts[st]?.length||0),0)})</small></button>{(doneOpen[cat]??eff.doneDefaultOpen)&&DONE.filter(st=>sts[st]?.length).map(st=>swim(st,sts[st]))}</>}</div>)}</div></div></section></div>}{statusOpen&&<div className="shade" onMouseDown={()=>setStatusOpen(false)}><aside className="drawer" onMouseDown={e=>e.stopPropagation()}><button className="close" onClick={()=>setStatusOpen(false)}><X/></button><small>ROADMAP DATA STATUS</small><h2>{roadmapStatus?'Data Success':'Status unavailable'}</h2><p>{roadmapStatus?`Last successful refresh: ${statusLabel}`:'roadmap_status.json has not been published yet.'}</p>{roadmapStatus&&<div style={{display:'flex',gap:6,margin:'10px 0 2px',fontSize:12}}><span style={{padding:'5px 8px',borderRadius:999,background:'#f2faf4',color:'#4f7b5b'}}>New: {roadmapStatus?.changes?.new??0}</span><span style={{padding:'5px 8px',borderRadius:999,background:'#fff9df',color:'#8a7428'}}>Updated: {roadmapStatus?.changes?.updated??0}</span><span style={{padding:'5px 8px',borderRadius:999,background:'#fff3f3',color:'#a55b5b'}}>Deleted: {roadmapStatus?.changes?.deleted??0}</span></div>}{roadmapStatus&&<><div className="status-summary" style={{display:'grid',gridTemplateColumns:'1fr 1fr',gap:10,margin:'18px 0'}}><div style={{padding:12,background:'#f5f7f8',borderRadius:8}}><small>Source records</small><strong style={{display:'block',fontSize:24}}>{roadmapStatus.sourceRecords??'—'}</strong></div><div style={{padding:12,background:'#f5f7f8',borderRadius:8}}><small>Roadmap lines</small><strong style={{display:'block',fontSize:24}}>{roadmapStatus.roadmapLines??'—'}</strong></div></div><h3>ServiceNow sources</h3><div style={{display:'grid',gap:7}}>{Object.entries(roadmapStatus.sources||{}).map(([name,src])=><div key={name} style={{display:'grid',gridTemplateColumns:'1fr auto',gap:12,padding:'9px 10px',background:'#f8faf9',borderRadius:7}}><span>✓ {name}</span><b>{src?.rows??'—'} rows</b></div>)}</div></>}</aside></div>}{!published&&settings&&<Settings cfg={eff} view={view} isDashboard={home} close={()=>setSettings(false)} save={save}/>} {selected&&<Details x={selected} close={()=>setSelected(null)}/>}</>}

function AuthLoading(){return <div className="auth-page"><div className="auth-card"><img src={`${import.meta.env.BASE_URL}Roadmap%20Icon.png`} alt="Roadmap Studio"/><h1>Roadmap Studio</h1><p>Checking your sign-in…</p></div></div>}
function LoginScreen(){const[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');const submit=async e=>{e.preventDefault();setBusy(true);setError('');try{await enableLocalAuth();await loginWithEmail(email.trim(),password)}catch(err){console.error(err);setError(err?.code==='auth/invalid-credential'?'Email or password was not recognized.':'Sign-in failed. Please try again or contact the Roadmap Studio administrator.')}finally{setBusy(false)}};return <div className="auth-page"><form className="auth-card" onSubmit={submit}><img src={`${import.meta.env.BASE_URL}Roadmap%20Icon.png`} alt="Roadmap Studio"/><h1>Roadmap Studio</h1><p>Sign in to open the administrative dashboard.</p><label>Email<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} required/></label><label>Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} required/></label>{error&&<div className="auth-error">{error}</div>}<button className="auth-submit" type="submit" disabled={busy}>{busy?'Signing in…':'Sign in'}</button><small>Published roadmap links remain view-only and do not require sign-in.</small></form></div>}
function SwimlaneBoard({data,cfg,board,mode,setMode,back,open,published=false,copyLink,printPDF}){
 const statusOrder=cfg.statusOrder||DEF.statusOrder,currentFY=(()=>{let d=new Date(),y=d.getMonth()>=8?d.getFullYear()+1:d.getFullYear();return y%100})(),[fyStart,setFyStart]=useState(()=>{let saved=sessionStorage.getItem(`swim-fy-start:${board.type==='pillar'?board.pillar:'pm'}`);return saved!==null?Number(saved):currentFY-1}),fys=[`FY${fyStart}`,`FY${fyStart+1}`,`FY${fyStart+2}`],scrollRef=useRef(null);
 useEffect(()=>{sessionStorage.setItem(`swim-fy-start:${board.type==='pillar'?board.pillar:'pm'}`,String(fyStart))},[fyStart,board.type,board.pillar]);
 const fmt=d=>{if(!d)return 'No date';let x=new Date(`${String(d).slice(0,10)}T00:00:00`);return x.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})};
 const unique=a=>[...new Set(a.filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b)));
 const[showOther,setShowOther]=useState(false);
 const rowsForPillar=board.type==='pillar'?data.filter(x=>x.pillar===board.pillar&&(showOther||nativeToPillar(x))):data;
 let columns=[],rows=[],inCell;
 if(board.type==='pm'){
     columns=unique(data.map(x=>x.pillar));
     const managers=unique(data.map(x=>x.manager||'Unassigned'));
     rows=managers.flatMap(manager=>statusOrder.filter(status=>data.some(x=>(x.manager||'Unassigned')===manager&&x.status===status)).map(status=>`${manager}|||${status}`));
     inCell=(r,c)=>{const [manager,status]=r.split('|||');return data.filter(x=>(x.manager||'Unassigned')===manager&&x.status===status&&x.pillar===c)};
   }else if(mode==='PM'){
     columns=unique(rowsForPillar.map(x=>x.origin||'Unassigned'));
     const managers=unique(rowsForPillar.map(x=>x.manager||'Unassigned'));
     rows=managers.flatMap(manager=>statusOrder.filter(status=>rowsForPillar.some(x=>(x.manager||'Unassigned')===manager&&x.status===status)).map(status=>`${manager}|||${status}`));
     inCell=(r,c)=>{const [manager,status]=r.split('|||');return rowsForPillar.filter(x=>(x.manager||'Unassigned')===manager&&x.status===status&&(x.origin||'Unassigned')===c)};
   }else if(mode==='FY'){
   columns=fys;rows=statusOrder.filter(st=>rowsForPillar.some(x=>x.status===st));
   inCell=(r,c)=>rowsForPillar.filter(x=>x.status===r&&x.fiscalYear===c);
 }else{
   columns=statusOrder.filter(st=>rowsForPillar.some(x=>x.status===st));rows=unique(rowsForPillar.flatMap(x=>parts(x.fc)).map(x=>x||'Unassigned'));
   if(rowsForPillar.some(x=>!parts(x.fc).length))rows=[...rows,'Unassigned'];
   inCell=(r,c)=>rowsForPillar.filter(x=>x.status===c&&((parts(x.fc).includes(r))||(!parts(x.fc).length&&r==='Unassigned')));
 }
 const color=st=>cfg.colors?.[st]||'#7895a6';
 const card=x=><button key={x.id} onClick={()=>open(x)} style={{display:'block',width:'100%',textAlign:'left',background:'#fff',border:`1px solid ${color(x.status)}`,borderLeft:`4px solid ${color(x.status)}`,borderRadius:7,padding:'10px 11px',marginBottom:8,cursor:'pointer',boxShadow:'0 1px 2px rgba(20,35,50,.06)'}}><strong style={{display:'block',fontSize:12,lineHeight:1.3,color:nativeToPillar(x)?'#223746':'#5f707b',fontWeight:nativeToPillar(x)?700:400}}>{x.title}</strong><span style={{display:'block',fontSize:10,color:'#657887',marginTop:3}}>{x.number} · {fmt(x.start)} → {fmt(x.end)}</span><div style={{display:'flex',gap:6,alignItems:'center',marginTop:8,flexWrap:'wrap'}}><span style={{fontSize:9,padding:'3px 6px',borderRadius:999,background:`${color(x.status)}22`,color:dark(color(x.status),.28)}}>{x.type==='Idea'?(x.state||'Idea'):x.status}</span><span style={{fontSize:9,color:'#748590'}}>{x.fiscalYear||'No FY'}</span>{x.type==='Project'&&<span style={{fontSize:9,color:'#748590'}}>{x.progress??0}%</span>}{board.type==='pillar'&&riskInfo(x)&&<span style={{fontSize:9,padding:'3px 6px',borderRadius:999,border:riskInfo(x).kind==='overdue'?'1px solid #d59a65':'1px solid #cbd5dc',background:riskInfo(x).kind==='overdue'?'#fff7ed':'#f3f5f6',color:riskInfo(x).kind==='overdue'?'#9b5427':'#667784'}}>{riskInfo(x).label}</span>}</div></button>;
 const gridCols=`${board.type==='pm'||mode==='PM'?210:190}px repeat(${Math.max(columns.length,1)}, minmax(240px,1fr))`;
 return <main style={{height:'calc(100vh - 96px)',width:'100%',background:'#f7f9fb',padding:'18px 22px 24px',display:'flex',flexDirection:'column',overflow:'hidden'}}><div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:16,marginBottom:16}}><div>{!published&&<button onClick={back} style={{border:0,background:'transparent',color:'#536b7a',cursor:'pointer',padding:'4px 0'}}>← Dashboard</button>}<h1 style={{fontSize:22,margin:'5px 0 2px'}}>{board.type==='pm'?'By Project Manager':`${board.pillar} Swimlane`}</h1><small style={{color:'#72828d'}}>{board.type==='pm'?'Pillar by Project Manager':mode==='FY'?'FY by Status':mode==='PM'?'Originating Pillar by Project Manager / Status':'Status by FC'}</small></div><div style={{display:'flex',gap:7,alignItems:'center'}}><span className="print-actions" style={{display:'flex',gap:7,alignItems:'center'}}>{board.type==='pillar'&&<div style={{display:'flex',alignItems:'center',gap:8,fontSize:11,color:'#526b7a',fontWeight:600,whiteSpace:'nowrap'}}><span>Other-pillar projects</span><button type="button" className={`toggle ${showOther?'on':''}`} onClick={()=>setShowOther(v=>!v)} aria-pressed={showOther} title="Show or hide projects owned by other pillars"><i/></button></div>}<button onClick={copyLink} style={{border:'1px solid #cbd5dc',background:'#fff',borderRadius:7,padding:'7px 10px',cursor:'pointer',fontSize:11}}>{published?'Copy Link':'Copy Published Link'}</button><button onClick={printPDF} style={{border:'1px solid #cbd5dc',background:'#fff',borderRadius:7,padding:'7px 10px',cursor:'pointer',fontSize:11}}>PDF</button></span>{board.type==='pillar'&&<div style={{display:'flex',border:'1px solid #cbd5dc',borderRadius:999,padding:2,background:'#fff'}}><button onClick={()=>setMode('FY')} style={{border:0,borderRadius:999,padding:'7px 16px',cursor:'pointer',background:mode==='FY'?'#294f68':'transparent',color:mode==='FY'?'#fff':'#526b7a',fontWeight:600}}>FY</button><button onClick={()=>setMode('Status')} style={{border:0,borderRadius:999,padding:'7px 16px',cursor:'pointer',background:mode==='Status'?'#294f68':'transparent',color:mode==='Status'?'#fff':'#526b7a',fontWeight:600}}>Status</button><button onClick={()=>setMode('PM')} style={{border:0,borderRadius:999,padding:'7px 16px',cursor:'pointer',background:mode==='PM'?'#294f68':'transparent',color:mode==='PM'?'#fff':'#526b7a',fontWeight:600}}>PM</button></div>}</div></div><div ref={scrollRef} style={{overflow:'auto',flex:'1 1 auto',minHeight:0}}><div style={{minWidth:Math.max(950,190+columns.length*240)}}><div style={{display:'grid',gridTemplateColumns:gridCols,gap:8,position:'sticky',top:0,zIndex:3,background:'#f7f9fb',paddingBottom:8}}><div></div>{columns.map((c,i)=><div key={c} style={{display:'flex',alignItems:'center',gap:6}}>{board.type==='pillar'&&mode==='FY'&&i===0&&<button onClick={()=>setFyStart(v=>v-1)} title="Previous fiscal year" aria-label="Previous fiscal year" style={{width:28,height:28,flex:'0 0 28px',border:'1px solid #c8d2d9',borderRadius:999,background:'#fff',color:'#536b7a',cursor:'pointer',fontSize:16,lineHeight:1}}>‹</button>}<div style={{flex:1,background:mode==='Status'?color(c):'#769dbd',color:'#163042',borderRadius:6,padding:'9px 8px',fontSize:11,textAlign:'center',fontWeight:700}}>{c}</div>{board.type==='pillar'&&mode==='FY'&&i===columns.length-1&&<button onClick={()=>setFyStart(v=>v+1)} title="Next fiscal year" aria-label="Next fiscal year" style={{width:28,height:28,flex:'0 0 28px',border:'1px solid #c8d2d9',borderRadius:999,background:'#fff',color:'#536b7a',cursor:'pointer',fontSize:16,lineHeight:1}}>›</button>}</div>)}</div>{rows.map(r=><div key={r} style={{display:'grid',gridTemplateColumns:gridCols,gap:8,alignItems:'stretch',borderTop:'1px solid #dce3e8'}}><div style={{background:board.type==='pillar'&&mode==='FY'?color(r):'#7898b4',color:'#173142',padding:0,fontSize:11,fontWeight:700,minHeight:110,display:'flex',alignItems:'stretch',textAlign:'left'}}>{(board.type==='pm'||mode==='PM')?(()=>{const [manager,status]=r.split('|||');const firstForManager=rows.findIndex(v=>v.startsWith(`${manager}|||`))===rows.indexOf(r);return <div style={{width:'100%',position:'relative',paddingTop:firstForManager?34:0,background:'#fff'}}>{firstForManager&&<div title={manager} style={{position:'absolute',left:0,top:0,right:0,height:34,display:'flex',alignItems:'center',padding:'0 10px',background:'#7898b4',whiteSpace:'nowrap',overflow:'hidden',textOverflow:'ellipsis',borderBottom:'1px solid #d7e0e6'}}>{manager}</div>}<div style={{height:'100%',minHeight:firstForManager?76:110,display:'grid',gridTemplateColumns:'33% 67%',background:'#fff'}}><div></div><div style={{height:'100%',padding:'12px 10px',background:color(status),lineHeight:1.2}}>{status}</div></div></div>})():<div style={{padding:'14px 12px',width:'100%',textAlign:'center'}}>{r}</div>}</div>{columns.map(c=>{let items=inCell(r,c);return <div key={`${r}-${c}`} style={{padding:'9px 7px',minHeight:110,borderLeft:'1px solid #e3e8ec',background:'#fff'}}>{items.map(card)}</div>})}</div>)}</div></div></main>
}

function NowNextLaterBoard({data,cfg,pillars,initialPillar,back,open,published=false,directorEdit=false,copyLink}){
 const canEdit=!published||directorEdit;
 const[pillar,setPillar]=useState(initialPillar||pillars[0]||'');
 const[topMode,setTopMode]=useState('All');
 const[store,setStore]=useState({order:{},bucket:{},promoted:{}});
 const[showSupport,setShowSupport]=useState(true);
 const[saveState,setSaveState]=useState('Loading shared board…');
 const[remoteReady,setRemoteReady]=useState(false);
 const[drag,setDrag]=useState(null);
 const[over,setOver]=useState(null);
 const[landed,setLanded]=useState(null);
 const cardRefs=useRef({});
 const flipRects=useRef({});
 const pendingFlip=useRef(false);
 useEffect(()=>{
  if(!pillar)return;
  setRemoteReady(false);setSaveState('Loading shared board…');
  const ref=doc(db,'nnlBoards',encodeURIComponent(pillar));
  return onSnapshot(ref,snap=>{
const v=snap.exists()?(snap.data()||{}):null;
    if(v&&v.schema===NNL_SCHEMA){
     setStore({order:{[pillar]:v.order||{}},bucket:v.bucket||{},promoted:v.promoted||{}});
     setSaveState('Shared · Saved');
    }else{
     // Missing or pre-supporting-section board: start clean so every other-pillar
     // project begins in the Supporting section and only owned projects are ranked.
     setStore({order:{[pillar]:{}},bucket:{},promoted:{}});
     if(canEdit){
      setSaveState('Resetting board…');
      setDoc(ref,{pillar,schema:NNL_SCHEMA,order:{},bucket:{},promoted:{},updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.email||(directorEdit?'director-link':'admin')})
       .then(()=>setSaveState('Shared · Saved'))
       .catch(err=>{console.error('NNL reset failed',err);setSaveState('Save failed')});
     }else setSaveState('Shared · Saved');
    }
   setRemoteReady(true);
  },err=>{console.error('NNL Firestore listener failed',err);setSaveState('Shared sync failed');setRemoteReady(true)});
 },[pillar,published]);
 useEffect(()=>{
  if(!remoteReady||!canEdit)return;
  let liveIds=new Set(data.filter(x=>!DONE.includes(x.status)).map(x=>x.id));
  let nb={...store.bucket},changed=false;
  Object.keys(nb).forEach(id=>{if(!liveIds.has(id)){delete nb[id];changed=true}});
  let current=store.order[pillar]||{},clean={};
  Object.entries(current).forEach(([bk,ids])=>{let filtered=(ids||[]).filter(id=>liveIds.has(id));if(filtered.length!==(ids||[]).length)changed=true;clean[bk]=filtered});
    let np={...(store.promoted||{})};Object.keys(np).forEach(id=>{if(!liveIds.has(id)){delete np[id];changed=true}});
    if(changed)persist({order:{...store.order,[pillar]:clean},bucket:nb,promoted:np});
 },[data,remoteReady]);
 const persist=async next=>{
  setStore(next);setSaveState('Saving…');
  try{
   await setDoc(doc(db,'nnlBoards',encodeURIComponent(pillar)),{
pillar,schema:NNL_SCHEMA,order:next.order[pillar]||{},bucket:next.bucket||{},promoted:next.promoted||{},updatedAt:serverTimestamp(),updatedBy:auth.currentUser?.email||(directorEdit?'director-link':'admin')
   },{merge:true});
   localStorage.setItem(NNL_KEY,JSON.stringify(next));
   setSaveState('Shared · Saved');
  }catch(err){console.error('NNL save failed',err);setSaveState('Save failed');}
 };
 const rows=useMemo(()=>data.filter(x=>x.pillar===pillar&&!DONE.includes(x.status)),[data,pillar]);
 const byId=useMemo(()=>{let m={};rows.forEach(x=>m[x.id]=x);return m},[rows]);
   const effBucket=x=>store.bucket[x.id]||defaultBucket(x.status);
   const isRanked=x=>nativeToPillar(x)||!!store.promoted?.[x.id];
   const supportFor=bk=>rows.filter(x=>effBucket(x)===bk&&!isRanked(x)).sort((a,b)=>(a.end||'9999').localeCompare(b.end||'9999')||a.title.localeCompare(b.title));
 const fallbackSort=(a,b)=>(a.end||'9999').localeCompare(b.end||'9999')||a.title.localeCompare(b.title);
 const listFor=bk=>{
   let have=rows.filter(x=>effBucket(x)===bk&&isRanked(x));
  let savedIds=(store.order[pillar]?.[bk])||[];
let present=savedIds.map(id=>byId[id]).filter(x=>x&&effBucket(x)===bk&&isRanked(x));
  let presentSet=new Set(present.map(x=>x.id));
  let extra=have.filter(x=>!presentSet.has(x.id)).sort(fallbackSort);
  return[...present,...extra];
 };
 const buckets=[
  {key:'Now',label:'Now',sub:'Actively in progress, high confidence',items:listFor('Now')},
  {key:'Next',label:'Next',sub:'Committed direction, not yet started',items:listFor('Next')},
  {key:'Later',label:'Later',sub:'Ideas & enhancements under consideration',items:listFor('Later')},
 ];
 const renderBuckets=buckets.map(b=>({...b,items:topMode==='Top 10'?b.items.slice(0,10):b.items}));
 const visibleFor=bk=>renderBuckets.find(b=>b.key===bk).items.filter(x=>!(drag&&x.id===drag.id));
 const moveCard=(id,toBucket,toIndex)=>{
  let fromBucket=effBucket(byId[id]);
  if(!fromBucket)return;
  let fromList=buckets.find(b=>b.key===fromBucket).items.map(x=>x.id).filter(x=>x!==id);
  let toList=fromBucket===toBucket?fromList:(buckets.find(b=>b.key===toBucket).items.map(x=>x.id).filter(x=>x!==id));
  let idx=Math.max(0,Math.min(toIndex,toList.length));
  toList=[...toList.slice(0,idx),id,...toList.slice(idx)];
  let nextOrder={...store.order,[pillar]:{...(store.order[pillar]||{}),[toBucket]:toList}};
  if(fromBucket!==toBucket)nextOrder[pillar]={...nextOrder[pillar],[fromBucket]:fromList};
  let nextBucket={...store.bucket};
  if(fromBucket!==toBucket)nextBucket[id]=toBucket;
    let nextPromoted={...(store.promoted||{})};
    if(!nativeToPillar(byId[id]))nextPromoted[id]=true;
    persist({order:nextOrder,bucket:nextBucket,promoted:nextPromoted});
    setLanded({id});
  setTimeout(()=>setLanded(cur=>cur&&cur.id===id?null:cur),420);
 };
 const color=st=>cfg.colors?.[st]||'#7895a6';
 const fmt=d=>{if(!d)return'No date';let x=new Date(`${String(d).slice(0,10)}T00:00:00`);return x.toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'})};
 const captureRects=()=>{let m={};Object.entries(cardRefs.current).forEach(([id,node])=>{if(node)m[id]=node.getBoundingClientRect().top});return m};
 const beginFlip=()=>{flipRects.current=captureRects();pendingFlip.current=true};
 useLayoutEffect(()=>{
  if(!pendingFlip.current)return;
  pendingFlip.current=false;
  let old=flipRects.current,now=captureRects();
  Object.keys(now).forEach(id=>{
   let prevTop=old[id];
   if(prevTop==null)return;
   let delta=prevTop-now[id];
   if(Math.abs(delta)<0.5)return;
   let node=cardRefs.current[id];
   if(!node)return;
   node.style.transition='none';
   node.style.transform=`translateY(${delta}px)`;
   node.getBoundingClientRect();
   requestAnimationFrame(()=>{node.style.transition='transform 200ms ease';node.style.transform=''});
  });
 });
 useEffect(()=>{
  if(typeof document==='undefined'||document.getElementById('nnl-anim-style'))return;
  let st=document.createElement('style');
  st.id='nnl-anim-style';
  st.textContent=`@keyframes nnlDrop{0%{transform:scale(1.05);box-shadow:0 8px 18px rgba(41,79,104,.3)}50%{transform:scale(.99)}100%{transform:scale(1);box-shadow:0 1px 2px rgba(20,35,50,.06)}}`;
  document.head.appendChild(st);
 },[]);
 useEffect(()=>{if(typeof document==='undefined'||document.getElementById('nnl-support-style'))return;let st=document.createElement('style');st.id='nnl-support-style';st.textContent='.nnl-support{margin-top:14px;padding:10px;border:1px dashed #cbd5dc;border-radius:8px;background:#f7f9fb}.nnl-support-head{font-size:10px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:#72828d;margin-bottom:8px;display:flex;justify-content:space-between}.nnl-support-head span{background:#fff;border:1px solid #dce3e8;border-radius:999px;padding:0 7px;font-weight:600}.nnl-support-card{display:block;background:#fff;border:1px solid #e3e8ec;border-left:3px solid #aab5bd;border-radius:6px;padding:7px 9px;margin-bottom:6px}.nnl-support-title{display:block;font-size:11px;color:#5f707b;line-height:1.3}.nnl-support-meta{display:block;font-size:9px;color:#8a98a2;margin-top:2px}.nnl-support-empty{font-size:11px;color:#9aa6ae;text-align:center;padding:8px}.nnl-rank-btn{border:1px solid #cbd5dc;background:#fff;color:#294f68;border-radius:999px;padding:2px 8px;font-size:9px;font-weight:600;cursor:pointer;margin-top:5px}.nnl-rank-btn:hover{background:#eaf1f5}.nnl-support-toggle{display:flex;align-items:center;gap:8px;font-size:12px;color:#526b7a;font-weight:600}';document.head.appendChild(st)},[]);
 const indexFromPointer=(container,clientY)=>{
  const cards=[...container.querySelectorAll('[data-nnl-card="1"]')].filter(n=>n.dataset.dragging!=='1');
  for(let i=0;i<cards.length;i++){let r=cards[i].getBoundingClientRect();if(clientY<r.top+r.height/2)return i}
  return cards.length;
 };
 const onColumnDragOver=(e,bk)=>{
  if(!canEdit||!drag)return;
  e.preventDefault();e.dataTransfer.dropEffect='move';
  let idx=indexFromPointer(e.currentTarget,e.clientY);
  if(over?.bucket===bk&&over?.index===idx)return;
  setOver({bucket:bk,index:idx});
 };
 const onColumnDrop=(e,bk)=>{
  if(!canEdit||!drag)return;
  e.preventDefault();e.stopPropagation();
  let idx=over?.bucket===bk?over.index:indexFromPointer(e.currentTarget,e.clientY);
  beginFlip();moveCard(drag.id,bk,idx);setDrag(null);setOver(null);
 };
   const demote=(id,toBucket)=>{
    let x=byId[id];if(!x||nativeToPillar(x))return;
    let ord={...(store.order[pillar]||{})};
    Object.keys(ord).forEach(k=>{ord[k]=(ord[k]||[]).filter(v=>v!==id)});
    let np={...(store.promoted||{})};delete np[id];
let nb={...store.bucket};if(toBucket&&effBucket(x)!==toBucket)nb[id]=toBucket;else if(!toBucket)delete nb[id];
    persist({order:{...store.order,[pillar]:ord},bucket:nb,promoted:np});
   };
   const onSupportDragOver=e=>{
    e.stopPropagation();
    if(!canEdit||!drag||nativeToPillar(byId[drag.id]||{}))return;
    e.preventDefault();e.dataTransfer.dropEffect='move';
    if(over)setOver(null);
   };
   const onSupportDrop=(e,bk)=>{
    e.stopPropagation();
    if(!canEdit||!drag)return;
    e.preventDefault();
    demote(drag.id,bk);setDrag(null);setOver(null);
   };
   const onDragStart=(e,id,bk,idx)=>{
  if(!canEdit){e.preventDefault();return}
  e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);
  setDrag({id});setOver({bucket:bk,index:idx});
 };
 const onDragEndCancel=()=>{if(drag){setDrag(null);setOver(null)}};
 const card=(x,bk,idx)=><div key={x.id}
   ref={node=>{if(node)cardRefs.current[x.id]=node;else delete cardRefs.current[x.id]}}
   data-nnl-card="1" data-dragging={drag?.id===x.id?'1':'0'}
   draggable={canEdit}
   onDragStart={e=>onDragStart(e,x.id,bk,idx)}
   onDragEnd={onDragEndCancel}
   onClick={()=>open(x)}
   style={{background:'#fff',border:`1px solid ${color(x.status)}`,borderLeft:`4px solid ${color(x.status)}`,borderRadius:7,padding:'10px 11px',marginBottom:8,cursor:canEdit?'grab':'pointer',boxShadow:'0 1px 2px rgba(20,35,50,.06)',animation:landed?.id===x.id?'nnlDrop .42s ease':'none'}}>
  <strong style={{display:'block',fontSize:12,lineHeight:1.3,color:nativeToPillar(x)?'#223746':'#5f707b',fontWeight:nativeToPillar(x)?700:400}}>{x.title}{x.originSuffix&&<em> {x.originSuffix}</em>}</strong>
  <span style={{display:'block',fontSize:10,color:'#657887',marginTop:3}}>{x.number} · {fmt(x.start)} → {fmt(x.end)}</span>
  <div style={{display:'flex',gap:6,alignItems:'center',marginTop:8,flexWrap:'wrap'}}>
   <span style={{fontSize:9,padding:'3px 6px',borderRadius:999,background:`${color(x.status)}22`,color:dark(color(x.status),.28)}}>{x.type==='Idea'?(x.state||'Idea'):x.status}</span>
   {x.type==='Project'&&<span style={{fontSize:9,color:'#748590'}}>{x.progress??0}%</span>}
   {x.fc&&<span style={{fontSize:9,color:'#748590'}}>{x.fc}</span>}
     {x.manager&&<span style={{fontSize:9,color:'#748590'}}>{x.manager}</span>}
     {unrankBtn(x)}
    </div>
 </div>;
   const supportCard=x=><div key={x.id} data-nnl-support="1" draggable={canEdit}
     onDragStart={e=>onDragStart(e,x.id,effBucket(x),0)} onDragEnd={onDragEndCancel} onClick={()=>open(x)}
     className="nnl-support-card" style={{borderLeftColor:color(x.status),cursor:canEdit?'grab':'pointer',opacity:drag?.id===x.id?.4:1}}>
    <span className="nnl-support-title">{x.title}</span>
    <span className="nnl-support-meta">{x.number} · Owned by {x.origin||'another pillar'}</span>
    {canEdit&&<button type="button" className="nnl-rank-btn" onClick={e=>{e.stopPropagation();moveCard(x.id,effBucket(x),listFor(effBucket(x)).length)}}>+ Add to rankings</button>}
   </div>;
   const unrankBtn=x=>canEdit&&!nativeToPillar(x)&&store.promoted?.[x.id]?<button type="button" className="nnl-rank-btn" onClick={e=>{e.stopPropagation();demote(x.id)}}>Move to supporting</button>:null;
   const supportSection=bk=>{
    let list=supportFor(bk);
    if(!showSupport||(!list.length&&!(canEdit&&drag&&!nativeToPillar(byId[drag.id]||{}))))return null;
    return <div className="nnl-support" onDragOver={onSupportDragOver} onDrop={e=>onSupportDrop(e,bk)}>
     <div className="nnl-support-head">Supporting other pillars <span>{list.length}</span></div>
     {list.length?list.map(supportCard):<div className="nnl-support-empty">Drop here to remove from rankings</div>}
    </div>;
   };
   const dropIndicator=(bk,idx)=>drag&&over?.bucket===bk&&over?.index===idx?<div key={`drop-${bk}-${idx}`} className="nnl-drop-indicator"><span>Drop at position {idx+1}</span></div>:null;
 const bucketNodes=b=>{
  let visible=visibleFor(b.key),nodes=[];
  visible.forEach((x,i)=>{nodes.push(dropIndicator(b.key,i));nodes.push(card(x,b.key,i))});
  nodes.push(dropIndicator(b.key,visible.length));
  return nodes;
 };
 const toggle=<div style={{display:'flex',gap:8,alignItems:'center',justifyContent:'space-between',flexWrap:'wrap',marginBottom:16}}>
   <div style={{display:'flex',border:'1px solid #cbd5dc',borderRadius:999,padding:2,background:'#fff'}}>
    <button onClick={()=>setTopMode('Top 10')} style={{border:0,borderRadius:999,padding:'7px 16px',cursor:'pointer',background:topMode==='Top 10'?'#294f68':'transparent',color:topMode==='Top 10'?'#fff':'#526b7a',fontWeight:600,fontSize:12}}>Top 10</button>
      <button onClick={()=>setTopMode('All')} style={{border:0,borderRadius:999,padding:'7px 16px',cursor:'pointer',background:topMode==='All'?'#294f68':'transparent',color:topMode==='All'?'#fff':'#526b7a',fontWeight:600,fontSize:12}}>All</button>
     </div>
     <label className="nnl-support-toggle"><span>Show supporting projects</span><button type="button" className={`toggle ${showSupport?'on':''}`} onClick={()=>setShowSupport(v=>!v)} aria-pressed={showSupport}><i/></button></label>
  </div>;
 return <main style={{height:'calc(100vh - 96px)',width:'100%',background:'#f7f9fb',padding:'18px 22px 24px',display:'flex',flexDirection:'column',overflow:'hidden'}}>
  {directorEdit&&<div className="nnl-editor-banner"><strong>Director editing enabled</strong><span>Drag cards to reprioritize. Changes save for everyone who uses this pillar's links.</span></div>}
  {!published&&<div style={{marginBottom:14}}>
   <button onClick={back} style={{border:0,background:'transparent',color:'#536b7a',cursor:'pointer',padding:'4px 0'}}>← Dashboard</button>
   <h1 style={{fontSize:22,margin:'5px 0 2px'}}>Now / Next / Later</h1>
   <small style={{color:'#72828d'}}>Confidence-horizon view, drag cards to reprioritize.</small>
  </div>}
  {!published&&<div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center',marginBottom:12}}>
   {pillars.map(p=><button key={p} onClick={()=>setPillar(p)} style={{border:'1px solid #c7d3dc',borderRadius:999,padding:'7px 14px',cursor:'pointer',fontWeight:600,fontSize:12,background:p===pillar?'#294f68':'#fff',color:p===pillar?'#fff':'#526b7a'}}>{p}</button>)}
   {copyLink&&<button onClick={()=>copyLink(pillar)} style={{border:'1px solid #cbd5dc',background:'#fff',borderRadius:999,padding:'7px 14px',cursor:'pointer',fontSize:11,color:'#294f68',fontWeight:600}}>Copy Published Link</button>}{copyLink&&<button onClick={()=>copyLink(pillar,true)} style={{border:'1px solid #8ba7b8',background:'#eaf1f5',borderRadius:999,padding:'7px 14px',cursor:'pointer',fontSize:11,color:'#294f68',fontWeight:700}}>Copy Director Edit Link</button>}
  </div>}
  <div style={{display:'flex',justifyContent:'flex-end',marginTop:-42,marginBottom:15,pointerEvents:'none'}}><span className={`nnl-save-state ${saveState==='Save failed'?'is-error':''}`}>{saveState}</span></div>
  {toggle}
  <div style={{overflow:'auto',flex:'1 1 auto',minHeight:0,display:'grid',gridTemplateColumns:'repeat(3,minmax(260px,1fr))',gap:16}}>
   {renderBuckets.map(b=><div key={b.key} style={{display:'flex',flexDirection:'column',minHeight:0,background:'#fff',border:'1px solid #dce3e8',borderRadius:10,overflow:'hidden'}}>
    <div style={{padding:'12px 14px',borderBottom:'1px solid #e3e8ec',background:'#f3f6f8'}}>
     <div style={{display:'flex',alignItems:'center',justifyContent:'space-between'}}>
      <strong style={{fontSize:14}}>{b.label}</strong>
      <span style={{fontSize:11,color:'#72828d',background:'#fff',border:'1px solid #dce3e8',borderRadius:999,padding:'1px 8px'}}>{b.items.length}</span>
     </div>
     <small style={{color:'#72828d',fontSize:11}}>{b.sub}</small>
    </div>
    <div className="nnl-drop-column" onDragOver={e=>onColumnDragOver(e,b.key)} onDrop={e=>onColumnDrop(e,b.key)} style={{padding:12,overflow:'auto',flex:'1 1 auto',minHeight:120}}>
     {bucketNodes(b)}
       {b.items.length===0&&<div style={{border:'1px dashed #dce3e8',borderRadius:7,padding:'18px 10px',textAlign:'center',color:'#9aa6ae',fontSize:12}}>{canEdit?'Drop here':'No items'}</div>}
       {supportSection(b.key)}
      </div>
   </div>)}
  </div>
 </main>
}

function Settings({cfg,view,isDashboard,close,save}){const[d,setD]=useState(cfg),[scope,setScope]=useState(isDashboard?'Global':'Current view'),move=(i,n)=>{let a=[...d.statusOrder],j=i+n;if(j<0||j>=a.length)return;[a[i],a[j]]=[a[j],a[i]];setD({...d,statusOrder:a})};return <div className="shade" onMouseDown={close}><aside className="drawer" onMouseDown={e=>e.stopPropagation()}><button className="close" onClick={close}><X/></button><h2>{isDashboard?'Global Settings':'View Settings'}</h2>{!isDashboard&&<div className="scope"><button className={scope==='Global'?'sel':''} onClick={()=>setScope('Global')}>Global defaults</button><button className={scope==='Current view'?'sel':''} onClick={()=>setScope('Current view')}>{view} only</button></div>}<label>View type<select value={d.periodMode} onChange={e=>setD({...d,periodMode:e.target.value})}><option value="FY">Fiscal Year (Sep-Aug)</option><option value="CY">Calendar Year</option><option value="Custom">Custom dates</option></select></label>{d.periodMode==='FY'&&<><label>Starting FY<select value={d.startFY} onChange={e=>setD({...d,startFY:Number(e.target.value)})}>{Array.from({length:21},(_,i)=>20+i).map(fy=><option key={fy} value={fy}>{`FY${fy}`}</option>)}</select></label><label>Number of FYs<select value={d.fyCount} onChange={e=>setD({...d,fyCount:Number(e.target.value)})}>{Array.from({length:10},(_,i)=>i+1).map(n=><option key={n} value={n}>{n}</option>)}</select></label></>}{d.periodMode==='CY'&&<label>Calendar year<input type="number" value={d.calendarYear} onChange={e=>setD({...d,calendarYear:Number(e.target.value)})}/></label>}{d.periodMode==='Custom'&&<><label>Start date<input type="date" value={d.start} onChange={e=>setD({...d,start:e.target.value})}/></label><label>End date<input type="date" value={d.end} onChange={e=>setD({...d,end:e.target.value})}/></label></>}{!isDashboard&&<div className="done-controls"><label><span>Done section</span><button type="button" className={`toggle ${d.doneDefaultOpen?'on':''}`} onClick={()=>setD({...d,doneDefaultOpen:!d.doneDefaultOpen})}><i/></button></label><label><span>Done only</span><button type="button" className={`toggle ${d.doneOnly?'on':''}`} onClick={()=>setD({...d,doneOnly:!d.doneOnly,hideClosed:false})}><i/></button></label></div>}<h3>State order and palette</h3>{d.statusOrder.map((st,i)=><div className="order" key={st}><span>{i+1}. {st}</span><button onClick={()=>move(i,-1)}><ArrowUp size={14}/></button><button onClick={()=>move(i,1)}><ArrowDown size={14}/></button><input type="color" value={d.colors[st]} onChange={e=>setD({...d,colors:{...d.colors,[st]:e.target.value}})}/></div>)}<button className="apply" onClick={()=>save(d,isDashboard?'Global':scope)}>Save {isDashboard?'global settings':scope==='Global'?'global defaults':`${view} override`}</button><div style={{marginTop:24,paddingTop:18,borderTop:'1px solid #dce3e8'}}><a href={`${import.meta.env.BASE_URL}roadmap_links.html`} target="_blank" rel="noreferrer" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:7,width:'100%',boxSizing:'border-box',border:'1px solid #cbd5dc',background:'#f7f9fb',color:'#294f68',borderRadius:7,padding:'10px 12px',fontSize:12,fontWeight:700,textDecoration:'none'}}>Link Directory <ExternalLink size={14}/></a></div></aside></div>}
function Details({x,close}){return <div className="shade" onMouseDown={close}><aside className="drawer" onMouseDown={e=>e.stopPropagation()}><button className="close" onClick={close}><X/></button><small>{x.type} • {x.type==='Idea'?(x.state||'Idea'):x.status}</small><h2>{x.title}{x.originSuffix&&<em> {x.originSuffix}</em>}</h2><p>{x.number}{x.type==='Project'&&` (${x.progress}%)`}</p>{x.description&&<section><h3>Description</h3><p>{x.description}</p></section>}<a className="sn" href={x.serviceNowUrl} target="_blank" rel="noreferrer">Open in ServiceNow <ExternalLink size={15}/></a><dl>{[['Category',x.category],['Originating pillar',x.origin],['Roadmap pillar',x.pillar],['Dates',`${x.start||'Unscheduled'} → ${x.end||'Unscheduled'}`],['Fiscal year',x.fiscalYear],['Risk',x.risk],['Active',x.active],['Campus',x.campus],['Functional Committee',x.fc],['Teams',x.teams],['Project Manager',x.manager],['Idea state',x.type==='Idea'?x.state:''],['Implementation date',x.type==='Idea'?x.implementationDate:''],['Planned date',x.plannedDate]].map(([a,b])=><div key={a}><dt>{a}</dt><dd>{b||'Not supplied'}</dd></div>)}</dl></aside></div>}
createRoot(document.getElementById('root')).render(<AppErrorBoundary><App/></AppErrorBoundary>);
