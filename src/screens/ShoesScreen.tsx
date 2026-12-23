import { Footprints } from "lucide-react";
import { useState } from "react";
import { useAppData } from "../data/app-context";
import { formatDate, formatMiles, formatRecordedMiles } from "../utils/format";
import { projectShoeMileage } from "../domain/logical-activity-accounting";
import "./ShoesScreen.css";

export function ShoesScreen() {
  const { data, updateShoe } = useAppData();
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
      </header>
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
          <p>Shoes added to your running records will appear here.</p>
        </div>
      ) : (
        <div className="shoes-grid">
          <section aria-labelledby="shoe-list-title">
            <h2 id="shoe-list-title">Your shoes</h2>
            <div className="shoe-list">
              {shoes.map((shoe) => (
                <button
                  key={shoe.id}
                  className={
                    shoe.id === selected.id ? "shoe-item selected" : "shoe-item"
                  }
                  aria-pressed={shoe.id === selected.id}
                  onClick={() => setSelectedId(shoe.id)}
                >
                  <Footprints size={19} aria-hidden="true" />
                  <span>
                    <strong>{shoe.name}</strong>
                    <small>
                      {shoe.retired ? "Retired" : "Active"}
                      {shoe.isDefault && " · Default shoe"}
                    </small>
                  </span>
                  <strong>{formatMiles(shoe.mileageMiles)}</strong>
                </button>
              ))}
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
              type="button"
              onClick={() => {
                setSelectedId(selected.id);
                updateShoe(selected.id, { retired: !selected.retired });
              }}
            >
              {selected.retired ? "Reactivate shoe" : "Retire shoe"}
            </button>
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
