"use client";

import type { ReactNode } from "react";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

/** Dane jednego dnia – liczone na serwerze (lib/adminStatsCore.ts), tu tylko rysowane. */
export type ChartDay = { label: string; users: number; conversations: number; tokens: number; cost: number };

const num = new Intl.NumberFormat("pl-PL");
const usd = new Intl.NumberFormat("pl-PL", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 4 });

const AXIS = { fontSize: 12, fill: "var(--muted)" };

function ChartCard({ title, note, children }: { title: string; note: string; children: ReactNode }) {
  return (
    <figure className="admin-chart">
      <figcaption>
        <span className="admin-chart-title">{title}</span>
        <span className="admin-chart-note">{note}</span>
      </figcaption>
      <div className="admin-chart-area">{children}</div>
    </figure>
  );
}

function tooltipStyle() {
  return {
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
}

/**
 * Wykresy dzień po dniu (7 dni, czas polski). Dzień bez danych ma wartość 0 – słupek o zerowej
 * wysokości, a nie przerwa. Wykresy działają tylko w przeglądarce (komponent kliencki).
 */
export default function DashboardCharts({ days }: { days: ChartDay[] }) {
  const t = tooltipStyle();
  return (
    <div className="admin-charts">
      <ChartCard title="Aktywni użytkownicy" note="osoby dziennie">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip {...t} formatter={(v) => [num.format(Number(v)), "osoby"]} />
            <Bar dataKey="users" fill="var(--lp-accent)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Rozmowy" note="nowe rozmowy dziennie">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis allowDecimals={false} tick={AXIS} tickLine={false} axisLine={false} />
            <Tooltip {...t} formatter={(v) => [num.format(Number(v)), "rozmowy"]} />
            <Bar dataKey="conversations" fill="var(--lp-navy)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Tokeny" note="wejście + wyjście dziennie">
        <ResponsiveContainer width="100%" height={220}>
          <AreaChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => num.format(Number(v))} width={64} />
            <Tooltip {...t} formatter={(v) => [num.format(Number(v)), "tokeny"]} />
            <Area type="monotone" dataKey="tokens" stroke="var(--lp-accent)" strokeWidth={2} fill="var(--lp-accent)" fillOpacity={0.15} isAnimationActive={false} />
          </AreaChart>
        </ResponsiveContainer>
      </ChartCard>

      <ChartCard title="Koszty (szacunek)" note="USD dziennie, z tokenów i cennika">
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={days} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--line)" />
            <XAxis dataKey="label" tick={AXIS} tickLine={false} axisLine={false} />
            <YAxis tick={AXIS} tickLine={false} axisLine={false} tickFormatter={(v) => usd.format(Number(v))} width={72} />
            <Tooltip {...t} formatter={(v) => [usd.format(Number(v)), "szacunek"]} />
            <Bar dataKey="cost" fill="var(--lp-accent-hover)" radius={[6, 6, 0, 0]} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </ChartCard>
    </div>
  );
}
