const PAPER_VERTEX = `#version 300 es
in vec2 corner;
void main() {
  gl_Position = vec4(corner, 0.0, 1.0);
}`;

const PAPER_FRAGMENT = `#version 300 es
precision highp float;
precision highp int;

uniform vec2 size;
uniform float ratio;
uniform float above;
uniform float scroll;
uniform vec2 bow;
out vec4 color;

vec3 random(ivec2 cell, int seed) {
  uvec3 v = uvec3(uint(cell.x), uint(cell.y), uint(seed)) * 1664525u + 1013904223u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z;
  v.y += v.z * v.x;
  v.z += v.x * v.y;
  return vec3(v) / 4294967295.0;
}

float noise(vec2 p, int seed) {
  ivec2 cell = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = random(cell, seed).x;
  float b = random(cell + ivec2(1, 0), seed).x;
  float c = random(cell + ivec2(0, 1), seed).x;
  float d = random(cell + ivec2(1, 1), seed).x;
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

float fibres(vec2 p, float spacing, float thickness, int seed) {
  ivec2 home = ivec2(floor(p / spacing));
  float relief = 0.0;
  for (int y = -1; y <= 1; y++) {
    for (int x = -1; x <= 1; x++) {
      ivec2 cell = home + ivec2(x, y);
      vec3 place = random(cell, seed);
      vec3 trait = random(cell, seed + 1);
      vec2 d = p - (vec2(cell) + place.xy) * spacing;
      float lean = place.z * 2.0 - 1.0;
      float angle = lean * abs(lean) * 1.5;
      vec2 along = vec2(cos(angle), sin(angle));
      float u = dot(d, along);
      float reach = spacing * mix(0.35, 0.95, trait.x);
      float v = dot(d, vec2(-along.y, along.x));
      v += (trait.y - 0.5) * 1.4 * u * u / spacing;
      v += sin(u * 0.35 + trait.z * 6.28) * 0.5;
      float width = thickness * mix(0.7, 1.4, trait.z);
      float body = exp(-v * v / (width * width));
      body *= 1.0 - smoothstep(reach * 0.55, reach, abs(u));
      relief += body * (v / width * 1.1 + 0.35) * mix(0.35, 1.0, trait.y);
    }
  }
  return relief;
}

void main() {
  vec2 p = vec2(gl_FragCoord.x, size.y * ratio - gl_FragCoord.y) / ratio;
  float depth = p.y - above;
  float inset = 0.0;
  if (depth < bow.y) {
    float lean = 1.0 - max(depth, 0.0) / bow.y;
    inset = bow.x * lean * lean;
  }
  float middle = size.x * 0.5;
  vec2 q = vec2((p.x - middle) / (1.0 - 2.0 * inset / size.x) + middle, depth + scroll);

  float cloud = noise(q / 58.0, 11) * 0.5 + noise(q / 23.0, 12) * 0.3 + noise(q / 9.0, 13) * 0.2;
  float speckle = (noise(q * vec2(0.8, 1.5), 21) - 0.5) * 0.6 + (noise(q * vec2(1.5, 1.9), 22) - 0.5) * 0.4;
  float tooth = noise(q * 0.9, 23) - noise((q + vec2(0.3, 0.8)) * 0.9, 23);
  float pulp = fibres(q, 9.0, 0.45, 41);

  float tone = 0.974 + (cloud - 0.5) * 0.022 + speckle * 0.034 + tooth * 0.007 - pulp * 0.006;
  color = vec4(clamp(vec3(tone) * mix(vec3(1.0, 0.998, 0.992), vec3(1.0), cloud), 0.0, 1.0), 1.0);
}`;

const createPaperTexture = (canvas) => {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
  if (!gl) {
    canvas.hidden = true;
    return () => {};
  }

  let places = null;
  let drawn = '';

  const compile = (type, source) => {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  };

  const prepare = () => {
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, PAPER_VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, PAPER_FRAGMENT));
    gl.linkProgram(program);
    places = null;
    drawn = '';
    canvas.hidden = !gl.getProgramParameter(program, gl.LINK_STATUS);
    if (canvas.hidden) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const corner = gl.getAttribLocation(program, 'corner');
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
    places = Object.fromEntries(['size', 'ratio', 'above', 'scroll', 'bow']
      .map((name) => [name, gl.getUniformLocation(program, name)]));
  };

  prepare();

  let latest = null;

  const draw = (view) => {
    latest = view;
    if (!places) return;
    const { width, height, above, scroll, rx, ry } = view;
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const state = [width, height, above, scroll, rx, ry, ratio].join();
    if (state === drawn) return;
    drawn = state;

    const pixelWidth = Math.round(width * ratio);
    const pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      gl.viewport(0, 0, pixelWidth, pixelHeight);
    }

    gl.uniform2f(places.size, width, height);
    gl.uniform1f(places.ratio, ratio);
    gl.uniform1f(places.above, above);
    gl.uniform1f(places.scroll, scroll);
    gl.uniform2f(places.bow, rx, ry);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    places = null;
    canvas.hidden = true;
  });
  canvas.addEventListener('webglcontextrestored', () => {
    prepare();
    if (latest) draw(latest);
  });

  return draw;
};
