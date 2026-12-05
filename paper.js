'use strict';

const sheets = [...document.querySelectorAll('.sheet')];
const links = [...document.querySelectorAll('nav a')];
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
const root = document.documentElement;
const last = sheets.length - 1;
const clamp = (n, max = 1) => Math.min(max, Math.max(0, n));
const ease = n => n * n * (3 - 2 * n);
let active = -1;
let frame = 0;
let step = 1;
let transition = null;
let destination = null;
let previousPosition = -1;

// The touch scrollport moves the peel spacer inside the stationary viewport.
const touchScreen = matchMedia('(any-pointer: coarse)').matches;
const wheelTrack = document.querySelector('.desk-scroll');
const scrollport = touchScreen ? document.body : wheelTrack;
const corners = [[0, 0], [100, 0], [100, 104], [0, 104]];
const grips = [
  { angle: 44, radius: 14, turn: 2.64 },
  { angle: 143, radius: 10, turn: 2.90 },
  { angle: -7, radius: 21, turn: 2.38 },
  { angle: -128, radius: 16, turn: 2.75 },
];
const layers = sheets.map((sheet, index) => {
  sheet.style.zIndex = sheets.length - index;
  const contact = document.createElement('div');
  contact.className = 'contact-shadow';
  contact.setAttribute('aria-hidden', 'true');
  for (const name of ['ambient', 'bottom', 'edge']) {
    const blur = document.createElement('div');
    blur.className = name;
    blur.append(document.createElement('span'));
    contact.append(blur);
  }
  sheet.prepend(contact);
  return { sheet, contact, paper: sheet.querySelector('.paper') };
});

// Cut the note once in its own coordinates. As it curls, each strip keeps
// its ink and paper together; only its projected transform and light change.
function cut(points, distance, boundary, above) {
  const result = [];
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const da = distance(a) - boundary, db = distance(b) - boundary;
    if (above ? da >= 0 : da <= 0) result.push(a);
    if (da * db < 0) {
      const f = da / (da - db);
      result.push([a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])]);
    }
  }
  return result;
}

function polygon(points) {
  return 'polygon(' + points.map(([x, y]) => x + '% ' + y / 1.04 + '%').join(',') + ')';
}

const overlay = document.createElement('div');
overlay.className = 'bend';
overlay.inert = true;
overlay.setAttribute('aria-hidden', 'true');
const shadow = document.createElement('canvas');
shadow.className = 'curl-shadow';
// The shadow has no fine detail. Blur this small mask before scaling it to
// sheet size, instead of filtering a screen-sized SVG on every scroll frame.
const shadowInk = shadow.getContext('2d');

const sampleCount = touchScreen ? 4 : 13;
const lightSamples = Array.from({ length: sampleCount }, (_, i) => {
  const radius = .24 * Math.sqrt(i / (sampleCount - 1)), angle = i * 2.39996;
  return [.34 + radius * Math.cos(angle), .55 + radius * Math.sin(angle)];
});

let curling = null;
let pixelsPerUnit = 1;
let mesh = null;

const grain = new Image();
grain.src = 'assets/grain.svg';
async function prepareTexture(index) {
  const layer = layers[index];
  const revision = layer.revision = (layer.revision || 0) + 1;
  layer.texture = null;
  try {
    await Promise.all([document.fonts.ready, grain.decode(), layers[0].paper.querySelector('img').decode()]);
    if (revision !== layer.revision) return;
    const scale = Math.min(devicePixelRatio, touchScreen ? 1.5 : 2);
    const { canvas, color } = paintPaper(layer.sheet, pixelsPerUnit * 100, scale, grain);
    const { angle } = grips[index];
    const nx = Math.cos(angle * Math.PI / 180), ny = Math.sin(angle * Math.PI / 180);
    const along = corners.map(([x,y]) => nx*x + ny*y);
    const across = corners.map(([x,y]) => -ny*x + nx*y);
    const near = Math.min(...along), vMin = Math.min(...across);
    const density = pixelsPerUnit * scale;
    const atlas = document.createElement('canvas');
    atlas.width = Math.ceil((Math.max(...along) - near) * density);
    atlas.height = Math.ceil((Math.max(...across) - vMin) * density);
    const ctx = atlas.getContext('2d');
    ctx.setTransform(nx, -ny, ny, nx, -near*density, -vMin*density);
    ctx.drawImage(canvas, 0, 0, 100*density, 104*density);
    layer.texture = { atlas, vMin, density, color };
  } catch {
    // The live mesh also handles assets that are still unavailable.
  }
}

