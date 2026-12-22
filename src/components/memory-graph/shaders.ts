// Shadery GLSL (WebGL 2): nieruchome zdjęcie (VP/FP) i portret z pionowych kresek (VK/FK).

// Przebieg zmiany zdjęcia, uT = 0-1. up = wysokość miejsca na zdjęciu (0 = dół, 1 = góra)
//   0.00-0.25  od dołu do góry stare zdjęcie zamienia się w kreski, aż stoi cały portret z kresek
//   0.29-0.64  portret odlatuje w górę poza ekran, najpierw jego górne rzędy
//   0.41-0.74  z dołu nadlatują nowe kreski i budują nowy portret, najpierw jego górne rzędy
//   0.76-1.00  od dołu do góry kreski zamieniają się w nowe zdjęcie
const STAGES = `#version 300 es
precision highp float;
uniform vec2 uView,uCell,uSpan;uniform float uT;uniform int uMode;
float h2(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float upper(float row){return clamp((uSpan.y-(row+.5)*uCell.y)/(uSpan.y-uSpan.x),0.,1.);}
float leaves(vec2 cell){return .17*upper(cell.y)+.08*h2(cell*.731+.17);}
float returns(vec2 cell){return .76+.16*upper(cell.y)+.08*h2(cell*.577+.61);}
`;

// 1) zdjęcie. uMode: 0 = całe, 1 = stare, 2 = nowe. Znika i wraca komórkami wielkości kreski, stąd pionowe szczeliny.
//    uBox = środek i rozmiar w pikselach. Cienie zdjęcia przechodzą w kolor tła, światła w kolor główny.
//    uSheet = kolumny i rzędy arkusza klatek, uPose = klatka; ułamek płynnie miesza dwie sąsiednie
export const VP = `#version 300 es
precision highp float;uniform vec2 uView;uniform vec4 uBox;out vec2 vT;
void main(){vT=vec2(gl_VertexID%2,gl_VertexID/2);vec2 p=uBox.xy+(vT-.5)*uBox.zw;gl_Position=vec4((p/uView*2.-1.)*vec2(1,-1),0,1);}`;
export const FP = STAGES + `in vec2 vT;uniform vec3 uColor,uBack;uniform sampler2D uPhoto;uniform vec2 uSheet;uniform float uPose;out vec4 o;
vec4 pose(float n){return texture(uPhoto,(vec2(mod(n,uSheet.x),floor(n/uSheet.x+.001))+vT)/uSheet);}
void main(){vec2 cell=floor(vec2(gl_FragCoord.x,uView.y-gl_FragCoord.y)/uCell);
  if(uMode==1&&uT>leaves(cell)||uMode==2&&uT<returns(cell))discard;
  float n=floor(uPose);vec4 t=mix(pose(n),pose(min(n+1.,uSheet.x*uSheet.y-1.)),uPose-n);o=vec4(uBack*(t.a-t.r)+uColor*t.r,t.a);}`;

// 2) kreski: a i b = położenie w pikselach, miejsce między lewym (0) a prawym (1) brzegiem sylwetki i grubość
//    w dwóch sąsiednich klatkach animacji, uMix = ile jest już między nimi. Ta sama kreska płynie za ruchem postaci,
//    zamiast przeskakiwać. c = rząd i stały numer kreski: od niego zależy, kiedy rusza.
//    Lecą skokami o cały rząd, więc rzędy pozostają równe także w locie
export const VK = STAGES + `layout(location=0)in vec3 a;layout(location=1)in vec3 b;layout(location=2)in vec2 c;uniform float uMix;uniform vec3 uStops[6];flat out vec3 vC;flat out vec2 vX;
void main(){vec3 k=mix(a,b,uMix);vec2 seed=vec2(c.y*.317+.11,c.x*.413+.29);float up=upper(c.x),r=h2(seed),rows=uView.y/uCell.y*1.1,n;bool on;
  if(uMode==1){float t=max(0.,(uT-.29-.13*(1.-up)-.09*r)/.13);n=-floor(t*t*rows);on=uT>.17*up+.08*h2(seed*1.7+.17)&&t<1.2;}
  else{float t=max(0.,(.56+.11*(1.-up)+.07*r-uT)/.15);n=ceil(pow(t,1.7)*rows);on=t<1.&&uT<.76+.16*up+.08*h2(seed*2.3+.61);}
  float x=clamp(k.y,0.,1.)*4.999;int i=int(x);vC=mix(uStops[i],uStops[i+1],fract(x));vX=vec2(k.x,k.x+k.z);
  vec2 px=vec2(mix(floor(vX.x),ceil(vX.y),float(gl_VertexID%2)),(c.x+n+float(gl_VertexID/2))*uCell.y);
  gl_Position=on&&k.z>.05?vec4((px/uView*2.-1.)*vec2(1,-1),0,1):vec4(9);}`;
export const FK = `#version 300 es
precision highp float;flat in vec3 vC;flat in vec2 vX;out vec4 o;
void main(){float x=gl_FragCoord.x,s=clamp(min(vX.y,x+.5)-max(vX.x,x-.5),0.,1.);o=vec4(vC*s,s);}`; // dokładne pokrycie piksela: ruch bez drgań
