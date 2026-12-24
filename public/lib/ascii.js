// Fullscreen character-grid renderer. Scenes write cells; WebGL2 draws glyphs and glow.

const FIRST = 32, COUNT = 95;
const FONT = '"Cascadia Mono", "SF Mono", Menlo, Consolas, "Roboto Mono", "DejaVu Sans Mono", monospace';
const TARGET_CELLS = 36000;
const FRAME = 1000 / 30;

export class Grid {
  resize(cols, rows, cw, ch) {
    Object.assign(this, { cols, rows, cw, ch });
    const n = cols * rows;
    this.char = new Uint8Array(n).fill(FIRST);
    this.fg = new Float32Array(n * 3);   // glyph colour, 0..1
    this.bg = new Float32Array(n * 3);   // cell backing colour
    this.em = new Float32Array(n * 3);   // emitted light, blurred into glow
  }
  // Opaque cell: glyph plus a backing tint of the same colour. Hides light behind it.
  set(x, y, c, col, k = 1, back = 0.35) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x, j = i * 3;
    this.char[i] = c.charCodeAt(0);
    for (let n = 0; n < 3; n++) {
      this.fg[j + n] = col[n] * k;
      this.bg[j + n] = col[n] * k * back;
      this.em[j + n] = 0;
    }
  }
  // Glyph only: keeps whatever is behind it.
  over(x, y, c, col, k = 1) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const i = y * this.cols + x, j = i * 3;
    this.char[i] = c.charCodeAt(0);
    for (let n = 0; n < 3; n++) this.fg[j + n] = col[n] * k;
  }
  emit(x, y, col, k = 1) {
    x = Math.floor(x); y = Math.floor(y);
    if (x < 0 || y < 0 || x >= this.cols || y >= this.rows) return;
    const j = (y * this.cols + x) * 3;
    for (let n = 0; n < 3; n++) this.em[j + n] += col[n] * k;
  }
  save() {
    this.saved = [this.char.slice(), this.fg.slice(), this.bg.slice(), this.em.slice()];
  }
  restore() {
    const [c, f, b, e] = this.saved;
    this.char.set(c); this.fg.set(f); this.bg.set(b); this.em.set(e);
  }
}

const VERT = `#version 300 es
void main() {
  vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2);
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

const FRAG = `#version 300 es
precision highp float;
uniform sampler2D uCells, uBack, uGlow, uAtlas;
uniform ivec2 uCell;
uniform float uHeight;
out vec4 color;
void main() {
  ivec2 px = ivec2(gl_FragCoord.x, uHeight - gl_FragCoord.y);
  ivec2 cell = px / uCell;
  vec4 c = texelFetch(uCells, cell, 0);
  int g = int(c.a * 255.0 + 0.5) - ${FIRST};
  float ink = texelFetch(uAtlas, px - cell * uCell + ivec2(g * uCell.x, 0), 0).a;
  vec3 glow = texture(uGlow, vec2(px) / vec2(uCell * textureSize(uGlow, 0))).rgb;
  vec3 back = texelFetch(uBack, cell, 0).rgb;
  vec3 rgb = back + glow * 0.42;
  rgb = mix(rgb, c.rgb * (1.0 + glow * 0.9) + glow * 0.25, ink);
  color = vec4(rgb, 1.0);
}`;

function program(gl) {
  const p = gl.createProgram();
  for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    gl.attachShader(p, s);
  }
  gl.linkProgram(p);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) {
    throw new Error(gl.getProgramInfoLog(p) || 'Shader failed to link');
  }
  return p;
}

class Renderer {
  constructor(canvas) {
    this.gl = canvas.getContext('webgl2', { alpha: false, antialias: false });
    if (this.gl) this.init();
  }
  init() {
    const gl = this.gl, p = this.program = program(gl);
    gl.useProgram(p);
    gl.bindVertexArray(gl.createVertexArray());
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    this.tex = ['uCells', 'uBack', 'uGlow', 'uAtlas'].map((name, unit) => {
      const t = gl.createTexture(), f = name === 'uGlow' ? gl.LINEAR : gl.NEAREST;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, f);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.uniform1i(gl.getUniformLocation(p, name), unit);
      return t;
    });
  }
  resize(g, w, h, dcw, dch) {
    const gl = this.gl, n = g.cols * g.rows;
    gl.viewport(0, 0, w, h);
    gl.uniform2i(gl.getUniformLocation(this.program, 'uCell'), dcw, dch);
    gl.uniform1f(gl.getUniformLocation(this.program, 'uHeight'), h);
    this.cells = new Uint8Array(n * 4);
    this.back = new Uint8Array(n * 4);
    this.glow = new Uint8Array(n * 4);
    this.tmp = new Float32Array(n * 3);
    this.kernels = [this.kernel(g.cw), this.kernel(g.ch)];

    const a = document.createElement('canvas');
    a.width = dcw * COUNT; a.height = dch;
    const c = a.getContext('2d');
    c.font = `600 ${Math.floor(Math.min(dch * 0.92, dcw / 0.56))}px ${FONT}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    for (let i = 0; i < COUNT; i++) {
      c.save();
      c.beginPath();
      c.rect(i * dcw, 0, dcw, dch);
      c.clip();
      c.fillText(String.fromCharCode(FIRST + i), (i + 0.5) * dcw, dch * 0.53);
      c.restore();
    }
    gl.activeTexture(gl.TEXTURE3);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, a);
  }
  // Glow is a tight core plus a wide halo, sized in pixels so it stays round.
  kernel(size) {
    const r = Math.max(1, Math.ceil(44 / size)), k = [];
    for (let d = -r; d <= r; d++) {
      const p = d * size;
      k.push(Math.exp(-(p * p) / 180) * 0.6 + Math.exp(-(p * p) / 900) * 0.26);
    }
    return k;
  }
  blur(g) {
    const { cols, rows, em } = g, { tmp, glow } = this, [kx, ky] = this.kernels;
    const rx = kx.length >> 1, ry = ky.length >> 1;
    tmp.fill(0);
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const j = (y * cols + x) * 3, r = em[j], gr = em[j + 1], b = em[j + 2];
      if (r + gr + b === 0) continue;
      const lo = Math.max(-rx, -x), hi = Math.min(rx, cols - 1 - x);
      for (let d = lo; d <= hi; d++) {
        const o = j + d * 3, k = kx[d + rx];
        tmp[o] += r * k; tmp[o + 1] += gr * k; tmp[o + 2] += b * k;
      }
    }
    for (let y = 0; y < rows; y++) {
      const lo = Math.max(-ry, -y), hi = Math.min(ry, rows - 1 - y);
      for (let x = 0; x < cols; x++) {
        let r = 0, gr = 0, b = 0;
        for (let d = lo; d <= hi; d++) {
          const o = ((y + d) * cols + x) * 3, k = ky[d + ry];
          r += tmp[o] * k; gr += tmp[o + 1] * k; b += tmp[o + 2] * k;
        }
        const i = (y * cols + x) * 4;
        // Soft shoulder so dense lights keep their colour instead of clipping.
        glow[i] = 255 * r / (1 + r); glow[i + 1] = 255 * gr / (1 + gr); glow[i + 2] = 255 * b / (1 + b);
      }
    }
  }
  draw(g) {
    const gl = this.gl, { cells, back, glow } = this;
    const byte = v => v <= 0 ? 0 : v >= 1 ? 255 : v * 255;
    for (let i = 0, j = 0, n = g.cols * g.rows * 4; i < n; i += 4, j += 3) {
      for (let c = 0; c < 3; c++) {
        cells[i + c] = byte(g.fg[j + c]);
        back[i + c] = byte(g.bg[j + c]);
      }
      cells[i + 3] = g.char[i >> 2];
    }
    this.blur(g);
    [cells, back, glow].forEach((data, unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, g.cols, g.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
    });
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}