const surface = document.createElement('canvas');
surface.className = 'curl-surface';
const surfaceInk = surface.getContext('2d');
const litAtlas = document.createElement('canvas');
const lightInk = litAtlas.getContext('2d');

function lightTexture(texture, profile, near, far, crease, radius, turn) {
  const { atlas, density, color } = texture;
  if (litAtlas.width !== atlas.width || litAtlas.height !== atlas.height) {
    litAtlas.width = atlas.width;
    litAtlas.height = atlas.height;
  }
  lightInk.globalCompositeOperation = 'copy';
  lightInk.drawImage(atlas, 0, 0);
  lightInk.globalCompositeOperation = 'source-atop';
  const ink = lightInk.createLinearGradient(0, 0, (far-near)*density, 0);
  const shade = lightInk.createLinearGradient(0, 0, (far-near)*density, 0);
  function stop(axis) {
    const at = clamp((axis-near) / (far-near));
    const light = profile(axis);
    ink.addColorStop(at, `color-mix(in srgb, ${color} ${77*light.back}%, transparent)`);
    shade.addColorStop(at, `rgba(58,44,32,${light.shade})`);
  }
  stop(near);
  for (let i=0; i<=30; i++) {
    const axis = crease + radius*turn*i/30;
    if (axis > near && axis < far) stop(axis);
  }
  for (let i=1; i<=6; i++) {
    const axis = crease + radius*(turn + i*.7);
    if (axis > near && axis < far) stop(axis);
  }
  stop(far);
  for (const gradient of [ink, shade]) {
    lightInk.fillStyle = gradient;
    lightInk.fillRect(0, 0, atlas.width, atlas.height);
  }
  surfaceInk.resetTransform();
  surfaceInk.clearRect(0, 0, surface.width, surface.height);
}

function drawTextureStrip(texture, near, nx, ny, from, to, start, dx, dy, overlap, flight) {
  const { atlas, density, vMin } = texture;
  const x = (from - near) * density;
  const width = (to - from) * density;
  const before = Math.min(x, overlap * density);
  const after = Math.min(atlas.width-x-width, overlap * density);
  const span = width + before + after;
  const tx = nx*(from+start.bend-flight) - ny*vMin - .08*start.height;
  const ty = ny*(from+start.bend-flight) + nx*vMin - .19*start.height;
  surfaceInk.setTransform(mesh.view.surface);
  surfaceInk.transform((nx+dx)/density, (ny+dy)/density, -ny/density, nx/density, tx, ty);
  surfaceInk.drawImage(litAtlas, x-before, 0, span, atlas.height, -before, 0, span, atlas.height);
}

function makeFace(paper) {
  const band = paper.cloneNode(true);
  for (const el of band.querySelectorAll('[id]')) el.removeAttribute('id');
  const reverse = document.createElement('div');
  reverse.className = 'reverse';
  const base = document.createElement('div');
  const ramp = document.createElement('div');
  base.className = ramp.className = 'shading';
  base.style.backgroundColor = '#3a2c20';
  band.append(reverse, base, ramp);
  return { band, reverse, base, ramp };
}

