import { useState } from 'react';
import type { AnalyticsSeriesPoint } from '../../shared/types.ts';
import { formatINR } from '../utils/formatters.ts';

interface AnalyticsChartProps {
  data: AnalyticsSeriesPoint[];
}

export function AnalyticsChart({ data }: AnalyticsChartProps) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  const width = 680;
  const height = 220;
  const padLeft = 56;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = Math.max(
    1000,
    ...data.map((d) => Math.max(d.revenue, d.purchases)),
  );
  const roundedMax = Math.ceil(maxVal / 1000) * 1000;

  const xStep = data.length > 1 ? plotW / (data.length - 1) : plotW;

  const points = data.map((d, i) => {
    const x = padLeft + i * xStep;
    const revY = padTop + plotH - (d.revenue / roundedMax) * plotH;
    const purH = (d.purchases / roundedMax) * plotH;
    return { ...d, x, revY, purH };
  });

  const linePath = points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.revY.toFixed(1)}`)
    .join(' ');

  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + plotH).toFixed(1)} Z`
      : '';

  const activePoint = hoveredIdx !== null ? points[hoveredIdx] : points[points.length - 1];

  return (
    <div className="rounded-xl border border-white/[0.08] bg-[#0B1224] p-5">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
        <div>
          <h3 className="text-base font-semibold text-slate-100">
            7-Day Revenue vs. Restock Purchases
          </h3>
          <p className="mt-0.5 text-xs text-slate-400">
            Daily sales revenue, wholesale stock purchases, and estimated margin
          </p>
        </div>

        {activePoint && (
          <div className="flex items-center gap-4 text-xs">
            <div>
              <span className="text-slate-400">{activePoint.label} Revenue: </span>
              <span className="font-mono font-semibold text-sky-300 tabular-nums">
                {formatINR(activePoint.revenue)}
              </span>
            </div>
            <div>
              <span className="text-slate-400">Purchases: </span>
              <span className="font-mono font-semibold text-slate-200 tabular-nums">
                {formatINR(activePoint.purchases)}
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[220px] w-full select-none"
          role="img"
          aria-label="7-day revenue and purchases chart"
        >
          <defs>
            <linearGradient id="revAreaGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3B82F6" stopOpacity="0.32" />
              <stop offset="100%" stopColor="#3B82F6" stopOpacity="0.01" />
            </linearGradient>
          </defs>

          {/* Horizontal Y gridlines */}
          {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
            const y = padTop + plotH - frac * plotH;
            const labelVal = Math.round(roundedMax * frac);
            return (
              <g key={frac}>
                <line
                  x1={padLeft}
                  y1={y}
                  x2={width - padRight}
                  y2={y}
                  stroke="rgba(255,255,255,0.06)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padLeft - 8}
                  y={y + 4}
                  textAnchor="end"
                  className="fill-slate-500 text-[10px] font-mono"
                >
                  ₹{labelVal >= 1000 ? `${(labelVal / 1000).toFixed(0)}k` : labelVal}
                </text>
              </g>
            );
          })}

          {/* Purchase bars */}
          {points.map((p) => (
            <rect
              key={`bar-${p.date}`}
              x={p.x - 10}
              y={padTop + plotH - p.purH}
              width={20}
              height={Math.max(0, p.purH)}
              rx={3}
              fill="rgba(148, 163, 184, 0.22)"
            />
          ))}

          {/* Revenue area + line */}
          {areaPath && <path d={areaPath} fill="url(#revAreaGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke="#38BDF8"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Data nodes + interactive hit targets */}
          {points.map((p, idx) => {
            const isHovered = hoveredIdx === idx;
            return (
              <g
                key={p.date}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                className="cursor-pointer"
              >
                <rect
                  x={p.x - 24}
                  y={padTop}
                  width={48}
                  height={plotH + padBottom}
                  fill="transparent"
                />
                {isHovered && (
                  <line
                    x1={p.x}
                    y1={padTop}
                    x2={p.x}
                    y2={padTop + plotH}
                    stroke="rgba(56, 189, 248, 0.35)"
                    strokeWidth={1}
                  />
                )}
                <circle
                  cx={p.x}
                  cy={p.revY}
                  r={isHovered ? 5.5 : 3.5}
                  fill={isHovered ? '#7DD3FC' : '#38BDF8'}
                  stroke="#0B1224"
                  strokeWidth={2}
                />
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  className={`text-[11px] ${
                    isHovered ? 'fill-slate-100 font-semibold' : 'fill-slate-400'
                  }`}
                >
                  {p.label}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="mt-2 flex items-center gap-5 text-xs text-slate-400">
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-sky-400" />
          <span>Sales Revenue</span>
        </div>
        <div className="flex items-center gap-2">
          <span className="inline-block h-2.5 w-2.5 rounded-sm bg-slate-400/40" />
          <span>Wholesale Purchases</span>
        </div>
      </div>
    </div>
  );
}
