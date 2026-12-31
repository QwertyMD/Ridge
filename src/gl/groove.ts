import { hexToRgb, type Palette } from '../lib/color'
import { MAX_TURNS, R_IN, R_LABEL, R_OUT, progressAt, rotationFor, turnsFor } from '../lib/spiral'
import { BINS, cut, relief } from '../state/cut'

/**
 * Draws the record. The groove is one long line whose height is the loudness that was
 * heard at that moment, so a track slowly raises its own landscape under the needle.
 * Curtains in the disc's own colour hang below the line and hide what lies behind.
 */

const PULSES = 96
const SEGMENTS_PER_TURN = 200
const TIP_SEGMENTS = 3

const GEOMETRY = `
uniform vec2 uView, uCentre;
uniform float uScale, uTilt, uYaw, uRot, uTurns, uHead, uAmp, uSwell;
uniform sampler2D uCut, uPulse;
const float TAU = 6.28318530718;
const float LENS = 0.32;

float swellAt(float r) {
  return texture(uPulse, vec2(clamp((r - ${R_LABEL}) / ${(1 - R_LABEL).toFixed(3)}, 0., 1.), .5)).r;
}
// Measure the trail in turns so it stays the same length on every record.
float trailAt(float behind) {
  float tip = smoothstep(-${TIP_SEGMENTS / SEGMENTS_PER_TURN}, 0., behind);
  return tip * (1. - smoothstep(.04, 1., behind));
}
vec3 grooveAt(float p) {
  float a = TAU * uTurns * p + uRot + uYaw;
  float r = mix(${R_OUT}, ${R_IN}, p);
  float behind = (uHead - p) * uTurns;
  float lift = trailAt(behind) * smoothstep(0., .06, behind);
  float h = texture(uCut, vec2(p, .5)).r * uAmp * mix(.06, 1., lift) + swellAt(r) * uSwell;
  return vec3(r * cos(a), r * sin(a), h);
}
/** Returns view position in xy, depth in z, perspective divisor in w. */
vec4 place(vec3 v) {
  float s = sin(uTilt), c = cos(uTilt);
  float toward = v.z * c - v.y * s;
  return vec4(v.x, v.y * c + v.z * s, toward, 1. - LENS * toward);
}
vec4 project(vec3 v) {
  vec4 q = place(v);
  vec2 px = uCentre * q.w + uScale * q.xy;
  vec2 ndc = px / uView * 2.;
  return vec4(ndc.x - q.w, ndc.y - q.w, -q.z * .4 * q.w, q.w);
}
`

const LINE_VS = `#version 300 es
precision highp float;
in vec2 a;
uniform float uWidth, uSegments;
${GEOMETRY}
out float vHeard; out float vHigh; out float vTrail; out float vGlow; out float vSide;
void main() {
  float p = a.x / uSegments;
  float d = 1. / (uTurns * ${SEGMENTS_PER_TURN}.);
  vec4 here = project(grooveAt(p));
  vec4 back = project(grooveAt(p - d));
  vec4 on = project(grooveAt(p + d));
  vec2 dir = (on.xy / on.w - back.xy / back.w) * uView;
  dir = length(dir) > 1e-4 ? normalize(dir) : vec2(1., 0.);
  vec4 s = texture(uCut, vec2(p, .5));
  vHeard = s.b; vHigh = s.r; vSide = a.y;
  float behind = (uHead - p) * uTurns;
  float trail = trailAt(behind);
  vTrail = trail * vHeard;
  vGlow = trail * exp(-max(behind, 0.) * 14.);
  float w = uWidth * (mix(.7, .85, vHeard) + vTrail * .65 + vGlow * 1.8);
  gl_Position = here;
  gl_Position.xy += vec2(-dir.y, dir.x) * a.y * w / uView * here.w;
  gl_Position.z -= .0016 * here.w;
}`