function buildMesh(index) {
  const { angle, radius } = grips[index];
  const nx = Math.cos(angle * Math.PI / 180), ny = Math.sin(angle * Math.PI / 180);
  const distance = ([x, y]) => nx * x + ny * y;
  const near = Math.min(...corners.map(distance)), far = Math.max(...corners.map(distance));
  // A chord of length L departs from its arc by approximately L²/(8r).
  // Budget a quarter of a device pixel at the tightest part of the roll.
  const deviceScale = pixelsPerUnit * (touchScreen ? 1 : window.devicePixelRatio);
  const spacing = Math.sqrt(8 * radius * .8 * .25 / deviceScale);
  const count = Math.ceil((far - near) / spacing);
  const pitch = (far - near) / count;
  // The browser antialiases each clip separately. Overlap by a CSS pixel
  // so downsampling the foreshortened faces does not expose the sheet below.
  const overlap = Math.min(pitch * .22, 1.25 / pixelsPerUnit);
  const boundary = i => near + pitch * i;
  function region(from, to) {
    return cut(cut(corners, distance, from - overlap, true), distance, to + overlap, false);
  }
  return { near, far, pitch, count, boundary, region, distance, overlap, density: window.devicePixelRatio,
    texture: layers[index].texture, faces: new Map(), visible: [], tail: layers[index].texture ? {} : makeFace(layers[index].paper) };
}

function curvedFace(index, i) {
  if (mesh.faces.has(i)) return mesh.faces.get(i);
  const face = mesh.texture ? {} : makeFace(layers[index].paper);
  face.from = mesh.boundary(i);
  face.to = mesh.boundary(i + 1);
  face.points = mesh.region(face.from, face.to);
  if (face.band) {
    face.band.style.clipPath = polygon(face.points);
    face.band.style.zIndex = i + 1;
    const low = i / mesh.count * 100, high = (i + 1) / mesh.count * 100;
    const angle = grips[index].angle + 90;
    const ramp = (a, b) => `linear-gradient(${angle}deg, ${a} ${low}%, ${b} ${high}%)`;
    face.rising = ramp('rgb(58 44 32 / 0)', '#3a2c20');
    face.falling = ramp('#3a2c20', 'rgb(58 44 32 / 0)');
  }
  mesh.faces.set(i, face);
  return face;
}

function bendAt(axis, crease, radius, turn) {
  const length = Math.max(0, axis - crease);
  const theta = Math.min(length / radius, turn);
  const tail = Math.max(0, length - radius * turn);
  const normal = Math.cos(theta);
  return {
    theta, normal, tail,
    bend: radius * Math.sin(theta) + tail * normal - length,
    height: radius * (1 - normal) + tail * Math.sin(theta),
  };
}

