// Cairo Clothes · 30° perspective. Coordinates are in the original 1672 × 941 plate.
// All three skeletons share one ground velocity. Each foot has a rolling pivot,
// a two-bone IK leg and a swing arc. Five 180-unit gait cycles cover the 900-unit street loop.
const tau=2*Math.PI;
const {cos,sin,hypot,min,max,sqrt,abs}=Math;
const mix=(a,b,k)=>a+(b-a)*k;
const sat=x=>max(0,min(1,x));
function ease(a,b,x){const t=sat((x-a)/(b-a));return t*t*(3-2*t)}
const cyc=t=>t-Math.floor(t);
const floorY=875;
const travel = 1584;
const yaw=Math.PI/6,forward=cos(yaw),across=sin(yaw);
// Transverse spacing changes only. Maintain centre, gait and ground speed.
const together=125;
const people=[
  {x:467,shift:56+together,y:455,cycles:5,phase:.04,thigh:196,shin:190,sole:46,toe:86,heel:20,eye:[422,90],width:39,
   hip:[492,452],knee:[426,646],ankle:[344,834],pitch:.194,shoulder:217},
  {x:818,shift:0,y:558,cycles:6,phase:.29,thigh:148,shin:141,sole:40,toe:62,heel:20,eye:[800,246],width:28,
   hip:[794,555],knee:[777,718],ankle:[725,841],pitch:.086,shoulder:351},
  {x:1191,shift:-78-together,y:465,cycles:5,phase:.704,thigh:194,shin:189,sole:41,toe:79,heel:23,eye:[1168,112],width:40,
   hip:[1210,465],knee:[1156,650],ankle:[1093,844],pitch:.052,shoulder:242}
];
const profiles=[
  [[257,854],[263,860],[281,868],[303,875],[324,880],[353,880],[365,878],[368,873]],
  [[660,872],[665,875],[684,880],[705,883],[716,882],[742,876],[747,873]],
  [[1015,875],[1021,880],[1035,884],[1055,886],[1081,884],[1101,880],[1117,875]]
];
function soleHeight(a,angle){
  const s=sin(angle-a.pitch),c=cos(angle-a.pitch);
  let h=0;
  for(const [x,y] of profiles[people.indexOf(a)])h=max(h,(x-a.ankle[0])*s+(y-a.ankle[1])*c);
  return h+.55;
}
const camD=3510,eyeY=307,cx=818;
const p3=(x,y,z,lens)=>[cx+(x-cx)*lens/(lens-z),eyeY+(y-eyeY)*lens/(lens-z)];
function contact(a,u){
  const stride=travel/a.cycles;
  const h = .102 * (1 - ease(0, .095, u)), push = -.315 * ease(.42, .60, u);
  const angle=h+push,pivot=h>0?a.heel:-a.toe;
  return [stride*(u-.25)+pivot*(1-cos(angle))+a.sole*sin(angle),
    floorY-soleHeight(a,angle),angle];
}
function foot(a,u){
  if(u<=.60)return contact(a,u);
  const A=contact(a,.60),B=contact(a,0),t=(u-.60)/.40,k=t*t*(3-2*t);
  // Match the ground speed at toe-off and touchdown, including across the loop.
  const d=travel/a.cycles*.40;
  const x=mix(A[0],B[0],k)+d*t*(1-t)*(1-2*t);
  // Lift and pitch both start and finish at zero vertical velocity. Follow
  // the actual sole throughout the roll instead of snapping to a height cap.
  const rise=16*t*t*(1-t)*(1-t);
  const angle=mix(A[2],B[2],ease(.035,.99,t))-.026*sin(tau*t)*rise;
  const clear=a.sole*.34*rise*(1.035-.07*t);
  return [x,floorY-soleHeight(a,angle)-clear,angle];
}
function skeleton(a,index,seconds,lens){
  const u=cyc(seconds*a.cycles/6+a.phase),r=u*tau;
  const lane=(index-1)*119;
  const origin=a.x+a.shift;
  const weight=sin(r-.22), sway=(index===1?6.5:9)*weight;
  // Solve the pelvis against both leg lengths, leaving a small amount of
  // flex under load. Smooth the handover instead of switching supports.
  const feet=[-1,1].map(side=>{
    const q=cyc(u+(side===1?0:.5));
    const f=foot(a,q),px=-side*3.2*cos(r+.2);
    const minBend=6.3+4.35*sin(Math.PI*sat(q/.173))**2;
    const reach=sqrt(a.thigh*a.thigh-minBend**2)+sqrt(a.shin*a.shin-minBend**2);
    return {f,side,px,q,limit:f[1]-sqrt(reach*reach-(f[0]-px)**2)};
  });
  const [l,h]=feet.map(e=>e.limit);
  const baseY=(l+h+hypot(l-h,.55))*.5;
  const bob=baseY-(floorY-soleHeight(a,0)-a.thigh-a.shin)-4;
  const [hx,hy]=p3(origin+across*sway,baseY,lane+forward*sway,lens);
  const scale=lens/(lens-lane-forward*sway);
  const pose={a,index,hx,hy,r,bob,origin,lane,lens,scale,tilt:sin(r+.2)*.020,turn:.068*cos(r+.32),legs:[]};
  for(const {f,side,px,q} of feet){
    const [ax,ay]=f;
    const dx=ax-px,dy=ay-baseY,len=hypot(dx,dy);
    const along=(a.thigh*a.thigh+len*len-a.shin*a.shin)/(2*len);
    const slack=max(0,a.thigh*a.thigh-along*along);
    const bend=sqrt(slack);
    const kx=px+(dx*along-dy*bend)/len,ky=baseY+(dy*along+dx*bend)/len;
    const offset=side*a.width;
    const project=(x,y,w)=>{const z=lane+forward*w-across*x;return [...p3(origin+forward*x+across*w,y,z,lens),z]};
    const [gx,gy,z]=project(ax,ay,offset),[k,kY]=project(kx,ky,offset*.94+sway*.5),[hip,hY]=project(px,baseY,offset*.88+sway);
    const floor=p3(0,floorY,z,lens)[1];
    pose.legs.push({side,px:hip,py:hY,kx:k,ky:kY,ax:gx,ay:gy,angle:f[2],q,floor,z,scale:lens/(lens-z),bend,clearance:floorY-ay-soleHeight(a,f[2])});
  }
  return pose;
}

