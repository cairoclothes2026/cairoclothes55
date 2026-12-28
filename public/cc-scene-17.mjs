// Cairo Clothes · a short film from one uncut family photo and a street with real
// depth. Four camera shots dissolve into each other. People are never bent,
// re-posed or rippled, so nothing on them can look mechanical.
// Coordinates are in the original 1672 × 941 photo.
const { min, max, PI } = Math;
const floorY = 875, eyeY = 307, cx = 818, camD = 3510;
// Seconds per shot. A window shot always sits between two shots of the family, so
// faces never dissolve into faces.
const shots = [['family', 8], ['dresses', 6], ['close', 7], ['kids', 6]];
// Where each window shot starts along the street.
const windows = { dresses: -2550, kids: 700 };
export const FADE = 1.6;
export const LOOP = shots.reduce((sum, shot) => sum + shot[1], 0);

// Shots on screen at a moment, oldest first. A shot already moves while it
// fades in, so the camera never starts or stops in view.
export function shotsAt(seconds) {
  const list = [];
  let start = 0;
  for (const [name, length] of shots) {
    const age = (((seconds - start + FADE) % LOOP) + LOOP) % LOOP;
    if (age < length + FADE) {
      const k = min(1, age / FADE);
      list.push({ name, alpha: k * k * (3 - 2 * k), time: age - FADE, length });
    }
    start += length;
  }
  return list.sort((a, b) => b.time - a.time);
}

// Where a photo point (ax, ay) sits on screen (u, v), and pixels per photo unit.
export function framing(name, W, H, mode, tall) {
  const ar = mode === 'ar';
  if (name === 'close') return tall
    ? { ax: 830, ay: 330, u: .5, v: .725, size: min(W * .00088, H * .00092) }
    : { ax: ar ? 1010 : 850, ay: 340, u: ar ? .27 : .68, v: .5, size: min(H * .00165, W * .00062) };
  if (name in windows) return tall
    ? { ax: cx, ay: floorY, u: .5, v: .93, size: min(H * .0009, W * .001) }
    : { ax: cx, ay: floorY, u: .5, v: .93, size: min(H * .00112, W * .0005) };
  return tall
    ? { ax: cx, ay: floorY, u: .5, v: .955, size: min(H * .00058, W * .00075) }
    : { ax: cx, ay: floorY, u: ar ? .305 : .7, v: .904, size: min(H * .000988, W * .00043) };
}

// [centre x, ground y, half width, half height, strength]
const shadows = [
  [455, 868, 300, 34, .20], [815, 870, 235, 30, .18], [1205, 870, 310, 34, .20],
  [330, 880, 92, 13, .42], [578, 851, 84, 11, .34], [716, 882, 76, 12, .42],
  [925, 851, 66, 10, .34], [1082, 885, 88, 13, .42], [1326, 852, 84, 11, .34]
];

const vertex = `#version 300 es
in vec2 corner;
uniform vec4 area, uvArea;
out vec2 tex;
void main() { tex = uvArea.xy + corner * uvArea.zw; gl_Position = vec4(area.xy + corner * area.zw, 0., 1.); }`;

// Remove the blue backdrop once at full size, before any scaling, and take its
// colour out of soft edges so hair and shoes keep a clean outline.
const cutout = `#version 300 es
precision highp float;
in vec2 tex; out vec4 col;
uniform sampler2D photo;
void main() {
  const vec3 backdrop = vec3(0., .25, .778);
  vec3 c = texture(photo, tex).rgb;
  float a = 1. - clamp((c.b - max(c.r, c.g) - .02) / .455, 0., 1.);
  vec3 p = max(vec3(0.), c - (1. - a) * backdrop);
  // Hair, skin and cloth here are warm, so extra blue is glow from the backdrop.
  // Bright saturated reds (lips) keep their own colour.
  float warm = max(0., p.r - p.g), tone = p.r / max(a, .01);
  float trust = max(1. - smoothstep(.42, .55, tone), 1. - smoothstep(.18, .32, warm / max(p.r, .01)));
  p.b = min(p.b, max(0., p.g * 1.02 - .55 * trust * warm));
  col = vec4(min(p, vec3(a)), a);
}`;

const people = `#version 300 es
precision highp float;
in vec2 tex; out vec4 col;
uniform sampler2D photo;
void main() { col = texture(photo, tex, -.6); }`;

const dissolve = `#version 300 es
precision highp float;
in vec2 tex; out vec4 col;
uniform sampler2D shot;
uniform float alpha;
void main() { col = vec4(texture(shot, tex).rgb * alpha, alpha); }`;

const contact = `#version 300 es
precision highp float;
in vec2 tex; out vec4 col;
uniform float strength;
void main() {
  float k = max(0., 1. - dot(tex, tex)), a = strength * k * k;
  col = vec4(vec3(.115, .069, .045) * a, a);
}`;