// The canvases stay in the sheet's stacking order, but cover the entire
// viewport. Invert the note's rotation and offset on the canvas element,
// then use that same mapping to project paper and shadows into its bitmap.
function measurePeelViewport(index) {
  const sheet = sheets[index];
  const rect = sheet.getBoundingClientRect();
  const width = scrollport.clientWidth, height = scrollport.clientHeight;
  function rotation(el) {
    const transform = getComputedStyle(el).transform;
    return transform === 'none' ? new DOMMatrix() : new DOMMatrix(transform);
  }
  const { a, b, c, d } = rotation(sheet.parentElement).multiply(rotation(sheet));
  const scale = pixelsPerUnit;
  const originX = rect.left + rect.width / 2 - (a*50 + c*52)*scale;
  const originY = rect.top + rect.height / 2 - (b*50 + d*52)*scale;
  const local = new DOMMatrix([a,b,c,d,originX,originY]);
  const viewportTransform = local.inverse().toString();
  function fit(canvas, ratio) {
    const w = Math.ceil(width*ratio), h = Math.ceil(height*ratio);
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    Object.assign(canvas.style, { width: width+'px', height: height+'px', transform: viewportTransform });
    return new DOMMatrix().scale(w/width, h/height).multiply(local).scale(scale);
  }

  const grip = grips[index], angle = grip.angle * Math.PI / 180;
  const nx = Math.cos(angle), ny = Math.sin(angle);
  // At full release the curled sheet is on a single tangent plane, so its
  // corners bound both the paper and every sample of the cast shadow.
  const radius = grip.radius * .8;
  const xs = [], ys = [];
  for (const [x,y] of corners) {
    const { bend, height: lift } = bendAt(nx*x+ny*y, mesh.near-4*radius, radius, grip.turn);
    for (const [lx,ly] of [...lightSamples, [-.08,-.19]]) {
      const point = local.transformPoint({ x: (x+nx*bend+lx*lift)*scale, y: (y+ny*bend+ly*lift)*scale });
      xs.push(point.x);
      ys.push(point.y);
    }
  }
  function clearance(values, size, velocity) {
    if (Math.abs(velocity) < .0001) return Infinity;
    const remaining = velocity < 0 ? Math.max(...values) : size - Math.min(...values);
    return (remaining + 20) / Math.abs(velocity);
  }
  const exitX = clearance(xs, width, -(a*nx+c*ny)*scale);
  const exitY = clearance(ys, height, -(b*nx+d*ny)*scale);
  // Limit bitmap memory on very large displays without reducing the drawing area.
  const ratio = Math.min(devicePixelRatio, touchScreen ? 1.5 : 2, 4096/Math.max(width,height), Math.sqrt(8e6/(width*height)));
  return {
    surface: mesh.texture ? fit(surface, ratio) : null,
    shadow: fit(shadow, Math.min(ratio, 1.5/scale)),
    travel: Math.max(0, Math.min(exitX, exitY)),
  };
}

function mountCurl(index) {
  if (mesh) {
    for (const face of mesh.visible) face.band?.remove();
    mesh.visible = [];
  }
  shadow.remove();
  overlay.remove();
  if (curling !== null) {
    const old = layers[curling];
    old.paper.style.removeProperty('clip-path');
    old.contact.style.removeProperty('--contact-mask');
    old.sheet.classList.remove('peeling');
    overlay.style.removeProperty('translate');
  }
  curling = index;
  if (index === null) return;

  const layer = layers[index];
  if (layer.mesh?.texture !== layer.texture) layer.mesh = null;
  mesh = layer.mesh ??= buildMesh(index);
  if (mesh.texture) {
    overlay.replaceChildren(surface);
  } else {
    mesh.tail.band.style.zIndex = mesh.count + 1;
    overlay.replaceChildren(mesh.tail.band);
  }
  // The cast shadow lands on the sheet below. The attached face and
  // its curled continuation both occlude it at their shared tangent.
  layer.sheet.classList.add('peeling');
  layer.sheet.insertBefore(shadow, layer.paper);
  layer.sheet.append(overlay);
  mesh.view = measurePeelViewport(index);
}

