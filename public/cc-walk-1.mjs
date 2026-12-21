// Project the original family portrait on three articulated meshes and a separate street.
const outline={
  "man": "M464 37 Q485 36 496 54 Q509 60 511 78 L509.5 80 Q512 85 507 94 L507.5 102 Q516 115 507.5 140.8 Q519 141 531 160 L549 169 Q574 177 595 186 Q612 207 612.5 278 L612 306 Q616 311 612.5 317 Q617 327 611.5 333 Q615.5 338 611 345 Q615 349 611 355 Q611 359 610.5 385 L610 437 L608 457 Q611 470 607.5 479 Q607 492 605 496 Q608 503 607.5 506 L587.5 524 L580.5 518 Q578 530 572 528.8 Q568 529 570 522 Q568 513 570 503 Q563 500 568 494 L572 493 Q574 485 583 475 Q580 462 585 460 Q578 427 571 390 Q568 386 570 382 L564 384 L561 385 L566 408 L565 410 Q578 430 576.5 442 Q575.5 450 568 466 Q563 516 552.5 562 L547.7 580 L541 602 L537 614 Q540 624 533 635 Q528 639 530 648 Q520 681 514 812 L436 812 Q428 700 424.5 659 Q429 637 429 602 L421 592 Q418 587 419.5 566 Q400 490 397 452 Q391 418 405 411 L399.5 413 Q399.5 394 405 380 L400 380 Q394 374 404 362 L398 360 L397 369 L394 370 L387.5 394 L385 395 Q361 439 358 461 Q366 472 358 486 Q359 514 352.5 512 L363.1 548.5 L383.3 548.8 L383.1 695 L358 701.4 L282.2 689.3 L312.6 541.7 L327.5 545 L336 512 Q333 512 331 504 L324 493 Q322 490 332 471 L337.5 459.5 L339.5 457 L346 381 L345 377 L350.5 354 Q347 350 351.8 345 Q347 339 352.5 336 Q349 330 354 328 Q349 316 359 313 Q350 306 360 304 Q354 297 360 287 L359.4 278 L366 253 Q366 226 378 201 Q384 195 406 186 L439 166 Q445 152 450 153 L448.5 144 Q439 144 439 136 L432 132 L432 126 Q414 111 416 88 Q418.5 69 428 59 Q435 47 449 44 Q455 37 464 37 Z M403.5 334.5 L407.7 334.6 L403.5 342 Z M559 338 Q555 352 566 362 L565 366 Q552 356 559 338 Z M340 489 Q343 491 347 490 Q348 499 341 499 Z M329.2 546 L341.5 503 L334.3 547 Z M339.2 547 L343 514 L351.8 547 Z M354.8 547 L347.7 515 L361.2 548 Z",
  "girl": "M642 245 Q643 230 663 217 Q686 202 707 213 Q734 204 757 227 Q779 253 769.5 280 Q780 286 776 302 Q791 304 788 310 Q794 314 786 322 Q798 336 785 349 Q800 351 802 402 L807 430 Q818 432 814 445 Q822 446 820 459 L821.5 475 L822 492 L833 510 Q840 518 848 523 Q848 530 843 532 Q840 542 834.5 542 L830 539 Q822 539 821 534 Q817 531 819 523 Q809 511 817 504 L801 489 L797.5 489 Q786 483 788 475 Q775 469 773 449 Q769 430 772 410 Q768 421 769.5 447 L778 477 L785 510 Q801 528 809 585 Q816 590 822 613 L832.9 644.5 L820 648.7 L820 651 L795.7 656 L796.5 660 Q788 664 777 662.5 L751.5 667 Q755.5 699 749 812 L710 812 Q708 712 712 679 L709 684.5 Q710 701 703 812 L676 812 Q665 700 672 670 L671 652 Q655 651 642.5 646 L642.3 639.9 L630 639.7 Q627 645 610 639 L610 631 Q587 629 576.8 618.5 Q597 578 613.8 560 L628 521 L639 504 L652 477 L663.5 454.5 L667.9 444 Q665 441 665 435 L661.5 449 L655 457.5 L650.5 458 L649 469 L645 472 Q643 482 635 479.6 L627 486.5 L617 499 Q622 506 618 511 Q617 522 612 522 Q610 528 603 530 Q599 541 584 533 L583 527 L579 521 L580 513 L591 502 L603 477 L610 461 Q602 452 610.5 450.5 Q609 434 619 437.5 L619.5 431 Q619 427 626 425 L629 405 Q619 398 628 390 Q613 384 628 370 Q620 367 626 356 Q623 349 629 344 Q619 326 633 324 Q612 309 614 287 Q615.5 262 642 245 Z",
  "woman": "M855 56 Q860 54 867 56 Q871 50 886 57 Q906 61 927 99 Q946 112 931 149 Q937 150 947 165 L957 176 L1007 187 Q1017 184 1021 234 Q1031 267 1025 291 Q1036 289 1034 298 Q1044 299 1038 309 Q1043 314 1039 319 Q1044 323 1041 329 Q1046 332 1043 339 Q1042 346 1044.5 353 L1045 364 Q1051 406 1060 429 L1062 437 L1075 459 Q1083 467 1078 470 L1077 483 L1072 490 L1088.5 526.5 L1110.5 522.5 L1148 668.7 L1091 686 L1043.3 691.8 L1032.4 536.8 L1045.8 535.4 L1057.5 491 Q1051 496 1051 485 L1049 470 Q1043 463 1045 441 Q1043 417 1013 375 L1019.8 394.7 L1031 439 L1044 482 L1016.5 491.6 Q1008 551 974 667 Q989 704 996 812 L861 812 Q870 702 886.5 665 Q859 555 857 525.5 Q850 537 846 525 Q837 532 825 519 L818 511 L818.5 488 L820.7 466 L817 404 Q810 397 817 387 Q812 380 814 372 Q810 364 814 356 Q808 351 815 346 Q807 341 815 334 Q807 329 814 318 L812.5 249 Q805 257 811 268 Q797 254 809 240 Q814 232 814 215 Q807 212 805 234 Q799 223 811 204 Q814 198 815 181 Q790 194 799 220 Q789 194 809 181 Q795 183 780 196 Q798 181 813 173 Q811 161 829 132 L832 111 Q825 101 831 93 Q824 87 833 81 Q831 71 845 63 L849 63 Z M1059 494 L1047.8 535 L1054.4 534 Z M1061.8 496 L1056.1 531 L1069.5 531 Z M1064.5 497 L1071.7 530.8 L1077.7 529 Z M1070 491 L1080 528.6 L1086.6 527.6 Z"
};
const vertex=`precision highp float;
attribute vec2 p;
attribute vec4 profile;
uniform float person,clock;
uniform vec2 size,origin;
varying vec2 uv,altUV;
varying float light,cloth;
const float D=1840.;
mat2 rot(float a){return mat2(cos(a),sin(a),-sin(a),cos(a));}
vec2 project(vec2 point,float z,vec2 center){
  return center+(point-center)*(D/(D-z));
}
void main(){
  uv=(p-origin)/size;
  light=1.;cloth=0.;altUV=uv;
  vec2 s=p;
  float loop=clock;
  if(person<0.){
    s=vec2(1086.,362.)+(s-vec2(1086.,362.))*1.009;
    s.y+=.74*sin(26.*loop+.3);
  }else if(person>2.5){
    bool man=person<4.5;
    bool back=person==4.||person==6.;
    float direction=back?1.:-1.;
    float angle=man?13.*loop:14.*loop+2.61;
    float beat=cos(angle)*(-direction);
    float passing=sin(angle)*(-direction);
    float lean=sin(angle-.60)*(man?4.1:3.8);
    float rise=cos(2.*angle-.21)*(man?3.8:3.3);
    float start=man?480.:495.;
    float hipY=man?444.:427.;
    float legHeight=max(0.,p.y-hipY);
    float thigh=min(legHeight,man?167.:174.);
    float shank=legHeight-thigh;
    float loadKnee=.095+.08*max(0.,passing);
    float swingKnee=.67*pow(max(0.,-passing+.05),2.);
    float hipAngle=.075+.31*beat-.13*passing;
    float shinAngle=hipAngle-loadKnee-swingKnee;
    float depth=thigh*sin(hipAngle)+shank*sin(shinAngle);
    float radius=p.x*2.-1.;
    float blend=smoothstep(start,start+104.,p.y);
    // Surface coordinates follow the two trouser seams, even when the knees overlap.
    vec2 range=profile.xy;
    uv=vec2(mix(range.x,range.y,p.x)/2172.,(min(p.y,722.)-.38*max(0.,p.y-722.))/724.);
    float rearWidth=man?mix(76.,65.,smoothstep(495.,672.,p.y)):mix(77.,78.,smoothstep(500.,675.,p.y));
    float w=range.y-range.x;
    if(back)w=mix(w,rearWidth,smoothstep(start,625.,p.y));
    float frontX=man?451.:903.;
    float backX=man?524.:974.;
    float center=mix(.5*(range.x+range.y),back?backX:frontX,blend);
    float track=smoothstep(start,790.,p.y);
    float inward=track*((man?5.:6.)+(man?15.:19.)*beat*beat+2.*beat);
    float advance=depth*(man?.086:.099);
    float joinWidth=(man?5.8:2.)*(1.-blend);
    float x=center+.5*(w+joinWidth)*radius+direction*.35*joinWidth-direction*inward+advance*blend;
    float y=hipY+thigh*cos(hipAngle)+shank*cos(shinAngle);
    vec2 q=project(vec2(x,y),depth*blend,vec2(man?484.:931.,339.));
    s=vec2(q.x+lean,mix(p.y,q.y,blend)+rise);
    light=1.+blend*((back?.10:-.035)+.082*beat+.018*(1.-radius*radius));
    if(back){
      // The concealed calf uses the facing trouser fabric in the same light.
      cloth=smoothstep(man?545.:522.,man?673.:608.,p.y);
      altUV=vec2(mix(profile.w,profile.z,p.x)/2172.,(min(p.y,722.)-.38*max(0.,p.y-722.))/724.);
    }
    s.x+=2.7*sin(2.*loop+.42);

  }else{
    bool m=person<.5, kid=person>.5&&person<1.5;
    float phase=kid?16.*loop+.48:m?13.*loop:14.*loop+2.61;
    float swing=cos(phase), lift=cos(2.*phase-.21);
    vec2 hip=m?vec2(484.,450.):kid?vec2(717.,464.):vec2(931.,419.);
    vec2 neck=m?vec2(484.,166.):kid?vec2(717.,337.):vec2(912.,180.);
    vec2 rel=p-hip;
    vec2 walk=vec2((kid?3.1:m?4.1:3.8)*sin(phase-.60),(kid?3.1:m?3.8:3.3)*lift);
    float turn=.071*cos(phase-.18);
    float torso=1.-smoothstep(hip.y-142.,hip.y+4.,p.y);
    float head=1.-smoothstep(neck.y-28.,neck.y+18.,p.y);
    float yaw=mix(-turn,turn,torso)*(1.-.82*head);
    float tilt=.005*sin(phase-.83);
    vec2 body=rot(tilt)*(p-hip)+hip;
    body.x=hip.x+(body.x-hip.x)*cos(yaw);
    body=project(body,-rel.x*sin(yaw),vec2(hip.x,342.));
    body+=walk;
    vec2 headPoint=p+vec2(.48*walk.x,.43*walk.y-.33*cos(phase*2.+.54));
    s=mix(body,headPoint,head);
    // Alternating hip flexion and delayed knee flexion, perspective foreshortening.
    float seam=m?490.+.048*(p.y-475.):kid?709.:937.-.139*(p.y-500.);
    float lr=smoothstep(seam-27.,seam+27.,p.x);
    float gait=mix(1.,-1.,lr);
    float stride=gait*swing;
    float bend=max(0.,gait*sin(phase+1.35));
    float a=stride*(kid?.28:.315);
    float leg=max(0.,p.y-hip.y);
    float thigh=min(leg,kid?163.:179.);
    float shin=leg-thigh;
    float knee=a-.55*bend;
    float forward=thigh*sin(a)+shin*sin(knee);
    vec2 legPoint=vec2(p.x,hip.y+thigh*cos(a)+shin*cos(knee));
    legPoint.x+=forward*(m?.092:kid?.105:.118)+gait*leg*.012*cos(phase);
    legPoint.x-=leg*gait*(kid?.019:m?.049:.067)*(.5-.5*swing);
    legPoint=project(legPoint,forward,vec2(hip.x,380.))+walk;
    float trouser=0.;
    if(kid){
      // The hem trails the hips and ripples with the leading knee.
      float hem=smoothstep(433.,645.,p.y);
      s.x+=hem*(4.6*sin(phase-.94)+1.5*sin(phase*2.+p.x*.031));
      s.y+=hem*(2.3*sin(phase+p.x*.019)+.015*rel.x*cos(phase));
      trouser=smoothstep(628.,684.,p.y);
    }
    s=mix(s,legPoint,trouser);
    light+=.045*trouser*stride;
    if(!kid){
      // Keep outer jacket and shirt edges on the torso above the hips.
      if(!m && p.x>948.)s=mix(s,body,(1.-smoothstep(488.,527.,p.y))*smoothstep(952.,982.,p.x));
      // The outside arm follows its shoulder. The bag hangs from a freely swinging grip.
      float dir=m?-1.:1.;
      vec2 shoulder=m?vec2(395.,205.):vec2(989.,211.);
      vec2 grip=m?vec2(344.,499.):vec2(1062.,482.);
      float flex=dir*(m?.132:.109)*cos(phase-.14);
      float armZ=sin(flex)*(grip.y-shoulder.y);
      float follow=dir*(.031*cos(phase-.84)+.005*sin(2.*phase));
      vec2 wrist=vec2(grip.x+(m?1.45:1.15)*cos(phase-.19),shoulder.y+(grip.y-shoulder.y)*cos(flex))+walk;
      wrist=project(wrist,armZ,vec2(hip.x,340.));
      vec2 hanging=rot(follow)*(p-grip);
      hanging.x*=cos(.09*cos(phase-.86));
      vec2 bag=wrist+hanging*(D/(D-armZ-10.*cos(phase-.78)));
      vec2 arm=p+mix(walk,wrist-grip,smoothstep(shoulder.y,grip.y,p.y));
      vec2 outer=mix(arm,bag,smoothstep(grip.y-6.,grip.y+13.,p.y));
      float edge=m?399.-23.*smoothstep(340.,448.,p.y)+15.*smoothstep(484.,540.,p.y):1010.+34.*smoothstep(340.,469.,p.y)-21.*smoothstep(487.,531.,p.y);
      float outW=smoothstep(-6.,6.,(p.x-edge)*dir)*smoothstep(203.,330.,p.y);
      s=mix(s,outer,outW);
      light=mix(light,1.+.035*sin(phase+.14),outW);
      if(!m && p.y<274. && p.x<836.){
        float hair=(1.-smoothstep(796.,836.,p.x))*smoothstep(128.,222.,p.y);
        s.x-=hair*(2.7+2.2*sin(phase-1.1)+.68*sin(phase*2.));
      }
    }
    // One target per pair of hands, shared across both meshes.
    bool left=m||(kid&&p.x<710.);
    vec2 joint=left?vec2(593.,508.):vec2(836.,519.);
    float t=left?13.*loop:14.*loop+2.61;
    vec2 target=p+vec2(3.4*sin(t-.5),2.3*cos(t*2.-.21)+2.8*cos(t-.23)+.95*cos(32.*loop));
    float inner=kid?(left?1.-smoothstep(620.,666.,p.x):smoothstep(771.,816.,p.x)):
      (m?smoothstep(553.,580.,p.x):1.-smoothstep(852.,871.,p.x));
    float hand=(1.-smoothstep(36.,61.,abs(p.x-joint.x)))*smoothstep(413.,486.,p.y)*(1.-smoothstep(541.,574.,p.y));
    float hold=inner*smoothstep(kid?360.:259.,482.,p.y)*(1.-smoothstep(542.,568.,p.y));
    s=mix(s,target,max(hold,hand));
    s.x+=2.7*sin(2.*loop+.42);
  }
  gl_Position=vec4(s.x/1086.-1.,1.-s.y/362.,0.,1.);
}`;
const fragment=`precision highp float;
uniform sampler2D art;
uniform float person,clock;
varying vec2 uv,altUV;
varying float light,cloth;
// A repeated section of the shop wall moves away from a tracking camera.
// Wrap in world distance so the near windows pass faster than distant ones.
vec4 avenue(vec2 point){
  float x=point.x, y=point.y;
  float floorLine=677.-.18*x;
  float dist=4290./(4290.-x);
  float period=4290./3573.-4290./4279.;
  float phase=clock/6.283185307;
  float texZ=4290./4279.+period*fract((dist-4290./4279.)/period-2.*phase);
  float xx=4290.-4290./texZ;
  float floorSample=677.-.18*xx;
  float scale=dist/texZ;
  float yy=floorSample*pow(max(.00001,y/floorLine),clamp(scale*floorLine/floorSample,.90,1.11));
  float glass=1.-smoothstep(floorLine-3.,floorLine+2.,y);
  float fade=1.-smoothstep(1010.,1150.,x);
  vec4 shop=texture2D(art,vec2(xx/2172.,yy/724.));
  float distanceToJoin=min(xx-11.,717.-xx);
  shop.rgb=mix(vec3(.107,.15,.141),shop.rgb,smoothstep(.0,8.,distanceToJoin));
  vec4 street=texture2D(art,point/vec2(2172.,724.));
  if(glass<1. && x<1190.){
    float near=clamp((y-310.)/425.,0.,1.);
    float offset=phase*2.;
    vec2 tile=vec2(x+y*1.7,1./max(.42,near));
    vec2 wave=abs(2.*fract(vec2(tile.x/1770.,1.1*tile.y-offset))-1.);
    vec2 st=vec2(840.+845.*wave.x,552.+161.*wave.y);
    vec3 pavement=texture2D(art,st/vec2(2172.,724.)).rgb;
    street.rgb=mix(street.rgb,pavement*vec3(.91,.90,.91),.38*fade);
  }
  return mix(street,shop,fade*glass);
}
void main(){
  if(person<0.){gl_FragColor=avenue(uv*vec2(2172.,724.));return;}
  vec4 color=texture2D(art,uv);
  if(cloth>0.){
    vec4 facing=texture2D(art,altUV);
    facing.rgb*=vec3(.797,.774,.747);
    color=mix(color,facing,cloth);
  }
  gl_FragColor=vec4(color.rgb*light,color.a);
}`;