// The shopfronts recede at 30° behind the photo plane. Every pixel is a ray
// from the moving camera through that plane.
const street = `#version 300 es
precision highp float;
in vec2 tex; out vec4 col;
uniform sampler2D shopsA, shopsB, paving;
uniform vec3 cam;
uniform float focal, blur, phase;
void main() {
  const float cs = .8660254037844386, sn = .5, along = 7920., back = 1210., ground = 875.;
  vec2 ray = (tex - cam.xy) / focal;
  float wall = (cam.z + back + cam.x * sn / cs) / (1. - ray.x * sn / cs);
  float height = cam.y + ray.y * wall;
  float strip = ((cam.x + ray.x * wall - 818.) / cs / along + .225) * 2.;
  float x = mod(strip, 2.), a = fract(x);
  vec2 uv = vec2(.001 + .998 * a, (1. - (ground - min(height, ground)) / 1480.) * .978);
  // Slopes come from the unwrapped position, so shop joins stay sharp.
  vec2 plain = vec2(.998 * strip, height * .978 / 1480.), dx = dFdx(plain) * exp2(blur), dy = dFdy(plain) * exp2(blur);
  vec3 paint = x < 1. ? textureGrad(shopsA, uv, dx, dy).rgb : textureGrad(shopsB, uv, dx, dy).rgb;
  float seam = 1. - smoothstep(.0005, .004, min(a, 1. - a));
  // A soft patch of daylight drifts over the glass.
  float light = sin(6.2831853 * (x * 1.5 + height * .00042) - phase);
  paint = (paint * .964 + vec3(.021, .019, .016)) * (1. - .12 * seam) * (1. + .055 * light * vec3(1.05, 1., .9));

  // Tall screens see above the photographed shops: carry the building on in stone.
  float up = -588. - height, rows = up / 250.;
  vec2 face = vec2(strip * along * .5, up);
  vec3 facade = texture(paving, face / 1320., blur - 1.).rgb * vec3(1.02, .9, .74);
  vec2 joints = abs(fract(vec2(face.x / 520. + .5 * mod(floor(rows), 2.), rows) + .5) - .5);
  vec2 gaps = max(vec2(.009, .018), fwidth(vec2(face.x / 520., rows)) * 1.3 * exp2(blur));
  vec2 cuts = (1. - smoothstep(vec2(0.), gaps, joints)) * vec2(.009, .018) / gaps;
  facade *= (1. - .22 * max(cuts.x, cuts.y)) * (1. - .16 * smoothstep(0., 1500., up));
  // A ledge catches the light and drops a soft shadow on the shop signs.
  float soft = fwidth(height) * exp2(blur), ledge = 1. - smoothstep(64. - soft, 64. + soft, up);
  facade *= 1. + .16 * ledge - .2 * (1. - ledge) * exp(-(up - 64.) * .03);
  paint *= 1. - .34 * exp(min(up, 0.) * .022);
  paint = mix(paint, facade, clamp(up / soft + .5, 0., 1.));

  float d = (ground - cam.y) / max(ray.y, .02);
  float X = cam.x + ray.x * d - 818., Z = cam.z - d;
  vec2 slab = vec2(cs * X - sn * Z, sn * X + cs * Z), tile = slab / 1320.;
  vec3 stone = texture(paving, tile, blur - 1.16).rgb;
  vec2 lines = abs(fract(vec2(3. * tile.x + .5 * mod(floor(6. * tile.y), 2.), 6. * tile.y) + .5) - .5);
  vec2 margins = max(vec2(.013, .022), fwidth(tile) * vec2(3.9, 7.8));
  vec2 aa = (1. - smoothstep(vec2(0.), margins, lines)) * vec2(.012, .022) / margins;
  stone *= 1. - .119 * max(aa.x, aa.y);
  float edge = max(0., slab.y + back * cs);
  float shade = .978 - .18 * exp(-edge * .009) - .19 * exp(-edge * .055);
  float sun = .03 * cos(slab.x * .0087 + sin(slab.y * .015) * 1.25 - phase);
  stone *= (shade + sun) * vec3(1.03, 1.018, 1.);

  // Smooth the kerb line instead of leaving a stepped edge on 1x screens.
  col = vec4(mix(stone, paint, clamp((ground - height) / fwidth(height) + .5, 0., 1.)), 1.);
}`;

