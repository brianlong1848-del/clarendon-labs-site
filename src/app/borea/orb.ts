// The Borea orb, live. The glass, its curtain and the three macro glasses are the
// app's own shader (borea-ios, BoreaOrb.metal and BoreaMacroOrb.metal) in WebGL2.
// One GL context paints every scene on the page and copies the result into that
// scene's canvas, because browsers cap how many contexts a page may hold.

const FS = `#version 300 es
precision highp float; out vec4 O;
uniform vec2 R; uniform float D, T;
uniform vec4 orb;            // x y r lit
uniform vec4 ost;            // hem level, energy, voice, swirl
uniform vec4 st[3];          // x, y0, y1, ghostY (0 none)
uniform vec3 sc[3];
uniform vec3 gh;
const vec3 G=vec3(.10,.84,.47),TE=vec3(.06,.52,.66),V=vec3(.44,.24,.86),SN=vec3(.933,.949,.961);
float h1(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h1(i),h1(i+vec2(1,0)),f.x),mix(h1(i+vec2(0,1)),h1(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*2.03+7.1;a*=.5;}return s;}
vec3 ramp(float h){vec3 c=mix(G,TE,smoothstep(.06,.40,h));return mix(c,V,smoothstep(.30,.74,h));}

// A small glass that fills with its own light: st = x, y, radius, share eaten. gh = share before this dinner.
vec4 mini(vec2 q,float px,vec3 col,float fill,float was,float id){
  float r2=dot(q,q); if(r2>1.) return vec4(0);
  float z=sqrt(1.-r2), F=pow(1.-z,2.6);
  vec3 c=mix(vec3(.022,.036,.072),vec3(.052,.086,.158),.5+.4*q.y); c*=.72+.5*(1.-z);
  float L=mix(-.90,.92,fill), w=sqrt(max(1.-L*L,.02)), u=clamp(q.x/w,-1.,1.);
  float wv=.022*sin(q.x*5.+T*.9+id*2.)+.014*sin(q.x*11.-T*1.3+id);
  float dip=.17*w*sqrt(1.-u*u);
  float front=L-dip+wv, back=L+dip*.75-wv*.6;
  float on=smoothstep(0.,.03,fill);
  float ray=.38+.62*smoothstep(.25,.75,n2(vec2(q.x*7.+id*7.,T*.22)));
  ray*=.72+.28*n2(vec2(q.x*30.+id*3.,q.y*1.1));
  float d=front-q.y;
  float body=smoothstep(-px,px,d);
  float quiet=1.-.66*exp(-dot(q*vec2(1.15,2.5),q*vec2(1.15,2.5))*1.5);   // calm water behind the number
  c+=col*body*on*ray*(.42+1.25*exp(-d*2.0))*quiet;
  float top=smoothstep(-px,px,back-q.y)*(1.-body);
  c+=col*top*on*(.40+.34*ray)*quiet;
  c+=mix(col,SN,.35)*on*exp(-d*d/.0011)*1.15*quiet;
  float db=back-q.y; c+=col*on*exp(-db*db/.0009)*.6*(1.-body)*quiet;
  if(was>0.){ float Lw=mix(-.90,.92,was), ww=sqrt(max(1.-Lw*Lw,.02)), uw=clamp(q.x/ww,-1.,1.);
    float dw=Lw-.17*ww*sqrt(1.-uw*uw)-q.y; c+=SN*exp(-dw*dw/.0005)*.42;
    c+=col*body*smoothstep(-px,px,-dw)*.13; }
  c+=col*.55*exp(-(q.y+1.)*3.6)*(1.-.5*on);                                        // the colour is there before the food is
  float key=smoothstep(-.35,1.,dot(normalize(q+1e-4),normalize(vec2(-.55,.83))));
  float low=smoothstep(.1,1.,dot(normalize(q+1e-4),normalize(vec2(.45,-.89))));
  c+=vec3(.70,.82,.95)*F*(.10+.55*key)+col*F*.55*low*(.35+.65*fill);
  float ar=atan(q.y,q.x),arc=exp(-pow((sqrt(r2)-.87)/.028,2.))*smoothstep(1.75,2.05,ar)*(1.-smoothstep(2.35,2.72,ar));
  c+=SN*arc*.30;
  return vec4(1.-exp(-c*1.12),clamp((1.-sqrt(r2))/px,0.,1.));
}
vec4 ball(vec2 q,float px){
  float r2=dot(q,q); if(r2>1.) return vec4(0);
  float z=sqrt(1.-r2); vec3 n=vec3(q,z);
  vec3 dir=refract(vec3(0,0,-1),n,1./1.16);
  float tl=-2.*dot(n,dir);
  const int N=STEPS; float dt=tl/float(N);
  float j=h1(gl_FragCoord.xy*.37);
  float a=ost.w<0.?.19:.40, swirl=max(ost.w,0.), ca=cos(a), sa=sin(a);
  float yaw=.35+swirl*T*.6+.25*sin(T*.13);
  float cy=cos(yaw), sy=sin(yaw);
  vec3 acc=vec3(0); float lvl=ost.x;
  for(int i=0;i<N;i++){
    vec3 p=n+dir*(float(i)+j)*dt;
    float rr=dot(p,p);
    p=vec3(p.x,ca*p.y-sa*p.z,sa*p.y+ca*p.z);
    float sx=p.x;
    p=vec3(cy*p.x-sy*p.z,p.y,sy*p.x+cy*p.z);
    float X=p.x+.16*sin(p.z*2.7+T*.21)+.02*sin(p.y*5.+T*.3);
    float ph=X*3.5+T*.16+swirl*2.5*length(p.xz);
    float f=.43*sin(ph)+.10*sin(X*8.3-T*.2);
    float df=1.5*cos(ph)+.83*cos(X*8.3-T*.2);
    float g=(p.z-f)/sqrt(1.+df*df);
    float dens=exp(-g*g/(.0010+.0012*max(p.y-lvl,0.)));
    // a second, fainter curtain behind
    float f2=-.45+.28*sin(X*2.6+2.+T*.1);
    float g2=(p.z-f2); dens+=.32*exp(-g2*g2/.0022);
    float hem=lvl+.085*sin(X*2.7+.8+T*.2)+.06*(n2(vec2(X*4.,T*.2))-.5);
    hem+=ost.z*.034*sin(abs(sx)*13.-T*5.)*exp(-sx*sx*1.2);
    float h=p.y-hem;
    float fib=.20+.80*smoothstep(.22,.80,n2(vec2(X*17.+p.z*6.,T*.25)));
    fib*=.42+.58*n2(vec2(X*62.+p.z*20.,p.y*1.2));
    float prof=smoothstep(0.,.035,h)*(1.25*exp(-h*4.6)+.62*exp(-h*1.0))*fib;
    float cv=1.-smoothstep(-.16,.16,sx-mix(-1.25,1.25,orb.w));
    float hl=exp(-h*h/.0006)*.95;
    float cover=1.; prof=prof*mix(.05,1.,cv)+hl*mix(.20,1.,cv);
    float edge=1.-smoothstep(.80,1.,rr);
    acc+=ramp(h*1.05)*dens*prof*cover*(.25+.75*edge)*dt;
  }
  acc*=ost.y*9.4;
  if(ost.w<0.) acc*=mix(1.,.0,smoothstep(-.02,-.24,q.y)*(1.-smoothstep(.55,.95,abs(q.x))));
  float F=pow(1.-z,2.6);
  vec3 base=mix(vec3(.022,.036,.072),vec3(.052,.086,.158),.5+.5*q.y*.8);
  base*=.72+.5*(1.-z);
  // light thrown on the inside of the far glass
  base+=G*.055*ost.y*exp(-pow((q.y-lvl+.02)*3.2,2.))*(.3+.7*mix(.15,1.,orb.w));
  vec3 col=base+acc;
  float key=smoothstep(-.35,1.,dot(normalize(q+1e-4),normalize(vec2(-.55,.83))));
  float low=smoothstep(.1,1.,dot(normalize(q+1e-4),normalize(vec2(.45,-.89))));
  col+=vec3(.70,.82,.95)*F*(.10+.62*key);
  col+=mix(TE,G,.55)*F*.42*low*(.35+.65*orb.w);
  float th=exp(-pow((1.-sqrt(r2))/px/1.1,2.));
  col+=SN*th*(.10+.62*key*key+.22*low);
  // one soft window reflection, high on the shoulder
  float ar=atan(q.y,q.x); float rad=sqrt(r2);
  float arc=exp(-pow((rad-.915)/.018,2.))*smoothstep(1.75,2.05,ar)*(1.-smoothstep(2.35,2.72,ar));
  col+=SN*arc*.26;
  float al=clamp((1.-sqrt(r2))/px,0.,1.);
  return vec4(1.-exp(-col*1.12),al);
}
void over(inout vec4 o,vec3 c,float a){o=vec4(c*a,a)+o*(1.-a);}
void main(){
  vec2 p=vec2(gl_FragCoord.x,R.y*D-gl_FragCoord.y)/D;
  // Only the glass, its shadow and the light it throws are drawn. The page shows through.
  vec4 o=vec4(0);
  if(orb.z>0.){
    float r=orb.z, d=max(length(p-orb.xy)-r,0.);
    vec2 sh=(p-orb.xy-vec2(0.,r*.13))/r;
    float dr=max(length(sh)-.93,0.);
    over(o,vec3(.10,.16,.28),(.21*exp(-dr*dr*46.)+.08*exp(-dr*5.5))*smoothstep(.5,.22,dr));
    float low=smoothstep(-.2,1.,(p.y-orb.y)/(r+d));
    over(o,vec3(.36,.86,.66),.34*exp(-d/(r*.13))*low*(.3+.7*orb.w)*min(ost.y,1.2));
    vec2 q=(p-orb.xy)/r; q.y=-q.y;
    vec4 b=ball(q,1./(r*D)*1.6); over(o,b.rgb,b.a);
  }
  for(int i=0;i<3;i++){ vec4 m=st[i]; if(m.z<1.) continue;
    float r=m.z; vec2 sh=(p-m.xy-vec2(0.,r*.16))/r; float dr=max(length(sh)-.92,0.);
    float d=max(length(p-m.xy)-r,0.), low=smoothstep(-.1,1.,(p.y-m.y)/(r+d));
    over(o,vec3(.10,.16,.28),.22*exp(-dr*dr*30.));
    over(o,sc[i],.42*exp(-d/(r*.16))*low*(.25+.75*m.w));
    vec2 q=(p-m.xy)/r; q.y=-q.y; vec4 b=mini(q,1./(r*D)*1.6,sc[i],m.w,gh[i],float(i)); over(o,b.rgb,b.a);
  }
  O=o;
}`