function buildScene(canvas,photo,street){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:false,depth:false,powerPreference:'low-power'});
  if(!gl)throw Error('No WebGL');
  const program=gl.createProgram();
  function attach(type,source){
    const s=gl.createShader(type);
    gl.shaderSource(s,source);gl.compileShader(s);
    if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);gl.deleteShader(s);
  }
  attach(gl.VERTEX_SHADER,vertex);attach(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const loc=name=>gl.getUniformLocation(program,name);
  const pos=gl.getAttribLocation(program,'p'),clock=loc('clock'),person=loc('person'),size=loc('size'),origin=loc('origin');
  gl.enableVertexAttribArray(pos);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  const buffers=[],textures=[],meshes=[];
  function buffer(target,data){
    const b=gl.createBuffer();buffers.push(b);gl.bindBuffer(target,b);gl.bufferData(target,data,gl.STATIC_DRAW);return b;
  }
  // Heights and horizontal texture intervals in the 2172 x 724 photograph.
  const pants=[
    [[480,405,489,565],[496,408,491,563],[522,411,490,559],[544,416,490,554],[562,421,491,552],[570,421,491,550],[586,423,492,547],[592,429,492,546],[608,431,493,542],[618,430,493,536],[627,429,492,535],[643,427,494,529],[660,426,499,528],[683,430,501,520],[722,435,503,515],[767,433,498,518],[812,430,498,523]],
    [[495,859,940,1014],[515,861,943,1010],[544,868,948,1005],[565,872,953,998],[582,877,957,994],[596,882,958,990],[609,884,960,986],[622,887,961,983],[637,890,963,979],[654,896,969,975],[676,900,976,981],[701,908,985,990],[722,913,990,995],[767,912,979,988],[812,907,977,990]]
  ];
  const profileLoc=gl.getAttribLocation(program,'profile');
  function mesh(id,left,width,name){
    const height=id<0?724:804;
    let source=id>2?photo:street;
    if(name){
      source=document.createElement('canvas');source.width=width;source.height=height;
      const ctx=source.getContext('2d');
      ctx.translate(-left,0);
      if(id===0||id===2){
        const cut=new Path2D();
        cut.rect(left,0,width,height);
        if(id===0)cut.rect(390,499,176,320);
        else cut.rect(855,514,166,300);
        ctx.clip(cut,'evenodd');
      }
      ctx.clip(new Path2D(outline[name]),'evenodd');
      ctx.drawImage(photo,0,0,2172,724);
      ctx.drawImage(photo,0,photo.naturalHeight-2,photo.naturalWidth,2,0,724,2172,80);
    }
    // One shared photograph texture for all four trouser meshes.
    const reuse=id>=4&&id<=6,texture=reuse?textures[1]:gl.createTexture();
    if(!reuse)textures.push(texture);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const field of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,field,gl.CLAMP_TO_EDGE);
    for(const field of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,field,gl.LINEAR);
    if(!reuse)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    const leg=id>2?pants[id<5?0:1]:null,back=id===4||id===6;
    const nx=leg?12:Math.ceil(width/(name?5:32)),ny=leg?leg.length-1:Math.ceil(height/(name?5:32));
    const curve=leg?new Float32Array((nx+1)*(ny+1)*4):null;
    const points=new Float32Array((nx+1)*(ny+1)*2),triangles=new Uint16Array(nx*ny*6);
    for(let y=0,k=0,v=0;y<=ny;y++)for(let x=0;x<=nx;x++){
      if(leg){
        const [row,a,c,d]=leg[y];
        curve.set(back?[c,d,a,c]:[a,c,a,c],v*2);
        points[v++]=x/nx;points[v++]=row;
      }else{points[v++]=left+x*width/nx;points[v++]=y*height/ny;}
      if(x<nx && y<ny){
        const a=y*(nx+1)+x,b=a+nx+1;
        triangles[k++]=a;triangles[k++]=b;triangles[k++]=a+1;
        triangles[k++]=a+1;triangles[k++]=b;triangles[k++]=b+1;
      }
    }
    const vertices=buffer(gl.ARRAY_BUFFER,points),indices=buffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
    const seam=leg?buffer(gl.ARRAY_BUFFER,curve):null;
    meshes.push(()=>{
      if(leg){gl.enableVertexAttribArray(profileLoc);gl.bindBuffer(gl.ARRAY_BUFFER,seam);gl.vertexAttribPointer(profileLoc,4,gl.FLOAT,false,0,0)}
      else gl.disableVertexAttribArray(profileLoc);
      gl.uniform1f(person,id);gl.uniform2f(size,width,height);gl.uniform2f(origin,left,0);
      gl.bindBuffer(gl.ARRAY_BUFFER,vertices);gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,indices);gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.drawElements(gl.TRIANGLES,triangles.length,gl.UNSIGNED_SHORT,0);
    });
  }
  mesh(-1,0,2172);
  for(const id of [3,4,5,6])mesh(id,0,2172);
  mesh(0,269,366,'man');mesh(2,760,410,'woman');mesh(1,562,304,'girl');
  if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('Texture initialization failed');
  return {
    draw(seconds){
      const tick=Math.floor(seconds*480)%7680;
      gl.viewport(0,0,canvas.width,canvas.height);
      const phase=tick*Math.PI*2/7680;
      gl.uniform1f(clock,phase);
      meshes[0]();
      const man=Math.cos(13*phase)>0,woman=Math.cos(14*phase+2.61)>0;
      meshes[man?2:1]();meshes[man?1:2]();meshes[woman?4:3]();meshes[woman?3:4]();
      meshes[5]();meshes[6]();meshes[7]();
    },
    dispose(){
      for(const b of buffers)gl.deleteBuffer(b);
      for(const t of textures)gl.deleteTexture(t);
      gl.deleteProgram(program);
    }
  };
}

