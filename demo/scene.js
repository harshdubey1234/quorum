'use strict';
/* A very small 3D engine with one job: draw solid boxes that glide to new sizes, and say which one is under
   the pointer. Plain WebGL, no library, so the page still opens straight from disk. */
{
const VERTEX = `#version 300 es
layout(location=0) in vec3 corner;   // one corner of a unit cube, -0.5 to 0.5
layout(location=1) in vec3 normal;   // which way that face points
layout(location=2) in vec4 place;    // x, z, angle, unused
layout(location=3) in vec4 size;     // width, depth, low, high
layout(location=4) in vec3 colour;
uniform vec3 eye, right, up, ahead;  // where the camera is and which way it looks
uniform vec2 lens;
out vec3 shade;
vec3 turn(vec3 p) { float c = cos(place.z), s = sin(place.z); return vec3(p.x*c + p.z*s, p.y, p.z*c - p.x*s); }
void main() {
  vec3 box = vec3(corner.x*size.x, mix(size.z, size.w, corner.y + .5), corner.z*size.y);
  vec3 p = turn(box) + vec3(place.x, 0, place.y) - eye;
  float far = dot(p, ahead);
  gl_Position = vec4(dot(p, right)*lens.x, dot(p, up)*lens.y, far*1.004 - .4, far);
  float light = max(dot(turn(normal), normalize(vec3(.45, .8, .6))), 0.);
  shade = colour * (.76 + .3*light);
}`;
const FRAGMENT = `#version 300 es
precision mediump float;
in vec3 shade; out vec4 pixel;
void main() { pixel = vec4(shade, 1); }`;

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const FIELDS = 11;  // x, z, angle, unused, width, depth, low, high, red, green, blue
const still = matchMedia('(prefers-reduced-motion: reduce)');

/* The 36 corners of a cube, each followed by its face's direction. */
function cube() {
  const out = [];
  for (const axis of [0, 1, 2]) for (const side of [-1, 1]) {
    const normal = [0, 0, 0]; normal[axis] = side;
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) {
      const corner = []; corner[axis] = side / 2; corner[(axis + 1) % 3] = a / 2; corner[(axis + 2) % 3] = b / 2;
      out.push(...corner, ...normal);
    }
  }
  return new Float32Array(out);
}

