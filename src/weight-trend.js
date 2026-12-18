// EWMA Weight Trend Smoothing & Goal Forecaster
// Eliminates acute water weight swings using Exponentially Weighted Moving Average
// and projects realistic goal achievement dates based on verified 14-day velocity.

const EWMA_ALPHA = 0.25; // Equivalent to N = 7 day smoothing window: 2 / (7 + 1) = 0.25

/**
 * Calculates WHO Healthy Weight Span based on height in centimeters.
 * BMI 18.5 – 24.9 (WHO Technical Report Series 854).
 * @param {number} heightCm - Height in centimeters
 * @returns {{ minKg: number, maxKg: number, midpointKg: number }}
 */
export function healthyWeightSpan(heightCm) {
  const h = Number(heightCm);
  if (!Number.isFinite(h) || h <= 50 || h >= 280) {
    return { minKg: 50, maxKg: 75, midpointKg: 62.5 };
  }
  const hm2 = Math.pow(h / 100, 2);
  const minKg = Math.round(18.5 * hm2 * 10) / 10;
  const maxKg = Math.round(24.9 * hm2 * 10) / 10;
  const midpointKg = Math.round(((minKg + maxKg) / 2) * 10) / 10;
  return { minKg, maxKg, midpointKg };
}

/**
 * Computes smoothed EWMA weight points from raw measurement history.
 * @param {Array<{ date: string, weight?: number }>} measurements - Chronological measurement logs
 * @returns {Array<{ date: string, rawWeight: number, trendWeight: number }>}
 */
export function computeWeightTrend(measurements = []) {
  const valid = measurements
    .filter((m) => m && m.date && Number(m.weight) > 0)
    .map((m) => ({ date: m.date, weight: Number(m.weight) }))
    .sort((a, b) => a.date.localeCompare(b.date));

  if (valid.length === 0) return [];

  // Group multiple weigh-ins on the same day to daily average
  const dailyMap = new Map();
  valid.forEach((m) => {
    if (!dailyMap.has(m.date)) {
      dailyMap.set(m.date, []);
    }
    dailyMap.get(m.date).push(m.weight);
  });

  const dailyEntries = Array.from(dailyMap.entries()).map(([date, weights]) => ({
    date,
    weight: weights.reduce((a, b) => a + b, 0) / weights.length
  }));

  const trendPoints = [];
  let runningTrend = dailyEntries[0].weight;

  dailyEntries.forEach((entry, idx) => {
    if (idx === 0) {
      runningTrend = entry.weight;
    } else {
      runningTrend = EWMA_ALPHA * entry.weight + (1 - EWMA_ALPHA) * runningTrend;
    }
    trendPoints.push({
      date: entry.date,
      rawWeight: Math.round(entry.weight * 10) / 10,
      trendWeight: Math.round(runningTrend * 10) / 10
    });
  });

  return trendPoints;
}

/**
 * Computes weekly rate of change and forecasts calendar completion date for target weight.
 * @param {Array<{ date: string, weight?: number }>} measurements - Measurement records
 * @param {number|null} targetWeightKg - Target weight goal
 * @returns {Object} Trend summary, 14-day velocity (kg/week), and projected goal date
 */