// Preserve the original image as poster, accessible description and fallback.
const allowed=matchMedia('(min-width: 601px) and (prefers-reduced-motion: no-preference)');
let current=null,stopAt=null;
function attachHero(img){
  const host=img.closest('.cc-hero-media'),hero=host.closest('.cc-hero');
  let scene,frame=0,last=0,time=stopAt??0,paused=stopAt!==null,visible=false,loading=false,closed=false;
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  canvas.style.cssText='position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none;opacity:0;transition:opacity .28s ease';
  const button=document.createElement('button'),ar=hero.closest('.cc-home').lang==='ar';
  button.type='button';
  button.style.cssText='position:absolute;bottom:13px;'+(ar?'left':'right')+':14px;display:grid;place-items:center;width:34px;height:34px;z-index:3;cursor:pointer;background:rgba(37,36,34,.58);color:#fffcf2;border:1px solid rgba(255,252,242,.52);border-radius:50%;padding:0';
  function label(){
    button.setAttribute('aria-label',paused?(ar?'تشغيل الحركة':'Play animation'):(ar?'إيقاف الحركة مؤقتًا':'Pause animation'));
    button.innerHTML='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 16 16" fill="currentColor"><path d="'+(paused?'M4 2L14 8L4 14Z':'M3 2h3.5v12H3zM9.5 2H13v12H9.5z')+'"/></svg>';
  }
  function sync(){
    cancelAnimationFrame(frame);last=0;
    if(scene&&visible&&!paused&&!closed&&!document.hidden)frame=requestAnimationFrame(animate);
  }
  function animate(now){
    if(closed)return;
    if(last)time+=Math.min(100,now-last)/1000;
    last=now;scene.draw(time);
    if(canvas.style.opacity==='0')canvas.style.opacity='1';
    frame=requestAnimationFrame(animate);
  }
  function resize(){
    const style=getComputedStyle(img);
    canvas.style.objectPosition=style.objectPosition;
    canvas.style.transform=style.transform;
    const width=Math.min(2172,Math.ceil(Math.max(host.clientWidth,host.clientHeight*3)*Math.min(devicePixelRatio,1.5)/3)*3);
    if(width>0&&width!==canvas.width){canvas.width=width;canvas.height=width/3;if(scene)scene.draw(time)}
  }
  const ro=new ResizeObserver(resize);
  const io=new IntersectionObserver(entries=>{
    visible=entries[entries.length-1].isIntersecting;
    if(visible&&!loading&&!scene&&!closed)void init();
    sync();
  });
  function close(){
    closed=true;cancelAnimationFrame(frame);
    ro.disconnect();io.disconnect();document.removeEventListener('visibilitychange',sync);
    canvas.remove();button.remove();scene?.dispose();scene=null;
  }
  async function init(){
    loading=true;
    try{
      const background=new Image();
      background.decoding='async';background.fetchPriority='low';
      background.src='/cc-street-1.webp';
      await Promise.all([background.decode(),img.decode()]);
      if(closed||!allowed.matches||!host.isConnected||img.naturalWidth<600)return;
      resize();scene=buildScene(canvas,img,background);
      canvas.addEventListener('webglcontextlost',close,{once:true});
      host.append(canvas);label();hero.append(button);
      button.onclick=event=>{
        event.preventDefault();event.stopPropagation();
        paused=!paused;stopAt=paused?time:null;label();sync();
        if(paused)scene.draw(time);
      };
      if(paused){scene.draw(time);canvas.style.opacity='1'}
      ro.observe(host);
      document.addEventListener('visibilitychange',sync);sync();
    }catch{close()}
    finally{loading=false}
  }
  io.observe(host);
  return {img,close};
}
function connect(){
  if(current&&(!current.img.isConnected||!allowed.matches)){current.close();current=null}
  if(current||!allowed.matches||navigator.connection?.saveData)return;
  // The toolbar effect runs after React hydrates Discovery, including on desktop.
  if(!document.documentElement.style.getPropertyValue('--mobile-toolbar-height'))return;
  const img=document.querySelector('.cc-home .cc-hero-media picture img[src*="cairo-shopping-family.webp"]');
  if(img)current=attachHero(img);
}
allowed.addEventListener('change',connect);
const watcher=new MutationObserver(()=>{if(current?.img.isConnected)return;connect()});
function start(){
  watcher.observe(document,{subtree:true,childList:true});
  watcher.observe(document.documentElement,{attributes:true,attributeFilter:['style']});
  connect();
}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});
else start();
