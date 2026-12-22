/**
 * A small WebGL2 path tracer with the game's orthographic camera, followed by an
 * edge-keeping denoise. It renders one set of lights into linear RGB.
 */
import { STRIDE } from "./scene.js";

const VERTEX = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;

const COMMON = `#version 300 es
precision highp float;precision highp int;
uniform vec2 R;uniform vec3 camC;uniform float camS;
const vec3 RT=vec3(.70710678,-.70710678,0.),UP=vec3(-.35355339,-.35355339,.8660254),FW=vec3(-.61237244,-.61237244,-.5);
float h1(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(h1(i),h1(i+vec3(1,0,0)),f.x),mix(h1(i+vec3(0,1,0)),h1(i+vec3(1,1,0)),f.x),f.y),mix(mix(h1(i+vec3(0,0,1)),h1(i+vec3(1,0,1)),f.x),mix(h1(i+vec3(0,1,1)),h1(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 org(vec2 px){vec2 q=(px-.5*R)/camS;return camC+RT*q.x+UP*q.y-FW*30.;}
`;

/**
 * Surface patterns by number: 0 plain, 1 brick, 2 floorboards, 3 paving, 5 water,
 * 6 panelling, 7 wall tiles, 9 road and grass, 10 leaves, 11 planks, 12 bark,
 * 13 roof gravel, 14 lamplit window, 16 cloth.
 */
