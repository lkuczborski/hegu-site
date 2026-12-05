'use strict';

// Measure an unrotated copy with the page's actual font and line breaks.
// The original article remains the interactive, accessible surface.
function paintPaper(sheet, width, scale, grain) {
  const height = width * 1.04;
  const stage = document.createElement('div');
  stage.className = 'stack texture-stage';
  Object.assign(stage.style, { width: width + 'px', height: height + 'px' });
  const paper = sheet.querySelector('.paper').cloneNode(true);
  paper.style.removeProperty('clip-path');
  for (const el of paper.querySelectorAll('[id]')) el.removeAttribute('id');
  const color = getComputedStyle(sheet).getPropertyValue('--paper');
  stage.style.setProperty('--paper', color);
  stage.append(paper);
  document.body.append(stage);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const ctx = canvas.getContext('2d');
    ctx.scale(canvas.width / width, canvas.height / height);
    const origin = paper.getBoundingClientRect();
    function box(element) {
      const r = element.getBoundingClientRect();
      return { x: r.left-origin.left, y: r.top-origin.top, w: r.width, h: r.height };
    }
    function shape(x, y, w, h, radii) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, radii);
    }
    shape(0, 0, width, height, [1.5, 1.5, {x: width*.45, y: height*.017}, {x: width*.36, y: height*.014}]);
    ctx.clip();
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, width, height);
    const edge = ctx.createLinearGradient(0, 0, 0, height);
    for (const [at, tint] of [[0,'#ffffff23'],[.14,'#ffffff00'],[.19,'#39270407'],[.29,'#39270400'],
      [.85,'#ffffff00'],[.98,'#ffffff20'],[1,'#48372112']]) edge.addColorStop(at, tint);
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, width, height);
    if (grain.naturalWidth) {
      ctx.fillStyle = ctx.createPattern(grain, 'repeat');
      ctx.fillRect(0, 0, width, height);
    }

    // The DOM supplies glyph positions, including mixed Japanese and italic
    // runs. A zero-height inline box measures the actual browser baseline.
    const range = document.createRange();
    function drawText(node) {
      const style = getComputedStyle(node.parentElement);
      ctx.font = [style.fontStyle, style.fontWeight, style.fontSize, style.fontFamily].join(' ');
      ctx.letterSpacing = style.letterSpacing === 'normal' ? '0px' : style.letterSpacing;
      ctx.fillStyle = style.color;
      const marker = document.createElement('span');
      marker.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
      node.before(marker);
      range.setStart(node, 0);
      range.setEnd(node, Math.min(1, node.length));
      const baseline = marker.getBoundingClientRect().top - range.getBoundingClientRect().top;
      marker.remove();
      for (const word of node.data.matchAll(/\S+/gu)) {
        range.setStart(node, word.index);
        range.setEnd(node, word.index + word[0].length);
        const r = range.getBoundingClientRect();
        ctx.fillText(word[0], r.left-origin.left, r.top-origin.top+baseline);
      }
    }

    for (const key of paper.querySelectorAll('kbd')) {
      const r = box(key);
      ctx.strokeStyle = '#293b3366';
      shape(r.x+.5, r.y+.5, r.w-1, r.h-1, 4);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = ctx.strokeStyle;
      ctx.fillRect(r.x+3, r.y+r.h-2, r.w-6, 1);
    }
    const walker = document.createTreeWalker(paper, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) if (walker.currentNode.data.trim()) nodes.push(walker.currentNode);
    nodes.forEach(drawText);

    const icon = sheet.querySelector('.app-icon');
    if (icon?.naturalWidth) {
      const r = box(paper.querySelector('.app-icon'));
      ctx.save();
      ctx.shadowColor = '#382d1e31';
      ctx.shadowBlur = width*.01*scale;
      ctx.shadowOffsetY = width*.007*scale;
      ctx.drawImage(icon, r.x, r.y, r.w, r.h);
      ctx.restore();
    }

    function sampleRect(x, y, w, h, style, fill, selected, swatch) {
      ctx.save();
      ctx.translate(x+w/2, y+h/2);
      if (style.transform !== 'none') {
        const m = new DOMMatrix(style.transform);
        ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
      }
      ctx.fillStyle = fill;
      ctx.shadowColor = '#44372445';
      ctx.shadowBlur = 3*scale;
      ctx.shadowOffsetY = 2*scale;
      ctx.fillRect(-w/2, -h/2, w, h);
      ctx.shadowColor = 'transparent';
      if (swatch) {
        ctx.strokeStyle = '#293b3330';
        ctx.lineWidth = 1;
        ctx.strokeRect(-w/2+.5, -h/2+.5, w-1, h-1);
      }
      if (selected) {
        ctx.fillStyle = style.color;
        ctx.beginPath();
        ctx.arc(0, 0, 2.5, 0, 2 * Math.PI);
        ctx.fill();
      }
      ctx.restore();
    }
    for (const button of paper.querySelectorAll('.swatches button')) {
      const r = box(button), style = getComputedStyle(button, '::before');
      sampleRect(r.x+parseFloat(style.left), r.y+parseFloat(style.top), parseFloat(style.width),
        parseFloat(style.height), style, style.getPropertyValue('--paper'), button.matches('[aria-pressed="true"]'), true);
    }
    const fan = paper.querySelector('.fan');
    if (fan) {
      const r = box(fan);
      for (const leaf of fan.children) {
        const style = getComputedStyle(leaf);
        sampleRect(r.x+parseFloat(style.left), r.y+parseFloat(style.top), parseFloat(style.width),
          parseFloat(style.height), style, style.backgroundColor, false, false);
      }
    }
    return { canvas, color };
  } finally {
    stage.remove();
  }
}
