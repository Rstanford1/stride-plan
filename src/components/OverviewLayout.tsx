import { useState, type ReactNode } from "react";

const labels = {
  summary: "Plan summary",
  mileage: "Weekly mileage",
  core: "Core completion",
  days: "Run days and long runs",
  recent: "Recent activity",
  upcoming: "Upcoming context",
};
type Id = keyof typeof labels;
type Item = { id: Id; pinned: boolean; visible: boolean };
const defaults = (Object.keys(labels) as Id[]).map((id) => ({
  id,
  pinned: false,
  visible: true,
}));
const key = "stride-plan:overview-layout:v1";

function readLayout(): Item[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? "null");
    if (!Array.isArray(saved) || saved.length !== defaults.length)
      return defaults;
    const ids = new Set(defaults.map((item) => item.id));
    const items: Item[] = [];
    for (const item of saved) {
      if (
        !item ||
        !ids.delete(item.id) ||
        typeof item.pinned !== "boolean" ||
        typeof item.visible !== "boolean"
      )
        return defaults;
      items.push({ id: item.id, pinned: item.pinned, visible: item.visible });
    }
    return items.sort((a, b) => Number(b.pinned) - Number(a.pinned));
  } catch {
    return defaults;
  }
}

export function OverviewLayout({
  modules,
  summaryLabel = labels.summary,
}: {
  summaryLabel?: string;
  modules: Record<Id, ReactNode>;
}) {
  const [items, setItems] = useState(readLayout);
  const [message, setMessage] = useState("");
  function save(next: Item[], action: string) {
    setItems(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
      setMessage(action);
    } catch {
      setMessage(action + " Could not save this layout on this device.");
    }
  }
  return (
    <>
      <details className="overview-controls">
        <summary>Customize overview</summary>
        <p>
          Pinned modules appear first. Move visible modules within each group.
        </p>
        <ol>
          {items.map(({ id, visible, pinned }, i) => {
            const label = id === "summary" ? summaryLabel : labels[id];
            function move(step: number) {
              const next = items.slice();
              const [item] = next.splice(i, 1);
              next.splice(i + step, 0, item);
              save(next, label + " moved to position " + (i + step + 1) + ".");
            }
            return (
              <li key={id}>
                <label>
                  <input
                    type="checkbox"
                    aria-label={"Show " + label}
                    checked={visible}
                    onChange={() =>
                      save(
                        items.map((item) =>
                          item.id === id
                            ? { ...item, visible: !visible }
                            : item,
                        ),
                        label + (visible ? " hidden." : " shown."),
                      )
                    }
                  />
                  {label}
                </label>
                <div>
                  <button
                    type="button"
                    className="button secondary"
                    aria-pressed={pinned}
                    aria-label={(pinned ? "Pinned " : "Pin ") + label}
                    onClick={() =>
                      save(
                        items
                          .map((item) =>
                            item.id === id
                              ? { ...item, pinned: !pinned }
                              : item,
                          )
                          .sort((a, b) => Number(b.pinned) - Number(a.pinned)),
                        label + (pinned ? " unpinned." : " pinned."),
                      )
                    }
                  >
                    {pinned ? "Pinned" : "Pin"}
                  </button>
                  {([-1, 1] as const).map((step) => {
                    const direction = step < 0 ? "up" : "down";
                    let target = i + step;
                    while (
                      items[target]?.pinned === pinned &&
                      !items[target].visible
                    )
                      target += step;
                    const disabled =
                      !visible || items[target]?.pinned !== pinned;
                    return (
                      <button
                        key={step}
                        type="button"
                        className="button secondary"
                        aria-label={"Move " + label + " " + direction}
                        aria-disabled={disabled}
                        onClick={() => {
                          if (!disabled) move(target - i);
                        }}
                      >
                        {step < 0 ? "Up" : "Down"}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ol>
        <button
          type="button"
          className="button secondary"
          onClick={() => save(defaults, "Default overview restored.")}
        >
          Reset overview
        </button>
        <span role="status">{message}</span>
      </details>
      {!items.some((item) => item.visible) && (
        <p>
          All modules are hidden. Open Customize overview to show them again.
        </p>
      )}
      <div className="overview-modules">
        {items
          .filter((item) => item.visible)
          .map(({ id }) => (
            <div key={id} className={"overview-" + id}>
              {modules[id]}
            </div>
          ))}
      </div>
    </>
  );
}
