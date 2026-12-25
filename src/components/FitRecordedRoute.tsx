import { useLayoutEffect, useRef } from "react";
import {
  recordedLapContains,
  type recordedFitTimeline,
} from "../domain/fit-recorded-timeline";

type TimelinePoint = ReturnType<typeof recordedFitTimeline>["points"][number];

export function FitRecordedRoute({
  points,
  lap,
  sampleIndex,
}: {
  points: TimelinePoint[];
  sampleIndex?: number;
  lap?: { start?: number; end?: number; number: number };
}) {
  const canvas = useRef<HTMLCanvasElement>(null);

  const currentIndex = useRef(sampleIndex);
  const paintMarker = useRef<(() => void) | undefined>(undefined);

  useLayoutEffect(() => {
    currentIndex.current = sampleIndex;
    paintMarker.current?.();
  }, [sampleIndex]);

  useLayoutEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;

    // Save only the pixels under the marker, in device coordinates.
    const background = document.createElement("canvas");
    const cache = background.getContext("2d");
    if (!cache) return;

    let renderedWidth = 0;
    let renderedHeight = 0;
    let renderedRatio = 0;
    function draw(
      element: HTMLCanvasElement,
      context: CanvasRenderingContext2D,
      cache: CanvasRenderingContext2D,
    ) {
      const { width, height } = element.getBoundingClientRect();
      if (!width || !height) return;
      const ratio = window.devicePixelRatio || 1;
      renderedWidth = width;
      renderedHeight = height;
      renderedRatio = ratio;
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
      const projected = points.map(({ elapsed, position, pauseBefore }) => {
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
        return { x, y, elapsed, pauseBefore };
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
          if (
            !point ||
            (selectedOnly && (!lap || !recordedLapContains(lap, point.elapsed)))
          ) {
            connected = false;
            continue;
          }
          const x = width / 2 + (point.x - (minX + maxX) / 2) * zoom;
          const y = height / 2 + (point.y - (minY + maxY) / 2) * zoom;
          if (!connected || point.pauseBefore !== undefined)
            context.moveTo(x, y);
          context.lineTo(x, y);
          connected = true;
        }
        context.stroke();
      }
      trace(style.getPropertyValue("--muted"), 2, false);
      if (lap) trace(style.getPropertyValue("--accent"), 4, true);
      const radius = 4;
      const paddingPixels = Math.ceil(radius * ratio) + 2;
      const size = 2 * paddingPixels;
      background.width = background.height = size;
      let saved: { left: number; top: number } | undefined;
      context.fillStyle = style.getPropertyValue("--ink");
      paintMarker.current = () => {
        if (saved) {
          context.save();
          context.resetTransform();
          context.clearRect(saved.left, saved.top, size, size);
          context.drawImage(background, saved.left, saved.top);
          context.restore();
          saved = undefined;
        }
        const index = currentIndex.current;
        const sample = index === undefined ? undefined : projected[index];
        if (!sample) return;
        const x = width / 2 + (sample.x - (minX + maxX) / 2) * zoom;
        const y = height / 2 + (sample.y - (minY + maxY) / 2) * zoom;
        const left = Math.floor(x * ratio) - paddingPixels;
        const top = Math.floor(y * ratio) - paddingPixels;
        cache.clearRect(0, 0, size, size);
        cache.drawImage(element, left, top, size, size, 0, 0, size, size);
        saved = { left, top };
        context.beginPath();
        context.arc(x, y, radius, 0, 2 * Math.PI);
        context.fill();
      };
      paintMarker.current();
    }

    const redraw = () => draw(element, context, cache);
    const observer = new ResizeObserver(() => {
      const { width, height } = element.getBoundingClientRect();
      if (
        width !== renderedWidth ||
        height !== renderedHeight ||
        (window.devicePixelRatio || 1) !== renderedRatio
      )
        redraw();
    });
    observer.observe(element);
    const theme = window.matchMedia("(prefers-color-scheme: dark)");
    theme.addEventListener("change", redraw);
    redraw();
    return () => {
      paintMarker.current = undefined;
      observer.disconnect();
      theme.removeEventListener("change", redraw);
    };
  }, [points, lap]);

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
