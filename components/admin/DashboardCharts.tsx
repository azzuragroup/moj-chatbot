"use client";

import type { ReactNode } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { plural } from "@/lib/adminStatsCore";

/** Dane jednego dnia – liczone na serwerze (lib/adminStatsCore.ts), tu tylko rysowane. */
export type ChartDay = {
  label: string;
  title: string;
  users: number;
  conversations: number;
  inputTokens: number;
  outputTokens: number;
  cost: number;
  unpriced: number;
};

const num = new Intl.NumberFormat("pl-PL");
const usd = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

const AXIS = { fontSize: 12, fill: "var(--muted)" };
/** Kolory serii (jasny i ciemny motyw) – app/globals.css, sekcja panelu (--chart-1, --chart-2). */
const SERIES_1 = "var(--chart-1)";
const SERIES_2 = "var(--chart-2)";
/** 2 px odstępu w kolorze tła między słupkami i częściami słupka. */
const GAP = { stroke: "var(--surface)", strokeWidth: 2 };
const TOP = [4, 4, 0, 0] as [number, number, number, number];

type LegendItem = { label: string; className: string };

function ChartCard({ title, note, legend, children }: { title: string; note: string; legend?: LegendItem[]; children: ReactNode }) {
  return (
    <figure className="admin-chart">
      <figcaption>
        <span className="admin-chart-title">{title}</span>
        <span className="admin-chart-note">{note}</span>
        {legend && (
          <span className="admin-chart-legend">
            {legend.map((l) => (
              <span key={l.label}>
                <i className={`admin-swatch ${l.className}`} aria-hidden="true" />
                {l.label}
              </span>
            ))}
          </span>
        )}
      </figcaption>
      <div className="admin-chart-area">{children}</div>
    </figure>
  );
}

const TOOLTIP = {
  contentStyle: {
    background: "var(--surface)",
    border: "1px solid var(--line)",
    borderRadius: 10,
    color: "var(--text)",
    fontSize: 13,
  },
  labelStyle: { color: "var(--heading)", fontWeight: 700 },
  cursor: { fill: "var(--line)", opacity: 0.35 },
};

/** W podpowiedzi pełna nazwa dnia („poniedziałek, 7 grudnia”), na osi – krótka. */
const dayTitle = (label: unknown, payload: readonly { payload?: ChartDay }[] | undefined) => payload?.[0]?.payload?.title ?? String(label);

/** Podpowiedź kosztu: kwota i – jeśli były – wywołania bez ceny, których nie ma w kwocie. */
function CostTooltip({ active, payload }: { active?: boolean; payload?: readonly { payload?: ChartDay }[] }) {
  const day = active ? payload?.[0]?.payload : undefined;
  if (!day) return null;
  return (
    <div className="admin-tooltip">
      <strong>{day.title}</strong>
      <span>szacunek: {usd.format(day.cost)}</span>
      {day.unpriced > 0 && (
        <span className="admin-tooltip-warn">
          bez ceny: {num.format(day.unpriced)} {plural(day.unpriced, "wywołanie", "wywołania", "wywołań")} (poza kwotą)
        </span>
      )}
    </div>
  );
}

/**
 * Wykresy dzień po dniu (7 albo 30 dni, czas polski). Dzień bez danych ma wartość 0 – słupek o zerowej
 * wysokości, a nie przerwa. Wykresy działają tylko w przeglądarce (komponent kliencki).
 */
export default function DashboardCharts({ days }: { days: ChartDay[] }) {
  const many = days.length > 7;
  const xAxis = (
    <XAxis
      dataKey="label"
      tick={AXIS}
      tickLine={false}
      axisLine={false}
      interval={many ? "preserveStartEnd" : 0}
      minTickGap={many ? 14 : 4}
    />
  );
  return (
    <div className="admin-charts">
      <ChartCard title="Aktywni użytkownicy" note="osoby dziennie">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            {xAxis}
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip {...TOOLTIP} labelFormatter={dayTitle} formatter={(v) => [num.format(Number(v)), "osoby"]} />
            <Bar dataKey="users" fill={SERIES_1} radius={TOP} {...GAP} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Rozmowy" note="nowe rozmowy dziennie">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            {xAxis}
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip {...TOOLTIP} labelFormatter={dayTitle} formatter={(v) => [num.format(Number(v)), "rozmowy"]} />
            <Bar dataKey="conversations" fill={SERIES_1} radius={TOP} {...GAP} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard
        title="Tokeny"
        note="dziennie"
        legend={[
          { label: "wejście", className: "admin-swatch-in" },
          { label: "wyjście", className: "admin-swatch-out" },
        ]}
      >
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            {xAxis}
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => num.format(Number(v))} width={64} />
            <Tooltip
              {...TOOLTIP}
              labelFormatter={dayTitle}
              formatter={(v, name) => [num.format(Number(v)), name]}
            />
            <Bar dataKey="inputTokens" name="wejście" stackId="tokeny" fill={SERIES_1} {...GAP} isAnimationActive={false} />
            <Bar dataKey="outputTokens" name="wyjście" stackId="tokeny" fill={SERIES_2} radius={TOP} {...GAP} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Koszty (szacunek)" note="USD dziennie, z tokenów i cennika">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            {xAxis}
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => usd.format(Number(v))} width={72} />
            <Tooltip cursor={TOOLTIP.cursor} content={(props) => <CostTooltip active={props.active} payload={props.payload as readonly { payload?: ChartDay }[]} />} />
            <Bar dataKey="cost" fill={SERIES_1} radius={TOP} {...GAP} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