window.BoxScene = class {
  /* camera: {target, distance, yaw, pitch, swing, across, high}; the last two are how much must fit on screen.
     onHover(key, event) and onPick(key) get a box's key. */
  constructor(holder, {camera, onHover, onPick}) {
    this.holder = holder; this.canvas = holder.querySelector('canvas');
    this.camera = {...camera}; this.home = {...camera}; this.goal = {...camera};
    this.onHover = onHover; this.onPick = onPick;
    this.boxes = new Map(); this.tags = new Map(); this.visible = false; this.frame = 0; this.last = 0;
    this.setup(); this.listen();
  }
  static works() { return !!document.createElement('canvas').getContext('webgl2'); }

  setup() {
    const gl = this.gl = this.canvas.getContext('webgl2', {antialias: true});
    const program = this.program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source); gl.compileShader(shader); gl.attachShader(program, shader);
    }
    gl.linkProgram(program); gl.useProgram(program); gl.enable(gl.DEPTH_TEST);
    this.uniform = Object.fromEntries(['eye', 'right', 'up', 'ahead', 'lens']
      .map(name => [name, gl.getUniformLocation(program, name)]));
    const feed = (index, length, stride, offset, each) => {
      gl.enableVertexAttribArray(index); gl.vertexAttribPointer(index, length, gl.FLOAT, false, stride * 4, offset * 4);
      gl.vertexAttribDivisor(index, each);
    };
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, cube(), gl.STATIC_DRAW);
    feed(0, 3, 6, 0, 0); feed(1, 3, 6, 3, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    feed(2, 4, FIELDS, 0, 1); feed(3, 4, FIELDS, 4, 1); feed(4, 3, FIELDS, 8, 1);
  }

  /* Ask for a box. A new one starts flat and grows. pace sets how fast it gets there. */
  set(id, {x, z, angle = 0, width, depth, low, high, colour, key = null, pace = 9}) {
    const to = [x, z, angle, 0, width, depth, low, high, ...colour], old = this.boxes.get(id);
    const now = old ? old.now : [x, z, angle, 0, width, depth, 0, 0, ...colour];
    this.boxes.set(id, {now, to, key, pace});
  }
  /* A piece of ordinary HTML text pinned to a point in the scene. */
  tag(id, html, at) {
    let entry = this.tags.get(id);
    if (!entry) {
      entry = {el: document.createElement('span')};
      entry.el.className = 'tag'; entry.el.dataset.kind = id.split(':')[0];
      this.holder.append(entry.el); this.tags.set(id, entry);
    }
    if (entry.html !== html) entry.el.innerHTML = entry.html = html;
    entry.at = at; entry.el.hidden = !at;
  }
  turnTo(yaw, pitch) { this.pace = 8; Object.assign(this.goal, {yaw, pitch}); this.wake(); }

  /* ---------- camera ---------- */
  view() {
    const {target, distance, yaw, pitch} = this.camera, wide = this.canvas.clientWidth / this.canvas.clientHeight;
    const ahead = [-Math.sin(yaw) * Math.cos(pitch), -Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
    const right = [Math.cos(yaw), 0, -Math.sin(yaw)];
    const up = [-Math.sin(yaw) * Math.sin(pitch), Math.cos(pitch), -Math.cos(yaw) * Math.sin(pitch)];
    const zoom = distance * Math.min(1 / this.camera.high, wide / this.camera.across);  // fill it, cut nothing off
    return {eye: target.map((v, i) => v - ahead[i] * distance), ahead, right, up, lens: [zoom / wide, zoom]};
  }
  toScreen(point, view) {
    const p = point.map((v, i) => v - view.eye[i]), far = dot(p, view.ahead);
    return [(dot(p, view.right) * view.lens[0] / far + 1) / 2 * this.canvas.clientWidth,
      (1 - dot(p, view.up) * view.lens[1] / far) / 2 * this.canvas.clientHeight];
  }
  /* Shoot a ray from the eye through the pointer and return the key of the nearest box it meets. */
  under(event) {
    const area = this.canvas.getBoundingClientRect(), view = this.view();
    const sx = ((event.clientX - area.left) / area.width * 2 - 1) / view.lens[0];
    const sy = (1 - (event.clientY - area.top) / area.height * 2) / view.lens[1];
    const ray = view.ahead.map((v, i) => v + view.right[i] * sx + view.up[i] * sy);
    let nearest = Infinity, found = null;
    for (const {now: [x, z, angle, , width, depth, low, high], key} of this.boxes.values()) {
      if (key === null) continue;
      const c = Math.cos(angle), s = Math.sin(angle), ox = view.eye[0] - x, oz = view.eye[2] - z;
      const from = [ox * c - oz * s, view.eye[1], ox * s + oz * c];
      const along = [ray[0] * c - ray[2] * s, ray[1], ray[0] * s + ray[2] * c];
      const least = [-width / 2, low, -depth / 2], most = [width / 2, high, depth / 2];
      let enter = 0, leave = Infinity;
      for (const i of [0, 1, 2]) {
        const a = (least[i] - from[i]) / along[i], b = (most[i] - from[i]) / along[i];
        enter = Math.max(enter, Math.min(a, b)); leave = Math.min(leave, Math.max(a, b));
      }
      if (enter <= leave && enter < nearest) { nearest = enter; found = key; }
    }
    return found;
  }

  /* ---------- pointer: drag to turn, tap to pick, hover to read ---------- */
  listen() {
    const {canvas} = this, limit = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    let start = null, moved = false, speed = 0, when = 0;
    canvas.addEventListener('pointerdown', e => {
      start = e; moved = false; speed = 0;
      this.goal.yaw = this.camera.yaw;
    });
    canvas.addEventListener('pointermove', e => {
      if (start && e.buttons) {
        const dx = e.clientX - start.clientX, dy = e.clientY - start.clientY;
        if (!moved && Math.hypot(dx, dy) < 5) return;
        if (!moved) canvas.setPointerCapture(e.pointerId);
        const {swing, yaw} = this.camera, turned = yaw - this.home.yaw;
        const outside = Math.abs(turned) > swing && turned * -dx > 0;
        const turn = moved ? -dx * (outside ? .002 : .008) : 0;  // past the end it follows less and less willingly
        speed = turn / Math.max(8, e.timeStamp - when); when = e.timeStamp; moved = true; start = e;
        this.camera.yaw = this.goal.yaw = yaw + turn;  // the scene stays under the hand, with no lag
        if (e.pointerType === 'mouse')
          this.camera.pitch = this.goal.pitch = limit(this.goal.pitch + dy * .006, .08, 1.4);
        this.point(null, e); return this.wake();
      }
      this.point(this.under(e), e);
    });
    canvas.addEventListener('pointerup', e => {
      const key = start && !moved ? this.under(e) : null;
      if (moved) coast(e.timeStamp - when > 50 || still.matches ? 0 : speed);
      start = null; if (key !== null) this.onPick?.(key);
    });
    /* Let go while moving and it carries on at the same speed, then settles inside its limits. */
    const coast = v => {
      const {swing} = this.camera, home = this.home.yaw;
      this.pace = 5;
      this.goal.yaw = limit(this.camera.yaw + v * 200, home - swing, home + swing);
      this.wake();
    };
    canvas.addEventListener('pointercancel', () => { start = null; coast(0); });
    canvas.addEventListener('pointerleave', e => this.point(null, e));
    canvas.addEventListener('dblclick', () => this.turnTo(this.home.yaw, this.home.pitch));
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; });
    canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.setup(); this.wake(); });
    new ResizeObserver(() => this.wake()).observe(canvas);
    new IntersectionObserver(([entry]) => { this.visible = entry.isIntersecting; this.wake(); }).observe(canvas);
  }
  point(key, event) {
    if (key !== this.hot) { this.hot = key; this.canvas.style.cursor = key === null ? '' : 'pointer'; this.wake(); }
    this.onHover?.(key, event);
  }

  /* ---------- drawing: only while something moves and the canvas is on screen ---------- */
  wake() { if (!this.frame && this.visible && !this.lost) this.frame = requestAnimationFrame(t => this.draw(t)); }
  draw(time) {
    this.frame = 0;
    const {gl, canvas, camera, goal} = this;
    if (!canvas.clientWidth || this.lost) return;
    const seconds = Math.min(.05, (time - this.last) / 1000 || .016);
    const step = pace => still.matches ? 1 : 1 - Math.exp(-seconds * pace);
    this.last = time;
    let moving = false;
    const glide = (from, to, pace) => {
      if (Math.abs(to - from) < .0008) return to;
      moving = true; return from + (to - from) * step(pace);
    };
    for (const k of ['yaw', 'pitch']) camera[k] = glide(camera[k], goal[k], this.pace || 8);
    const data = new Float32Array(this.boxes.size * FIELDS); let count = 0;
    for (const {now, to, key, pace} of this.boxes.values()) {
      for (let i = 0; i < FIELDS; i++) now[i] = glide(now[i], to[i], pace);
      if (now[7] - now[6] < .004) continue;  // too flat to see
      data.set(now, count * FIELDS);
      if (key !== null && key === this.hot) for (let i = 8; i < 11; i++) data[count * FIELDS + i] = now[i] * .7 + .3;
      count++;
    }
    const scale = Math.min(devicePixelRatio, 2);
    const w = Math.round(canvas.clientWidth * scale), h = Math.round(canvas.clientHeight * scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const view = this.view();
    gl.viewport(0, 0, w, h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    for (const [name, value] of Object.entries(view))
      gl[value.length === 2 ? 'uniform2fv' : 'uniform3fv'](this.uniform[name], value);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.DYNAMIC_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, count);
    this.placeTags(view);
    if (moving) this.wake();
  }
  /* Earlier tags win: one that would cover another is hidden until the view turns. */
  placeTags(view) {
    const placed = [];
    for (const {el, at} of this.tags.values()) if (at) {
      const w = el.offsetWidth, h = el.offsetHeight, [px, py] = this.toScreen(at, view);
      const x = Math.max(0, Math.min(this.canvas.clientWidth - w, px - w / 2));
      const y = Math.max(0, Math.min(this.canvas.clientHeight - h, py - h));
      const clash = placed.some(p => x < p.x + p.w + 6 && p.x < x + w + 6 && y < p.y + p.h && p.y < y + h);
      el.style.transform = `translate(${x}px,${y}px)`; el.style.opacity = clash ? 0 : 1;
      if (!clash) placed.push({x, y, w, h});
    }
  }
};
}