function curl(index, t) {
  const { paper } = layers[index];
  const grip = grips[index];
  const angle = grip.angle * Math.PI / 180;
  const nx = Math.cos(angle), ny = Math.sin(angle);
  const { near, far, pitch, count } = mesh;
  const radius = grip.radius * (.8 + .3 * Math.sin(t * Math.PI));
  const turn = grip.turn * (.52 + .48 * ease(clamp(t / .56)));
  const crease = far - (far - near + radius * 4) * (.3 * t + .7 * ease(t));

  // Mask the source of the contact shadow before it blurs out across the
  // stack. Points on the attached side of the crease keep their full weight.
  const feather = .7 * radius;
  const startPercent = 100 * (crease - near) / (far - near);
  const endPercent = startPercent + 100 * feather / (far - near);
  layers[index].contact.style.setProperty('--contact-mask',
    `linear-gradient(${grip.angle + 90}deg, black ${startPercent}%, transparent ${endPercent}%)`);

  const released = ease(clamp((near - crease) / (4 * radius)));
  const flight = mesh.view.travel * released;
  if (!mesh.texture) overlay.style.translate = `${-nx*flight*pixelsPerUnit}px ${-ny*flight*pixelsPerUnit}px`;

  const lightDirection = .58 * (nx * .6 + ny * .8);
  function profile(axis) {
    const { theta, tail, normal, bend, height } = bendAt(axis, crease, radius, turn);
    const back = ease(clamp((.30 - normal) / .72));
    // Diffuse skylight wraps around the rim. The concave side receives less
    // light near the roll and picks up more reflected light as the tip lifts.
    const diffuse = .76 * normal + lightDirection * Math.sin(theta);
    const wrap = .5 * (Math.sqrt(diffuse * diffuse + .19) - diffuse);
    const hollow = back * Math.exp(-tail / (1.45 * radius));
    const shade = clamp(.34 * (1 - Math.max(0, normal)) +
      .19 * wrap + .14 * hollow - back * (.23 + .06 * clamp(height / (3 * radius))) -
      .19 * .5 * (Math.sqrt(.76 * .76 + .19) - .76));
    return {
      shade, back,
      bend,
      height,
      theta,
    };
  }
  // Only the circular arc needs fine geometry. The attached paper and
  // the tangent beyond the roll each remain a single plane.
  const first = clamp(Math.floor((crease - near) / pitch), count - 1);
  const pastArc = Math.max(first, clamp(Math.ceil((crease + radius * turn - near) / pitch), count));
  const flat = crease <= near ? [] : cut(corners, mesh.distance, mesh.boundary(first) + mesh.overlap, false);
  paper.style.clipPath = flat.length > 2 ? polygon(flat) : 'inset(100%)';

  const visible = [];
  for (let i = first; i < pastArc; i++) {
    const face = curvedFace(index, i);
    if (face.band && !face.band.parentNode) overlay.append(face.band);
    visible.push(face);
  }
  for (const old of mesh.visible) {
    if (old.to <= mesh.boundary(first) || old.from >= mesh.boundary(pastArc)) old.band?.remove();
  }
  mesh.visible = visible;
  const tail = mesh.tail;
  const hasTail = pastArc < count;
  if (tail.band) tail.band.hidden = !hasTail;
  if (hasTail && tail.from !== mesh.boundary(pastArc)) {
    tail.from = mesh.boundary(pastArc);
    tail.to = far;
    tail.points = mesh.region(tail.from, far);
    if (tail.band) tail.band.style.clipPath = polygon(tail.points);
  }

  // Sample an area light. The projections coincide where paper touches the
  // stack, and spread apart with height, making a penumbra at the lifted tip.
  shadowInk.resetTransform();
  shadowInk.clearRect(0, 0, shadow.width, shadow.height);
  shadowInk.setTransform(mesh.view.shadow);
  shadowInk.translate(-nx*flight, -ny*flight);
  const masks = lightSamples.map(() => new Path2D());
  function cast(strip, start, bendSlope, heightSlope) {
    for (let i = 0; i < masks.length; i++) {
      const [lx, ly] = lightSamples[i];
      // Stagger the light samples across the same feather in paper space.
      // A flat patch contributes only its resting shadow; raised patches
      // progressively cast the full projected silhouette.
      const cutoff = crease + feather * ((i * 5 % masks.length) + .5) / masks.length;
      if (strip.to + mesh.overlap <= cutoff) continue;
      const points = strip.from - mesh.overlap >= cutoff ? strip.points : cut(strip.points, mesh.distance, cutoff, true);
      if (points.length < 3) continue;
      // The projection of each planar strip is affine. Its determinant gives
      // the winding, so the light mask can trace the original points directly.
      const alongX = nx*bendSlope + lx*heightSlope;
      const alongY = ny*bendSlope + ly*heightSlope;
      const reversed = 1 + nx*alongX + ny*alongY < 0;
      const baseX = nx*start.bend + lx*start.height;
      const baseY = ny*start.bend + ly*start.height;
      const mask = masks[i];
      for (let j = 0; j < points.length; j++) {
        const [x,y] = points[reversed ? points.length - 1 - j : j];
        const axis = nx*x + ny*y - strip.from;
        const px = x + baseX + alongX*axis, py = y + baseY + alongY*axis;
        if (j === 0) mask.moveTo(px, py);
        else mask.lineTo(px, py);
      }
      mask.closePath();
    }
  }
  let start = profile(mesh.boundary(first));
  const faces = hasTail ? [...visible, tail] : visible;
  if (mesh.texture) lightTexture(mesh.texture, profile, near, far, crease, radius, turn);
  for (const strip of faces) {
    const { from, to, band } = strip;
    const end = profile(to);
    const a = (end.bend - start.bend) / (to - from);
    const b = (end.height - start.height) / (to - from);
    const dx = nx * a - .08 * b, dy = ny * a - .19 * b;
    if (mesh.texture) {
      drawTextureStrip(mesh.texture, near, nx, ny, from, to, start, dx, dy, mesh.overlap, flight);
    } else {
      const tx = (nx * start.bend - .08 * start.height - dx * from) * pixelsPerUnit;
      const ty = (ny * start.bend - .19 * start.height - dy * from) * pixelsPerUnit;
      band.style.transform = `matrix(${1+dx*nx},${dy*nx},${dx*ny},${1+dy*ny},${tx},${ty})`;
      strip.reverse.style.opacity = .77 * (start.back + end.back) / 2;
      const baseShade = Math.min(start.shade, end.shade);
      strip.base.style.opacity = baseShade;
      // A uniform base plus a single ramp avoids periodic light bands
      // caused by alpha-compositing two opposing ramps.
      if (strip === tail) {
        const angle = grip.angle + 90;
        const low = 100 * (from - near) / (far - near);
        const middle = profile((from + to) / 2).shade;
        const alpha = value => (value - baseShade) / (1 - baseShade);
        strip.ramp.style.backgroundImage = `linear-gradient(${angle}deg, rgb(58 44 32 / ${alpha(start.shade)}) ${low}%, rgb(58 44 32 / ${alpha(middle)}) ${(100 + low) / 2}%, rgb(58 44 32 / ${alpha(end.shade)}) 100%)`;
        strip.ramp.style.opacity = 1;
      } else {
        strip.ramp.style.backgroundImage = start.shade < end.shade ? strip.rising : strip.falling;
        strip.ramp.style.opacity = Math.abs(end.shade - start.shade) / (1 - baseShade);
      }
    }
    cast(strip, start, a, b);
    start = end;
  }
  shadowInk.globalCompositeOperation = 'lighter';
  shadowInk.fillStyle = 'rgba(56,47,38,' + 1 / masks.length + ')';
  for (const mask of masks) shadowInk.fill(mask);
}