const LINE_FS = `#version 300 es
precision highp float;
in float vHeard; in float vHigh; in float vTrail; in float vGlow; in float vSide;
uniform vec3 uDisc, uInk, uAccent, uSecond;
uniform float uHalo;
out vec4 o;
void main() {
  vec3 faint = mix(uDisc, uInk, .085);
  vec3 etched = mix(uDisc, mix(uInk, uAccent, .45), .17 + .04 * vHigh);
  // Quiet passages take the second colour, loud ones the accent, peaks go white.
  vec3 line = mix(uSecond, uAccent, smoothstep(.12, .6, vHigh));
  line = mix(line, uInk, smoothstep(.72, 1., vHigh) * .75);
  vec3 c = mix(mix(faint, etched, vHeard), line, vTrail);
  c = mix(c, uInk, clamp(vGlow * 1.2, 0., 1.));
  // The halo pass adds light and nothing else.
  float a = uHalo > 0. ? pow(1. - abs(vSide), 2.) * uHalo * (vTrail * (.35 + vHigh) + vGlow * 1.6) : 1.;
  o = vec4(c * a, uHalo > 0. ? 0. : 1.);
}`

const CURTAIN_VS = `#version 300 es
precision highp float;
in vec2 a;
uniform float uSegments;
${GEOMETRY}
void main() {
  vec3 v = grooveAt(a.x / uSegments);
  if (a.y < 0.) v.z = -.004;
  gl_Position = project(v);
}`

const FLAT_FS = `#version 300 es
precision highp float;
uniform vec3 uDisc;
out vec4 o;
void main() { o = vec4(uDisc, 1.); }`

const FACE_VS = `#version 300 es
precision highp float;
in vec2 a;
uniform float uRadius, uLift, uSpin;
${GEOMETRY}
out vec2 vUv;
void main() {
  float t = uSpin + uYaw;
  vec2 p = mat2(cos(t), sin(t), -sin(t), cos(t)) * a;
  vUv = vec2(a.x, -a.y) * .5 + .5;
  gl_Position = project(vec3(p * uRadius, uLift));
}`