const PATH = COMMON + `
uniform sampler2D P;uniform int N,frame;uniform vec3 sun,sunC,sky,hor;uniform float sunR;float gS,gR;
layout(location=0)out vec4 oC;layout(location=1)out vec4 oA;layout(location=2)out vec4 oN;
uint seed;float rnd(){seed=seed*747796405u+2891336453u;uint w=((seed>>((seed>>28u)+4u))^seed)*277803737u;return float((w>>22u)^w)/4294967296.;}
vec4 T(int i,int k){return texelFetch(P,ivec2(k,i),0);}
vec3 rot(vec4 q,vec3 v){return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v);}
float rbox(vec3 ro,vec3 rd,vec3 sz,float rad){vec3 m=1./rd,n=m*ro,k=abs(m)*(sz+rad);vec3 t1=-n-k,t2=-n+k;float tN=max(max(t1.x,t1.y),t1.z),tF=min(min(t2.x,t2.y),t2.z);if(tN>tF||tF<0.||tN<0.)return -1.;float t=tN;vec3 pos=ro+t*rd,s=sign(pos);ro*=s;rd*=s;pos*=s;pos-=sz;pos=max(pos.xyz,pos.yzx);if(min(min(pos.x,pos.y),pos.z)<0.)return t;
 vec3 oc=ro-sz,dd=rd*rd,oo=oc*oc,od=oc*rd;float r2=rad*rad;t=1e20;{float b=od.x+od.y+od.z,c=oo.x+oo.y+oo.z-r2,h=b*b-c;if(h>0.)t=-b-sqrt(h);}
 {float a=dd.y+dd.z,b=od.y+od.z,c=oo.y+oo.z-r2,h=b*b-a*c;if(h>0.){h=(-b-sqrt(h))/a;if(h>0.&&h<t&&abs(ro.x+rd.x*h)<sz.x)t=h;}}
 {float a=dd.z+dd.x,b=od.z+od.x,c=oo.z+oo.x-r2,h=b*b-a*c;if(h>0.){h=(-b-sqrt(h))/a;if(h>0.&&h<t&&abs(ro.y+rd.y*h)<sz.y)t=h;}}
 {float a=dd.x+dd.y,b=od.x+od.y,c=oo.x+oo.y-r2,h=b*b-a*c;if(h>0.){h=(-b-sqrt(h))/a;if(h>0.&&h<t&&abs(ro.z+rd.z*h)<sz.z)t=h;}}
 return t>1e19?-1.:t;}
float cone(vec3 o,vec3 d,vec3 s,out vec3 n){float h=s.z,m=.5*(s.x+s.y),k=(s.y-s.x)/(2.*h),best=1e20;float e=m+k*o.z;float a=dot(d.xy,d.xy)-k*k*d.z*d.z,b=dot(o.xy,d.xy)-k*d.z*e,c=dot(o.xy,o.xy)-e*e,q=b*b-a*c;
 if(q>0.&&abs(a)>1e-7){q=sqrt(q);for(int i=0;i<2;i++){float t=(-b+(i==0?-q:q))/a;float z=o.z+t*d.z;if(t>1e-4&&t<best&&abs(z)<h&&m+k*z>=0.){best=t;vec3 p=o+t*d;n=normalize(vec3(p.xy,-k*(m+k*z)));}}}
 for(int i=0;i<2;i++){float sg=i==0?1.:-1.;float t=(sg*h-o.z)/d.z;vec2 p=o.xy+t*d.xy;float r=i==0?s.y:s.x;if(t>1e-4&&t<best&&dot(p,p)<r*r){best=t;n=vec3(0,0,sg);}}
 return best>1e19?-1.:best;}
float isect(int i,vec3 ro,vec3 rd,out vec3 n){vec4 a=T(i,0),q=T(i,1),d=T(i,2);vec4 qi=vec4(-q.xyz,q.w);vec3 o=rot(qi,ro-a.xyz),v=rot(qi,rd);float t;
 if(a.w<.5){v=mix(v,vec3(1e-6),lessThan(abs(v),vec3(1e-6)));t=rbox(o,v,d.xyz,d.w);if(t<0.)return t;vec3 p=o+v*t;n=sign(p)*normalize(max(abs(p)-d.xyz,0.)+1e-9);}
 else if(a.w<1.5){float b=dot(o,v);vec3 cc=o-b*v;float br=max(d.x,d.y);if(dot(cc,cc)>br*br+d.z*d.z)return -1.;t=cone(o,v,d.xyz,n);if(t<0.)return t;}
 else{vec3 os=o/d.xyz,vs=v/d.xyz;float A=dot(vs,vs),b=dot(os,vs),c=dot(os,os)-1.,h=b*b-A*c;if(h<0.)return -1.;t=(-b-sqrt(h))/A;if(t<1e-4)return -1.;n=normalize((os+vs*t)/d.xyz);if(d.w>0.&&vn((ro+rd*t)*d.w)<.40)return -1.;}
 n=rot(q,n);return t;}
int trace(vec3 ro,vec3 rd,bool cam,out float t,out vec3 n){t=1e20;int id=-1;vec3 m;for(int i=0;i<N;i++){{vec4 ga=T(i,0);if(ga.w>2.5){vec4 d=T(i,2);vec3 oc=ro-ga.xyz;float b=dot(oc,rd),c=dot(oc,oc)-d.x*d.x;if(b*b<c||(c>0.&&b>0.))i+=int(d.y);continue;}}if(cam&&T(i,5).z>3.5)continue;float h=isect(i,ro,rd,m);if(h>1e-4&&h<t){t=h;id=i;n=m;}}return id;}
bool occl(vec3 ro,vec3 rd,float mx){vec3 m;for(int i=0;i<N;i++){{vec4 ga=T(i,0);if(ga.w>2.5){vec4 d=T(i,2);vec3 oc=ro-ga.xyz;float b=dot(oc,rd),c=dot(oc,oc)-d.x*d.x;if(b*b<c||(c>0.&&b>0.))i+=int(d.y);continue;}}float h=isect(i,ro,rd,m);if(h>1e-4&&h<mx&&mod(T(i,5).z,4.)<.5)return true;}return false;}
void pattern(int pt,vec3 p,inout vec3 n,inout vec3 a,vec3 c2){vec3 an=abs(n);vec2 u=an.z>.7?p.xy:an.y>an.x?p.xz:p.yz;bool top=an.z>.7;vec3 g3=vec3(vn(p*22.),vn(p*22.+9.),vn(p*22.+17.))-.5;
 if(pt==1&&!top){float r=floor(u.y/.085),x=u.x/.25+mod(r,2.)*.5;vec2 f=vec2(fract(x),fract(u.y/.085));vec2 d=min(f,1.-f)*vec2(.25,.085);float e=min(d.x,d.y)+.004*(vn(p*40.)-.5);float mo=smoothstep(.0075,.0045,e);float v=h1(vec3(floor(x),r,3.));a*=.72+.5*v;a=mix(a,a.grb*.9,.12*h1(vec3(r,floor(x),8.)));a*=.88+.26*fbm(p*30.);a=mix(a,c2*(.75+.4*fbm(p*20.)),mo*.8);a*=1.-.30*smoothstep(.45,.75,fbm(p*vec3(2.,2.,1.2)+3.));a*=1.-.35*smoothstep(.35,.0,p.z);n=normalize(n+.25*g3);gS=.02;gR=.7;return;}
 if(pt==2){float r=floor(p.y/.2);float x=p.x/1.7+h1(vec3(r,1,1))*5.;float v=h1(vec3(floor(x),r,5));a=mix(a,c2,v);float g=fbm(vec3(p.x*2.5+v*9.,p.y*42.,v*7.));a*=.8+.4*g;float s=max(smoothstep(.05,.0,fract(p.y/.2)),step(fract(x),.006));a*=1.-.5*min(s,1.);a*=1.-.16*fbm(p*2.5);gS=.045;gR=.28+.25*fbm(p*6.);n=normalize(n+.03*g3);return;}
 if(pt==6&&!top){a*=.66+.6*fbm(vec3(u.x*34.,u.y*2.5,floor(u.x/.22)*3.));a=mix(a,c2,step(fract(u.x/.22),.08));gS=.03;gR=.4;n=normalize(n+.03*g3);return;}
 if(pt==7&&!top){vec2 g=u/vec2(.26,.18),f=fract(g);float s=min(step(f.x,.05)+step(f.y,.07),1.);a=mix(a*(1.+.1*(h1(vec3(floor(g),1.))-.5)),c2,s*.6);gS=.05;gR=.15;return;}
 if(pt==3){vec2 g=floor(p.xy);float v=h1(vec3(g,2.));a=mix(a,c2,v*.8);vec2 f=abs(fract(p.xy+.5)-.5);float s=smoothstep(.014,.004,min(f.x,f.y));a*=.86+.28*fbm(p*4.);a*=.93+.14*vn(p*60.);a*=1.-.24*smoothstep(.52,.75,fbm(p*1.7+4.));a*=1.-.42*s;gS=.02;gR=.5;n=normalize(n+.05*g3);return;}
 if(pt==9){float s=vn(p*70.),w=fbm(p*3.);if(a.g>a.r*1.05){a=mix(a*.75,c2*1.5,vn(p*30.));a*=.6+.7*s;n=normalize(n+.7*g3);gS=0.;}else{a=mix(a,c2,w);a*=.78+.44*s;a*=1.-.25*smoothstep(.5,.62,fbm(p*vec3(.6,3.,1.)+2.));gS=.02;gR=.35;n=normalize(n+.08*g3);}return;}
 if(pt==10){a*=.55+.85*vn(p*34.);a*=.85+.4*fbm(p*5.);n=normalize(n+1.1*g3+vec3(0,0,.25));gS=0.;return;}
 if(pt==11||pt==12){float r=floor(p.x/.17);if(pt==11)a=mix(a,c2,h1(vec3(r,2,2))*.7);a*=.66+.6*fbm(vec3(p.x*40.,p.y*2.5,p.z*3.));if(pt==11)a*=1.-.6*step(fract(p.x/.17),.09);gS=.03;return;}
 if(pt==13){a*=.62+.7*vn(p*75.);a*=.82+.36*fbm(p*2.2);float r=h1(vec3(floor(p.xy*5.),4.));vec2 f=fract(p.xy*5.)-.5;if(r>.93&&f.x*f.x+3.*f.y*f.y<.02)a=c2;gS=.0;return;}
 if(pt==14){float sh=smoothstep(.62,.5,p.z);float x=an.y>.7?p.x:p.y;float ob=step(.55,h1(vec3(floor(x*7.),1.,1.)))*step(p.z,.62+.18*h1(vec3(floor(x*7.),2.,1.)));float shf=step(abs(p.z-.93),.012)+step(.4,h1(vec3(floor(x*16.),5.,1.)))*step(abs(p.z-.98),.04);a=mix(a,c2,clamp(sh*.55+ob*.6+shf*.5,0.,.92));a*=.75+.5*vn(vec3(x*3.,p.z*3.,1.));gS=.10;gR=.02;return;}
 if(pt==16){a*=.86+.3*fbm(p*vec3(26.,26.,9.));n=normalize(n+.55*(vec3(vn(p*17.),vn(p*17.+9.),vn(p*17.+17.))-.5));gS=0.;return;}
 if(pt==5){float w=fbm(vec3(p.x*1.3,p.y*3.,2.));a=mix(a,c2,smoothstep(.4,.7,w)*.35);if(top){float e=.015;vec3 q=vec3(p.xy*vec2(5.,12.),1.);
   float f0=fbm(q),fx=fbm(q+vec3(e*5.,0,0)),fy=fbm(q+vec3(0,e*12.,0));n=normalize(n+.035*vec3(f0-fx,f0-fy,0.)/e);}gR=.03;
  float w2=fbm(vec3(p.x*1.6+sin(p.y*3.)*.3,p.y*4.5,2.));a=mix(a,c2,smoothstep(.42,.62,w2));if(n.z>.7){float e=.02;float f0=vn(vec3(p.xy*vec2(5,11),1.)),fx=vn(vec3((p.xy+vec2(e,0))*vec2(5,11),1.)),fy=vn(vec3((p.xy+vec2(0,e))*vec2(5,11),1.));n=normalize(n+.012*vec3(f0-fx,f0-fy,0)/e);}return;}
 if(pt==0){a*=.88+.24*fbm(p*5.);a*=.95+.10*vn(p*50.);if(!top)a*=1.-.28*smoothstep(.22,.0,p.z);if(gS>.0&&gS<.2)n=normalize(n+.03*g3);n=normalize(n+.05*g3);if(gS<=0.){gS=.025;gR=.45;}}
}
vec3 cosd(vec3 n){float a=6.2831853*rnd(),z=2.*rnd()-1.;float r=sqrt(max(0.,1.-z*z));return normalize(n+vec3(r*cos(a),r*sin(a),z)*.999);}
vec3 skyc(vec3 d){return mix(hor,sky,smoothstep(-.1,.8,d.z));}
void main(){ivec2 ip=ivec2(gl_FragCoord.xy);seed=uint(ip.x)*1973u+uint(ip.y)*9277u+uint(frame)*26699u+1u;for(int i=0;i<3;i++)rnd();
 vec2 j=frame==0?vec2(0.):vec2(rnd(),rnd())-.5;vec3 ro=org(gl_FragCoord.xy+j),rd=FW,thr=vec3(1),L=vec3(0);bool spec=true;float cov=1.;oA=vec4(0.);oN=vec4(0,0,0,99.);
 for(int b=0;b<5;b++){float t;vec3 n;int id=trace(ro,rd,b==0,t,n);
  if(id==-1){if(b==0)cov=0.;else L+=thr*skyc(rd);break;}
  vec3 p=ro+rd*t;vec4 c=T(id,3),d=T(id,4),e=T(id,5);vec3 a=c.rgb;float em=c.w,sp=e.x,rg=e.y,fl=mod(e.z,4.),oid=e.w;int pt=int(d.w+.5);vec3 gn=n;gS=sp;gR=rg;
  if(pt>0||em<=0.)pattern(pt,p,n,a,d.rgb);sp=gS;rg=gR;
  if(b==0){oN=vec4(pt!=10?n:gn,t);oA=vec4(a,oid);}
  if(em>0.&&(fl<.5||spec))L+=thr*a*em;
  if(dot(n,rd)>0.)n=normalize(n-1.01*dot(n,rd)*rd);
  vec3 q=p+n*2e-3;
  float F=sp+(1.-sp)*.6*pow(1.-max(dot(n,-rd),0.),5.)*step(.001,sp);
  if(rnd()<F){vec3 r=reflect(rd,n);rd=normalize(r+rg*rg*cosd(n));if(dot(rd,n)<0.)break;ro=q;spec=true;continue;}
  spec=false;thr*=a;
  vec3 sd=normalize(normalize(sun)+sunR*(vec3(rnd(),rnd(),rnd())*2.-1.));float nl=dot(n,sd);if(nl>0.&&!occl(q,sd,1e19))L+=thr*sunC*nl*.3183*2.2;
  ro=q;rd=cosd(n);if(b>1){float pr=max(max(thr.x,thr.y),thr.z);if(rnd()>pr)break;thr/=pr;}
 }
 oC=vec4(min(L,vec3(14.))*cov,cov);}`;