export function forecastWeightGoal(measurements = [], targetWeightKg = null) {
  const trend = computeWeightTrend(measurements);
  if (trend.length === 0) {
    return {
      currentTrend: null,
      weeklyRate: null,
      forecastDate: null,
      daysRemaining: null,
      status: "no_data",
      description: "No weight check-ins recorded yet."
    };
  }

  const latest = trend[trend.length - 1];
  const target = Number(targetWeightKg) || null;

  if (trend.length < 2) {
    return {
      currentTrend: latest.trendWeight,
      weeklyRate: null,
      forecastDate: null,
      daysRemaining: null,
      status: "insufficient_data",
      description: `Current trend: ${latest.trendWeight} kg. Log more weigh-ins to establish rate.`
    };
  }

  // Calculate rate over trailing window (up to 14 days)
  const windowDays = 14;
  const latestDate = new Date(`${latest.date}T12:00:00`);
  const windowStart = new Date(latestDate.getTime() - windowDays * 24 * 60 * 60 * 1000);
  const startIso = windowStart.toISOString().split("T")[0];

  const windowPoints = trend.filter((p) => p.date >= startIso);
  const baseline = windowPoints[0];

  const daySpan = Math.max(1, Math.round((new Date(`${latest.date}T12:00:00`) - new Date(`${baseline.date}T12:00:00`)) / (24 * 60 * 60 * 1000)));
  const weightDiff = latest.trendWeight - baseline.trendWeight;
  const weeklyRate = Math.round((weightDiff / (daySpan / 7)) * 100) / 100; // kg per week

  if (!target || target <= 0) {
    return {
      currentTrend: latest.trendWeight,
      weeklyRate,
      forecastDate: null,
      daysRemaining: null,
      status: "no_goal",
      description: `Current trend: ${latest.trendWeight} kg (${weeklyRate > 0 ? "+" : ""}${weeklyRate} kg/week). Set a goal weight in your profile to enable forecast.`
    };
  }

  const kgRemaining = Math.round(Math.abs(latest.trendWeight - target) * 10) / 10;
  const isLossGoal = target < latest.trendWeight;
  const isGainGoal = target > latest.trendWeight;

  if (kgRemaining <= 0.2) {
    return {
      currentTrend: latest.trendWeight,
      weeklyRate,
      forecastDate: latest.date,
      daysRemaining: 0,
      status: "achieved",
      description: `Target weight of ${target} kg reached! (Current trend: ${latest.trendWeight} kg).`
    };
  }

  // Check direction consistency
  if (isLossGoal && weeklyRate >= -0.05) {
    return {
      currentTrend: latest.trendWeight,
      weeklyRate,
      forecastDate: null,
      daysRemaining: null,
      status: "stalled_or_reversed",
      description: `Goal is ${target} kg (${kgRemaining} kg to lose), but 14-day trend is currently ${weeklyRate > 0 ? "gaining" : "stable"} at ${weeklyRate} kg/week.`
    };
  }

  if (isGainGoal && weeklyRate <= 0.05) {
    return {
      currentTrend: latest.trendWeight,
      weeklyRate,
      forecastDate: null,
      daysRemaining: null,
      status: "stalled_or_reversed",
      description: `Goal is ${target} kg (${kgRemaining} kg to gain), but 14-day trend is currently ${weeklyRate < 0 ? "losing" : "stable"} at ${weeklyRate} kg/week.`
    };
  }

  const absRate = Math.abs(weeklyRate);
  const weeksRemaining = kgRemaining / absRate;
  const daysRemaining = Math.max(1, Math.round(weeksRemaining * 7));

  const forecast = new Date(latestDate.getTime() + daysRemaining * 24 * 60 * 60 * 1000);
  const forecastDate = forecast.toISOString().split("T")[0];

  return {
    currentTrend: latest.trendWeight,
    weeklyRate,
    forecastDate,
    daysRemaining,
    kgRemaining,
    status: "on_track",
    description: `On track to reach ${target} kg in ${daysRemaining} days (${new Intl.DateTimeFormat("en-IN", { month: "short", day: "numeric" }).format(forecast)}) at ${weeklyRate} kg/week.`
  };
}