export function makeScene(canvas, family, shopsA, shopsB, floor) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) throw Error('WebGL unavailable');
  const programs = [], textures = [];

  function program(source) {
    const p = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(p, shader);
      gl.deleteShader(shader);
    }
    gl.bindAttribLocation(p, 0, 'corner');
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
    programs.push(p);
    const known = {};
    return { use: () => gl.useProgram(p), at: name => known[name] ??= gl.getUniformLocation(p, name) };
  }

  function texture(unit, wrap, width, height, image) {
    const t = gl.createTexture();
    textures.push(t);
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    for (const side of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, side, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    return t;
  }
  function shrinkable(unit) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  }

  const corners = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, corners);
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0);
  gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  function quad(p, x, y, w, h, u, v, du, dv) {
    gl.uniform4f(p.at('area'), x, y, w, h);
    gl.uniform4f(p.at('uvArea'), u, v, du, dv);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  // Units: 0 cut-out people, 1 and 2 shops, 3 paving, 4 original photo, then the
  // incoming shot while two shots dissolve.
  const { width, height } = family;
  const target = texture(0, gl.CLAMP_TO_EDGE, width, height);
  texture(1, gl.CLAMP_TO_EDGE, 0, 0, shopsA); shrinkable(1);
  texture(2, gl.CLAMP_TO_EDGE, 0, 0, shopsB); shrinkable(2);
  texture(3, gl.REPEAT, 0, 0, floor); shrinkable(3);
  const original = texture(4, gl.CLAMP_TO_EDGE, 0, 0, family);

  const cut = program(cutout), buffer = gl.createFramebuffer();
  gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, target, 0);
  gl.viewport(0, 0, width, height);
  cut.use();
  gl.uniform1i(cut.at('photo'), 4);
  quad(cut, -1, -1, 2, 2, 0, 0, 1, 1);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.deleteTexture(original);
  textures.splice(textures.indexOf(original), 1);
  shrinkable(0);

  const back = program(street), ink = program(contact), front = program(people), mix = program(dissolve);
  back.use();
  ['shopsA', 'shopsB', 'paving'].forEach((name, i) => gl.uniform1i(back.at(name), i + 1));
  front.use();
  gl.uniform1i(front.at('photo'), 0);
  mix.use();
  gl.uniform1i(mix.at('shot'), 4);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function render({ name, time, length }, W, H, mode, tall, phase) {
    const { ax, ay, u, v, size: fit } = framing(name, W, H, mode, tall);
    const step = time / length, crowd = !(name in windows);
    // A real dolly: people come closer faster than the street behind them.
    const zoom = crowd ? 1 + .055 * step : 1, size = fit * zoom;
    const left = W * u, top = H * v;
    const lens = max(camD, (W - left) / fit * 1.6, left / fit * .96);
    // The window shot travels along the shopfronts, which stand at 30°.
    const walk = crowd ? 0 : windows[name] + 950 * step, side = walk * .8660254;
    const sway = name === 'family' ? 60 * step - 205 : name === 'close' ? 130 * step - 90 : 0;
    // Screen position of a point on the photo plane.
    const sx = x => 2 * (left + (x - ax) * size) / W - 1;
    const sy = y => 1 - 2 * (top + (y - ay) * size) / H;

    gl.disable(gl.BLEND);
    back.use();
    gl.uniform3f(back.at('cam'), cx + sway + side, eyeY, lens / zoom - walk * .5);
    gl.uniform1f(back.at('focal'), lens / zoom);
    gl.uniform1f(back.at('blur'), name === 'close' ? 1.8 : 0);
    gl.uniform1f(back.at('phase'), phase);
    quad(back, -1, 1, 2, -2, ax - left / size + side, ay - top / size, W / size, H / size);
    if (!crowd) return;

    gl.enable(gl.BLEND);
    ink.use();
    for (const [x, y, w, h, strength] of shadows) {
      gl.uniform1f(ink.at('strength'), strength);
      quad(ink, sx(x - w), sy(y - h), sx(x + w) - sx(x - w), sy(y + h) - sy(y - h), -1, -1, 2, 2);
    }
    front.use();
    quad(front, sx(0), sy(0), sx(1672) - sx(0), sy(941) - sy(0), 0, 0, 1, 1);
  }

  let shot = null, shotW = 0, shotH = 0;
  function draw(seconds, mode, tall = false) {
    const W = canvas.width, H = canvas.height;
    const phase = 2 * PI * (seconds % LOOP) / LOOP;
    const [current, next] = shotsAt(seconds);
    gl.viewport(0, 0, W, H);
    render(current, W, H, mode, tall, phase);
    if (!next) return;

    gl.activeTexture(gl.TEXTURE4);
    shot ??= texture(4, gl.CLAMP_TO_EDGE, 1, 1);
    if (shotW !== W || shotH !== H) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, shotW = W, shotH = H, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, buffer);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, shot, 0);
    render(next, W, H, mode, tall, phase);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.enable(gl.BLEND);
    mix.use();
    gl.uniform1f(mix.at('alpha'), next.alpha);
    quad(mix, -1, -1, 2, 2, 0, 0, 1, 1);
  }

  return {
    draw,
    dispose() {
      textures.forEach(t => gl.deleteTexture(t));
      programs.forEach(p => gl.deleteProgram(p));
      gl.deleteFramebuffer(buffer);
      gl.deleteBuffer(corners);
    }
  };
}