/** Five à-trous passes over the light, keeping edges between objects. */
const DENOISE = COMMON + `
uniform sampler2D C,A,NT;uniform int st,step_;uniform float sl;out vec4 o;
vec3 irr(ivec2 p){vec4 c=texelFetch(C,p,0);if(st==0){vec4 a=texelFetch(A,p,0);return c.rgb/max(c.a,1e-5)/max(a.rgb,vec3(.03));}return c.rgb;}
void main(){ivec2 p=ivec2(gl_FragCoord.xy),M=ivec2(R)-1;vec4 a=texelFetch(A,p,0),n=texelFetch(NT,p,0);vec3 c=irr(p);if(st<4&&a.w>.5){float l0=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)l0+=dot(irr(clamp(p+ivec2(x,y),ivec2(0),M)),vec3(.333))/9.;vec3 s=vec3(0);float W=0.;for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){ivec2 q=clamp(p+ivec2(x,y)*step_,ivec2(0),M);vec4 b=texelFetch(A,q,0),m=texelFetch(NT,q,0);if(abs(b.w-a.w)>.5)continue;vec3 k=irr(q);float w=exp(-.35*float(x*x+y*y))*pow(max(dot(m.xyz,n.xyz),0.),24.)*exp(-abs(dot(k,vec3(.333))-l0)/(sl*l0+.02));s+=k*w;W+=w;}if(W>0.)c=s/W;}
 if(st==4&&a.w>-1.)c*=max(a.rgb,vec3(.03));o=vec4(c,1);}`;