function escSvg(str) {
  return String(str ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * Renders an accessible SVG trend chart for recorded chronological weight (kg)
 * and waist (cm) measurements without interpolating or inventing missing points.
 */
export function renderWeightWaistChartSvg(measurements = [], { rangeDays = 30, endDate = null } = {}) {
  const valid = (Array.isArray(measurements) ? measurements : [])
    .filter((m) => m && typeof m.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(m.date))
    .map((m) => {
      const w = Number(m.weight);
      const waistRaw = m.waist !== undefined && m.waist !== null && m.waist !== "" ? m.waist : m.lowerWaist;
      const waist = waistRaw !== undefined && waistRaw !== null && waistRaw !== "" ? Number(waistRaw) : null;
      return {
        date: m.date,
        weight: Number.isFinite(w) && w > 0 ? w : null,
        waist: waist !== null && Number.isFinite(waist) && waist >= 0 ? waist : null
      };
    })
    .filter((m) => m.weight !== null || m.waist !== null)
    .sort((a, b) => a.date.localeCompare(b.date));

  let points = valid;
  if (endDate && /^\d{4}-\d{2}-\d{2}$/.test(endDate) && Number.isFinite(rangeDays) && rangeDays > 0) {
    const endMs = Date.parse(`${endDate}T12:00:00Z`);
    const startMs = endMs - (rangeDays - 1) * 86400000;
    const inRange = valid.filter((m) => {
      const ms = Date.parse(`${m.date}T12:00:00Z`);
      return ms >= startMs && ms <= endMs;
    });
    if (inRange.length > 0) points = inRange;
  }

  if (points.length === 0) {
    return `<p class="empty-state" style="margin:10px 0 0;">No body measurements logged yet. Record a check-in below to view your trend chart.</p>`;
  }

  const width = 320;
  const height = 120;
  const padX = 24;
  const padY = 16;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const weightPts = points.filter((p) => p.weight !== null);
  const waistPts = points.filter((p) => p.waist !== null);

  const mapSeries = (series, key) => {
    if (series.length === 0) return { coords: [], polyline: "" };
    const vals = series.map((s) => s[key]);
    const minV = Math.min(...vals);
    const maxV = Math.max(...vals);
    const span = maxV - minV || 1;
    const coords = series.map((s) => {
      const idx = points.indexOf(s);
      const x = points.length === 1 ? width / 2 : padX + (idx / (points.length - 1)) * plotW;
      const y = series.length === 1 ? height / 2 : padY + plotH - ((s[key] - minV) / span) * plotH;
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10, val: s[key], date: s.date };
    });
    const polyline = coords.map((c) => `${c.x},${c.y}`).join(" ");
    return { coords, polyline };
  };

  const wSeries = mapSeries(weightPts, "weight");
  const waistSeries = mapSeries(waistPts, "waist");
  const firstDate = escSvg(points[0].date);
  const lastDate = escSvg(points[points.length - 1].date);

  return `
    <div style="margin-top:12px; padding:12px; background:var(--card); border:1px solid var(--line); border-radius:12px;">
      <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; margin-bottom:6px;">
        <p class="eyebrow" style="margin:0;">WEIGHT &amp; WAIST TREND (${points.length} CHECK-IN${points.length === 1 ? "" : "S"})</p>
        <div style="display:flex; gap:10px; font-size:11px; color:var(--muted);">
          ${weightPts.length ? `<span><span style="color:#10b981;">●</span> Weight (${escSvg(weightPts[weightPts.length - 1].weight)} kg)</span>` : ""}
          ${waistPts.length ? `<span><span style="color:#f97316;">●</span> Waist (${escSvg(waistPts[waistPts.length - 1].waist)} cm)</span>` : ""}
        </div>
      </div>
      <svg viewBox="0 0 ${width} ${height}" width="100%" height="120" role="img" aria-labelledby="ww-chart-title ww-chart-desc" style="display:block; overflow:visible;">
        <title id="ww-chart-title">Weight and Waist Measurement Trend</title>
        <desc id="ww-chart-desc">Chronological recorded measurements from ${firstDate} to ${lastDate} across ${points.length} check-in(s).</desc>
        <line x1="${padX}" y1="${height - padY}" x2="${width - padX}" y2="${height - padY}" stroke="var(--line)" stroke-width="1" />
        ${wSeries.coords.length >= 2 ? `<polyline fill="none" stroke="#10b981" stroke-width="2" points="${wSeries.polyline}" />` : ""}
        ${waistSeries.coords.length >= 2 ? `<polyline fill="none" stroke="#f97316" stroke-width="2" stroke-dasharray="4 2" points="${waistSeries.polyline}" />` : ""}
        ${wSeries.coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="3.5" fill="#10b981"><title>${escSvg(c.date)}: ${escSvg(c.val)} kg</title></circle>`).join("")}
        ${waistSeries.coords.map((c) => `<circle cx="${c.x}" cy="${c.y}" r="3.5" fill="#f97316"><title>${escSvg(c.date)}: ${escSvg(c.val)} cm</title></circle>`).join("")}
        <text x="${padX}" y="${height - 2}" font-size="9" fill="var(--muted)">${firstDate}</text>
        ${points.length > 1 ? `<text x="${width - padX}" y="${height - 2}" font-size="9" fill="var(--muted)" text-anchor="end">${lastDate}</text>` : ""}
      </svg>
    </div>
  `;
}

