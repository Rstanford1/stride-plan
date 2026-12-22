import { useEffect, useRef } from "react";
import type { recordedFitTimeline } from "../domain/fit-recorded-timeline";

type TimelinePoint = ReturnType<typeof recordedFitTimeline>["points"][number];

export function FitRecordedRoute({
  points,
  lap,
  sampleElapsed,
}: {
  points: TimelinePoint[];
  sampleElapsed?: number;
  lap?: { start?: number; end?: number; number: number };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    function draw(
      element: HTMLCanvasElement,
      context: CanvasRenderingContext2D,
    ) {
      const { width, height } = element.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      element.width = Math.round(width * ratio);
      element.height = Math.round(height * ratio);
      context.scale(ratio, ratio);
      const origin = points.find(({ position }) => position)?.position;
      if (!origin) return;
      const longitudeScale = Math.cos((origin.latitudeDegrees * Math.PI) / 180);
      let minX = 0;
      let maxX = 0;
      let minY = 0;
      let maxY = 0;
      const projected = points.map(({ elapsed, position }) => {
        if (!position) return undefined;
        const longitudeDelta =
          ((position.longitudeDegrees - origin.longitudeDegrees + 540) % 360) -
          180;
        const x = longitudeDelta * longitudeScale;
        const y = origin.latitudeDegrees - position.latitudeDegrees;
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
        return { x, y, elapsed };
      });
      const padding = 12;
      const spanX = maxX - minX;
      const spanY = maxY - minY;
      const scale = Math.min(
        spanX ? Math.max(0, width - 2 * padding) / spanX : Infinity,
        spanY ? Math.max(0, height - 2 * padding) / spanY : Infinity,
      );
      const zoom = Number.isFinite(scale) ? scale : 1;
      const style = getComputedStyle(element);
      function trace(color: string, lineWidth: number, selectedOnly: boolean) {
        context.strokeStyle = color;
        context.lineWidth = lineWidth;
        context.lineCap = "round";
        context.lineJoin = "round";
        context.beginPath();
        let connected = false;
        for (const point of projected) {
          const inLap =
            point &&
            lap?.start !== undefined &&
            point.elapsed >= lap.start &&
            (lap.end === undefined
              ? point.elapsed === lap.start
              : point.elapsed < lap.end);
          if (!point || (selectedOnly && !inLap)) {
            connected = false;
            continue;
          }
          const x = width / 2 + (point.x - (minX + maxX) / 2) * zoom;
          const y = height / 2 + (point.y - (minY + maxY) / 2) * zoom;
          if (!connected) context.moveTo(x, y);
          context.lineTo(x, y);
          connected = true;
        }
        context.stroke();
      }
      trace(style.getPropertyValue("--muted"), 2, false);
      if (lap) trace(style.getPropertyValue("--accent"), 4, true);
      const sample = projected.find(
        (point) => point && point.elapsed === sampleElapsed,
      );
      if (sample) {
        context.fillStyle = style.getPropertyValue("--ink");
        context.beginPath();
        context.arc(
          width / 2 + (sample.x - (minX + maxX) / 2) * zoom,
          height / 2 + (sample.y - (minY + maxY) / 2) * zoom,
          4,
          0,
          2 * Math.PI,
        );
        context.fill();
      }
    }

    const redraw = () => draw(element, context);
    const observer = new ResizeObserver(redraw);
    observer.observe(element);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    theme.addEventListener("change", redraw);
    redraw();
    return () => {
      observer.disconnect();
      theme.removeEventListener("change", redraw);
    };
  }, [points, lap, sampleElapsed]);

  return (
    <figure className="fit-recorded-route">
      <figcaption>Recorded GPS route</figcaption>
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          lap
            ? "Recorded route with lap " + lap.number + " selected"
            : "Recorded route"
        }
      />
    </figure>
  );
}