/** Direction to the low golden sun, and how soft its shadows are. */
const SUN_DIRECTION = [-0.8, 0.52, 0.52];
const SUN_SOFTNESS = 0.05;
/** How far apart two brightnesses may be and still be smoothed together. */
const DENOISE_TOLERANCE = 0.22;
/** Projected px per world unit along the screen's axes. */
const PX_PER_UNIT = 96 / Math.SQRT2;

const canvas = document.createElement("canvas");
const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, antialias: false });
gl.getExtension("EXT_color_buffer_float");
gl.getExtension("EXT_float_blend");

function program(fragment) {
  const p = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    gl.attachShader(p, shader);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
  const uniforms = {};
  for (let i = 0; i < gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(p, i).name.replace("[0]", "");
    uniforms[name] = gl.getUniformLocation(p, name);
  }
  return { p, u: uniforms };
}

function texture(width, height, data = null) {
  const t = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, width, height, 0, gl.RGBA, gl.FLOAT, data);
  for (const key of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, key, gl.NEAREST);
  for (const key of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, key, gl.CLAMP_TO_EDGE);
  return t;
}

function framebuffer(textures) {
  const f = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, f);
  textures.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
  gl.drawBuffers(textures.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
  return f;
}

let path;
let denoise;

/**
 * Renders `primitives` inside `crop` ([x, y, width, height] in projected px) at
 * `res` pixels per projected px, lit by `lights`. Returns linear RGB with
 * coverage in alpha, bottom row first.
 */
