import { useEffect, useRef, useState } from 'react';

export const SPECIMEN_COLORS = ['#ff934d', '#68d8e6', '#d2b4ff', '#bce277'];
export interface PlotTrace {
  label: string;
  specimen: number;
  points: { x: number; y: number; row: number[] }[];
}

export function BenchPlot({ traces, xLabel, yLabel, logX, logY, onInspect }: {
  traces: PlotTrace[];
  xLabel: string;
  yLabel: string;
  logX: boolean;
  logY: boolean;
  onInspect: (point: PlotTrace['points'][number] | undefined) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ x: number; offset: number }>();
  const [view, setView] = useState({ zoom: 1, offset: 0 });
  const [cursor, setCursor] = useState<number>();
  const ranges = useRef<{ left: number; width: number; min: number; max: number }>();
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    function onWheel(event: WheelEvent) {
      event.preventDefault();
      setView(v => ({ zoom: Math.max(1, Math.min(32, v.zoom * (event.deltaY < 0 ? 1.25 : .8))), offset: v.offset }));
    }
    c.addEventListener('wheel', onWheel, { passive: false });
    return () => c.removeEventListener('wheel', onWheel);
  }, []);
  const xScale = (x: number) => logX ? Math.log10(x) : x;
  const yScale = (y: number) => logY ? Math.log10(y) : y;
  const points = traces.flatMap(t => t.points).filter(p => Number.isFinite(xScale(p.x)) && Number.isFinite(yScale(p.y)));
  useEffect(() => {
    const c = ref.current, ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.fillStyle = '#242527';
    ctx.fillRect(0, 0, c.width, c.height);
    ranges.current = undefined;
    if (!points.length) {
      ctx.fillStyle = '#f5ecde';
      ctx.font = '15px monospace';
      ctx.fillText('No valid samples in this view', 22, 42);
      return;
    }
    const xs = points.map(p => xScale(p.x)), ys = points.map(p => yScale(p.y));
    const ax = Math.min(...xs), bx = Math.max(...xs), ay = Math.min(...ys), by = Math.max(...ys);
    const spanX = bx - ax || 1, spanY = by - ay || Math.max(1e-12, Math.abs(by) * .1);
    const width = c.width - 110, height = c.height - 82, left = 85, top = 24;
    const min = (ax + bx) / 2 + (view.offset - .5 / view.zoom) * spanX;
    const max = min + spanX / view.zoom;
    const py = (y: number) => top + height * (by + .05 * spanY - y) / (1.1 * spanY);
    const px = (x: number) => left + width * (x - min) / (max - min);
    ranges.current = { left, width, min, max };
    ctx.font = '13px monospace';
    const tick = (n: number, log: boolean) => (log ? 10 ** n : n).toPrecision(3);
    for (let i = 0; i <= 5; i++) {
      const x = left + width * i / 5, y = top + height * i / 5;
      ctx.strokeStyle = '#55565a';
      ctx.beginPath();
      ctx.moveTo(x, top); ctx.lineTo(x, top + height);
      ctx.moveTo(left, y); ctx.lineTo(left + width, y);
      ctx.stroke();
      ctx.fillStyle = '#f5ecde';
      ctx.textAlign = 'center';
      ctx.fillText(tick(min + (max - min) * i / 5, logX), x, top + height + 21);
      ctx.textAlign = 'right';
      ctx.fillText(tick(by + .05 * spanY - 1.1 * spanY * i / 5, logY), left - 7, y + 4);
    }
    ctx.textAlign = 'left';
    ctx.fillText(yLabel, left, 17);
    ctx.textAlign = 'center';
    ctx.fillText(xLabel, left + width / 2, c.height - 9);
    ctx.save();
    ctx.beginPath(); ctx.rect(left, top, width, height); ctx.clip();
    traces.forEach((trace, i) => {
      ctx.strokeStyle = SPECIMEN_COLORS[trace.specimen] ?? '#fff';
      ctx.setLineDash(i % 3 === 0 ? [] : i % 3 === 1 ? [6, 3] : [2, 3]);
      ctx.lineWidth = 1.7;
      ctx.beginPath();
      let previous = false;
      for (const point of trace.points) {
        const x = px(xScale(point.x)), y = py(yScale(point.y));
        if (!Number.isFinite(x) || !Number.isFinite(y)) { previous = false; continue; }
        if (previous) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
        previous = true;
      }
      ctx.stroke();
    });
    if (cursor !== undefined) {
      ctx.strokeStyle = '#fff';
      ctx.setLineDash([3, 4]);
      ctx.beginPath(); ctx.moveTo(cursor, top); ctx.lineTo(cursor, top + height); ctx.stroke();
    }
    ctx.restore();
  });
  return <>
    <canvas ref={ref} className="bench-plot" width={900} height={370} aria-label={`${yLabel} versus ${xLabel}`}
      onPointerDown={e => { drag.current = { x: e.clientX, offset: view.offset }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerUp={() => { drag.current = undefined; }} onPointerCancel={() => { drag.current = undefined; }}
      onPointerMove={e => {
        const rect = e.currentTarget.getBoundingClientRect(), bounds = ranges.current;
        if (!bounds) return;
        if (drag.current) {
          const offset = drag.current.offset - (e.clientX - drag.current.x) / (rect.width * view.zoom);
          setView(v => ({ ...v, offset: Math.max(-.5, Math.min(.5, offset)) }));
        }
        const px = (e.clientX - rect.left) / rect.width * e.currentTarget.width;
        const target = bounds.min + (px - bounds.left) / bounds.width * (bounds.max - bounds.min);
        const nearest = points.reduce<PlotTrace['points'][number] | undefined>((best, p) =>
          !best || Math.abs(xScale(p.x) - target) < Math.abs(xScale(best.x) - target) ? p : best, undefined);
        setCursor(px);
        onInspect(nearest);
      }} />
    <div className="bench-actions">
      <button className="btn btn-sm" onClick={() => setView(v => ({ ...v, zoom: Math.min(32, v.zoom * 1.5) }))}>Zoom in</button>
      <button className="btn btn-sm" onClick={() => setView(v => ({ ...v, zoom: Math.max(1, v.zoom / 1.5) }))}>Zoom out</button>
      <button className="btn btn-sm" onClick={() => { setView({ zoom: 1, offset: 0 }); setCursor(undefined); onInspect(undefined); }}>Reset view</button>
    </div>
  </>;
}

export function BenchHeatmap({ trace, unit, onInspect }: {
  trace: PlotTrace; unit: string; onInspect: (point: PlotTrace['points'][number]) => void;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const n = 49;
  const finite = trace.points.map(p => p.y).filter(Number.isFinite);
  const min = Math.min(...finite), max = Math.max(...finite);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    trace.points.forEach(({ y }, i) => {
      const ratio = (y - min) / (max - min || 1);
      ctx.fillStyle = Number.isFinite(ratio) ? `hsl(${240 - 214 * ratio} 82% ${35 + 22 * ratio}%)` : '#242527';
      ctx.fillRect((i % n) * 8, (n - 1 - Math.floor(i / n)) * 6, 8, 6);
    });
  }, [trace, min, max]);
  return <figure>
    <canvas ref={ref} width={392} height={294} className="bench-heatmap" aria-label="Junction voltage heatmap"
      onPointerMove={e => {
        const rect = e.currentTarget.getBoundingClientRect();
        const col = Math.min(n - 1, Math.max(0, Math.floor(n * (e.clientX - rect.left) / rect.width)));
        const row = n - 1 - Math.min(n - 1, Math.max(0, Math.floor(n * (e.clientY - rect.top) / rect.height)));
        onInspect(trace.points[row * n + col]);
      }} />
    <figcaption>Veb −0.12 to 0.24 V → · Vcb −4 to 0.2 V ↑ · {min.toPrecision(3)} to {max.toPrecision(3)} {unit}</figcaption>
  </figure>;
}
