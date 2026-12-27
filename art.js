/* The dial traces an arch of fine colored threads. Angles encode the
   percentage of stress-test runs that ended without a time conflict. */
const Art = (() => {
  const tones = {
    Focus: ['#6451d6', '#f0edff', '#443398'],
    Study: ['#4185d2', '#e6f2ff', '#255787'],
    People: ['#d15e84', '#fce9f0', '#9c325c'],
    Admin: ['#cd8732', '#fff2da', '#8b551f'],
    Life: ['#239678', '#dff5ee', '#0f6d57'],
    Move: ['#679338', '#eef5dc', '#496d28'],
  };
  function dial(c, w, h, rate) {
    c.save();
    c.clearRect(0, 0, w, h);
    c.translate(w / 2, h - 12);
    const radius = Math.min((w - 10) / 2, h - 16);
    const point = (a, r) => [-Math.cos(a) * r, -Math.sin(a) * r];
    const gradient = c.createLinearGradient(-radius, 0, radius, 0);
    ['#7970ff', '#b497ff', '#ed9bc1', '#ff9475', '#ffd787'].forEach((color, i) =>
      gradient.addColorStop(i / 4, color),
    );
    function stroke(points, color, width, alpha = 1) {
      c.globalAlpha = alpha;
      c.beginPath();
      points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.lineCap = 'round';
      c.lineWidth = width;
      c.strokeStyle = color;
      c.stroke();
    }
    for (let i = 0; i < 112; i++) {
      const a = (i * Math.PI) / 111;
      const lit = rate !== null && i / 111 <= rate / 100;
      const amp = 0.045 * Math.sin(5 * a) + 0.019 * Math.cos(14 * a);
      stroke(
        [point(a, radius * (0.74 + amp)), point(a, radius * (0.95 + amp))],
        lit ? gradient : '#514b6b',
        Math.max(1.1, radius * 0.012),
        lit ? 0.93 : 0.68,
      );
      if (i % 4 === 0) stroke([point(a, radius * 0.62), point(a, radius * 0.64)], '#bab1de', 1.15, 0.6);
    }
    for (let k = 0; k < 7; k++) {
      const pts = [];
      for (let j = 0; j <= 100; j++) {
        const a = (j * Math.PI) / 100;
        pts.push(
          point(a, radius * (0.84 + 0.075 * Math.sin(5 * a + k * 0.42) + 0.02 * Math.sin(a * 11))),
        );
      }
      stroke(pts, gradient, 0.9, 0.35);
    }
    if (rate !== null) {
      const a = (rate / 100) * Math.PI,
        [x, y] = point(a, radius * 0.85);
      stroke([point(a, radius * 0.69), point(a, radius * 0.99)], '#fff', 1.6);
      c.shadowColor = '#fff';
      c.shadowBlur = 8;
      c.beginPath();
      c.arc(x, y, 4, 0, Math.PI * 2);
      c.fillStyle = '#fff';
      c.fill();
    }
    c.restore();
  }
  return { tones, dial };
})();
if (typeof module !== 'undefined') module.exports = Art;