const DISC_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform vec3 uDisc, uAccent, uSecond;
uniform vec2 uSheen;
out vec4 o;
void main() {
  // Light catches a pressed record in two narrow fans that stay put while it turns.
  vec2 q = vUv * 2. - 1.;
  float a = atan(-q.y, q.x);
  float r = length(q);
  float one = pow(abs(cos(a - uSheen.x)), 26.);
  float two = pow(abs(cos(a - uSheen.y)), 40.);
  vec3 light = uAccent * one * .34 + uSecond * two * .24;
  // The pressed edge picks up the same light.
  float edge = smoothstep(.972, .984, r) * smoothstep(1., .992, r);
  o = vec4(uDisc + light * smoothstep(.2, .75, r) * smoothstep(1., .96, r) + mix(uAccent, uSecond, .5 + .5 * cos(a - uSheen.x)) * edge * .5, 1.);
}`

const LABEL_FS = `#version 300 es
precision highp float;
in vec2 vUv;
uniform sampler2D uArt;
uniform vec3 uDisc;
uniform float uHasArt;
out vec4 o;
void main() {
  float r = length(vUv - .5) * 2.;
  vec3 c = mix(uDisc, texture(uArt, vUv).rgb, uHasArt);
  o = vec4(mix(uDisc, c, smoothstep(.034, .042, r)), 1.);
}`

export interface Pose {
  /** Disc centre in CSS pixels from the top left. */
  x: number
  y: number
  /** Disc radius in CSS pixels. */
  size: number
  /** 0 looks straight down, about 1.2 looks across the surface. */
  tilt: number
  yaw: number
}

type Rgb = [number, number, number]

const mix = (a: Rgb, b: Rgb, t: number) => a.map((v, i) => v + (b[i] - v) * t) as Rgb
const unit = (hex: string) => hexToRgb(hex).map((v) => v / 255) as Rgb

export class Groove {
  private gl: WebGL2RenderingContext
  private line: Program
  private curtain: Program
  private disc: Program
  private label: Program
  private strip: WebGLVertexArrayObject
  private fan: WebGLVertexArrayObject
  private fanSize = 98
  private cutTex: WebGLTexture
  private pulseTex: WebGLTexture
  private artTex: WebGLTexture
  private hasArt = 0
  private labelScale = 0
  private slide = 0
  private shaped = new Uint8Array(BINS * 4)
  private target = new Uint8Array(BINS * 4)
  private seenVersion = -1
  private refreshAt = 0
  private pulses = new Uint8Array(PULSES * 4)
  private pulseAt = 0
  private ground: Rgb = [0, 0, 0]
  private ink: Rgb = [0, 0, 0]
  private accent: Rgb = [0, 0, 0]
  private second: Rgb = [0, 0, 0]
  private painted = false
  private pose: Pose | null = null
  private rotation = 0
  private turns = 14

  /** Where the disc is heading. The drawing eases toward it. */
  goal: Pose = { x: 0, y: 0, size: 100, tilt: 0.4, yaw: 0 }
  needle = Math.PI

  constructor(private canvas: HTMLCanvasElement) {
    const gl = canvas.getContext('webgl2', { antialias: true, alpha: true, premultipliedAlpha: true })
    if (!gl) throw new Error('WebGL2 is not available')
    this.gl = gl
    this.line = new Program(gl, LINE_VS, LINE_FS)
    this.curtain = new Program(gl, CURTAIN_VS, FLAT_FS)
    this.disc = new Program(gl, FACE_VS, DISC_FS)
    this.label = new Program(gl, FACE_VS, LABEL_FS)

    const n = MAX_TURNS * SEGMENTS_PER_TURN
    const verts = new Float32Array((n + 1) * 4)
    for (let i = 0; i <= n; i++) verts.set([i, -1, i, 1], i * 4)
    this.strip = this.buffer(verts)
    const fan = [0, 0]
    for (let i = 0; i <= this.fanSize - 2; i++) {
      const t = (i / (this.fanSize - 2)) * Math.PI * 2
      fan.push(Math.cos(t), Math.sin(t))
    }
    this.fan = this.buffer(new Float32Array(fan))

    this.cutTex = this.texture(BINS, gl.LINEAR)
    this.pulseTex = this.texture(PULSES, gl.LINEAR)
    this.artTex = this.texture(1, gl.LINEAR)
    gl.enable(gl.DEPTH_TEST)
    gl.depthFunc(gl.LEQUAL)
  }

  private buffer(data: Float32Array<ArrayBuffer>) {
    const { gl } = this
    const vao = gl.createVertexArray()!
    gl.bindVertexArray(vao)
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW)
    gl.enableVertexAttribArray(0)
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0)
    return vao
  }

  private texture(width: number, filter: number) {
    const { gl } = this
    const tex = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(width * 4))
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    return tex
  }

  setLabel(image: HTMLImageElement | null) {
    this.labelScale = 0
    this.hasArt = image ? 1 : 0
    if (!image) return
    const { gl } = this
    const size = 512
    const c = document.createElement('canvas')
    c.width = c.height = size
    const ctx = c.getContext('2d')!
    const side = Math.min(image.naturalWidth, image.naturalHeight) || size
    ctx.drawImage(
      image,
      (image.naturalWidth - side) / 2, (image.naturalHeight - side) / 2, side, side, 0, 0, size, size,
    )
    gl.bindTexture(gl.TEXTURE_2D, this.artTex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c)
    gl.generateMipmap(gl.TEXTURE_2D)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
  }

  /** Progress under a point on screen, or null when it misses the groove. */
  hit(x: number, y: number): number | null {
    if (!this.pose) return null
    const { x: cx, y: cy, size, tilt, yaw } = this.pose
    const lens = 0.32
    const sx = (x - cx) / size + this.slide
    const sy = (cy - y) / size
    const [s, c] = [Math.sin(tilt), Math.cos(tilt)]
    const py = sy / (c - lens * sy * s)
    const px = sx * (1 + lens * py * s)
    return progressAt(px, py, this.turns, this.rotation + yaw + this.slide)
  }

  /** Returns true while something is still moving. */
  draw(dt: number, view: {
    palette: Palette
    progress: number
    duration: number
    playing: boolean
    calm: boolean
    featured: boolean
    bass: number
  }): boolean {
    const { gl, canvas } = this
    const ease = (rate: number) => (view.calm ? 1 : 1 - Math.exp(-dt * rate))
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    if (!w || !h) return false
    const dpr = Math.min(devicePixelRatio || 1, 2)
    const resized = canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)
    if (resized) {
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
    }

    // Colours
    const k = this.painted ? ease(3.2) : 1
    this.painted = true
    const [g, i, a] = [unit(view.palette.ground), unit(view.palette.ink), unit(view.palette.accent)]
    this.ground = mix(this.ground, g, k)
    this.ink = mix(this.ink, i, k)
    this.accent = mix(this.accent, a, k)
    this.second = mix(this.second, unit(view.palette.second), k)
    let moving = this.ground.some((v, n) => Math.abs(v - g[n]) > 0.002)

    // Camera
    const p = (this.pose ??= { ...this.goal })
    // Keep the grooves aligned with the sleeve while the window resizes.
    const e = resized ? 1 : ease(4.6)
    for (const key of ['x', 'y', 'size', 'tilt', 'yaw'] as const) {
      const gap = this.goal[key] - p[key]
      p[key] += gap * e
      if (Math.abs(gap) > (key === 'tilt' || key === 'yaw' ? 0.0005 : 0.2)) moving = true
    }

    // Relief: heights glide to their new values, so a new track grows out of the old one.
    this.refreshAt -= dt
    if (cut.version !== this.seenVersion && this.refreshAt <= 0) {
      relief(cut.bins, this.target)
      this.seenVersion = cut.version
      this.refreshAt = 0.09
    }
    const rise = ease(7)
    let rising = false
    for (let n = 0; n < this.shaped.length; n++) {
      const gap = this.target[n] - this.shaped[n]
      if (!gap) continue
      rising = true
      const step = gap * rise
      this.shaped[n] += Math.abs(step) < 1 ? Math.sign(gap) : step
    }
    if (rising) {
      gl.bindTexture(gl.TEXTURE_2D, this.cutTex)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, BINS, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.shaped)
      moving = true
    }

    // Bass leaves the label and travels outward.
    this.pulseAt += dt * 60
    if (this.pulseAt >= 1) {
      const steps = Math.min(3, Math.floor(this.pulseAt))
      this.pulseAt %= 1
      this.pulses.copyWithin(steps * 4, 0, (PULSES - steps) * 4)
      const v = view.calm ? 0 : Math.max(0, view.bass - 0.28) * 1.35 * 255
      for (let n = 0; n < steps; n++) this.pulses.fill(v, n * 4, n * 4 + 4)
      gl.bindTexture(gl.TEXTURE_2D, this.pulseTex)
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, PULSES, 1, gl.RGBA, gl.UNSIGNED_BYTE, this.pulses)
    }
    if (this.pulses.some((v, n) => n % 4 === 0 && v > 1)) moving = true

    // Position under the needle decides the rotation.
    const turns = turnsFor(view.duration)
    if (turns !== this.turns) this.turns = turns
    const wantRot = view.calm ? this.needle : rotationFor(view.progress, turns, this.needle)
    const gap = Math.atan2(Math.sin(wantRot - this.rotation), Math.cos(wantRot - this.rotation))
    this.rotation += gap * ease(12)
    if (Math.abs(gap) > 0.001) moving = true

    this.labelScale += (1 - this.labelScale) * ease(6)
    if (this.labelScale < 0.995) moving = true
    else this.labelScale = 1
    // Roll each new pressing out from behind its sleeve.
    this.slide = view.featured ? (1 - this.labelScale) * 1.35 : 0

    // Drawing
    const disc = mix(this.ground, this.ink, 0.035)
    gl.viewport(0, 0, canvas.width, canvas.height)
    gl.clearColor(0, 0, 0, 0)
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT)

    const common = (prog: Program) => {
      prog.use()
      prog.set2('uView', w, h)
      prog.set2('uCentre', p.x - p.size * this.slide, h - p.y)
      prog.set('uScale', p.size)
      prog.set('uTilt', p.tilt)
      prog.set('uYaw', p.yaw)
      prog.set('uRot', this.rotation + this.slide)
      prog.set('uTurns', this.turns)
      prog.set('uHead', view.duration ? view.progress : -1)
      prog.set('uAmp', 0.052)
      prog.set('uSwell', 0.012)
      prog.tex('uCut', 0, this.cutTex)
      prog.tex('uPulse', 1, this.pulseTex)
      prog.set3('uDisc', disc)
      prog.set3('uInk', this.ink)
      prog.set3('uAccent', this.accent)
      prog.set3('uSecond', this.second)
    }
    const segments = this.turns * SEGMENTS_PER_TURN
    const count = (segments + 1) * 2

    common(this.disc)
    this.disc.set2('uSheen', p.yaw + 2.2, p.yaw + 0.75)
    this.disc.set('uRadius', 1)
    this.disc.set('uLift', -0.005)
    this.disc.set('uSpin', 0)
    gl.bindVertexArray(this.fan)
    gl.drawArrays(gl.TRIANGLE_FAN, 0, this.fanSize + 1)

    common(this.curtain)
    this.curtain.set('uSegments', segments)
    gl.bindVertexArray(this.strip)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, count)

    common(this.line)
    this.line.set('uSegments', segments)
    const width = Math.max(1, p.size / 420) * 1.15
    this.line.set('uWidth', width)
    this.line.set('uHalo', 0)
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, count)
    // Same line again, wide and additive: the glow. Only the latest turn emits light.
    if (view.duration) {
      const head = view.progress * segments
      const start = Math.max(0, Math.floor(head) - SEGMENTS_PER_TURN)
      const end = Math.min(segments, Math.ceil(head) + TIP_SEGMENTS)
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE)
      gl.depthMask(false)
      this.line.set('uWidth', width * 7)
      this.line.set('uHalo', 0.2 + Math.min(1, view.bass) * 0.22)
      gl.drawArrays(gl.TRIANGLE_STRIP, start * 2, (end - start + 1) * 2)
      gl.depthMask(true)
      gl.disable(gl.BLEND)
    }

    common(this.label)
    this.label.set('uRadius', R_LABEL * (0.7 + 0.3 * this.labelScale))
    this.label.set('uLift', 0.004)
    this.label.set('uSpin', this.rotation + this.slide - this.needle)
    this.label.set('uHasArt', this.hasArt * this.labelScale)
    this.label.tex('uArt', 2, this.artTex)
    gl.bindVertexArray(this.fan)
    gl.drawArrays(gl.TRIANGLE_FAN, 0, this.fanSize + 1)

    return moving
  }

  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}

class Program {
  private program: WebGLProgram
  private places = new Map<string, WebGLUniformLocation | null>()

  constructor(private gl: WebGL2RenderingContext, vs: string, fs: string) {
    this.program = gl.createProgram()!
    for (const [type, source] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const shader = gl.createShader(type)!
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
        throw new Error(`Shader: ${gl.getShaderInfoLog(shader)}`)
      }
      gl.attachShader(this.program, shader)
    }
    gl.bindAttribLocation(this.program, 0, 'a')
    gl.linkProgram(this.program)
    if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {
      throw new Error(`Program: ${gl.getProgramInfoLog(this.program)}`)
    }
  }

  use = () => this.gl.useProgram(this.program)
  private at(name: string) {
    if (!this.places.has(name)) this.places.set(name, this.gl.getUniformLocation(this.program, name))
    return this.places.get(name)!
  }
  set = (name: string, v: number) => this.gl.uniform1f(this.at(name), v)
  set2 = (name: string, x: number, y: number) => this.gl.uniform2f(this.at(name), x, y)
  set3 = (name: string, v: Rgb) => this.gl.uniform3f(this.at(name), ...v)
  tex(name: string, unit: number, t: WebGLTexture) {
    this.gl.activeTexture(this.gl.TEXTURE0 + unit)
    this.gl.bindTexture(this.gl.TEXTURE_2D, t)
    this.gl.uniform1i(this.at(name), unit)
  }
}