export async function trace(primitives, crop, res, samples, lights) {
  path ??= program(PATH);
  denoise ??= program(DENOISE);
  const [x, y, cropWidth, cropHeight] = crop;
  const width = cropWidth * res;
  const height = cropHeight * res;
  canvas.width = width;
  canvas.height = height;

  const count = primitives.length;
  const data = new Float32Array(count * STRIDE);
  primitives.forEach((primitive, i) => {
    data.set(primitive, i * STRIDE);
    data[i * STRIDE + 15] *= lights.emission;
  });
  const scene = texture(STRIDE / 4, count, data);

  // The ground point under the middle of the crop.
  const middleX = x + cropWidth / 2;
  const middleY = y + cropHeight / 2;
  const center = [middleY / 48 + middleX / 96, middleY / 48 - middleX / 96, 0];
  const aim = (shader) => {
    gl.uniform2f(shader.u.R, width, height);
    gl.uniform3f(shader.u.camC, ...center);
    gl.uniform1f(shader.u.camS, PX_PER_UNIT * res);
  };

  // Albedo, normals and object ids from one pass; light summed over the rest.
  const first = [texture(width, height), texture(width, height), texture(width, height)];
  const firstBuffer = framebuffer(first);
  const sum = texture(width, height);
  const sumBuffer = framebuffer([sum]);
  gl.clearColor(0, 0, 0, 0);
  gl.clear(gl.COLOR_BUFFER_BIT);
  gl.viewport(0, 0, width, height);

  gl.useProgram(path.p);
  aim(path);
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D, scene);
  const u = path.u;
  gl.uniform1i(u.P, 0);
  gl.uniform1i(u.N, count);
  gl.uniform3f(u.sun, ...SUN_DIRECTION);
  gl.uniform3f(u.sunC, ...lights.sun);
  gl.uniform1f(u.sunR, SUN_SOFTNESS);
  gl.uniform3f(u.sky, ...lights.sky);
  gl.uniform3f(u.hor, ...lights.horizon);

  const pixel = new Float32Array(4);
  gl.enable(gl.SCISSOR_TEST);
  for (let i = 0; i <= samples; i++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, i ? sumBuffer : firstBuffer);
    if (i) {
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
    }
    gl.uniform1i(u.frame, i);
    // In four bands, so no single draw call runs long enough to be killed.
    for (let band = 0; band < 4; band++) {
      const bottom = Math.floor((height * band) / 4);
      gl.scissor(0, bottom, width, Math.floor((height * (band + 1)) / 4) - bottom);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.flush();
    }
    // Read a pixel now and then, so the queue drains and the page stays alive.
    if (i % 2 === 0) {
      gl.readBuffer(gl.COLOR_ATTACHMENT0);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, pixel);
      await new Promise((resolve) => setTimeout(resolve));
    }
  }
  gl.disable(gl.BLEND);
  gl.disable(gl.SCISSOR_TEST);
  const coverage = new Float32Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, sumBuffer);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, coverage);

  const passes = [texture(width, height), texture(width, height)];
  const buffers = passes.map((t) => framebuffer([t]));
  let source = sum;
  gl.useProgram(denoise.p);
  aim(denoise);
  gl.uniform1i(denoise.u.C, 0);
  gl.uniform1i(denoise.u.A, 1);
  gl.uniform1i(denoise.u.NT, 2);
  gl.uniform1f(denoise.u.sl, DENOISE_TOLERANCE);
  for (let i = 0; i < 5; i++) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffers[i % 2]);
    [source, first[1], first[2]].forEach((t, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
    });
    gl.uniform1i(denoise.u.st, i);
    gl.uniform1i(denoise.u.step_, 1 << i);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    source = passes[i % 2];
  }

  const pixels = new Float32Array(width * height * 4);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, pixels);
  [scene, sum, ...passes, ...first].forEach((t) => gl.deleteTexture(t));
  [firstBuffer, sumBuffer, ...buffers].forEach((f) => gl.deleteFramebuffer(f));
  const error = gl.getError();
  if (error) throw new Error(`WebGL error ${error}`);
  for (let i = 0; i < width * height; i++) pixels[i * 4 + 3] = coverage[i * 4 + 3] / samples;
  return { width, height, pixels };
}
