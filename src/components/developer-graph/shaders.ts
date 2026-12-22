// Shadery GLSL (WebGL 2): drobne kreski liczone z obrazu (VP/FP) i grube, latające kreski (VK/FK).

/** Ile razy kreski się zagęszczają, zanim obraz osiągnie pełną szczegółowość */
export const LEVELS = 4;

// Przebieg zmiany rzeźby:
//   1. stara rzeźba grubieje: od dołu przechodzą kolejne fronty, każdy zamienia kreski na większe (uQ 0-1)
//   2. grube kreski odlatują w górę, a nowe nadlatują z dołu i budują następną postać (uT 0.27-0.75)
//   3. od dołu przechodzą kolejne fronty, każdy zamienia kreski na drobniejsze (uQ 0-1)
// up = wysokość miejsca na postaci (0 = dół, 1 = góra)
const STAGES = `#version 300 es
precision highp float;precision highp int;
#define LEVELS ${LEVELS}
uniform vec2 uView,uSpan;uniform float uT,uQ;uniform int uMode;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float upper(float y){return clamp((uSpan.y-y)/(uSpan.y-uSpan.x),0.,1.);}
float front(int k,float up,float r){return float(k)*.19+.36*up+.05*r;}
vec3 rainbow(vec3 s[6],float t){float x=clamp(t,0.,1.)*4.999;int i=int(x);return mix(s[i],s[i+1],fract(x));}
`;

// 1) drobne kreski. Stoją na stałej siatce, a jasność obrazu zmienia ich grubość, więc ruch postaci jest płynny.
//    uGrid = szerokość i wysokość komórki na każdym poziomie, uBox = środek i rozmiar postaci w pikselach,
//    uSheet = kolumny i rzędy arkusza klatek, uPose = klatka; ułamek miesza dwie sąsiednie
export const VP = `#version 300 es
precision highp float;uniform vec2 uView;uniform vec4 uBox;
void main(){vec2 p=uBox.xy+(vec2(gl_VertexID%2,gl_VertexID/2)-.5)*(uBox.zw+8.);gl_Position=vec4((p/uView*2.-1.)*vec2(1,-1),0,1);}`;
export const FP = STAGES + `uniform vec4 uBox;uniform vec2 uGrid[LEVELS],uSheet;uniform float uPose,uTexel;uniform vec3 uColor,uStops[6];uniform sampler2D uPhoto;out vec4 o;
vec2 pose(float n,vec2 uv,float lod){return textureLod(uPhoto,(vec2(mod(n,uSheet.x),floor(n/uSheet.x+.001))+uv)/uSheet,lod).ra;}
vec2 look(vec2 p,float lod){vec2 uv=(p-uBox.xy)/uBox.zw+.5;if(any(lessThan(uv,vec2(.004)))||any(greaterThan(uv,vec2(.996))))return vec2(0);
  float n=floor(uPose);return mix(pose(n,uv,lod),pose(min(n+1.,uSheet.x*uSheet.y-1.),uv,lod),uPose-n);}
void main(){vec2 p=vec2(gl_FragCoord.x,uView.y-gl_FragCoord.y),cell,size;int level=-1;
  for(int i=LEVELS-1;i>=0;i--){size=uGrid[i];cell=floor(p/size);float up=upper((cell.y+.5)*size.y),r=h2(cell*.577+float(i)*3.7+.61);
    if(uMode==1?uQ<front(LEVELS-1-i,up,r):uQ>front(i,up,r)){level=i;break;}}
  if(level<0)discard;
  float fine=float(level)/float(LEVELS-1),lod=max(0.,log2(size.x*uTexel));vec2 mid=(cell+.5)*size,s=.5*(look(mid-vec2(0,size.y*.24),lod)+look(mid+vec2(0,size.y*.24),lod));
  if(s.y<.12)discard;
  float light=s.x,r1=h2(cell*.413+.29),r2=h2(cell*.891+.43);
  float wide=size.x*clamp(.06+.90*pow(light,mix(1.2,.74,fine)),0.,.94)*mix(.70+.60*r1,.92+.16*r1,fine);
  wide=min(wide,size.x*.94);
  float x=mid.x+(r2-.5)*(size.x-wide)*mix(.9,.35,fine);
  float a=clamp(min(x+wide*.5,p.x+.5)-max(x-wide*.5,p.x-.5),0.,1.)*smoothstep(.12,.6,s.y);
  vec3 c=mix(rainbow(uStops,(mid.x-uBox.x)/uBox.z+.5),uColor,.15+.65*fine)*(.52+.48*pow(light,.7));
  o=vec4(c*a,a);}`;

// 2) grube kreski: a i b = położenie w pikselach, miejsce między lewym (0) a prawym (1) brzegiem sylwetki i grubość
//    w dwóch sąsiednich klatkach animacji, uMix = ile jest już między nimi. Ta sama kreska płynie za ruchem postaci.
//    c = rząd i stały numer kreski: od niego zależy, kiedy rusza. Lecą skokami o cały rząd, więc rzędy pozostają równe
export const VK = STAGES + `layout(location=0)in vec3 a;layout(location=1)in vec3 b;layout(location=2)in vec2 c;uniform vec2 uCell;uniform float uMix;uniform vec3 uStops[6];flat out vec3 vC;flat out vec2 vX;
void main(){vec3 k=mix(a,b,uMix);vec2 seed=vec2(c.y*.317+.11,c.x*.413+.29);float up=upper((c.x+.5)*uCell.y),r=h2(seed),rows=uView.y/uCell.y*1.1,n;bool on;
  if(uMode==1){float t=max(0.,(uT-.29-.13*(1.-up)-.09*r)/.13);n=-floor(t*t*rows);on=uQ>=front(LEVELS-1,up,h2(seed*1.7+.17))&&t<1.2;}
  else{float t=max(0.,(.56+.11*(1.-up)+.07*r-uT)/.15);n=ceil(pow(t,1.7)*rows);on=t<1.&&uQ<=front(0,up,h2(seed*2.3+.61));}
  vC=rainbow(uStops,k.y);vX=vec2(k.x,k.x+k.z);
  vec2 px=vec2(mix(floor(vX.x),ceil(vX.y),float(gl_VertexID%2)),(c.x+n+float(gl_VertexID/2))*uCell.y);
  gl_Position=on&&k.z>.05?vec4((px/uView*2.-1.)*vec2(1,-1),0,1):vec4(9);}`;
export const FK = `#version 300 es
precision highp float;flat in vec3 vC;flat in vec2 vX;out vec4 o;
void main(){float x=gl_FragCoord.x,s=clamp(min(vX.y,x+.5)-max(vX.x,x-.5),0.,1.);o=vec4(vC*s,s);}`; // dokładne pokrycie piksela: ruch bez drgań
