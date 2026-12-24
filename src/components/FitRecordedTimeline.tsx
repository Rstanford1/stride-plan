import { useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  compactFitElapsed,
  paceAverageWindowSeconds,
  recordedFitTimeline,
  recordedLapContains,
  recordedLapWindow,
  trailingPaceAverage,
} from "../domain/fit-recorded-timeline";
import type { FitSourceActivity } from "../domain/types";
import { formatDuration } from "../utils/format";
import { FitRecordedRoute } from "./FitRecordedRoute";
import "./FitRecordedTimeline.css";

const timeText = (seconds?: number) =>
  seconds === undefined ? "Not recorded" : formatDuration(Math.round(seconds));

const recordedOverlays = [
  {
    key: "heartRate",
    label: "Heart rate",
    unit: "bpm",
    color: "var(--fit-heart-rate)",
  },
  {
    key: "altitude",
    label: "Elevation",
    unit: "m",
    color: "var(--fit-elevation)",
  },
  {
    key: "cadence",
    label: "Cadence",
    unit: "rpm",
    color: "var(--fit-cadence)",
  },
  { key: "power", label: "Power", unit: "W", color: "var(--fit-power)" },
] as const;

export function FitRecordedTimeline({
  recording,
  distanceUnit,
  summary = "Review activity details",
  initiallyOpen = false,
  zoomOnLap = false,
}: {
  recording: FitSourceActivity;
  distanceUnit: "mi" | "km";
  summary?: string;
  initiallyOpen?: boolean;
  zoomOnLap?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [selection, setSelection] = useState<string>();
  const [sampleIndex, setSampleIndex] = useState(0);
  const [overlayKey, setOverlayKey] = useState("");
  const [compactPauses, setCompactPauses] = useState(false);
  const [showPaceAverage, setShowPaceAverage] = useState(false);
  const { points, laps, unplacedSamples } = useMemo(
    () => recordedFitTimeline(recording, distanceUnit),
    [recording, distanceUnit],
  );
  const selected = laps.find(({ id }) => id === selection);
  const chart = useMemo(() => {
    if (!zoomOnLap || !selected || !points.length) return { points, offset: 0 };
    const window = recordedLapWindow(
      selected,
      points[0].elapsed,
      points[points.length - 1].elapsed,
    );
    if (!window) return { points, offset: 0 };
    const first = points.findIndex(({ elapsed }) => elapsed >= window[0]);
    const end = points.findIndex(({ elapsed }) => elapsed > window[1]);
    const visible =
      first < 0 ? [] : points.slice(first, end < 0 ? undefined : end);
    return visible.length
      ? { points: visible, offset: first, window }
      : { points, offset: 0 };
  }, [points, selected, zoomOnLap]);
  const paceAverage = useMemo(
    () =>
      showPaceAverage
        ? trailingPaceAverage(points, recording.pauses)
        : undefined,
    [points, recording.pauses, showPaceAverage],
  );
  const axisTime = useMemo(
    () => (elapsed: number) =>
      compactPauses && recording.pauses
        ? compactFitElapsed(elapsed, recording.pauses)
        : elapsed,
    [compactPauses, recording.pauses],
  );
  const plot = useMemo(() => {
    const pauses = recording.pauses ?? [];
    let pauseIndex = 0;
    return chart.points.flatMap((point, index) => {
      const previous = chart.points[index - 1]?.elapsed;
      const current = {
        ...point,
        axisElapsed: axisTime(point.elapsed),
        sampleIndex: chart.offset + index,
        averagePace: paceAverage?.[chart.offset + index] ?? null,
      };
      if (previous === undefined) return [current];
      while (
        pauses[pauseIndex] &&
        pauses[pauseIndex].endElapsedSeconds <= previous
      ) {
        pauseIndex += 1;
      }
      const pause = pauses[pauseIndex];
      if (!pause || pause.startElapsedSeconds >= point.elapsed)
        return [current];
      return [
        {
          axisElapsed: axisTime(Math.max(previous, pause.startElapsedSeconds)),
          pace: null,
          averagePace: null,
          heartRate: null,
          altitude: null,
          cadence: null,
          power: null,
          position: undefined,
          sampleIndex: undefined,
        },
        current,
      ];
    });
  }, [axisTime, chart, paceAverage, recording.pauses]);
  const visibleSampleIndex = Math.min(
    Math.max(sampleIndex - chart.offset, 0),
    chart.points.length - 1,
  );
  const sample = chart.points[visibleSampleIndex];
  const averageSample = paceAverage?.[chart.offset + visibleSampleIndex];
  const hasRoute = points.some(({ position }) => position !== undefined);
  const hasPace = points.some(({ pace }) => pace !== null);
  const unit = "min/" + distanceUnit;

  const availableOverlays = useMemo(
    () =>
      recordedOverlays.filter(({ key }) =>
        points.some((point) => point[key] !== null),
      ),
    [points],
  );
  const overlay = availableOverlays.find(({ key }) => key === overlayKey);
  const isolatedMarkers = useMemo(() => {
    function markers(
      key: "pace" | "averagePace" | (typeof recordedOverlays)[number]["key"],
      color: string,
      axis: number | string = 0,
    ) {
      return plot.flatMap((point, index) => {
        const value = point[key];
        if (
          value == null ||
          plot[index - 1]?.[key] != null ||
          plot[index + 1]?.[key] != null
        )
          return [];
        return [
          <ReferenceDot
            key={key + "-" + index}
            className={"fit-isolated-" + key}
            x={point.axisElapsed}
            y={value}
            yAxisId={axis}
            r={key === "pace" ? 3 : key === "averagePace" ? 5 : 7}
            fill={key === "pace" ? color : "none"}
            stroke={key === "pace" ? "none" : color}
            strokeWidth={2}
          />,
        ];
      });
    }
    return [
      ...markers("pace", "var(--accent)"),
      ...(showPaceAverage ? markers("averagePace", "var(--ink)") : []),
      ...(overlay ? markers(overlay.key, overlay.color, "overlay") : []),
    ];
  }, [plot, overlay, showPaceAverage]);
  const overlayValue = sample && overlay ? sample[overlay.key] : null;

  const outsideLap =
    zoomOnLap &&
    sample &&
    selected?.start !== undefined &&
    selected.end !== undefined &&
    !recordedLapContains(selected, sample.elapsed);
  const sampleReadout = sample
    ? [
        `Elapsed ${timeText(sample.elapsed)}`,
        `Pace ${sample.pace === null ? "Not recorded" : timeText(sample.pace) + "/" + distanceUnit}`,
        showPaceAverage &&
          `${paceAverageWindowSeconds}-second average ${averageSample == null ? "Unavailable" : timeText(averageSample) + "/" + distanceUnit}`,
        overlay &&
          `${overlay.label} ${overlayValue === null ? "Not recorded" : overlayValue + " " + overlay.unit}`,
        outsideLap && "Outside selected lap",
      ]
        .filter(Boolean)
        .join(" · ")
    : undefined;

  function chooseLap(lap: (typeof laps)[number] | undefined) {
    setSelection(lap?.id);
    if (!zoomOnLap || !lap) return;
    const { start, end } = lap;
    if (start === undefined || end === undefined) return;
    const first = points.findIndex(({ elapsed }) =>
      recordedLapContains(lap, elapsed),
    );
    if (first >= 0) setSampleIndex(first);
  }

  function selectAt(elapsed: number) {
    const matches = laps.filter((lap) => recordedLapContains(lap, elapsed));
    setSelection(matches.length === 1 ? matches[0].id : undefined);
  }

  return (
    <details
      className="fit-recorded-timeline full"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{summary}</summary>
      <div className="fit-timeline-visuals">
        <div className="fit-timeline-pace">
          <h3>Recorded pace</h3>
          {open && availableOverlays.length > 0 && (
            <label className="header-select">
              Metric overlay
              <select
                value={overlay?.key ?? ""}
                onChange={(event) => setOverlayKey(event.currentTarget.value)}
              >
                <option value="">None</option>
                {availableOverlays.map(({ key, label, unit }) => (
                  <option key={key} value={key}>
                    {label} ({unit})
                  </option>
                ))}
              </select>
            </label>
          )}
          {open && zoomOnLap && laps.length > 0 && (
            <div className="button-row">
              <label className="header-select">
                Recorded lap
                <select
                  value={selected?.id ?? ""}
                  onChange={(event) =>
                    chooseLap(
                      laps.find((lap) => lap.id === event.currentTarget.value),
                    )
                  }
                >
                  <option value="">All laps</option>
                  {laps.map((lap) => (
                    <option key={lap.id} value={lap.id}>
                      Lap {lap.number} · {timeText(lap.start)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="button secondary"
                onClick={() => setSelection(undefined)}
              >
                Show full recording
              </button>
              {selected && !chart.window && (
                <p>Lap zoom unavailable. Showing the full recording.</p>
              )}
              {chart.window && (
                <p>
                  Zoomed to lap {selected?.number} · {timeText(chart.window[0])}{" "}
                  to {timeText(chart.window[1])}
                </p>
              )}
            </div>
          )}
          {open && hasPace && (
            <label className="inline-toggle">
              <input
                type="checkbox"
                checked={showPaceAverage}
                onChange={(event) =>
                  setShowPaceAverage(event.currentTarget.checked)
                }
              />
              Show {paceAverageWindowSeconds}-second pace average
            </label>
          )}
          {open && sample && (
            <div className="fit-sample-inspector">
              <label>
                Recorded sample
                <input
                  type="range"
                  min={0}
                  max={chart.points.length - 1}
                  value={visibleSampleIndex}
                  disabled={chart.points.length === 1}
                  aria-valuetext={sampleReadout}
                  onChange={(event) =>
                    setSampleIndex(
                      chart.offset + event.currentTarget.valueAsNumber,
                    )
                  }
                />
              </label>
              <p>{sampleReadout}</p>
            </div>
          )}
          {open && !!recording.pauses?.length && (
            <label className="inline-toggle">
              <input
                type="checkbox"
                checked={compactPauses}
                onChange={(event) =>
                  setCompactPauses(event.currentTarget.checked)
                }
              />
              Compact pauses
            </label>
          )}
          {open && !!recording.pauses?.length && (
            <details>
              <summary>
                Recorded timer pauses ({recording.pauses.length})
              </summary>
              <ul>
                {recording.pauses.map(
                  ({ startElapsedSeconds, endElapsedSeconds }) => (
                    <li key={startElapsedSeconds}>
                      Elapsed {timeText(startElapsedSeconds)} to{" "}
                      {timeText(endElapsedSeconds)}
                    </li>
                  ),
                )}
              </ul>
            </details>
          )}
          {hasPace || overlay ? (
            <>
              <p>
                {compactPauses
                  ? "Elapsed time excluding recorded pauses"
                  : "Elapsed time"}
                {hasPace && <> · Pace ({unit}, faster = lower)</>}
                {overlay && (
                  <>
                    {" "}
                    · {overlay.label} ({overlay.unit}, right axis)
                  </>
                )}
              </p>
              {open && (
                <div className="fit-pace-chart" aria-hidden="true">
                  <ResponsiveContainer width="100%" height={220}>
                    <LineChart
                      data={plot}
                      onMouseMove={({ activeTooltipIndex }) => {
                        if (typeof activeTooltipIndex === "number") {
                          const index = plot[activeTooltipIndex]?.sampleIndex;
                          if (index !== undefined) setSampleIndex(index);
                        }
                      }}
                      onClick={({ activeTooltipIndex }) => {
                        const item =
                          typeof activeTooltipIndex === "number"
                            ? plot[activeTooltipIndex]
                            : undefined;
                        if (item?.sampleIndex !== undefined)
                          selectAt(points[item.sampleIndex].elapsed);
                      }}
                    >
                      <XAxis
                        dataKey="axisElapsed"
                        type="number"
                        domain={
                          chart.window
                            ? [
                                axisTime(chart.window[0]),
                                axisTime(chart.window[1]),
                              ]
                            : ["dataMin", "dataMax"]
                        }
                        allowDataOverflow
                        tickFormatter={timeText}
                      />
                      <YAxis
                        hide={!hasPace}
                        width={54}
                        domain={["auto", "auto"]}
                        tickFormatter={timeText}
                      />
                      {overlay && (
                        <YAxis
                          yAxisId="overlay"
                          orientation="right"
                          width={48}
                          domain={["auto", "auto"]}
                          unit={" " + overlay.unit}
                        />
                      )}
                      <Tooltip content={() => null} cursor={false} />
                      {!compactPauses &&
                        recording.pauses?.map(
                          ({ startElapsedSeconds, endElapsedSeconds }) => (
                            <ReferenceArea
                              key={startElapsedSeconds}
                              className="fit-timer-pause"
                              x1={startElapsedSeconds}
                              x2={endElapsedSeconds}
                              ifOverflow="hidden"
                              fill="var(--muted)"
                              fillOpacity={0.18}
                              stroke="none"
                            />
                          ),
                        )}
                      {sample && (
                        <ReferenceLine
                          x={axisTime(sample.elapsed)}
                          stroke="var(--ink)"
                          strokeDasharray="4 3"
                        />
                      )}
                      {laps.map(({ id, start }) =>
                        start === undefined ? null : (
                          <ReferenceLine
                            key={id}
                            x={axisTime(start)}
                            stroke="var(--muted)"
                            strokeDasharray="3 3"
                          />
                        ),
                      )}
                      {selected?.start !== undefined &&
                        selected.end !== undefined && (
                          <ReferenceArea
                            x1={axisTime(selected.start)}
                            x2={axisTime(selected.end)}
                            fill="var(--accent)"
                            fillOpacity={0.16}
                          />
                        )}
                      {selected?.start !== undefined && (
                        <ReferenceLine
                          x={axisTime(selected.start)}
                          stroke="var(--accent)"
                          strokeWidth={2}
                        />
                      )}
                      <Line
                        type="linear"
                        dataKey="pace"
                        name="Pace"
                        stroke="var(--accent)"
                        strokeWidth={2}
                        dot={false}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      {showPaceAverage && (
                        <Line
                          className="fit-average-pace"
                          dataKey="averagePace"
                          name={
                            paceAverageWindowSeconds + "-second pace average"
                          }
                          stroke="var(--ink)"
                          strokeDasharray="5 3"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      )}
                      {overlay && (
                        <Line
                          yAxisId="overlay"
                          dataKey={overlay.key}
                          name={overlay.label}
                          stroke={overlay.color}
                          strokeDasharray="2 4"
                          strokeWidth={2}
                          dot={false}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      )}
                      {isolatedMarkers}
                    </LineChart>
                  </ResponsiveContainer>
                </div>
              )}
              {unplacedSamples > 0 && (
                <p>Some samples have missing or out-of-order elapsed time.</p>
              )}
            </>
          ) : (
            <p>No pace samples have a usable elapsed time.</p>
          )}
        </div>
        {open && hasRoute && (
          <FitRecordedRoute
            points={points}
            lap={selected}
            sampleElapsed={sample?.elapsed}
          />
        )}
      </div>
      {laps.length === 0 ? (
        <p>No laps were recorded in this FIT file.</p>
      ) : (
        <>
          <p role="status">
            {selected
              ? "Recorded lap " + selected.number + " selected."
              : "Select a recorded lap to inspect its timing."}
          </p>
          <div
            className="fit-lap-table"
            role="region"
            aria-label="Recorded lap table"
            tabIndex={0}
          >
            <table className="data-table">
              <caption>Recorded FIT laps</caption>
              <thead>
                <tr>
                  <th scope="col">Lap</th>
                  <th scope="col">Start</th>
                  <th scope="col">Next boundary</th>
                  <th scope="col">Distance</th>
                  <th scope="col">Duration</th>
                  <th scope="col">Pace ({unit})</th>
                  <th scope="col">Average HR</th>
                </tr>
              </thead>
              <tbody>
                {laps.map((lap) => (
                  <tr
                    key={lap.id}
                    className={lap.id === selection ? "selected" : undefined}
                  >
                    <th scope="row">
                      <button
                        className="text-button"
                        type="button"
                        aria-pressed={lap.id === selection}
                        onClick={() => chooseLap(lap)}
                      >
                        Lap {lap.number}
                      </button>
                    </th>
                    <td>{timeText(lap.start)}</td>
                    <td>{timeText(lap.end)}</td>
                    <td>
                      {lap.distance === undefined
                        ? "Not recorded"
                        : lap.distance.toFixed(2) + " " + distanceUnit}
                    </td>
                    <td>{timeText(lap.duration)}</td>
                    <td>{timeText(lap.pace)}</td>
                    <td>
                      {lap.averageHr === undefined
                        ? "Not recorded"
                        : lap.averageHr + " bpm"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </details>
  );
}
