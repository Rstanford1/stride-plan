import { Modal } from "../components/Modal";
import { shoeCategories, type Shoe } from "../domain/types";
import { Footprints } from "lucide-react";
import { useRef, useState } from "react";
import { useAppData } from "../data/app-context";
import { formatDate, formatMiles, formatRecordedMiles } from "../utils/format";
import { projectShoeMileage } from "../domain/logical-activity-accounting";
import "./ShoesScreen.css";

export function ShoesScreen({
  openConfirmedActivity,
}: {
  openConfirmedActivity: (id: string) => void;
}) {
  const { data, updateShoe, addShoe } = useAppData();
  const [adding, setAdding] = useState(false);
  const addButton = useRef<HTMLButtonElement>(null);
  function closeAdd() {
    setAdding(false);
    requestAnimationFrame(() => addButton.current?.focus());
  }
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const projected = projectShoeMileage(data);
  const shoes = data.shoes
    .map((shoe) => ({
      ...shoe,
      mileageMiles: projected.totals.get(shoe.id) ?? shoe.mileageMiles,
    }))
    .sort((a, b) => Number(!!a.retired) - Number(!!b.retired));
  const selected = shoes.find((shoe) => shoe.id === selectedId) ?? shoes[0];
  const activeCount = shoes.filter((shoe) => !shoe.retired).length;

  function shoeButton(shoe: Shoe) {
    return (
      <button
        key={shoe.id}
        className={shoe.id === selected.id ? "shoe-item selected" : "shoe-item"}
        aria-pressed={shoe.id === selected.id}
        onClick={() => setSelectedId(shoe.id)}
      >
        <Footprints size={19} aria-hidden="true" />
        <span>
          <strong>{shoe.name}</strong>
          {shoe.model && shoe.model !== shoe.name && (
            <small>{shoe.model}</small>
          )}
          <small>
            {shoe.retired ? "Retired" : "Active"}
            {shoe.isDefault && " · Default shoe"}
          </small>
        </span>
        <strong>{formatMiles(shoe.mileageMiles)}</strong>
      </button>
    );
  }

  const titles = new Map(data.sessions.map(({ id, title }) => [id, title]));
  const contributions = projected.contributions
    .filter(({ shoeId }) => shoeId === selected?.id)
    .sort((left, right) => right.assignedDate.localeCompare(left.assignedDate));

  return (
    <div className="screen shoes-screen">
      <header className="page-header">
        <div>
          <p className="eyebrow">Running gear</p>
          <h1>Shoes</h1>
          <p>Recorded mileage for your shoes.</p>
        </div>
        {shoes.length > 0 && (
          <span className="local-note">
            {activeCount} active {activeCount === 1 ? "pair" : "pairs"}
          </span>
        )}
        <button
          ref={addButton}
          type="button"
          className="button primary"
          onClick={() => setAdding(true)}
        >
          Add shoe
        </button>
      </header>
      {adding && (
        <Modal title="Add shoe" onClose={closeAdd}>
          <ShoeEditor
            onCancel={closeAdd}
            onSave={(fields) => {
              const id = crypto.randomUUID();
              addShoe({ ...fields, id, mileageMiles: 0, isDefault: false });
              setSelectedId(id);
              closeAdd();
            }}
          />
        </Modal>
      )}
      {projected.unresolved.length > 0 && (
        <p role="status">
          Some historical shoe allocations need review before their totals can
          be adjusted.
        </p>
      )}
      {shoes.length === 0 ? (
        <div className="panel shoes-empty">
          <Footprints size={26} aria-hidden="true" />
          <h2>No shoes recorded</h2>
          <p>Add a pair to track mileage from confirmed runs.</p>
        </div>
      ) : (
        <div className="shoes-grid">
          <section aria-labelledby="shoe-list-title">
            <h2 id="shoe-list-title">Your shoes</h2>
            <div className="shoe-list">
              {shoes.slice(0, activeCount).map(shoeButton)}
              {shoes.length > activeCount && (
                <details className="retired-shoes" open={!!selected.retired}>
                  <summary>
                    Retired shoes ({shoes.length - activeCount})
                  </summary>
                  <div className="shoe-list">
                    {shoes.slice(activeCount).map(shoeButton)}
                  </div>
                </details>
              )}
            </div>
          </section>
          <section
            className="panel shoe-detail"
            aria-labelledby="selected-shoe-title"
          >
            <p className="eyebrow">Selected shoe</p>
            <h2 id="selected-shoe-title">{selected.name}</h2>
            <p>
              {selected.retired ? "Retired" : "Active"}
              {selected.isDefault && " · Default shoe"}
            </p>
            <button
              className="button secondary"
              type="button"
              onClick={() => {
                setSelectedId(selected.id);
                updateShoe(selected.id, { retired: !selected.retired });
              }}
            >
              {selected.retired ? "Reactivate shoe" : "Retire shoe"}
            </button>
            <ShoeDetails key={selected.id} shoe={selected} />
            <div className="shoe-mileage">
              <span>Total recorded mileage</span>
              <strong>{formatMiles(selected.mileageMiles)}</strong>
            </div>
            <h3>Mileage ledger</h3>
            <p>
              Historical balance ·{" "}
              {formatRecordedMiles(
                projected.remainingBaseline.get(selected.id),
              )}
            </p>
            {contributions.length === 0 ? (
              <p>No confirmed activity allocations for this shoe.</p>
            ) : (
              <div
                className="shoe-ledger-table"
                role="region"
                aria-label="Confirmed mileage allocations"
                tabIndex={0}
              >
                <table className="data-table">
                  <thead>
                    <tr>
                      <th scope="col">Training date</th>
                      <th scope="col">Activity</th>
                      <th scope="col">Credited distance</th>
                      <th scope="col">Source</th>
                    </tr>
                  </thead>
                  <tbody>
                    {contributions.map(
                      ({
                        activityId,
                        assignedDate,
                        plannedSessionId,
                        distanceMiles,
                      }) => (
                        <tr key={activityId}>
                          <td>
                            <time dateTime={assignedDate}>
                              {formatDate(assignedDate, { year: "numeric" })}
                            </time>
                          </td>
                          <th scope="row">
                            {titles.get(plannedSessionId ?? "") ??
                              "Recorded run"}
                          </th>
                          <td>{formatRecordedMiles(distanceMiles)}</td>
                          <td>
                            <button
                              className="text-button"
                              type="button"
                              onClick={() => openConfirmedActivity(activityId)}
                            >
                              View in History
                            </button>
                          </td>
                        </tr>
                      ),
                    )}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}

function goalProgress(goal: number, recorded: number) {
  const difference = Number(goal.toFixed(2)) - Number(recorded.toFixed(2));
  if (difference === 0) return "Goal reached";
  const distance = formatRecordedMiles(Math.abs(difference));
  return distance + (difference > 0 ? " remaining" : " over goal");
}

function ShoeDetails({ shoe }: { shoe: Shoe }) {
  const { updateShoe } = useAppData();
  const [editing, setEditing] = useState(false);
  if (!editing)
    return (
      <>
        {(shoe.brand || shoe.model) && (
          <p>{[shoe.brand, shoe.model].filter(Boolean).join(" ")}</p>
        )}
        {shoe.category && <p>{shoe.category}</p>}
        {shoe.goalMiles !== undefined && (
          <p>
            Mileage goal · {formatRecordedMiles(shoe.goalMiles)} ·{" "}
            {goalProgress(shoe.goalMiles, shoe.mileageMiles)}
          </p>
        )}
        <button
          className="button secondary"
          type="button"
          onClick={() => setEditing(true)}
        >
          Edit shoe
        </button>
      </>
    );
  return (
    <ShoeEditor
      shoe={shoe}
      onCancel={() => setEditing(false)}
      onSave={(fields) => {
        updateShoe(shoe.id, fields);
        setEditing(false);
      }}
    />
  );
}

function ShoeEditor({
  shoe,
  onCancel,
  onSave,
}: {
  shoe?: Shoe;
  onCancel: () => void;
  onSave: (
    fields: Pick<Shoe, "name" | "model" | "brand" | "category" | "goalMiles">,
  ) => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      className="shoe-editor"
      onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        const read = (key: string) => String(fields.get(key) ?? "").trim();
        const name = read("name") || read("model");
        if (!name) {
          setError("Enter a model or nickname.");
          return;
        }
        onSave({
          name,
          brand: read("brand") || undefined,
          model: read("model") || undefined,
          category: shoeCategories.find((c) => c === read("category")),
          goalMiles: read("goal") ? Number(read("goal")) : undefined,
        });
      }}
    >
      <label>
        Nickname
        <input
          name="name"
          defaultValue={shoe?.name === shoe?.model ? "" : shoe?.name}
        />
      </label>
      <label>
        Brand
        <input name="brand" defaultValue={shoe?.brand} />
      </label>
      <label>
        Model
        <input name="model" defaultValue={shoe?.model} />
      </label>
      <label>
        Category
        <select name="category" defaultValue={shoe?.category ?? ""}>
          <option value="">Unspecified</option>
          {shoeCategories.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </label>
      <label>
        Mileage goal (mi)
        <input
          type="number"
          name="goal"
          min="0.01"
          step="any"
          defaultValue={shoe?.goalMiles}
        />
      </label>
      {error && <p role="alert">{error}</p>}
      <button className="button primary" type="submit">
        {shoe ? "Save changes" : "Save shoe"}
      </button>
      <button className="button secondary" type="button" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
