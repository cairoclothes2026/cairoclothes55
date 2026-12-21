// Cairo Clothes · side elevation. Coordinates are in the original 1672 × 941 plate.
// All three skeletons share one ground velocity. Each foot has a rolling pivot,
// a two-bone IK leg and a swing arc. One revolution is exactly 180 frame times.
const tau=2*Math.PI;
const {cos,sin,atan2,hypot,min,max,sqrt,abs}=Math;
const mix=(a,b,k)=>a+(b-a)*k;
const sat=x=>max(0,min(1,x));
function ease(a,b,x){const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
const cyc=t=>t-Math.floor(t);
const floorY=875;
const travel=2640;
const people=[
  {x:470,shift:-32,y:462,cycles:5,phase:.04,thigh:194,shin:193,sole:48,toe:85,heel:15,eye:[404,93],smile:[393,124],
   hip:[478,461],knee:[397,628],ankle:[312,826],pitch:.188,shoulder:217},
  {x:832,shift:0,y:557,cycles:6,phase:.29,thigh:145,shin:145,sole:38,toe:69,heel:18,eye:[795,250],smile:[781,276],
   hip:[803,552],knee:[763,696],ankle:[714,837],pitch:0,shoulder:351},
  {x:1194,shift:46,y:463,cycles:5,phase:.704,thigh:195,shin:192,sole:40,toe:88,heel:24,eye:[1153,107],smile:[1139,134],
   hip:[1183,471],knee:[1138,657],ankle:[1100,836],pitch:.015,shoulder:242}
];
// Motion of a planted foot. Move the point of ground contact at belt speed,
// then rotate about the toe until it leaves the floor.
const profiles=[
  [[207,837],[219,846],[235,855],[247,861],[267,866],[283,868],[311,874],[323,875],[331,874],[335,870]],
  [[635,867],[643,871],[655,874],[667,875],[691,875],[715,874],[735,872],[739,871]],
  [[1002,869],[1014,874],[1030,877],[1074,877],[1118,876],[1126,875],[1130,873]]
];
function soleHeight(a,angle){
  const s=sin(angle-a.pitch),c=cos(angle-a.pitch);
  let h=0;
  for(const [x,y] of profiles[people.indexOf(a)])h=max(h,(x-a.ankle[0])*s+(y-a.ankle[1])*c);
  return h+.55;
}
function contact(a,u){
  const stride=travel/a.cycles;
  const h=.157*(1-ease(0,.105,u)),push=-.72*ease(.39,.604,u);
  const angle=h+push,pivot=h>0?a.heel:-a.toe;
  return [stride*(u-.264)+pivot*(1-cos(angle))+a.sole*sin(angle),
    floorY-soleHeight(a,angle),angle];
}
function foot(a,u){
  if(u<=.6)return contact(a,u);
  const A=contact(a,.6),B=contact(a,0),t=(u-.6)/.4,k=t*t*(3-2*t);
  const d=travel/a.cycles*.4;
  const x=mix(A[0],B[0],k)+d*t*(1-t)*(0.76*(1-t)-t);
  const angle=mix(A[2],.215,ease(.04,.88,t))-.14*sin(tau*t)*(1-t)-.032*ease(.91,1,t);
  const rise=sin(Math.PI*t);
  const y=mix(A[1],B[1],k)-(a.sole*.67)*rise*(1.4-t);
  const limit=floorY-soleHeight(a,angle);
  return [x,min(y,limit-4*rise),angle];
}
function skeleton(a,index,seconds){
  const u=cyc(seconds*a.cycles/6+a.phase),r=u*tau;
  const bob=(index===1?9:11.7)*cos(2*(r-.24));
  const hx=a.x+a.shift,hy=floorY-a.sole-a.shin-a.thigh+14+bob;
  const pose={a,index,hx,hy,r,bob,tilt:sin(r+.2)*.022,turn:.105*cos(r+.32),legs:[]};
  for(const side of [-1,1]){
    const q=cyc(u+(side===1?0:.5));
    const f=foot(a,q),ax=hx+f[0],ay=f[1],px=hx-side*6*cos(r+.2);
    const dx=ax-px,dy=ay-hy,len=hypot(dx,dy);
    const along=(a.thigh*a.thigh+len*len-a.shin*a.shin)/(2*len);
    const slack=a.thigh*a.thigh-along*along;
    const bend=sqrt((slack+sqrt(slack*slack+1600000))*.5);
    pose.legs.push({side,px,py:hy,kx:px+(dx*along-dy*bend)/len,ky:hy+(dy*along+dx*bend)/len,ax,ay,angle:f[2],q});
  }
  return pose;
}
export function poseAt(frame){return people.map((a,i)=>skeleton(a,i,cyc(frame/180)*6))}
const vertex=`
attribute vec2 pos,uv;
attribute vec2 shade;
varying vec2 tex,v;
void main(){tex=uv;v=shade;gl_Position=vec4(pos,0.,1.);}
`;
const fragment=`
precision highp float;
varying vec2 tex,v;
uniform sampler2D actors,street;
uniform float layer;
uniform vec3 lids;
uniform float phase;
vec3 face(vec2 uv,vec2 eye,vec2 corner,float closed,float offset){
  vec2 point=uv*vec2(1672.,941.);
  vec2 eyeP=point-eye;
  float eyelid=closed*(1.-smoothstep(.38,1.,length(eyeP/vec2(9.,4.8))));
  float grin=sin(phase*2.+offset)*.68+cos(phase+offset)*.32;
  float cheek=1.-smoothstep(.0,1.,length((point-corner)/vec2(9.,6.)));
  vec2 org=uv+vec2(-.35,.86)*grin*cheek/vec2(1672.,941.);
  vec3 natural=texture2D(actors,org).rgb;
  vec3 skin=texture2D(actors,uv+vec2(0.,-4./941.)).rgb;
  return mix(natural,skin*(.96-.6*(1.-smoothstep(.2,1.3,abs(eyeP.y-1.3)))),eyelid);
}
void main(){
  if(layer<.5){
    // Join matching green pilasters. Leave the shop windows unmodified.
    float x=fract(tex.x),u=.972*x;
    vec3 a=texture2D(street,vec2(u+.028,tex.y)).rgb;
    if(x>.971)a=mix(a,texture2D(street,vec2(max(0.,(x-1.)*.972+.028),tex.y)).rgb,smoothstep(.972,1.,x));
    gl_FragColor=vec4(a*.91,1.);return;
  }
  if(layer<1.5){float k=dot(tex,tex);gl_FragColor=vec4(.115,.069,.045,v.x*max(0.,1.-k)*max(0.,1.-k));return;}
  vec3 a;
  if(tex.y<.322){
    if(tex.x<.36)a=face(tex,vec2(404.,93.),vec2(399.,122.),lids.x,.5);
    else if(tex.x<.609)a=face(tex,vec2(795.,250.),vec2(785.,275.),lids.y,2.6);
    else a=face(tex,vec2(1153.,107.),vec2(1148.,133.),lids.z,4.8);
  }else a=texture2D(actors,tex).rgb;
  float blue=a.b-max(a.r,a.g);
  float alpha=1.-smoothstep(.012,.375,blue);
  a.b=min(a.b,max(a.r,a.g)+.002);
  gl_FragColor=vec4(a*v.x,alpha*v.y);
}
`;
// Screen-space coordinates are orthographic. Keep independent geometry at
// the near/far hip, shin, wrist and ankle so limbs actually pass one another.
function projectBone(A,B,C,D){
  const ux=B[0]-A[0],uy=B[1]-A[1],vx=D[0]-C[0],vy=D[1]-C[1];
  const ll=ux*ux+uy*uy,ratio=sqrt(ll/(vx*vx+vy*vy));
  return (x,y)=>{
    const u=((x-A[0])*ux+(y-A[1])*uy)/ll;
    const v=((x-A[0])*uy-(y-A[1])*ux)/ll*ratio;
    return [C[0]+u*vx+v*vy,C[1]+u*vy-v*vx];
  }
}
function around(x,y,p,q,angle){const c=cos(angle),s=sin(angle);return (u,v)=>[p+c*(u-x)-s*(v-y),q+s*(u-x)+c*(v-y)]}
const blend=(a,b,t)=>[mix(a[0],b[0],t),mix(a[1],b[1],t)];
function skin(hip,knee,heel,top,mid,end,spread){
  const upper=projectBone(hip,knee,top,mid),lower=projectBone(knee,heel,mid,end);
  return (x,y)=>blend(upper(x,y),lower(x,y),ease(knee[1]-spread,knee[1]+spread,y));
}
// Texture coordinates follow the visible contours in the photographic plate.
const trousers=[
 [[434,427,531],[462,407,533],[494,396,518],[538,380,498],[590,361,467],[624,349,455],[647,346,437],[668,344,425],[696,336,413],[746,315,389],[780,287,371],[799,278,363],[814,260,352],[835,257,343]],
 [[622,746,810],[678,728,789],[691,726,789],[744,716,780],[795,699,753],[833,692,741],[848,681,739]],
 [[469,1143,1250],[511,1126,1249],[555,1109,1230],[608,1094,1201],[650,1085,1191],[680,1085,1183],[741,1077,1160],[788,1054,1144],[818,1032,1139],[845,1054,1135]]
];
const shoes=[
 [[802,272,350],[811,252,349],[816,199,349],[842,192,346],[885,190,348]],
 [[820,688,737],[836,662,748],[847,644,746],[856,633,749],[882,633,749]],
 [[821,1058,1131],[831,1039,1137],[848,1015,1139],[852,999,1139],[886,999,1139]]
];
const body=[
 [[12,363,527],[145,362,526],[200,371,568],[280,368,535],[308,394,531],[345,410,530],[389,408,548],[428,414,550],[466,404,552],[485,406,546],[502,425,524],[514,449,502]],
 [[178,750,936],[298,742,962],[330,786,968],[380,791,957],[417,785,949],[435,781,872],[448,779,873],[540,740,931],[619,690,972],[644,677,991],[667,681,962],[675,713,940],[685,766,881],[695,787,829]],
 [[36,1108,1365],[151,1107,1370],[185,1145,1370],[266,1106,1375],[314,1107,1290],[375,1117,1269],[421,1114,1268],[489,1108,1285],[501,1107,1283],[514,1114,1276],[530,1126,1267],[550,1144,1255],[563,1171,1227]]
];
const farArm=[
 [[268,395,447],[310,374,434],[343,358,435],[367,345,423],[387,335,407],[398,322,390],[452,271,355],[470,267,332],[491,276,320]],
 [[335,795,827],[373,765,828],[406,725,805],[441,696,766],[464,661,732],[485,651,691],[500,653,665]],
 [[290,1119,1153],[358,1076,1146],[401,1057,1127],[438,1020,1089],[468,1006,1053],[487,992,1040],[500,992,1036]]
];
const nearArm=[
 [[176,479,519],[199,474,549],[242,472,574],[301,503,597],[346,542,611],[383,565,623],[429,587,637],[461,596,652],[490,605,657]],
 [[339,833,862],[350,828,883],[396,842,920],[423,878,953],[454,890,966],[486,942,990],[507,970,1012]],
 [[198,1209,1247],[234,1195,1276],[314,1216,1292],[372,1236,1304],[413,1263,1313],[460,1276,1327],[484,1291,1331],[499,1285,1332],[532,1284,1342],[569,1295,1342]]
];
// Wrist and hand pairs form a single piece driven by both shoulder chains.
const joined=[
 [[459,605,639],[473,605,657],[481,604,674],[505,602,676],[534,602,674]],
 [[474,1003,1030],[485,989,1035],[496,966,1040],[540,961,1042]]
];

// Build a uniform triangular mesh with extra resolution around moving joints.
function panel(rows){
  const vertices=[],tris=[];
  const cols=14;
  for(let i=1;i<rows.length;i++){
    const A=rows[i-1],B=rows[i],n=Math.ceil((B[0]-A[0])/7);
    for(let j=i===1?0:1;j<=n;j++){
      const k=j/n,y=mix(A[0],B[0],k);
      const first=vertices.length;
      for(let m=0;m<=cols;m++){
        const x=mix(mix(A[1],B[1],k),mix(A[2],B[2],k),m/cols);
        vertices.push([x,y]);
        if(m>0&&first>0){const v=first+m;tris.push(v-cols-2,v-cols-1,v,v-cols-2,v,v-1)}
      }
    }
  }
  return {vertices,tris};
}
const atlas=[trousers,shoes,body,farArm,nearArm,joined].map(list=>list.map(panel));
const satchel=panel([[474,279,316],[510,263,337],[523,222,347],[660,205,344],[688,210,340]]);
const palm=panel([[436,291,339],[458,271,340],[498,270,320]]);
const lidCues=[[.6,3.37,5.51],[1.17,4.08],[.28,2.9,4.81]];
function blink(i,t){
  let n=0;
  for(const v of lidCues[i])n=max(n,1-ease(.013,.087,abs(t-v)));
  return n;
}
const unit=(x,y)=>[x,y];
function arm(A,B,C,S,T,amount) {
  const flex=[mix(S[0],T[0],(B[1]-A[1])/(C[1]-A[1])),mix(S[1],T[1],(B[1]-A[1])/(C[1]-A[1]))];
  const o=(B[1]-A[1])/(C[1]-A[1]);flex[0]+=B[0]-mix(A[0],C[0],o)+amount;
  return skin(A,B,C,S,flex,T,25);
}
export function makeScene(canvas,family,street) {
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:false,powerPreference:'low-power',preserveDrawingBuffer:true});
  if(!gl)throw Error('WebGL unavailable');
  const program=gl.createProgram();
  function shader(stage,code){
    const obj=gl.createShader(stage);gl.shaderSource(obj,code);gl.compileShader(obj);
    if(!gl.getShaderParameter(obj,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(obj));
    gl.attachShader(program,obj);gl.deleteShader(obj);
  }
  shader(gl.VERTEX_SHADER,vertex);shader(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  const layer=gl.getUniformLocation(program,'layer'),lids=gl.getUniformLocation(program,'lids'),phase=gl.getUniformLocation(program,'phase');
  const textures=[];
  for(const [i,img] of [family,street].entries()){
    gl.activeTexture(gl.TEXTURE0+i);
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);textures.push(tex);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    gl.uniform1i(gl.getUniformLocation(program,i?'street':'actors'),i);
  }
  const buff=gl.createBuffer(),indices=gl.createBuffer(),buf=new Float32Array(6*45000),ix=new Uint16Array(210000);
  gl.bindBuffer(gl.ARRAY_BUFFER,buff);gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);
  ['pos','uv','shade'].forEach((key,i)=>{
    const slot=gl.getAttribLocation(program,key);gl.enableVertexAttribArray(slot);
    gl.vertexAttribPointer(slot,2,gl.FLOAT,false,24,8*i);
  });
  let count=0,n=0,sx=0,sy=0,ox=0,oy=0;
  function push(x,y,u,v,brightness,alpha=1){
    let k=n++*6;
    buf[k]=x;buf[k+1]=y;buf[k+2]=u;buf[k+3]=v;buf[k+4]=brightness;buf[k+5]=alpha;
  }
  function send(stage){
    gl.bufferData(gl.ARRAY_BUFFER,buf.subarray(0,n*6),gl.DYNAMIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,ix.subarray(0,count),gl.DYNAMIC_DRAW);
    gl.uniform1f(layer,stage);gl.drawElements(gl.TRIANGLES,count,gl.UNSIGNED_SHORT,0);n=count=0;
  }
  function quad(x,y,w,h,u,v,du,dv,k){
    const a=n;push(x,y,u,v,k);push(x+w,y,u+du,v,k);push(x+w,y+h,u+du,v+dv,k);push(x,y+h,u,v+dv,k);
    ix.set([a,a+1,a+2,a,a+2,a+3],count);count+=6;
  }
  function surface(mesh,motion=unit,light=1,fade){
    const start=n;
    for(const [u,v] of mesh.vertices){
      const [x,y,z=0,shade=1]=motion(u,v);
      const scale=3600/(3600-z);
      push(ox+sx*(x+(x-833)*(scale-1)),oy+sy*(y+(y-875)*(scale-1)),u/1672,(mesh===atlas[0][1]?max(v,694):v)/941,light*shade,fade?fade(u,v):1);
    }
    for(const i of mesh.tris)ix[count++]=i+start;
  }
  function ground(p){
    const shadow=(x,y,w,h,strength)=>quad(ox+sx*(x-w),oy+sy*(y-h),sx*2*w,sy*2*h,-1,-1,2,2,strength);
    shadow(p.hx+56,877,297,29,.24);
    for(const l of p.legs){
      const x=l.ax-(p.a.toe-p.a.heel)/2;
      const height=floorY-l.ay-soleHeight(p.a,l.angle);
      shadow(x,877,101,10,.46*(1-sat(height/55)));
    }
  }
  function leg(p,l){
    const {a,index:i}=p,near=l.side===1;
    const bone=skin(a.hip,a.knee,a.ankle,[l.px,l.py],[l.kx,l.ky],[l.ax,l.ay],34);
    const shoe=around(...a.ankle,l.ax,l.ay,l.angle-a.pitch);
    const light=near?1:.86;
    surface(atlas[0][i],(x,y)=>{
      let [bx,by]=bone(x,y);
      const t=ease(a.ankle[1]-52,a.ankle[1]+4,y);
      const top=1-ease(a.hip[1]+12,a.hip[1]+99,y);
      if(top>0){
        bx=mix(bx,x+a.shift,top);by=mix(by,y+p.hy-a.y,top);
      }
      const v=blend([bx,by],shoe(x,y),t);
      return [v[0],v[1],l.side*6*sin(Math.PI*sat((y-a.hip[1])/(a.ankle[1]-a.hip[1]))),1+.026*cos(p.r)*l.side];
    },light);
    surface(atlas[1][i],shoe,light);
  }
  function torso(p,x,y) {
    const {a,hx,hy,r,turn,index:i}=p;
    const k=ease(a.shoulder-30,a.y,y);
    const roll=p.tilt*(1-k),depth=(x-a.x)*turn*(k*2-1)*ease(a.shoulder-55,a.shoulder,y);
    const dx=2.6*sin(r+.5)*(1-k)+roll*(a.shoulder-y)*.33;
    const dy=(hy-a.y)*(.64+.36*k)+roll*(x-a.x)*.36;
    let u=x+(hx-a.x)+dx,v=y+dy;
    if(i===1){
      const hem=ease(475,670,y);
      u+=hem*(7.5*sin(r+.3)+4*cos(r*2+x*.016));
      v+=hem*(2.7*cos(r*2+x*.03)-3.5*abs(cos(r)));
    }
    if(i!==0){
      const hair=ease(a.eye[0]+48,a.eye[0]+(i===1?133:191),x)*(1-ease(a.shoulder+15,a.shoulder+73,y));
      u+=hair*3*sin(r*2+y*.025);v+=hair*6*sin(r*2+x*.033);
    }
    if(i===1&&y<235)v+=1.8*sin(r)*sat((x-830)/50);
    if(i===2){
      const jacket=ease(388,515,y)*ease(1173,1281,x);
      u+=4*jacket*sin(r-.7);v+=jacket*4*cos(2*r);
      const scarf=ease(197,277,y)*(1-ease(273,300,y))*(1-sat(abs(x-1144)/40));
      u+=scarf*3.2*sin(r*2+.35);
    }
    return [u,v,depth];
  }
  function draw(frame,mode='blue') {
    const W=canvas.width,H=canvas.height,t=cyc(frame/180),actors=poseAt(frame);
    const blue=mode==='blue';
    const size=blue?min(W/1672,H/941):min(H*.001035,W*.000406);
    const baseline=blue?H/2+(875-470.5)*size:H*.908;
    const center=blue?W*.50:W*(mode==='ar'?.302:.698);
    sx=2*size/W;sy=-2*size/H;ox=2*center/W-1-sx*833;oy=1-2*baseline/H-sy*floorY;
    gl.viewport(0,0,W,H);gl.uniform1f(phase,t*tau);gl.uniform3f(lids,blink(0,t*6),blink(1,t*6),blink(2,t*6));
    if(blue){gl.clearColor(0,71/255,187/255,1);gl.clear(gl.COLOR_BUFFER_BIT)}
    else{
      quad(-1,1,2,-2,.2-t,0,W/(size*travel),1,1);
      send(0);actors.forEach(ground);send(1);
    }
    const [p,c,m]=actors;
    const L=[619+5.4*sin(p.r-.1)+2*sin(c.r),493+p.bob*.36+c.bob*.33];
    const R=[1031+6.7*sin(m.r+.6)+2*sin(c.r),504+m.bob*.36+c.bob*.33];
    const carry=[258+54*cos(p.r-.2),464+p.bob*.63+15*cos(p.r)];
    const free=[1356+70*cos(m.r-.23),551+m.bob*.55-17*cos(m.r)];
    const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]];
    const shift=(a,b)=>[a[0]+b[0],a[1]+b[1]];
    const lh=delta(L,[638,493]),rh=delta(R,[1007,504]);
    const shoulder=(who,x,y,side)=>{const [u,v]=torso(who,x,y);return [u+side*6*cos(who.r+.2),v]};
    const arm0=arm([429,243],[384,370],[301,465],shoulder(p,429,243,-1),carry,-5*cos(p.r));
    const arm1=arm([806,354],[734,437],[656,487],shoulder(c,806,354,-1),shift([656,487],lh),4*sin(c.r));
    const arm2=arm([1148,278],[1094,397],[1015,491],shoulder(m,1148,278,-1),shift([1015,491],rh),5*sin(m.r));
    const arm3=arm([499,208],[565,326],[632,484],shoulder(p,499,208,1),shift([632,484],lh),4*cos(p.r));
    const arm4=arm([853,362],[921,446],[996,501],shoulder(c,853,362,1),shift([996,501],rh),5*sin(c.r));
    const arm5=arm([1231,229],[1263,383],[1310,553],shoulder(m,1231,229,1),free,12*cos(m.r));
    for(const who of actors){leg(who,who.legs[0]);leg(who,who.legs[1])}
    surface(atlas[3][0],arm0);surface(atlas[3][1],arm1);surface(atlas[3][2],arm2);
    for(const who of actors){
      const {index:i}=who;
      surface(atlas[2][i],(x,y)=>torso(who,x,y),1,(x,y)=>i===1?1:1-ease(i===2?517:454,i===2?557:503,y));
    }
    surface(atlas[4][0],arm3,1,(x,y)=>ease(177,215,y));
    surface(atlas[4][1],arm4,1,(x,y)=>ease(340,367,y));
    surface(atlas[4][2],arm5,1,(x,y)=>ease(198,238,y));
    surface(atlas[5][0],(x,y)=>shift([x,y],lh));
    surface(atlas[5][1],(x,y)=>shift([x,y],rh));
    const grip=arm0(301,465);
    surface(satchel,around(301,465,...grip,.077*cos(p.r-.74)-.014));
    surface(palm,arm0,1,(_,y)=>1-ease(480,491,y));
    send(2);
  }
  return {draw,dispose(){
    for(const tex of textures)gl.deleteTexture(tex);
    gl.deleteBuffer(buff);gl.deleteBuffer(indices);gl.deleteProgram(program);
  }};
}
