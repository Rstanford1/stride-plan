import { useMemo, useState } from "react";
import {
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { recordedFitTimeline } from "../domain/fit-recorded-timeline";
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
}: {
  recording: FitSourceActivity;
  distanceUnit: "mi" | "km";
  summary?: string;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [selection, setSelection] = useState<string>();
  const [sampleIndex, setSampleIndex] = useState(0);
  const [overlayKey, setOverlayKey] = useState("");
  const { points, laps, unplacedSamples } = useMemo(
    () => recordedFitTimeline(recording, distanceUnit),
    [recording, distanceUnit],
  );
  const selected = laps.find(({ id }) => id === selection);
  const sample = points[sampleIndex];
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
  const singleOverlayPoint = useMemo(
    () =>
      overlay &&
      points.filter((point) => point[overlay.key] !== null).length === 1,
    [points, overlay],
  );
  const overlayValue = sample && overlay ? sample[overlay.key] : null;

  function selectAt(elapsed: number) {
    const matches = laps.filter(
      ({ start, end }) =>
        start !== undefined &&
        (end === undefined
          ? elapsed === start
          : elapsed >= start && elapsed < end),
    );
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
          {open && sample && (
            <div className="fit-sample-inspector">
              <label>
                Recorded sample
                <input
                  type="range"
                  min={0}
                  max={points.length - 1}
                  value={sampleIndex}
                  disabled={points.length === 1}
                  aria-valuetext={timeText(sample.elapsed)}
                  onChange={(event) =>
                    setSampleIndex(event.currentTarget.valueAsNumber)
                  }
                />
              </label>
              <p>
                Elapsed {timeText(sample.elapsed)} · Pace{" "}
                {sample.pace === null
                  ? "Not recorded"
                  : timeText(sample.pace) + "/" + distanceUnit}
                {overlay && (
                  <>
                    {" "}
                    · {overlay.label}{" "}
                    {overlayValue === null
                      ? "Not recorded"
                      : overlayValue + " " + overlay.unit}
                  </>
                )}
              </p>
            </div>
          )}
          {hasPace || overlay ? (
            <>
              <p>
                Elapsed time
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
                      data={points}
                      onMouseMove={({ activeTooltipIndex }) => {
                        if (typeof activeTooltipIndex === "number") {
                          setSampleIndex(activeTooltipIndex);
                        }
                      }}
                      onClick={({ activeLabel }) => {
                        if (typeof activeLabel === "number")
                          selectAt(activeLabel);
                      }}
                    >
                      <XAxis
                        dataKey="elapsed"
                        type="number"
                        domain={["dataMin", "dataMax"]}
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
                      {sample && (
                        <ReferenceLine
                          x={sample.elapsed}
                          stroke="var(--ink)"
                          strokeDasharray="4 3"
                        />
                      )}
                      {laps.map(({ id, start }) =>
                        start === undefined ? null : (
                          <ReferenceLine
                            key={id}
                            x={start}
                            stroke="var(--muted)"
                            strokeDasharray="3 3"
                          />
                        ),
                      )}
                      {selected?.start !== undefined &&
                        selected.end !== undefined && (
                          <ReferenceArea
                            x1={selected.start}
                            x2={selected.end}
                            fill="var(--accent)"
                            fillOpacity={0.16}
                          />
                        )}
                      {selected?.start !== undefined && (
                        <ReferenceLine
                          x={selected.start}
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
                        dot={singleOverlayPoint === true}
                        connectNulls={false}
                        isAnimationActive={false}
                      />
                      {overlay && (
                        <Line
                          yAxisId="overlay"
                          dataKey={overlay.key}
                          name={overlay.label}
                          stroke={overlay.color}
                          strokeDasharray="5 3"
                          strokeWidth={2}
                          dot={points.length === 1}
                          connectNulls={false}
                          isAnimationActive={false}
                        />
                      )}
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
                        onClick={() => setSelection(lap.id)}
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
