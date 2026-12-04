"use client";

import { useState, type ReactNode } from "react";
import styles from "./analytics-dashboard.module.css";

export type TrendPoint = { date: string; value: number | null };
export function DashboardFrame({ title, detail, status, toolbar, children }: { title: string; detail: string; status: string; toolbar?: ReactNode; children: ReactNode }) {
  return (
    <div className={styles.frame}>
      <header className={styles.header}>
        <div><h1 className={styles.title}>{title}</h1><p className={styles.subline}>{detail}</p></div>
        <span className={styles.status}>{status}</span>
      </header>
      {toolbar}
      {children}
    </div>
  );
}
export function DashboardToolbar({ label, children }: { label: string; children: ReactNode }) { return <div className={styles.toolbar}><span className={styles.toolbarLabel}>{label}</span><div className={styles.toolbarControls}>{children}</div></div>; }
export function DashboardSegments({ children }: { children: ReactNode }) { return <div className={styles.segments}>{children}</div>; }
export function DashboardKpis({ children }: { children: ReactNode }) { return <section className={styles.kpis}>{children}</section>; }
export function DashboardSummaries({ children }: { children: ReactNode }) { return <section className={styles.summaryGrid}>{children}</section>; }
export function DashboardKpi({ label, value, change }: { label: string; value: string; change?: number | null }) {
  const direction = change == null ? "" : change > 0 ? styles.positive : change < 0 ? styles.negative : "";
  return (
    <article className={styles.kpi}>
      <span className={styles.kpiLabel}>{label}</span>
      <strong className={styles.kpiValue}>{value}</strong>
      {change != null ? <span className={`${styles.kpiChange} ${direction}`}>{change >= 0 ? "+" : ""}{(change * 100).toFixed(1)}% vs previous period</span> : null}
    </article>
  );
}
export function DashboardPanel({ title, description, action, className = "", children }: { title: string; description?: string; action?: ReactNode; className?: string; children: ReactNode }) { return <section className={`${styles.panel} ${className}`}><header className={styles.panelHead}><div><h2 className={styles.panelTitle}>{title}</h2>{description ? <p className={styles.panelDescription}>{description}</p> : null}</div>{action}</header><div className={styles.panelBody}>{children}</div></section>; }
export function DashboardTable({ children }: { children: ReactNode }) { return <div className={styles.tableWrap}><table className={styles.table}>{children}</table></div>; }
export function DashboardEmpty({ title, description, action }: { title: string; description: string; action?: ReactNode }) { return <div className={styles.empty}><strong>{title}</strong><p>{description}</p>{action}</div>; }
export function DashboardTrend({ rows, value, metric, formatValue, formatDate }: { rows: TrendPoint[]; value: string; metric: string; formatValue: (value: number | null) => string; formatDate: (date: string, compact?: boolean) => string }) { const [active, setActive] = useState<number | null>(null); const width = 760; const height = 284; const plot = { left: 58, right: 18, top: 16, bottom: 34 }; const values = rows.map((row) => row.value ?? 0); const maximum = Math.max(1, ...values); const w = width - plot.left - plot.right; const h = height - plot.top - plot.bottom; const points = rows.map((row, index) => ({ ...row, x: rows.length < 2 ? plot.left + w / 2 : plot.left + index / (rows.length - 1) * w, y: plot.top + (maximum - (row.value ?? 0)) / maximum * h })); const line = points.length > 1 ? `M ${points.map((point) => `${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join(" L ")}` : ""; const selected = active === null ? null : points[active] ?? null; const every = Math.max(1, Math.ceil(points.length / 5)); return <><div className={styles.trendSummary}><strong className={styles.trendValue}>{value}</strong><span className={styles.trendHint}>{metric} by day</span></div>{rows.length ? <div className={styles.chart}><svg viewBox={`0 0 ${width} ${height}`} onPointerLeave={() => setActive(null)} role="img" aria-label={`${metric} daily trend`}>{[0, .5, 1].map((step) => { const y = plot.top + (1 - step) * h; return <g key={step}><line className={styles.gridLine} x1={plot.left} x2={width - plot.right} y1={y} y2={y}/><text className={styles.axisText} x={plot.left - 9} y={y + 4} textAnchor="end">{formatValue(maximum * step)}</text></g>; })}{line ? <><path className={styles.area} d={`${line} L ${points.at(-1)!.x} ${plot.top + h} L ${points[0].x} ${plot.top + h} Z`}/><path className={styles.line} d={line}/></> : null}{points.map((point, index) => <g key={point.date} tabIndex={0} onPointerEnter={() => setActive(index)} onFocus={() => setActive(index)} onBlur={() => setActive(null)}><circle className={styles.hit} cx={point.x} cy={point.y} r="12"/><circle className={styles.point} cx={point.x} cy={point.y} r={active === index ? 4.2 : 3}/></g>)}{points.map((point, index) => index === 0 || index === points.length - 1 || index % every === 0 ? <text key={`${point.date}-label`} className={styles.axisText} x={point.x} y={height - 10} textAnchor={index === 0 ? "start" : index === points.length - 1 ? "end" : "middle"}>{formatDate(point.date, true)}</text> : null)}</svg>{selected ? <div className={styles.tooltip} role="tooltip" style={{ left: `${Math.min(86, Math.max(14, selected.x / width * 100))}%`, top: `${Math.max(12, selected.y / height * 100)}%` }}><span>{formatDate(selected.date)}</span><strong>{metric}: {formatValue(selected.value)}</strong></div> : null}</div> : <DashboardEmpty title="No trend data" description="There is no daily data for the selected period."/>}</>; }
export { styles };