// The three people look ahead by default. Each has two short fixations on
// a different clock from the footsteps. The neck follows a little later.
// [cycles per street, [seconds, hold, horizontal px, vertical px], ...]
const looks=[
  [4,[1.15,.86,.82,.33],[6.28,.61,-.55,-.18]],
  [3,[2.33,1.12,.74,-.43],[8.87,.85,-.64,.32]],
  [5,[.68,.59,-.53,.14],[4.19,1.03,.75,.32]]
];
function lookAt(frame,index){
  const [cycles,...cues]=looks[index],seconds=cyc(frame/900*cycles)*37.5/cycles;
  for(const [start,hold,x,y] of cues){
    const t=seconds-start;
    if(t>=0&&t<hold+.15){
      const amount=ease(0,.11,t)*(1-ease(hold,hold+.15,t));
      return [x*amount,y*amount];
    }
  }
  return [0,0];
}
export function poseAt(frame,lens=camD){
  frame=cyc(frame/900)*900;
  return people.map((a,i)=>{
    const pose=skeleton(a,i,cyc(frame/180)*6,lens);
    const drift=tau*(frame/900*(6+i)+.27*i);
    pose.drift=[.37*sin(drift),.21*sin(drift*2+.42)];
    pose.gaze=lookAt(frame,i);
    pose.head=blend(lookAt(frame-2.5,i),lookAt(frame-5,i),.45);
    return pose;
  });
}
const vertex=`#version 300 es

in vec2 pos,uv;
in vec2 shade;
out vec2 tex,v;
void main(){tex=uv;v=shade;gl_Position=vec4(pos,0.,1.);}
`;
const fragment=`#version 300 es

precision highp float;
out vec4 col;
in vec2 tex,v;
uniform sampler2D actors,street,street2,groundTile;
uniform float scroll, focal;
uniform float layer;
uniform vec3 lids;
uniform vec2 glance[3];
vec3 face(vec2 uv,vec2 nearEye,vec2 farEye,vec2 gaze,float closed){
  vec2 plate=vec2(1672.,941.);
  vec2 point=uv*plate;
  // Both eyes turn and blink together. Keep the outer corners and skin
  // stationary and foreshorten the further iris in the three-quarter view.
  bool farSide=point.x<(nearEye.x+farEye.x)*.5;
  vec2 eyeP=point-(farSide?farEye:nearEye);
  vec2 scale=farSide?vec2(.59,.85):vec2(1.);
  float radius=length(eyeP/(vec2(9.,4.8)*scale));
  if(radius>=1.)return texture(actors,uv).rgb;
  float iris=(1.-smoothstep(.24,.74,radius))*(1.-closed);
  float eyelid=closed*(1.-smoothstep(.38,1.,radius));
  vec3 natural=texture(actors,uv-gaze*scale*iris/plate).rgb;
  vec3 skin=texture(actors,uv+vec2(0.,4./941.)).rgb;
  return mix(natural,skin*(.96-.6*(1.-smoothstep(.2,1.3,abs(eyeP.y-1.3)))),eyelid);
}
void main(){
  if(layer<.5){
// Perspective view across the street. The right end of the street recedes.
// tex.xy is the camera ray, with z normalized to -1.
float cs=.8660254037844386, sn=.5, camera=focal, eye=307.;
float along=7920., h=875.-eye, back=1210.;
float dWall=(camera+back)/(1.-tex.x*sn/cs);
float elevation=eye+tex.y*dWall;
float shift=scroll*along;
if (elevation<875.) {
  float side=tex.x*dWall/cs;
  float x=fract((side-shift)/along+.225)*2.;
  float a=fract(x);
  float v=(1.-(875.-elevation)/1480.)*.978;
  vec2 uv=vec2(.001+.998*a,v);
  vec3 paint=x<1.?texture(street,uv).rgb:texture(street2,uv).rgb;
  float seam=1.-smoothstep(.0005,.004,min(a,1.-a));
  float warmth=1.-.052*smoothstep(.0,.73,tex.x);
  paint=(paint*.964+vec3(.021,.019,.016))*warmth*(1.-.12*seam);
  col=vec4(paint,1.);
} else {
  float d=h/tex.y;
  float X=tex.x*d, Z=camera-d;
  vec2 slab=vec2(cs*X-sn*Z-shift,sn*X+cs*Z);
  vec2 tile=slab/1320.;
  vec3 paving=texture(groundTile,tile,-1.16).rgb;
  vec2 lines=abs(fract(vec2(3.*tile.x+.5*mod(floor(6.*tile.y),2.),6.*tile.y)+.5)-.5);
  vec2 margins=max(vec2(.013,.022),fwidth(tile)*vec2(2.3,4.9));
  vec2 aa=(1.-smoothstep(vec2(.0),margins,lines))*vec2(.012,.022)/margins;
  paving*=1.-.119*max(aa.x,aa.y);
  float dw=slab.y+back*cs;
  float mask=.978-.18*exp(-max(0.,dw)*.009)-.19*exp(-max(0.,dw)*.055);
  float lightPhase=6.28318530718*slab.x/along;
  float sun=.028*cos(11.*lightPhase+sin(slab.y*.015)*1.25)+.017*sin(21.*lightPhase+slab.y*.024);
  col=vec4(paving*(mask+sun)*vec3(1.03,1.018,1.),1.);
}
return;

  }
  if(layer<1.5){float k=dot(tex,tex);col=vec4(.115,.069,.045,v.x*max(0.,1.-k)*max(0.,1.-k));return;}
  vec3 a;
  if(tex.y<.322){
    if(tex.x<.36)a=face(tex,vec2(422.,90.),vec2(399.5,89.5),glance[0],lids.x);
    else if(tex.x<.609)a=face(tex,vec2(801.5,245.),vec2(780.,242.5),glance[1],lids.y);
    else a=face(tex,vec2(1165.5,113.5),vec2(1143.,110.5),glance[2],lids.z);
  }else a=texture(actors,tex).rgb;
  float blue=a.b-max(a.r,a.g);
  float alpha=1.-smoothstep(.012,.375,blue);
  a.b=min(a.b,max(a.r,a.g)+.002);
  col=vec4(a*v.x,alpha*v.y);
}
`;
// After perspective projection, keep independent geometry at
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
 [[422,447,551],[447,428,551],[477,414,543],[523,410,511],[544,411,506],[583,400,480],[612,392,469],[635,380,462],[670,378,456],[709,361,444],[742,347,425],[777,332,404],[794,317,397],[810,308,391],[837,301,378],[846,315,368]],
 [[635,760,802],[684,751,799],[704,750,799],[735,739,794],[778,726,775],[812,713,754],[838,706,747],[849,696,746]],
 [[457,1155,1264],[514,1150,1254],[551,1138,1239],[580,1123,1228],[625,1111,1206],[658,1100,1196],[696,1095,1187],[724,1082,1178],[770,1056,1165],[806,1039,1152],[824,1033,1142],[845,1054,1134],[862,1064,1115]]
];
const shoes=[
 [[814,301,368],[827,279,374],[842,249,377],[885,248,377]],
 [[822,692,746],[836,681,751],[851,660,756],[860,652,756],[888,652,756]],
 [[823,1067,1119],[837,1041,1126],[854,1020,1131],[862,1009,1127],[889,1009,1127]]
];
const body=[
 [[14,365,522],[151,377,519],[190,359,555],[219,350,577],[270,359,540],[320,386,535],[360,385,544],[390,384,547],[438,388,553],[465,391,548],[491,397,537],[518,405,517],[528,424,497]],
 [[165,735,932],[263,734,945],[315,738,944],[350,760,953],[388,764,948],[419,764,873],[442,762,871],[520,739,903],[570,727,926],[622,692,959],[650,678,968],[664,686,936],[674,724,890],[678,768,840],[684,784,821],[686,794,813]],
 [[34,1115,1352],[155,1117,1358],[221,1095,1353],[273,1104,1324],[302,1110,1261],[349,1111,1257],[365,1109,1267],[384,1101,1273],[395,1095,1280],[466,1086,1307],[502,1085,1310],[523,1119,1271],[555,1143,1236]]
];
const farArm=[
 [[181,389,416],[202,349,421],[251,336,388],[296,328,380],[320,320,380],[332,310,383],[361,299,374],[397,289,356],[428,271,324],[451,254,304],[471,242,295],[493,247,285]],
 [[326,763,796],[358,735,798],[394,717,773],[421,689,762],[453,669,741],[470,647,702],[487,641,673],[494,641,660]],
 [[194,1120,1160],[212,1099,1157],[257,1084,1131],[288,1074,1124],[333,1059,1105],[374,1043,1106],[408,1027,1091],[458,1003,1048],[478,996,1038],[501,988,1035]]
];
const nearArm=[
 [[174,512,533],[192,507,565],[250,516,587],[306,537,608],[345,548,620],[378,568,635],[425,598,646],[458,612,658],[482,618,673]],
 [[333,852,879],[350,835,900],[392,853,931],[419,877,941],[443,894,959],[467,903,976],[489,949,1005],[505,975,1011]],
 [[201,1230,1257],[235,1217,1297],[290,1238,1319],[333,1253,1319],[386,1267,1337],[413,1281,1339],[471,1304,1354],[512,1318,1365],[552,1321,1368],[571,1330,1365]]
];
const joined=[
 [[454,614,645],[469,610,656],[484,605,681],[505,605,674],[536,606,671]],
 [[463,1012,1024],[485,987,1036],[499,959,1037],[540,964,1031]]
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
const satchel=panel([[474,255,281],[501,234,297],[526,207,316],[666,180,318],[708,176,316]]);
const palm=panel([[438,269,301],[459,243,300],[503,244,290]]);
const lidCues = [[1.4, 4.9], [2.6], [0.9, 4.3]];
function blink(i,t){
  let n=0;
  for(const v of lidCues[i])n=max(n,1-ease(.013,.087,abs(t-v)));
  return n;
}
const unit=(x,y)=>[x,y];
function arm(A,B,C,S,T,pole,projection) {
  // Keep the wrist at the common hand socket. Solve the elbow on its
  // anatomical side, softening reach at extension to avoid a sudden flip.
  const dx=T[0]-S[0],dy=T[1]-S[1],d=hypot(dx,dy);
  const upper=hypot(B[0]-A[0],B[1]-A[1])*projection;
  const lower=hypot(C[0]-B[0],C[1]-B[1])*projection;
  const extra=d+1.5-upper-lower;
  const stretch=1+(extra+hypot(extra,4))*.5/(upper+lower);
  const along=(d*d+(upper*upper-lower*lower)*stretch*stretch)/(2*d);
  const bend=pole*sqrt(max(0,(upper*stretch)**2-along**2));
  const elbow=[S[0]+(dx*along+dy*bend)/d,S[1]+(dy*along-dx*bend)/d];
  return skin(A,B,C,S,elbow,T,25);
}
export function makeScene(canvas,family,street,streetB,paving) {
  const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:false,powerPreference:'low-power',preserveDrawingBuffer:true});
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
  const layer=gl.getUniformLocation(program,'layer'),lids=gl.getUniformLocation(program,'lids');
  const glance=gl.getUniformLocation(program,'glance[0]'),pupils=new Float32Array(6);
  const scroll=gl.getUniformLocation(program,'scroll'), focal=gl.getUniformLocation(program,'focal');
  const textures=[];
  for(const [i,img] of [family,street,streetB,paving].entries()){
    gl.activeTexture(gl.TEXTURE0+i);
    const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);textures.push(tex);
    for(const key of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,key,gl.CLAMP_TO_EDGE);
    for(const key of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,key,gl.LINEAR);
    gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,img);
    if(i===3){for(const f of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,f,gl.REPEAT)}
    if(i>0){gl.generateMipmap(gl.TEXTURE_2D);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR_MIPMAP_LINEAR)}
    gl.uniform1i(gl.getUniformLocation(program,['actors','street','street2','groundTile'][i]),i);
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
      push(ox+sx*(x+(x-833)*(scale-1)),oy+sy*(y+(y-875)*(scale-1)),u/1672,(mesh===atlas[0][1]?max(v,686):v)/941,light*shade,fade?fade(u,v):1);
    }
    for(const i of mesh.tris)ix[count++]=i+start;
  }
  function ground(p){
    const shadow=(x,y,w,h,strength)=>quad(ox+sx*(x-w),oy+sy*(y-h),sx*2*w,sy*2*h,-1,-1,2,2,strength);
    const baseline=p3(0,875,p.lane,p.lens)[1];
    shadow(p.hx+42,baseline,260,27,.142);
    shadow(p.hx+185,baseline-14,278,24,.116);
    for(const l of p.legs){
       for(let i=0;i<7;i++){let t=i/7,x=mix(l.ax,p.hx,t);shadow(x+168*t,l.floor-11*t,81,10+t*10,.096*(1-t*.45));}
    }
    for(const l of p.legs){
      const height=l.clearance, span=(p.a.toe+p.a.heel)*l.scale;
      const x=l.ax-(p.a.toe-p.a.heel)*.5*l.scale;
      const roll=ease(-.25,.1,l.angle);
      const contactX=x+span*(roll-.61)*.65;
      shadow(x+21,l.floor-1,span*1.13,12,.32*(1-sat(height/60)));
      shadow(x,l.floor+2,span*.83,9,.49*(1-sat(height/32)));
      shadow(contactX,l.floor+1,span*(.66-.65*abs(l.angle)),4.6,.63*(1-sat(height/10)));
    }
  }
  function leg(p,l){
    const {a,index:i}=p,near=l.side===1;
    const bone=skin(a.hip,a.knee,a.ankle,[l.px,l.py],[l.kx,l.ky],[l.ax,l.ay],34);
    const shoeAt=around(...a.ankle,l.ax,l.ay,l.angle-a.pitch);
    const shoe=(x,y)=>{const [u,v]=shoeAt(x,y);return [mix(l.ax,u,l.scale),mix(l.ay,v,l.scale)]};
    const light=near?1:.882;
    surface(atlas[0][i],(x,y)=>{
      let [bx,by]=bone(x,y);
      const t=ease(a.ankle[1]-52,a.ankle[1]+4,y);
      const top=1-ease(a.hip[1]+12,a.hip[1]+99,y);
      if(top>0){
        const spread=near||i===1?0:i===0?-34:-30;
        bx=mix(bx,x+p.hx-a.x+spread,top);by=mix(by,y+p.hy-a.y,top);
      }
      const v=blend([bx,by],shoe(x,y),t);
      return [v[0],v[1],l.side*6*sin(Math.PI*sat((y-a.hip[1])/(a.ankle[1]-a.hip[1]))),1+.026*cos(p.r)*l.side];
    },light);
    surface(atlas[1][i],shoe,light);
  }
  function torso(p,x,y) {
    const {a,hx,hy,r,turn,index:i}=p;
    const k=ease(a.shoulder-30,a.y,y);
    const chest=ease(a.shoulder-55,a.shoulder,y);
    const roll=p.tilt*(1-k),depth=(x-a.x)*turn*(k*2-1)*chest;
    // Project the opposing shoulder and hip rotations into the 30° view.
    const dx=(3.2*sin(r+.5)-3.8*sin(r-.23))*(1-k)+roll*(a.shoulder-y)*.33-depth*across;
    const dy=(hy-a.y)+(y-a.y)*(p.scale-1)+roll*(x-a.x)*(.29+.51*chest);
    let u=hx+(x-a.x)*p.scale+dx,v=y+dy;
    const head=1-ease(a.eye[1]+32,a.shoulder-6,y);
    if(head>0){
      const [lookX,lookY]=p.head;
      const pitch=.008*sin(2*r-.74)+.009*p.drift[1]+.007*lookY;
      u+=head*(lookX*1.55+p.drift[0]-.50*dx-pitch*(y-a.eye[1]));
      v+=head*(lookY*1.5+pitch*(x-a.eye[0])-.73*p.bob+.38*sin(2*r-.67));
    }
    // Periodic delays keep the trailing cloth in phase across the loop.
    const rate=tau*a.cycles/7.5;
    const lag=r-.11*rate;
    if(i===1){
      const hem=ease(475,670,y);
      const edge=sat((x-720)/200),sweep=lag+.26*(edge-.5);
      const knees=mix(p.legs[0].kx,p.legs[1].kx,edge)-hx;
      u+=hem*(4.8*sin(sweep)+1.9*cos(sweep*2+x*.016)+.07*knees);
      v+=hem*(2.6*cos(sweep*2+x*.03)-4.3*cos(sweep)**2);
      const ruffle=ease(595,674,y);
      v+=ruffle*2.4*sin(2*sweep-(x-818)*.041-.35*ruffle);
    }
    if(i===0){
      const crown=(1-ease(33,70,y))*ease(375,433,x);
      v+=crown*.92*sin(2*(r-.063*rate));
    }else{
      const hair=ease(a.eye[0]+48,a.eye[0]+(i===1?133:191),x)*(1-ease(a.shoulder+15,a.shoulder+73,y));
      const wave=r-(.048+.032*hair)*rate;
      u+=hair*(2.4*sin(wave+y*.011)+1.6*sin(wave*2));
      v+=hair*(2.8*sin(wave*2+x*.033)+1.3*sin(wave*2-.57));
    }
    if(i===1&&y<235)v+=1.8*sin(r)*sat((x-830)/50);
    if(i===2){
      const jacket=ease(388,515,y)*ease(1193,1281,x);
      const swing=lag-.24*jacket;
      u+=jacket*(3.1*sin(swing)+2.3*sin(2*swing));
      v+=jacket*3.1*cos(2*swing);
      const scarf=ease(197,277,y)*(1-ease(273,300,y))*(1-sat(abs(x-1163)/38));
      u+=scarf*(2.3*sin(lag)+1.4*sin(2*lag));
    }
    return [u,v,depth];
  }
  function draw(frame,mode='blue') {
    const W=canvas.width,H=canvas.height,t=cyc(frame/180);
    const blue=mode==='blue';
    const size=blue?min(W/1672,H/941):min(H*.000988,W*.000550);
    const baseline=blue?H/2+(875-470.5)*size:H*.904;
    const center=blue?W*.50:W*(mode==='ar'?.324:.676);
    const lens=blue?camD:max(camD,(W-center)/size*1.6,center/size*.96);
    const actors=poseAt(frame,lens);
    sx=2*size/W;sy=-2*size/H;ox=2*center/W-1-sx*cx;oy=1-2*baseline/H-sy*floorY;
    gl.viewport(0,0,W,H);gl.uniform3f(lids,blink(0,t*6),blink(1,t*6),blink(2,t*6));
    for(const actor of actors){
      pupils[2*actor.index]=actor.gaze[0]+actor.drift[0]-1.45*actor.turn;
      pupils[2*actor.index+1]=actor.gaze[1]+actor.drift[1]-.014*actor.bob;
    }
    gl.uniform2fv(glance,pupils);
    if(blue){gl.clearColor(0,71/255,187/255,1);gl.clear(gl.COLOR_BUFFER_BIT)}
    else{
      gl.uniform1f(focal,lens);
      gl.uniform1f(scroll, cyc(frame / 900));
      quad(-1,1,2,-2,-center/(size*lens),((floorY-eyeY)*size-baseline)/(size*lens),W/(size*lens),H/(size*lens),1);
      send(0);actors.forEach(ground);send(1);
    }
    const [p,c,m]=actors;
    // Each pair gets one shared grip. Lag is expressed in phase so pause,
    // frame skips and wraparound cannot accumulate spring error.
    // At passing, lift each joined pair slightly toward the child's shoulder.
    const give=sin(c.r-.26)**2;
    const wristY=c.bob*.29+1.4*sin(2*c.r-.73)-3.2*give;
    const L=[671+together*.48+5.1*sin(p.r-.41)+2.6*sin(c.r-.53)+1.6*give,511+p.bob*.27+wristY];
    const R=[956-together*.50+5.1*sin(m.r+.21)+2.6*sin(c.r-.53)-1.6*give,521+m.bob*.27+wristY];
    const carry=[355+together-20*cos(p.r-.29),468+p.bob*.54-3.6*cos(p.r-.29)-1.2*cos(2*p.r-.58)];
    const free=[1268-together+26*cos(m.r-.32),553+m.bob*.51-6*cos(m.r-.32)-1.8*cos(2*m.r-.64)];
    const delta=(a,b)=>[a[0]-b[0],a[1]-b[1]];
    const shift=(a,b)=>[a[0]+b[0],a[1]+b[1]];
    const lh=delta(L,[638,493]),rh=delta(R,[1007,504]);
    const shoulder=(who,x,y,side)=>{const [u,v]=torso(who,x,y);return [u+side*6*cos(who.r+.2),v]};
    const arm0=arm([381,209],[350,341],[268,474],shoulder(p,381,209,-1),carry,1,.98);
    const arm1=arm([776,348],[709,443],[652,485],shoulder(c,776,348,-1),shift([652,485],lh),-1,.936);
    const arm2=arm([1120,250],[1067,394],[1015,491],shoulder(m,1120,250,-1),shift([1015,491],rh),-1,1.025);
    const arm3=arm([537,215],[578,334],[636,478],shoulder(p,537,215,1),shift([636,478],lh),1,.995);
    const arm4=arm([863,354],[924,449],[992,500],shoulder(c,863,354,1),shift([992,500],rh),1,.938);
    const arm5=arm([1254,242],[1298,391],[1341,544],shoulder(m,1254,242,1),free,1,.99);
    for(const who of actors){leg(who,who.legs[0]);leg(who,who.legs[1])}
    surface(atlas[3][0],(x,y)=>blend(torso(p,x,y),arm0(x,y),ease(226,340,y)));surface(atlas[3][1],arm1);surface(atlas[3][2],(x,y)=>blend(torso(m,x,y),arm2(x,y),ease(232,335,y)));
    for(const who of actors){
      const {index:i}=who;
      surface(atlas[2][i],(x,y)=>torso(who,x,y),1,(x,y)=>i===1?1:1-ease(i===2?517:475,i===2?557:515,y));
    }
    surface(atlas[3][2],(x,y)=>blend(torso(m,x,y),arm2(x,y),ease(232,335,y)),.97,(x,y)=>ease(366,395,y));
    surface(atlas[4][0],arm3,1,(x,y)=>ease(176,219,y));
    surface(atlas[4][1],arm4,1,(x,y)=>ease(340,367,y));
    surface(atlas[4][2],arm5,1,(x,y)=>ease(204,256,y));
    surface(atlas[5][0],(x,y)=>shift([x,y],lh));
    surface(atlas[5][1],(x,y)=>shift([x,y],rh));
    const grip=arm0(268,474);
    const bagPhase=p.r-.29-.16*tau*p.a.cycles/7.5;
    const pivot=around(268,474,...grip,.084*cos(bagPhase)+.009*sin(2*bagPhase)-.003);
    const sway=sin(bagPhase-.43),load=cos(bagPhase)**2;
    surface(satchel,(x,y)=>{
      const lip=ease(501,526,y)*(1-ease(526,577,y));
      const depth=ease(474,708,y);
      return pivot(x+3.4*depth*sway-(x-262)*lip*.023*load,y+1.7*lip*load);
    });
    surface(palm,arm0,1,(_,y)=>1-ease(484,497,y));
    send(2);
  }
  return {draw,dispose(){
    for(const tex of textures)gl.deleteTexture(tex);
    gl.deleteBuffer(buff);gl.deleteBuffer(indices);gl.deleteProgram(program);
  }};
}