function select(index) {
  if (active === index) return;
  if (sheets[active]?.contains(document.activeElement)) links[index].focus({ preventScroll: true });
  active = index;
  sheets.forEach((sheet, i) => {
    sheet.inert = i !== index;
    if (i === index) links[i].setAttribute('aria-current', 'step');
    else links[i].removeAttribute('aria-current');
  });
}

// Route changes turn one sheet directly onto the requested note. The scroll
// track stays parked until the turn lands, so Safari cannot start a second
// animation or briefly select the sections between the two notes.
function render(lower, upper, t) {
  const front = t >= .62 ? upper : lower;
  select(front);
  const moving = !reducedMotion.matches && t > 0 && t < 1 ? lower : null;
  layers.forEach(({ sheet }, i) => {
    const visible = i >= upper || (i === lower && t < 1 && (!reducedMotion.matches || front === lower));
    if (sheet.hidden === visible) sheet.hidden = !visible;
  });
  if (curling !== moving) mountCurl(moving);
  if (moving !== null) curl(moving, t);
}

function position() {
  const offset = scrollport.scrollTop;
  const progress = clamp(offset / step, last);
  const stop = Math.round(progress);
  return Math.abs(offset - step * stop) < 1 ? stop : progress;
}

function settle(index) {
  transition = null;
  destination = null;
  scrollport.scrollTop = Math.round(step * index);
  previousPosition = index;
  render(index, index, 0);
}

