import { drawPlan } from './sculpt/draft'
import type { Design, Kind } from './contracts'
import { defaultDesign } from './geometry'

// A ray-marched picture made from distances, independent of triangle generation and slicing.
// The concept is a visual proposal. Only buildModel creates an exportable part.
export const templates: Record<Exclude<Kind, 'custom' | 'tile'>, [string, string, string, string]> = {
  robot: ['Robot', '#21b8aa', '#ff9937', '#e0f5ef'],
  rocket: ['Rocket', '#eeeefc', '#ff6b4e', '#e9efff'],
  tag: ['Name tag', '#905ed8', '#fff3db', '#f1eafe'],
  top: ['Spinner', '#5899ff', '#ffc241', '#e6f4ff'],
  vase: ['Vase', '#ff8056', '#ffb138', '#fff0e6'],
  tray: ['Tray', '#51bda2', '#ffc854', '#e6f5e9'],
}
export const templateKeys = Object.keys(templates) as Exclude<Kind, 'custom' | 'tile'>[]
export function starter(kind: Exclude<Kind, 'custom' | 'tile'>): Design {
  const [, color, accent] = templates[kind]
  return { ...defaultDesign(kind), color, accent, ...(kind === 'tag' ? { text: 'KALEB' } : {}) }
}
type Triple = [number, number, number]
interface Form {
  center: Triple
  size: Triple
  type: number
  color: string
  round: number
}
function artwork(d: Design) {
  const a = d.color,
    b = d.accent,
    n = '#153450',
    m = '#bbfff2',
    f: Form[] = [],
    l = d.detail ?? 50
  const add = (type: number, color: string, center: Triple, size: Triple, round = 0) =>
    f.push({ type, color, center, size, round })
  const box = (c: string, h: Triple, z: Triple, r = 1) => add(1, c, h, z, r)
  const orb = (c: string, h: Triple, x: number, y = x, z = x) => add(2, c, h, [x, y, z])
  const disk = (c: string, z: number, width: number, height: number, r = 1) =>
    add(3, c, [0, 0, z], [width, width, height], r)
  let scale = 147,
    focus: Triple = [0, 0, 65],
    angle: Triple = [0.42, -1, 0.28]
  switch (d.kind) {
    case 'robot':
      box(a, [0, 0, 88], [60, 38, 43], 10)
      box(n, [0, -17, 89], [51, 8, 29], 4)
      box('#0b273e', [0, -20, 89], [46, 5.6, 24], 2.8)
      box(a, [0, 0, 46], [38, 26, 35], 7)
      box(n, [0, 0, 65], [17, 15, 9], 3)
      box(b, [0, -13.8, 47], [14, 4, 10], 2)
      orb(m, [0, -16, 47], 5, 2.6, 5)
      disk(b, 113, 4.5 + l * 0.035, 13, 1)
      disk(b, 110, 9 + l * 0.05, 4, 1.4)
      orb(b, [0, 0, 123], 12.3)
      if (l >= 20) box(b, [0, -18.6, 105], [12, 2.6, 3.5], 1.2)
      for (const k of [-1, 1]) {
        orb(b, [31 * k, 0, 89], 14, 21, 21)
        orb(m, [23 * k, -17, 104], 5, 5, 5)
        orb(m, [11 * k, -22.6, 92], 5.6, 2.3, 8.6)
        if (l >= 80) orb(b, [17 * k, -22.5, 84], 4, 2, 3)
        orb(b, [23 * k, 0, 56], 15)
        box(a, [24.5 * k, 0, 43], [11, 14, 22], 5)
        orb(b, [24.5 * k, -1.5, 30], 13.3, 14, 13.3)
        orb(b, [11 * k, 0, 25.5], 12, 12, 13)
        box(a, [11 * k, 0, 16], [12, 14, 17], 4.2)
        box(n, [11 * k, -1, 5], [19, 24, 10], 4)
        if (l >= 55) box(m, [13 * k, -13, 46], [2.2, 2, 13], 0.9)
      }
      add(6, m, [0, -22.8, 89], [14, 6, 6], 1.28)
      break
    case 'rocket':
      scale = 121
      focus = [0, 0, 52]
      angle = [0.45, -1, 0.28]
      disk(a, 46, 36, 67, 3)
      add(4, b, [0, 0, 90], [37, 37, 28], 0.05)
      for (const s of [-1, 1]) box(b, [s * 20, 0, 17], [16, 6 + l * 0.105, 34], 4)
      disk(n, 8, 28, 14, 2)
      disk(b, 19, 37, 5, 1)
      orb(n, [0, -17, 57], 19, 6, 19)
      orb('#8bdcff', [0, -20, 57], 13, 3, 13)
      if (l >= 50) disk(b, 72, 36.5, 3, 1)
      break
    case 'tag':
      angle = [0.36, -1, 1.7]
      focus = [0, 0, 3]
      scale = 115
      box(a, [0, 0, 3], [96, 53, 6], 2.9)
      add(-3, a, [-37, 0, 3], [11, 11, 15], 0.15)
      add(8, b, [10, 0, 6.9], [66, 16, 2.3], 0)
      break
    case 'tray':
      scale = 129
      focus = [0, 0, 10]
      angle = [0.55, -1, 1.04]
      box(a, [0, 0, 12], [99, 66, 24], 5)
      add(-1, a, [0, 0, 18], [94 - l * 0.071, 61 - l * 0.071, 27], 4.5)
      break
    case 'top':
      scale = 112
      focus = [0, 0, 44]
      angle = [0.38, -1, 0.55]
      add(5, a, [0, 0, 23], [86, 86, 46], 0.12)
      disk(b, 46, 86, 7, 2.4)
      orb(a, [0, 0, 47], 82, 82, 28)
      disk(b, 70, 12 + l * 0.125, 37, 3)
      break
    case 'vase':
      focus = [0, 0, 45]
      angle = [0.35, -1, 0.46]
      scale = 113
      add(7, a, [0, 0, 46], [74, 74, 92], 1)
      break
    case 'custom': {
      const low = [Infinity, Infinity, Infinity],
        high = [-Infinity, -Infinity, -Infinity]
      for (const part of d.parts ?? []) {
        add(
          { box: 1, sphere: 2, cylinder: 3, cone: 4 }[part.shape],
          [a, b, '#ffc64b', '#102d47'][part.color],
          part.center,
          part.size,
          part.shape === 'box' ? Math.min(1, Math.min(...part.size) * 0.08) : 0,
        )
        for (let i = 0; i < 3; i++) {
          low[i] = Math.min(low[i], part.center[i] - part.size[i] / 2)
          high[i] = Math.max(high[i], part.center[i] + part.size[i] / 2)
        }
      }
      if (!f.length) throw Error('No concept parts yet.')
      scale = Math.max(...high.map((v, i) => v - low[i])) * 1.39
      for (const part of f)
        part.center = part.center.map((v, i) => v - (i === 2 ? low[i] : (high[i] + low[i]) / 2)) as Triple
      focus = [0, 0, (high[2] - low[2]) / 2]
      angle = [0.53, -1, 0.51]
    }
  }
  return { f, angle, focus, scale }
}
const frag = `#version 300 es
precision highp float;
out vec4 outputPixel;
uniform vec4 pos[40];
uniform vec4 sizes[40];
uniform vec3 colors[40];
uniform int count;
uniform vec3 from, target;
uniform float side,span;
uniform sampler2D labelTex;
float rounded(vec3 q,vec3 b,float r){
 vec3 d=abs(q)-b+r;return min(max(d.x,max(d.y,d.z)),0.)+length(max(d,0.))-r;
}
float column(float r,float z,float radius,float height,float bevel){
 vec2 d=vec2(r-radius,abs(z)-height)+bevel;
 return min(max(d.x,d.y),0.)+length(max(d,0.))-bevel;
}
vec2 scene(vec3 pt){
 vec2 result=vec2(1.e5,0.);
 for(int i=0;i<40;i++){
  if (i>=count)break;
  vec3 p=pt-pos[i].xyz, b=sizes[i].xyz*.5;
  float k=abs(pos[i].w),r=sizes[i].w;
  float dist;
  if(k==1.)dist=rounded(p,b,r);
  else if(k==2.){float m=length(p/b);dist=(m-1.)*min(b.x,min(b.y,b.z));}
  else if(k==3.)dist=column(length(p.xy),p.z,min(b.x,b.y),b.z,r);
  else if(k==4.||k==5.){
    float z=k==4.?p.z:-p.z;
    float h=(b.z-z)/(2.*b.z);
    float radius=min(b.x,b.y);
    float brim=mix(radius*r,radius,h);
    dist=max(abs(z)-b.z,(length(p.xy)-brim)*inversesqrt(1.+pow(radius/(2.*b.z),2.)));
  }else if(k==6.){
    vec2 a=p.xz-vec2(0.,1.);
    dist=length(vec2(length(a)-6.8,p.y))-r;
    dist=max(dist,p.z+2.6);
  }else if(k==7.){
    float height=clamp((p.z+b.z)/(b.z*2.),0.,1.);
    float rad=20.+16.*sin(height*3.14159)+4.*cos(7.*height-2.)-8.*smoothstep(.46,.92,height)+6.*smoothstep(.83,1.,height);
    float v=length(p.xy)-rad;
    dist=max(max(v,abs(p.z)-b.z),min(-v-3.,p.z+b.z-5.))*.7;
  }else{
    dist=rounded(p,b,.3);
    float ink=texture(labelTex,vec2(.5+p.x/(2.*b.x),.5-p.y/(2.*b.y))).a;
    if(ink<.42)dist=max(dist,.36);
  }
  if(pos[i].w<0.)result.x=max(result.x,-dist);
  else if(dist<result.x)result=vec2(dist,float(i));
 }
 return result;
}
vec3 normal(vec3 p,float e){
 vec2 d=vec2(e,0.);
 return normalize(vec3(scene(p+d.xyy).x-scene(p-d.xyy).x,scene(p+d.yxy).x-scene(p-d.yxy).x,scene(p+d.yyx).x-scene(p-d.yyx).x));
}
float shade(vec3 p,vec3 l){
 float x=.45,v=1.;
 for(int i=0;i<19;i++){
   float h=scene(p+l*x).x;
   v=min(v,h*5./x);if(v<.005||x>span*.9)break;
   x+=clamp(h,.38,span*.14);
 }
 return clamp(v,0.,1.);
}
void main(){
 vec3 v=normalize(from),u=normalize(cross(vec3(0,0,1),v)),w=cross(v,u);
 vec2 xy=(gl_FragCoord.xy/side-.5)*span;
 vec3 start=target+u*xy.x+w*xy.y+v*span;
 float farT=start.z/v.z;
 vec3 p=start;
 float epsilon=span*.00032,t=0.;bool hit=false;int item=0;
 for(int j=0;j<97;j++){
    p=start-v*t;
    vec2 d=scene(p);
    if(d.x<epsilon){hit=true;item=int(d.y);break;}
    t+=d.x;if(t>min(farT+epsilon,span*2.))break;
 }
 vec3 light=normalize(vec3(-.52,-.53,1.15));
 if(!hit){
   p=start-v*farT;
   float fade=1.-smoothstep(.23,.52,length(p.xy)/span);
   if(fade<.001){outputPixel=vec4(0.);return;}
   float near=scene(p).x/span;
   float alpha=(.27*exp(-near*21.)+.13*exp(-near*6.)+.12*(1.-shade(p,light)))*fade;
   outputPixel=vec4(.064,.185,.24,alpha);return;
 }
 vec3 n=normal(p,epsilon*1.4);
 float ao=0.,weight=.5;
 for(int i=1;i<6;i++){
    float distance=span*.009*float(i*i);
    ao+=weight*(1.-clamp(scene(p+n*distance).x/distance,0.,1.));weight*=.64;
 }
 float shadow=shade(p+n*epsilon*3.,light);
 float direct=max(dot(n,light),0.)*(.35+.65*shadow);
 float base=.56+.15*n.z+.09*max(dot(n,vec3(.72,-.63,0)),0.);
 float gloss=pow(max(dot(normalize(light+v),n),0.),38.)*.19*shadow;
 vec3 reflected=reflect(-v,n);
 float panel=smoothstep(.8,.91,dot(reflected,normalize(vec3(.77,.41,.51))));
 float edge=pow(1.-clamp(dot(n,v),0.,1.),3.);
 vec3 rgb=pow(colors[item],vec3(2.2))*(vec3(base)+direct*vec3(.82,.76,.69));
 rgb+=vec3(gloss)+vec3(.77,.91,1.)*(.21*panel+.065*edge);
 rgb*=1.-min(.69,ao*.54);
 outputPixel=vec4(pow(rgb,vec3(.4545)),1.);
}`
function init() {
  const canvas = document.createElement('canvas')
  const gl = canvas.getContext('webgl2', {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: false,
  })
  if (!gl) throw Error('Enable graphics acceleration to preview this picture.')
  const program = gl.createProgram()!
  for (const [type, source] of [
    [
      gl.VERTEX_SHADER,
      '#version 300 es\nvoid main(){gl_Position=vec4(float((gl_VertexID<<1)&2)*2.-1.,float(gl_VertexID&2)*2.-1.,0.,1.);}',
    ],
    [gl.FRAGMENT_SHADER, frag],
  ] as const) {
    const shader = gl.createShader(type)!
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
      throw Error(gl.getShaderInfoLog(shader) || 'Shader error')
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS))
    throw Error(gl.getProgramInfoLog(program) || 'Shader setup error')
  gl.useProgram(program)
  const tex = gl.createTexture()
  gl.bindTexture(gl.TEXTURE_2D, tex)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
  return { canvas, gl, loc: (s: string) => gl.getUniformLocation(program, s) }
}
let renderer: ReturnType<typeof init> | undefined
const cache = new Map<string, string>()
export function concept(d: Design, side = 880) {
  if (d.sculpt) return drawPlan(d, side)
  const id = JSON.stringify([side, d.kind, d.color, d.accent, d.detail, d.text, d.parts])
  if (cache.has(id)) return cache.get(id)!
  const { canvas, gl, loc } = (renderer ??= init())
  const { f, angle, focus, scale } = artwork(d)
  canvas.width = canvas.height = side
  gl.viewport(0, 0, side, side)
  const label = document.createElement('canvas')
  label.width = 512
  label.height = 144
  const ctx = label.getContext('2d')!
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = '900 116px Arial'
  ctx.fillText((d.text || 'KALEB').slice(0, 16).toUpperCase(), 256, 78, 501)
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, label)
  gl.uniform4fv(
    loc('pos[0]'),
    f.flatMap((x) => [...x.center, x.type]),
  )
  gl.uniform4fv(
    loc('sizes[0]'),
    f.flatMap((x) => [...x.size, x.round]),
  )
  gl.uniform3fv(
    loc('colors[0]'),
    f.flatMap((x) => [1, 3, 5].map((i) => parseInt(x.color.slice(i, i + 2), 16) / 255)),
  )
  gl.uniform1i(loc('count'), f.length)
  gl.uniform3fv(loc('from'), angle)
  gl.uniform3fv(loc('target'), focus)
  gl.uniform1f(loc('span'), scale)
  gl.uniform1f(loc('side'), side)
  gl.drawArrays(gl.TRIANGLES, 0, 3)
  const image = canvas.toDataURL()
  if (cache.size >= 23) cache.delete(cache.keys().next().value!)
  cache.set(id, image)
  return image
}
