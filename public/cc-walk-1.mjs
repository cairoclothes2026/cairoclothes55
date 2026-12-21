// Project the original family portrait on three articulated meshes and a separate street.
const outline={
  "man": "M464 37 Q485 36 496 54 Q509 60 511 78 L509.5 80 Q512 85 507 94 L507.5 102 Q516 115 507.5 140.8 Q519 141 531 160 L549 169 Q574 177 595 186 Q612 207 612.5 278 L612 306 Q616 311 612.5 317 Q617 327 611.5 333 Q615.5 338 611 345 Q615 349 611 355 Q611 359 610.5 385 L610 437 L608 457 Q611 470 607.5 479 Q607 492 605 496 Q608 503 607.5 506 L587.5 524 L580.5 518 Q578 530 572 528.8 Q568 529 570 522 Q568 513 570 503 Q563 500 568 494 L572 493 Q574 485 583 475 Q580 462 585 460 Q578 427 571 390 Q568 386 570 382 L564 384 L561 385 L566 408 L565 410 Q578 430 576.5 442 Q575.5 450 568 466 Q563 516 552.5 562 L547.7 580 L541 602 L537 614 Q540 624 533 635 Q528 639 530 648 Q520 681 514 812 L436 812 Q428 700 424.5 659 Q429 637 429 602 L421 592 Q418 587 419.5 566 Q400 490 397 452 Q391 418 405 411 L399.5 413 Q399.5 394 405 380 L400 380 Q394 374 404 362 L398 360 L397 369 L394 370 L387.5 394 L385 395 Q361 439 358 461 Q366 472 358 486 Q359 514 352.5 512 L363.1 548.5 L383.3 548.8 L383.1 695 L358 701.4 L282.2 689.3 L312.6 541.7 L327.5 545 L336 512 Q333 512 331 504 L324 493 Q322 490 332 471 L337.5 459.5 L339.5 457 L346 381 L345 377 L350.5 354 Q347 350 351.8 345 Q347 339 352.5 336 Q349 330 354 328 Q349 316 359 313 Q350 306 360 304 Q354 297 360 287 L359.4 278 L366 253 Q366 226 378 201 Q384 195 406 186 L439 166 Q445 152 450 153 L448.5 144 Q439 144 439 136 L432 132 L432 126 Q414 111 416 88 Q418.5 69 428 59 Q435 47 449 44 Q455 37 464 37 Z M403.5 334.5 L407.7 334.6 L403.5 342 Z M559 338 Q555 352 566 362 L565 366 Q552 356 559 338 Z M340 489 Q343 491 347 490 Q348 499 341 499 Z M329.2 546 L341.5 503 L334.3 547 Z M339.2 547 L343 514 L351.8 547 Z M354.8 547 L347.7 515 L361.2 548 Z",
  "girl": "M642 245 Q643 230 663 217 Q686 202 707 213 Q734 204 757 227 Q779 253 769.5 280 Q780 286 776 302 Q791 304 788 310 Q794 314 786 322 Q798 336 785 349 Q800 351 802 402 L807 430 Q818 432 814 445 Q822 446 820 459 L821.5 475 L822 492 L833 510 Q840 518 848 523 Q848 530 843 532 Q840 542 834.5 542 L830 539 Q822 539 821 534 Q817 531 819 523 Q809 511 817 504 L801 489 L797.5 489 Q786 483 788 475 Q775 469 773 449 Q769 430 772 410 Q768 421 769.5 447 L778 477 L785 510 Q801 528 809 585 Q816 590 822 613 L832.9 644.5 L820 648.7 L820 651 L795.7 656 L796.5 660 Q788 664 777 662.5 L752 666.7 L752 641.5 Q725 621 700 641 L706 649.5 L671 652 Q655 651 642.5 646 L642.3 639.9 L630 639.7 Q627 645 610 639 L610 631 Q587 629 576.8 618.5 Q597 578 613.8 560 L628 521 L639 504 L652 477 L663.5 454.5 L667.9 444 Q665 441 665 435 L661.5 449 L655 457.5 L650.5 458 L649 469 L645 472 Q643 482 635 479.6 L627 486.5 L617 499 Q622 506 618 511 Q617 522 612 522 Q610 528 603 530 Q599 541 584 533 L583 527 L579 521 L580 513 L591 502 L603 477 L610 461 Q602 452 610.5 450.5 Q609 434 619 437.5 L619.5 431 Q619 427 626 425 L629 405 Q619 398 628 390 Q613 384 628 370 Q620 367 626 356 Q623 349 629 344 Q619 326 633 324 Q612 309 614 287 Q615.5 262 642 245 Z",
  "woman": "M855 56 Q860 54 867 56 Q871 50 886 57 Q906 61 927 99 Q946 112 931 149 Q937 150 947 165 L957 176 L1007 187 Q1017 184 1021 234 Q1031 267 1025 291 Q1036 289 1034 298 Q1044 299 1038 309 Q1043 314 1039 319 Q1044 323 1041 329 Q1046 332 1043 339 Q1042 346 1044.5 353 L1045 364 Q1051 406 1060 429 L1062 437 L1075 459 Q1083 467 1078 470 L1077 483 L1072 490 L1088.5 526.5 L1110.5 522.5 L1148 668.7 L1091 686 L1043.3 691.8 L1032.4 536.8 L1045.8 535.4 L1057.5 491 Q1051 496 1051 485 L1049 470 Q1043 463 1045 441 Q1043 417 1013 375 L1019.8 394.7 L1031 439 L1044 482 L1016.5 491.6 Q1008 551 974 667 Q989 704 996 812 L861 812 Q870 702 886.5 665 Q859 555 857 525.5 Q850 537 846 525 Q837 532 825 519 L818 511 L818.5 488 L820.7 466 L817 404 Q810 397 817 387 Q812 380 814 372 Q810 364 814 356 Q808 351 815 346 Q807 341 815 334 Q807 329 814 318 L812.5 249 Q805 257 811 268 Q797 254 809 240 Q814 232 814 215 Q807 212 805 234 Q799 223 811 204 Q814 198 815 181 Q790 194 799 220 Q789 194 809 181 Q795 183 780 196 Q798 181 813 173 Q811 161 829 132 L832 111 Q825 101 831 93 Q824 87 833 81 Q831 71 845 63 L849 63 Z M1059 494 L1047.8 535 L1054.4 534 Z M1061.8 496 L1056.1 531 L1069.5 531 Z M1064.5 497 L1071.7 530.8 L1077.7 529 Z M1070 491 L1080 528.6 L1086.6 527.6 Z"
};
const vertex=`precision highp float;
attribute vec2 p;
attribute vec4 profile;
uniform float person,clock;
uniform vec2 size,origin;
uniform vec4 joints;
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
  vec2 s=p;float zOrder=0.;
  float loop=clock;
  if(person<0.){
    s=vec2(1086.,362.)+(s-vec2(1086.,362.))*1.009;
    s.y+=.74*sin(26.*loop+.3);
  }else if(person==9.){
    // The shadowed underside of the skirt is visible between passing knees.
    float phase=16.*loop+.48;
    s.y=607.+p.y*.074-.00026*(p.x-747.)*(p.x-747.)+.115*(p.x-747.);
    s+=vec2(-3.6*sin(phase-.16)+2.7*sin(2.*loop+.42),3.1*cos(2.*phase-.21));
    s.x+=3.5*sin(phase-.94)+1.1*sin(phase*2.+p.x*.031);
    s.y+=2.2*sin(phase+p.x*.019)+.018*(p.x-717.)*cos(phase);
    uv=vec2(p.x,563.+p.y*.064)/vec2(2172.,724.);
    light=.53+.082*sin(.19*p.x+.6);
  }else if(person>2.5){
    bool child=person>6.5;
    bool man=person<4.5;
    bool right=person==4.||person==6.||person==8.;
    float side=right?1.:-1.;
    float angle=child?16.*loop+.48:man?13.*loop:14.*loop+2.61;
    float sway=-(child?3.6:man?5.5:4.8)*sin(angle-.16);
    float rise=cos(2.*angle-.21)*(child?3.1:man?3.8:3.3);
    float hip=child?475.:man?444.:427.;
    float shin=child?151.:man?194.:191.;
    float kneeLine=child?646.:man?608.:609.;
    float top=child?588.:man?480.:495.;
    float t=min(1.,(p.y-hip)/(kneeLine-hip));
    float f=max(0.,(p.y-kneeLine)/shin);
    float ramp=child?1.:smoothstep(top,top+86.,p.y);
    float radius=p.x*2.-1.;
    // Rig both sections at the actual knee. Blend only within the cuff of fabric at the joint.
    vec2 knee=joints.xy,ankle=joints.zw;
    vec2 line=knee*t+(ankle-knee)*f;
    float band=(p.y-kneeLine)/26.;
    line+=max(0.,1.-abs(band))*max(0.,1.-abs(band))*6.5*((ankle-knee)/shin-knee/(kneeLine-hip));
    float depth=line.y;
    float lock=ramp;
    float across=child?711.:man?486.:937.;
    float hipRadius=child?23.:man?41.:38.;
    float kneeRadius=child?19.:man?32.5:30.5;
    float ankleRadius=child?12.:man?19.:15.;
    float track=mix(hipRadius,kneeRadius,t)+f*(ankleRadius-kneeRadius);
    float heading=child?.068:man?.094:.113;
    float pivot=across+side*track+depth*heading;
    float width=profile.y-profile.x;
    if(child)width+=2.4*exp(-band*band)+1.4*sin(3.14159*clamp(f,0.,1.));
    float base=mix((profile.x+profile.y)*.5,pivot,ramp);
    if(!child){
      float w=right?(man?mix(76.,65.,smoothstep(495.,657.,p.y)):mix(78.,76.,smoothstep(497.,675.,p.y))):width;
      width=mix(width,w,ramp)+(man?5.2:2.)*(1.-ramp);
      base+=side*(man?1.9:.7)*(1.-ramp);
      // Keep each crease tied to the moving knee. The rear leg has its own seam.
      float fold=(right?-1.:1.)*sin(angle-.62);
      base+=.95*fold*exp(-band*band);
      width+=1.6*fold*exp(-band*band);
    }
    vec2 surfacePoint=vec2(base+.5*width*radius,hip+line.x);
    vec2 q=project(surfacePoint,depth*lock,vec2(across,323.));
    float centerLift=(man?3.25:child?1.8:2.6)*(1.-cos(2.*angle-.11));
    s=vec2(q.x+sway*max(0.,1.-f),mix(p.y,q.y-centerLift,lock)+rise);
    s.x+=2.7*sin(2.*loop+.42);
    // The depth test resolves each fragment, including a passing calf.
    zOrder=-(depth+.5*width*sqrt(max(0.,1.-radius*radius)))/480.;
    float seamY=min(p.y,722.)-.31*min(108.,max(0.,p.y-722.));
    if(child)seamY=clamp(664.+(p.y-664.)*.75,659.,719.);
    else seamY+=2.2*sin(angle-(right?3.14159:0.)-.3)*exp(-.4*band*band);
    uv=vec2(mix(profile.x,profile.y,p.x)/2172.,seamY/724.);
    float lit=smoothstep(-82.,96.,depth);
    float inside=max(0.,-side*radius);inside*=inside;
    light=1.+ramp*((lit-.54)*.18-.13*inside-.042*radius*radius);
    if(!child && right){
      cloth=smoothstep(man?541.:529.,man?649.:614.,p.y);
      altUV=vec2(mix(profile.w,profile.z,p.x)/2172.,(seamY-9.*cloth)/724.);
      light+=ramp*.116;
    }
    if(child){
      light*=right?.96:1.22;
      light*=mix(.79,1.,smoothstep(635.,681.,p.y));
    }
  }else{
    bool m=person<.5, kid=person>.5&&person<1.5;
    float phase=kid?16.*loop+.48:m?13.*loop:14.*loop+2.61;
    float swing=cos(phase), lift=cos(2.*phase-.21);
    vec2 hip=m?vec2(484.,450.):kid?vec2(717.,464.):vec2(931.,419.);
    vec2 neck=m?vec2(484.,166.):kid?vec2(717.,337.):vec2(912.,180.);
    vec2 rel=p-hip;
    vec2 walk=vec2(-(kid?3.6:m?5.5:4.8)*sin(phase-.16),(kid?3.1:m?3.8:3.3)*lift);
    float turn=.071*cos(phase-.18);
    float torso=1.-smoothstep(hip.y-142.,hip.y+4.,p.y);
    float head=1.-smoothstep(neck.y-28.,neck.y+18.,p.y);
    float yaw=mix(-turn,turn,torso)*(1.-.82*head);
    float tilt=-.004*sin(phase-.41);
    vec2 body=rot(tilt)*(p-hip)+hip;
    body.x=hip.x+(body.x-hip.x)*cos(yaw);
    body=project(body,-rel.x*sin(yaw),vec2(hip.x,342.));
    body+=walk;
    vec2 headPoint=p+vec2(.46*walk.x,.48*walk.y-.33*cos(phase*2.+.54));
    s=mix(body,headPoint,head);
    if(kid){
      float hem=smoothstep(436.,643.,p.y);
      s.x+=hem*(3.5*sin(phase-.94)+1.1*sin(phase*2.+p.x*.031));
      s.y+=hem*(2.2*sin(phase+p.x*.019)+.018*rel.x*cos(phase));
    }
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
    vec2 target=p+vec2(-2.7*sin(t-.38),2.3*cos(t*2.-.21)+2.8*cos(t-.23)+.95*cos(32.*loop));
    float inner=kid?(left?1.-smoothstep(620.,666.,p.x):smoothstep(771.,816.,p.x)):
      (m?smoothstep(553.,580.,p.x):1.-smoothstep(852.,871.,p.x));
    float hand=(1.-smoothstep(36.,61.,abs(p.x-joint.x)))*smoothstep(413.,486.,p.y)*(1.-smoothstep(541.,574.,p.y));
    float hold=inner*smoothstep(kid?360.:259.,482.,p.y)*(1.-smoothstep(542.,568.,p.y));
    s=mix(s,target,max(hold,hand));
    s.x+=2.7*sin(2.*loop+.42);
  }
  gl_Position=vec4(s.x/1086.-1.,1.-s.y/362.,zOrder,1.);
}`;
const fragment=`precision highp float;
uniform sampler2D art;
uniform float person,clock;
varying vec2 uv,altUV;
varying float light,cloth;
// A camera tracking backwards. View-space pixel coordinates use a 2172 x 724 plate.
vec3 streetSample(vec2 px){
  return texture2D(art,px/vec2(2172.,724.)).rgb;
}
vec4 avenue(vec2 point){
  float phase=clock/6.283185307;
  // A small circular camera drift gives distant objects parallax without a hard reset.
  vec2 principal=vec2(1750.,289.);
  vec2 track=vec2(10.4*sin(2.*clock)+2.1*sin(3.*clock),4.8*cos(2.*clock)+1.3*sin(3.*clock));
  vec2 view=vec2(1086.,362.)+(point-vec2(1086.,362.))*.972+track;
  float x=view.x, y=view.y;
  float floorLine=677.-.18*x;
  float glass=1.-smoothstep(floorLine-3.,floorLine+2.,y);
  float wall=glass*(1.-smoothstep(1072.,1189.,x));
  vec3 color=vec3(0.);
  if(wall>0.){
    float dist=4290./(4290.-x);
    float period=4290./3573.-4290./4279.;
    float texZ=4290./4279.+period*fract((dist-4290./4279.)/period-2.*phase);
    float xx=4290.-4290./texZ;
    float floorSample=677.-.18*xx;
    float scale=dist/texZ;
    float yy=floorSample*pow(max(.00001,y/floorLine),clamp(scale*floorLine/floorSample,.90,1.11));
    color=streetSample(vec2(xx,yy));
    float distanceToJoin=min(xx-11.,717.-xx);
    color=mix(vec3(.107,.15,.141),color,smoothstep(0.,11.,distanceToJoin));
    if(wall>=1.)return vec4(color,1.);
  }
  // Keep planters and canopies coherent in the middle distance. Light filters through moving leaves.
  vec2 mid=principal+(view-principal)*(.982+.016*sin(clock+.7));
  float leaves=smoothstep(1280.,1550.,x)*(1.-smoothstep(90.,275.,y));
  mid+=leaves*vec2(1.9*sin(clock*7.+x*.017),1.5*cos(clock*5.+y*.021));
  vec3 street=streetSample(mid);
  if(x>1780.&&y<405.){
    // The row of trees on the opposite side recedes towards the same horizon.
    float side=smoothstep(1780.,1880.,x)*(1.-smoothstep(359.,405.,y));
    float z=1530./(1530.+x-1880.);
    float t=fract((z-1.)/.145-phase);
    float treeX=1884.+1530.*(1./(.855+.145*t)-1.);
    float slope=.00024*y*smoothstep(125.,342.,y);
    vec2 breeze=(mid-view)*.12;
    vec3 tree=streetSample(vec2(treeX,y+(x-treeX)*slope)+breeze);
    if(t<.12){
      float adjacent=1884.+1530.*(1./(1.+.145*t)-1.);
      vec3 overlap=streetSample(vec2(adjacent,y+(x-adjacent)*slope)+breeze);
      tree=mix(overlap,tree,smoothstep(0.,.12,t));
    }
    street=mix(street,tree,side);
  }
  float start=mix(floorLine-3.,max(351.,floorLine+32.),smoothstep(1050.,1180.,x));
  start+=35.*(smoothstep(1188.,1260.,x)-smoothstep(1340.,1394.,x));
  float ground=smoothstep(start,start+61.,y);
  if(ground>0.){
    // Unproject the pavers before translating along depth. Both sides of the street
    // move inwards and upwards, getting slower as they approach the horizon.
    float inv=541./max(150.,y-156.);
    vec2 plane=vec2((x-1740.)*inv,inv*581.-phase*688.);
    vec2 uv=abs(fract(plane/vec2(2620.,344.)+vec2(.435,.16))*2.-1.);
    vec3 concrete=streetSample(vec2(818.,544.)+vec2(1310.,172.)*uv);
    float shade=smoothstep(60.,1800.,x);
    vec3 pavement=concrete*mix(vec3(.86,.857,.87),vec3(1.11,1.10,1.10),shade);
    street=mix(street,pavement,.73*ground);
  }
  float sunlight=.046*sin(clock*3.+.0084*x+.006*y)+.015*sin(clock*7.+.023*x-.01*y);
  street*=1.+sunlight*smoothstep(1000.,1590.,x);
  return vec4(mix(street,color,wall),1.);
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


// A cycle starts at heel strike. Entries contain normalized time, forward ankle
// displacement, heel height and their derivatives. The planted ankle travels
// at the tracking camera's speed. The heel lifts before the swing begins.
const footPath=[
  [0,1,2,-2.2,-59],[.064,.744,0,-4,0],[.32,-.28,0,-4,0],
  [.414,-.656,1.7,-4,57],[.50,-1,11,-4,200],[.565,-1.217,31,-2.1,366],
  [.622,-1.26,54,.97,333],[.686,-1.068,67,5.15,0],
  [.756,-.522,55,9.6,-258],[.84,.357,32,10.35,-234],
  [.919,.982,14,4.65,-217],[.963,1.053,6.1,-.26,-151],[1,1,2,-2.2,-59]
];
function legPose(turn,id){
  const child=id>6,man=id<5;
  const upper=child?159:man?205:202,lower=child?151:man?194:191;
  const offset=id%2===0?.5:0;
  const t=(turn/(Math.PI*2)+offset)%1;
  let i=1;while(t>footPath[i][0])i++;
  const a=footPath[i-1],b=footPath[i],dt=b[0]-a[0],u=(t-a[0])/dt;
  const sample=k=>a[k]+(b[k]-a[k])*u*u*(3-2*u)+dt*u*(1-u)*((1-u)*a[k+2]-u*b[k+2]);
  const reach=child?89:man?115:106;
  const z=reach*sample(1);
  const stride=upper+lower,drop=stride-Math.sqrt(stride*stride-reach*reach);
  const y=stride-4-drop*(.5+.5*Math.cos(2*turn-.11))-sample(2)*(child?.77:1);
  // Intersection of two fixed-length bones in the forward/vertical plane.
  const distance=Math.hypot(y,z),along=(upper*upper-lower*lower+distance*distance)/(2*distance);
  const k=Math.sqrt(Math.max(0,upper*upper-along*along));
  return [(along*y-k*z)/distance,(along*z+k*y)/distance,y,z];
}

// One clock keeps feet, upper bodies and street in sync at half speed.
const ticksPerSecond=480, cycleTicks=32*ticksPerSecond;
function scenePhase(seconds){
  const tick=Math.floor(seconds*ticksPerSecond)%cycleTicks;
  return tick*Math.PI*2/cycleTicks;
}

function buildScene(canvas,photo,street){
  const gl=canvas.getContext('webgl',{alpha:false,antialias:true,depth:true,powerPreference:'low-power'});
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
    [[480,405,489,565],[496,408,491,563],[522,411,490,559],[544,416,490,554],[562,421,491,552],[570,421,491,550],[586,423,492,547],[592,429,492,546],[608,431,493,542],[618,430,493,536],[627,429,492,535],[643,427,494,529],[660,426,499,528],[683,430,501,520],[722,435,503,515],[767,433,498,518],[812,430,498,523],[916,434,495,522]],
    [[495,859,940,1014],[515,861,943,1010],[544,868,948,1005],[565,872,953,998],[582,877,957,994],[596,882,958,990],[609,884,960,986],[622,887,961,983],[637,890,963,979],[654,896,969,975],[676,900,976,981],[701,908,985,990],[722,913,990,995],[767,912,979,988],[812,907,977,990],[925,910,977,990]],
    [[579,677,711,749],[615,675,711,749],[637,674,711,750],[650,674,711,750],[664,673,711,750],[679,671,710,750],[691,670,709,751],[710,671,708,750],[724,675,708,748],[765,677,708,746],[830,676,708,747],[907,677,708,745],[968,677,708,745]]
  ];
  const profileLoc=gl.getAttribLocation(program,'profile'),joints=loc('joints');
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
    const reuse=id>=4&&id<=9,texture=reuse?textures[1]:gl.createTexture();
    if(!reuse)textures.push(texture);
    gl.bindTexture(gl.TEXTURE_2D,texture);
    for(const field of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,field,gl.CLAMP_TO_EDGE);
    for(const field of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])gl.texParameteri(gl.TEXTURE_2D,field,gl.LINEAR);
    if(!reuse)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,source);
    const leg=id>2&&id<=8?pants[id<5?0:id<7?1:2]:null,back=id===4||id===6||id===8;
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
  for(const id of [3,4,5,6,7,8])mesh(id,0,2172);
  mesh(0,269,366,'man');mesh(2,760,410,'woman');mesh(1,562,304,'girl');
  mesh(9,668,95);
  if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('Texture initialization failed');
  return {
    draw(seconds){
      gl.viewport(0,0,canvas.width,canvas.height);
      const phase=scenePhase(seconds);
      gl.uniform1f(clock,phase);
      meshes[0]();meshes[10]();
      gl.clear(gl.DEPTH_BUFFER_BIT);gl.enable(gl.DEPTH_TEST);
      for(let id=3;id<=8;id++){
        const turn=id<5?13*phase:id<7?14*phase+2.61:16*phase+.48;
        gl.uniform4fv(joints,legPose(turn,id));
        meshes[id-2]();
      }
      gl.disable(gl.DEPTH_TEST);
      meshes[7]();meshes[8]();meshes[9]();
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
    canvas.remove();button.remove();hero.style.removeProperty("--cc-hero-shade");scene?.dispose();scene=null;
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
      hero.style.setProperty('--cc-hero-shade','rgba(24,23,21,.63),rgba(24,23,21,.68) 36%,rgba(24,23,21,.55) 44%,transparent 57%');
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