const VS = `#version 300 es
void main(){vec2 v=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(v*2.-1.,0,1);}`

// Protein green, carbs blue, fat violet.
const HUES = [0.1, 0.86, 0.5, 0.07, 0.56, 0.92, 0.52, 0.3, 1.0]

export type OrbState = {
  /** How far across the glass the curtain is lit, 0 to 1. */
  lit: number
  /** Height of the curtain's hem, -1 (bottom) to 1 (top). */
  hem: number
  energy: number
  voice: number
  /** -1 keeps the lower glass calm behind a number. 0 is a free curtain. Above 0 it turns. */
  swirl: number
  /** Share eaten per macro, and the share before the dinner being previewed (0 for none). */
  fill: [number, number, number]
  was: [number, number, number]
}

type Scene = {
  host: HTMLElement
  canvas: HTMLCanvasElement
  from: OrbState
  to: OrbState
  t0: number
  ms: number
  visible: boolean
  painted: boolean
  /** False until the end state itself has been drawn, however late that frame comes. */
  settled: boolean
  maxQ: number
  level?: () => number
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k
const mix3 = (a: number[], b: number[], k: number) => a.map((v, i) => mix(v, b[i], k)) as [number, number, number]

function blend(s: Scene, now: number): OrbState {
  const k = Math.min(1, Math.max(0, (now - s.t0) / s.ms))
  const e = 1 - (1 - k) ** 4
  const { from: a, to: b } = s
  return {
    lit: mix(a.lit, b.lit, e), hem: mix(a.hem, b.hem, e), energy: mix(a.energy, b.energy, e),
    voice: mix(a.voice, b.voice, e), swirl: b.swirl < 0 ? -1 : mix(Math.max(a.swirl, 0), b.swirl, e),
    fill: mix3(a.fill, b.fill, e), was: b.was,
  }
}

let gl: WebGL2RenderingContext | null | undefined
let glCanvas: HTMLCanvasElement
let program: WebGLProgram
const loc: Record<string, WebGLUniformLocation | null> = {}
const scenes = new Set<Scene>()
let raf = 0
let quality = 1
let last = 0
let lastPaint = 0
let slow = 0
let frozen = false
let still = false

function setup() {
  if (gl !== undefined) return gl
  glCanvas = document.createElement('canvas')
  gl = glCanvas.getContext('webgl2', { preserveDrawingBuffer: true, antialias: false })
  if (!gl) return gl
  const g = gl
  const compile = (type: number, src: string) => {
    const o = g.createShader(type)!
    g.shaderSource(o, src)
    g.compileShader(o)
    return o
  }
  program = g.createProgram()!
  g.attachShader(program, compile(g.VERTEX_SHADER, VS))
  g.attachShader(program, compile(g.FRAGMENT_SHADER, FS.replace('STEPS', innerWidth < 760 ? '72' : '104')))
  g.linkProgram(program)
  if (!g.getProgramParameter(program, g.LINK_STATUS)) return (gl = null)
  g.useProgram(program)
  for (const n of ['R', 'D', 'T', 'orb', 'ost', 'st', 'sc', 'gh']) loc[n] = g.getUniformLocation(program, n)
  g.uniform3fv(loc.sc, HUES)
  glCanvas.addEventListener('webglcontextlost', () => {
    gl = null
    cancelAnimationFrame(raf)
    scenes.forEach((s) => s.host.classList.remove('live'))
  })
  still = matchMedia('(prefers-reduced-motion: reduce)').matches
  quality = Math.min(innerWidth < 760 ? 1.5 : 1.75, devicePixelRatio || 1)
  return gl
}

function paint(s: Scene, now: number) {
  if (!gl) return
  const box = s.canvas.getBoundingClientRect()
  if (!box.width || !box.height) return
  const q = Math.min(quality, s.maxQ)
  const w = Math.round(box.width * q)
  const h = Math.round(box.height * q)
  if (s.canvas.width !== w || s.canvas.height !== h) { s.canvas.width = w; s.canvas.height = h }
  if (glCanvas.width !== w || glCanvas.height !== h) { glCanvas.width = w; glCanvas.height = h }
  const at = (e: Element | null) => {
    if (!e) return [-9999, 0, 0]
    const r = e.getBoundingClientRect()
    return [r.x - box.x + r.width / 2, r.y - box.y + r.height / 2, r.width / 2]
  }
  const v = blend(s, now)
  const lvl = s.level?.() ?? 0
  const glasses = [0, 1, 2].flatMap((i) => [...at(s.host.querySelector(`[data-glass="${i}"]`)), v.fill[i]])
  gl.viewport(0, 0, w, h)
  gl.uniform2f(loc.R, box.width, box.height)
  gl.uniform1f(loc.D, q)
  gl.uniform1f(loc.T, 4 + (still ? 0 : (now / 1000) % 3600))
  gl.uniform4fv(loc.orb, [...at(s.host.querySelector('[data-orb]')), v.lit])
  gl.uniform4fv(loc.ost, [v.hem, v.energy * (1 + lvl * 0.7), v.voice + lvl * 2.4, v.swirl])
  gl.uniform4fv(loc.st, glasses)
  gl.uniform3fv(loc.gh, v.was)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const c = s.canvas.getContext('2d')!
  c.clearRect(0, 0, w, h)
  c.drawImage(glCanvas, 0, 0)
  s.settled = now - s.t0 >= s.ms
  if (!s.painted) { s.painted = true; s.host.classList.add('live') }
}

function loop(now: number) {
  raf = 0
  if (!gl) return
  const live = [...scenes].filter((s) => s.visible)
  if (!live.length || document.hidden) return
  const moving = live.some((s) => !s.settled || s.level)
  // Drop resolution, then stop the idle drift, on a device that can't keep up.
  const dt = now - last
  last = now
  if (dt > 42 && dt < 400) {
    if (++slow > 14) {
      slow = 0
      if (quality > 0.75) quality = Math.max(0.75, quality * 0.8)
      else frozen = true
    }
  } else slow = Math.max(0, slow - 0.25)
  // A drifting curtain needs 30 frames a second; only a change gets them all.
  if (moving || now - lastPaint > 31) {
    if (moving || !(still || frozen)) { live.forEach((s) => paint(s, now)); lastPaint = now }
  }
  if (moving || !(still || frozen)) raf = requestAnimationFrame(loop)
}
const wake = () => { if (!raf && gl) { last = performance.now(); raf = requestAnimationFrame(loop) } }

export function createScene(host: HTMLElement, canvas: HTMLCanvasElement, first: OrbState, maxQ = 2) {
  if (!setup()) return null
  const s: Scene = { host, canvas, from: first, to: first, t0: -1e9, ms: 900, visible: false, painted: false, settled: false, maxQ }
  scenes.add(s)
  const io = new IntersectionObserver(([e]) => { s.visible = e.isIntersecting; if (s.visible) wake() }, { rootMargin: '120px' })
  io.observe(canvas)
  const ro = new ResizeObserver(() => { s.settled = false; wake() })
  ro.observe(canvas)
  document.addEventListener('visibilitychange', wake)
  return {
    set(next: OrbState, ms = 900) {
      const now = performance.now()
      s.from = blend(s, now)
      s.to = next
      s.ms = still ? 1 : ms
      s.t0 = now
      s.settled = false
      wake()
    },
    /** Feed the curtain a live 0 to 1 loudness, or undefined to stop. */
    listen(level?: () => number) { s.level = level; s.settled = false; wake() },
    destroy() {
      scenes.delete(s)
      io.disconnect()
      ro.disconnect()
      document.removeEventListener('visibilitychange', wake)
    },
  }
}
export type OrbScene = NonNullable<ReturnType<typeof createScene>>