function draw(now) {
  frame = 0;
  if (transition) {
    const turn = transition;
    const time = clamp((now - turn.start) / turn.duration);
    turn.t = turn.begin + (turn.end - turn.begin) * ease(time);
    render(turn.lower, turn.upper, turn.t);
    if (time < 1) return queue();
    const target = destination;
    const landed = turn.end ? turn.upper : turn.lower;
    settle(landed);
    if (target !== landed) go(target);
    return;
  }
  const progress = position();
  if (progress === previousPosition) return;
  previousPosition = progress;
  const lower = Math.floor(progress);
  render(lower, Math.ceil(progress), progress - lower);
}

function refreshCurl(index) {
  layers[index].mesh = null;
  prepareTexture(index);
  if (curling !== index) return;
  mountCurl(null);
  previousPosition = -1;
  queue();
}

function queue() {
  if (!frame) frame = requestAnimationFrame(draw);
}

function measure() {
  const progress = previousPosition >= 0 ? previousPosition : position();
  const nextStep = Math.max(1, (scrollport.scrollHeight - scrollport.clientHeight) / last);
  if (nextStep !== step) {
    // The browser can clamp the old offset when the track shrinks. Preserve
    // the drawn pose, or the current offset if another resize preceded draw().
    step = nextStep;
    scrollport.scrollTop = Math.round(step * progress);
  }
  const scale = parseFloat(getComputedStyle(sheets[0].parentElement).width) / 100;
  if (scale !== pixelsPerUnit || (mesh && mesh.density !== window.devicePixelRatio)) {
    if (curling !== null) mountCurl(null);
    mesh = null;
    for (const layer of layers) layer.mesh = null;
    pixelsPerUnit = scale;
    grips.forEach((_, i) => prepareTexture(i));
  } else if (curling !== null) {
    mesh.view = measurePeelViewport(curling);
  }
  previousPosition = -1;
  queue();
}

function startTurn(lower, upper, begin, end, duration) {
  transition = { lower, upper, begin, end, t: begin, start: performance.now(), duration };
  queue();
}

function go(index, animate = true) {
  if (!animate || reducedMotion.matches) return settle(index);
  destination = index;
  if (transition) {
    const { lower, upper, t, end } = transition;
    const nextEnd = index === lower ? 0 : index === upper ? 1 : end;
    if (nextEnd !== end || (index !== lower && index !== upper)) {
      startTurn(lower, upper, t, nextEnd, Math.max(70, 170 * Math.abs(nextEnd - t)));
    }
    return;
  }
  const progress = position();
  if (progress === index) return settle(index);
  const lower = Math.floor(progress), upper = Math.ceil(progress);
  if (lower !== upper) {
    const end = index > progress ? 1 : 0;
    startTurn(lower, upper, progress - lower, end, Math.max(75, 230 * Math.abs(lower + end - progress)));
  } else {
    const forward = index > lower;
    startTurn(Math.min(lower, index), Math.max(lower, index), forward ? 0 : 1, forward ? 1 : 0, 300);
  }
}

function followHash() {
  const index = links.findIndex(link => link.hash === location.hash);
  settle(Math.max(0, index));
}

