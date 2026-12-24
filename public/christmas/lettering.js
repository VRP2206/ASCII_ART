// Brush-script letters as pen strokes, in the order they are written.
// Baseline at y = 0, lowercase tops at y = 1, capitals at y = 2.
// Each stroke is a smooth curve through its points: "x,y x,y ...".

const SLANT = 0.2, STEPS = 10;

const LETTERS = {
  M: [2.02, '-.26,.2 -.14,.02 .02,.12 .18,.7 .4,1.96', '.4,1.96 .58,1.2 .86,.3', '.86,.3 1.16,1.15 1.5,1.96', '1.5,1.96 1.5,1 1.53,.3 1.7,.02 1.94,.24'],
  C: [1.7, '1.24,1.42 1.44,1.56 1.36,1.86 1.02,2 .58,1.8 .24,1.32 .16,.7 .38,.16 .84,0 1.28,.16 1.56,.5'],
  a: [1.16, '.78,.8 .58,1 .32,.92 .14,.56 .14,.2 .32,0 .54,.12 .76,.6', '.82,.98 .78,.5 .79,.16 .92,.02 1.06,.08 1.16,.28'],
  e: [0.9, '.08,.42 .34,.5 .58,.72 .54,.94 .38,1 .18,.8 .1,.44 .22,.08 .48,0 .7,.12 .88,.34'],
  h: [1.12, '.06,1.72 .2,1.98 .23,1.5 .2,.8 .18,0', '.19,.42 .36,.82 .56,.98 .74,.84 .74,.4 .8,.08 .94,.02 1.1,.26'],
  i: [0.64, '.06,.88 .15,.98 .2,.78 .18,.3 .3,.02 .44,.06 .58,.28', '.2,1.46 .2,1.46'],
  m: [1.5, '0,.76 .13,.98 .2,.78 .18,0', '.19,.42 .34,.82 .5,.98 .65,.84 .65,.4 .63,0', '.64,.42 .79,.82 .95,.98 1.1,.84 1.09,.3 1.2,.02 1.34,.06 1.48,.28'],
  r: [0.9, '.06,.88 .15,.98 .2,.78 .18,.4 .17,0', '.18,.4 .3,.76 .46,.95 .66,.98'],
  s: [0.84, '.68,.8 .52,.99 .28,.96 .2,.76 .36,.56 .56,.36 .52,.1 .28,0 .06,.14'],
  t: [0.66, '.22,1.62 .2,1 .18,.3 .3,.02 .46,.06 .6,.28', '-.02,1.05 .2,1.07 .54,1.1'],
  y: [0.98, '.06,.88 .15,.98 .2,.78 .18,.34 .32,.03 .54,.1 .74,.5 .82,.98', '.82,.98 .78,.4 .7,-.3 .5,-.8 .22,-.88 .06,-.68 .2,-.46'],
};

// Centripetal Catmull-Rom: passes through every point without overshooting.
export function curve(points) {
  if (points.length < 3) return points;
  const beyond = (a, b) => [2 * a[0] - b[0], 2 * a[1] - b[1]];
  const p = [beyond(points[0], points[1]), ...points, beyond(points.at(-1), points.at(-2))];
  const knot = (a, b) => Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])) || 1e-6;
  const blend = (a, b, ta, tb, t) => {
    const k = (t - ta) / (tb - ta);
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
  };
  const out = [points[0]];
  for (let i = 1; i < p.length - 2; i++) {
    const [a, b, c, d] = p.slice(i - 1, i + 3);
    const t1 = knot(a, b), t2 = t1 + knot(b, c), t3 = t2 + knot(c, d);
    for (let s = 1; s <= STEPS; s++) {
      const t = t1 + (t2 - t1) * s / STEPS;
      const ab = blend(a, b, 0, t1, t), bc = blend(b, c, t1, t2, t), cd = blend(c, d, t2, t3, t);
      out.push(blend(blend(ab, bc, 0, t2, t), blend(bc, cd, t1, t3, t), t1, t2, t));
    }
  }
  return out;
}

// A word as slanted pen strokes, with the leftmost and rightmost pen positions.
export function script(word) {
  const strokes = [];
  let x = 0, left = Infinity, right = -Infinity;
  for (const c of word) {
    const [width, ...paths] = LETTERS[c];
    for (const path of paths) {
      const points = curve(path.split(' ').map(p => p.split(',').map(Number)))
        .map(([px, py]) => [x + px + py * SLANT, py]);
      for (const [px] of points) { left = Math.min(left, px); right = Math.max(right, px); }
      strokes.push(points);
    }
    x += width;
  }
  return { strokes, left, right };
}
