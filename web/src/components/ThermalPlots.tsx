import { useEffect, useRef, useState } from 'react';
import plots from '../state/m101Measured.json';

const colors = ['#ef9761', '#82cdb7', '#e4c96e', '#b9a3f5', '#ebafb4', '#84c7eb'];

export function ThermalPlots() {
  const [selected, setSelected] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const plot = plots[selected];
  useEffect(() => {
    const node = canvas.current;
    const ctx = node?.getContext('2d');
    if (!node || !ctx) return;
    const left = 62, right = node.width - 24, top = 16, bottom = node.height - 36;
    const points = plot.series.flatMap(s => s.points);
    const limits = (axis: number) => {
      const values = points.map(pair => pair[axis]);
      const lo = Math.min(...values), hi = Math.max(...values);
      const pad = lo === hi ? .5 : (hi-lo)*.04;
      return [lo-pad, hi+pad];
    };
    const [xMin, xMax] = limits(0), [yMin, yMax] = limits(1);
    const xp = (x: number) => left + (right-left)*(x-xMin)/(xMax-xMin);
    const yp = (y: number) => bottom - (bottom-top)*(y-yMin)/(yMax-yMin);
    ctx.fillStyle = '#171a18';
    ctx.fillRect(0, 0, node.width, node.height);
    ctx.font = '15px ui-monospace, monospace';
    ctx.textBaseline = 'middle';
    for (let i = 0; i <= 5; ++i) {
      const x = left + i*(right-left)/5, y = bottom - i*(bottom-top)/5;
      ctx.strokeStyle = '#383d39';
      ctx.beginPath();
      ctx.moveTo(left, y); ctx.lineTo(right, y);
      ctx.moveTo(x, top); ctx.lineTo(x, bottom);
      ctx.stroke();
      ctx.fillStyle = '#dad8d2';
      ctx.textAlign = 'right';
      ctx.fillText((yMin + (yMax-yMin)*i/5).toPrecision(3), left-7, y);
      ctx.textAlign = 'center';
      ctx.fillText((xMin + (xMax-xMin)*i/5).toPrecision(3), x, bottom+17);
    }
    plot.series.forEach(({ points }, idx) => {
      ctx.strokeStyle = ctx.fillStyle = colors[idx % colors.length];
      ctx.lineWidth = 2;
      if (plot.title !== 'Reference Bias Reachability') {
        ctx.beginPath();
        points.forEach(([x, y], i) => i === 0 ? ctx.moveTo(xp(x), yp(y)) : ctx.lineTo(xp(x), yp(y)));
        ctx.stroke();
      }
      for (const [x, y] of points) {
        ctx.beginPath();
        ctx.arc(xp(x), yp(y), 3 + (idx % 3), 0, Math.PI*2);
        ctx.stroke();
      }
    });
  }, [plot, selected]);

  return <details className="thermal-plots">
    <summary>Simulated Thermal Curves</summary>
    <label>Thermal plot <select value={selected} onChange={e=>setSelected(Number(e.target.value))}>
      {plots.map((p, i) => <option key={p.title} value={i}>{p.title}</option>)}
    </select></label>
    <figure>
      <canvas width={720} height={260} ref={canvas} aria-label={`${plot.title}. ${plot.xLabel} versus ${plot.yLabel}`} />
      <figcaption>{plot.xLabel} · {plot.yLabel}. {plot.fixture}</figcaption>
    </figure>
    <ul className="thermal-legend">
      {plot.series.map(({ label }, idx) => <li key={label}><span style={{ color: colors[idx % colors.length] }}>●</span> {label}</li>)}
    </ul>
    <details>
      <summary>Data values</summary>
      {plot.series.map(({ label, points }) => <table key={label}>
        <caption>{label}</caption>
        <thead><tr><th scope="col">{plot.xLabel}</th><th scope="col">{plot.yLabel}</th></tr></thead>
        <tbody>{points.map(([x, y], i) => <tr key={i}><td>{x.toPrecision(6)}</td><td>{y.toPrecision(6)}</td></tr>)}</tbody>
      </table>)}
    </details>
  </details>;
}