function navigate(index) {
  if (links[index].hash !== location.hash) history.pushState(null, '', links[index].hash);
  go(index);
}
links.forEach((link, index) => link.addEventListener('click', event => {
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(index);
}));
document.addEventListener('keydown', event => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey ||
      (event.shiftKey && event.key !== ' ') ||
      event.target.closest('dialog,input,textarea,[contenteditable="true"]')) return;
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    event.preventDefault();
    navigate(clamp((destination ?? active) + (event.key === 'ArrowRight' ? 1 : -1), last));
    return;
  }
  if (event.key === ' ' && event.target.closest('button')) return;
  const page = scrollport.clientHeight * .875;
  const offsets = { ArrowUp: -40, ArrowDown: 40, PageUp: -page, PageDown: page,
    Home: -scrollport.scrollHeight, End: scrollport.scrollHeight, ' ': event.shiftKey ? -page : page };
  if (!Object.hasOwn(offsets, event.key)) return;
  event.preventDefault();
  interruptTurn();
  scrollport.scrollBy({ top: offsets[event.key], behavior: reducedMotion.matches ? 'instant' : 'smooth' });
});
function interruptTurn() {
  if (!transition) return;
  const { lower, upper, t } = transition;
  settle(t < .62 ? lower : upper);
}
// Only desktop controls live outside their native wheel track.
if (!touchScreen) {
  document.querySelector('.desk-view').addEventListener('wheel', event => {
    if (event.ctrlKey || !event.deltaY) return;
    event.preventDefault();
    interruptTurn();
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? scrollport.clientHeight : 1;
    scrollport.scrollTop += event.deltaY * unit;
  }, { passive: false });
}
const inputEvents = touchScreen ? window : wheelTrack;
inputEvents.addEventListener('wheel', interruptTurn, { passive: true });
inputEvents.addEventListener('touchmove', interruptTurn, { passive: true });
scrollport.addEventListener('scroll', queue, { passive: true });
window.addEventListener('heguviewportchange', measure);
window.addEventListener('resize', measure);
window.addEventListener('hashchange', followHash);
window.addEventListener('pageshow', event => { if (event.persisted) followHash(); });
reducedMotion.addEventListener('change', () => settle(destination ?? active));

const swatches = [...document.querySelectorAll('.swatches button')];
document.querySelector('.sample').hidden = false;
for (const button of swatches) {
  button.addEventListener('click', () => {
    sheets[1].style.setProperty('--paper', getComputedStyle(button).getPropertyValue('--paper'));
    for (const other of swatches) other.setAttribute('aria-pressed', String(other === button));
    refreshCurl(1);
  });
}
const fan = document.querySelector('.fan');
fan.hidden = false;
fan.addEventListener('click', () => {
  const open = fan.getAttribute('aria-expanded') !== 'true';
  fan.setAttribute('aria-expanded', String(open));
  fan.setAttribute('aria-label', open ? 'Fold the stack' : 'Fan the stack');
  refreshCurl(3);
});

window.addEventListener('hegucoverrefresh', ({ detail }) => {
  detail.progress = destination ?? position();
  detail.swatch = swatches.findIndex(button => button.getAttribute('aria-pressed') === 'true');
  detail.fanned = fan.getAttribute('aria-expanded') === 'true';
});
window.addEventListener('hegucoverrestore', ({ detail }) => {
  if (!Number.isFinite(detail.progress)) return;
  scrollport.scrollTop = Math.round(step * clamp(detail.progress, last));
  const swatch = swatches[detail.swatch];
  if (swatch?.getAttribute('aria-pressed') === 'false') swatch.click();
  if (detail.fanned) fan.click();
  queue();
});

// Keep real fragment targets in the static document. Once enhanced, only
// the route controller positions the stack; native fragment scrolling would
// otherwise reveal a transformed article inside the pinned scrollport.
for (const sheet of sheets) {
  sheet.dataset.section = sheet.id;
  sheet.removeAttribute('id');
}
history.scrollRestoration = 'manual';
root.style.setProperty('--travel', (last * 50) + 'svh');
root.classList.toggle('touch-scroll', touchScreen);
root.classList.add('stacked');
measure();
followHash();
