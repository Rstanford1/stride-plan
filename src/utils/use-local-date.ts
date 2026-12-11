import { useEffect, useState } from "react";

/** Wake at the next local date boundary, and resync when a suspended window returns. */
export function useLocalDate() {
  const [date, setDate] = useState(() => new Date());

  useEffect(() => {
    let timer: number;
    function refresh() {
      window.clearTimeout(timer);
      const now = new Date();
      setDate((previous) =>
        previous.toDateString() === now.toDateString() ? previous : now,
      );
      const nextDay = new Date(now);
      nextDay.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refresh, Math.max(1, +nextDay - +now));
    }

    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  return date;
}