export function run(canvas, scene) {
  const renderer = new Renderer(canvas);
  if (!renderer.gl) {
    const p = document.createElement('p');
    p.className = 'notice';
    p.textContent = 'This artwork needs WebGL 2. Turn on hardware acceleration or open it in a current browser.';
    canvas.replaceWith(p);
    return;
  }
  const g = new Grid();
  const pointer = { x: -1e4, y: -1e4, active: false, clicks: 0 };
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  let t = 0, last = 0, dirty = true, lost = false;

  function resize() {
    const w = innerWidth, h = innerHeight, dpr = Math.min(devicePixelRatio || 1, 2);
    if (!w || !h) return;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    // Small enough for detail, but never too few device pixels to read a glyph.
    const ch = Math.max(6.5, 9 / dpr, Math.sqrt(w * h / TARGET_CELLS / 0.55));
    const dch = Math.round(ch * dpr), dcw = Math.max(1, Math.round(ch * 0.55 * dpr));
    g.resize(Math.ceil(canvas.width / dcw), Math.ceil(canvas.height / dch), dcw / dpr, dch / dpr);
    g.width = w; g.height = h;
    renderer.resize(g, canvas.width, canvas.height, dcw, dch);
    scene.layout(g);
    dirty = true;
  }
  function frame(now) {
    requestAnimationFrame(frame);
    if (lost || !g.cols) return;
    const gap = now - last;
    if (still.matches) {
      if (!dirty) return;
      t = 56.5; // a settled moment: lights on, sleigh in open sky
    } else {
      if (gap < FRAME - 4) return;
      t += Math.min(gap, 100) / 1000;
    }
    last = now;
    dirty = false;
    scene.draw(g, t, still.matches ? 0 : Math.min(gap, 100) / 1000, pointer);
    renderer.draw(g);
  }

  const act = () => { pointer.clicks++; dirty = true; };
  addEventListener('resize', resize);
  addEventListener('pointermove', e => { pointer.x = e.clientX / g.cw; pointer.y = e.clientY / g.ch; pointer.active = true; });
  addEventListener('pointerdown', e => { pointer.x = e.clientX / g.cw; pointer.y = e.clientY / g.ch; pointer.active = true; act(); });
  const leave = () => { pointer.active = false; };
  document.documentElement.addEventListener('pointerleave', leave);
  addEventListener('pointercancel', leave);
  addEventListener('pointerup', e => { if (e.pointerType !== 'mouse') leave(); });
  addEventListener('keydown', e => { if (e.code === 'Space' && !e.repeat) { e.preventDefault(); act(); } });
  canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; });
  canvas.addEventListener('webglcontextrestored', () => { renderer.init(); lost = false; resize(); });
  resize();
  requestAnimationFrame(frame);
}
