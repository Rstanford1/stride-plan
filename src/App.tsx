import {
  Activity,
  CalendarRange,
  ChartNoAxesCombined,
  Footprints,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sun,
} from "lucide-react";
import { useEffect, useState } from "react";
import { TodayDashboard } from "./screens/TodayDashboard";
import { TrainingScreen, type TrainingView } from "./screens/TrainingScreen";
import {
  ActivitiesScreen,
  type ActivitiesView,
} from "./screens/ActivitiesScreen";
import { TrendsScreen } from "./screens/TrendsScreen";
import { DataScreen } from "./screens/DataScreen";
import { ShoesScreen } from "./screens/ShoesScreen";
import { useAppData } from "./data/app-context";

type Screen =
  "today" | "training" | "activities" | "analytics" | "shoes" | "settings";

const nav = [
  { id: "today", label: "Today", icon: Sun },
  { id: "training", label: "Training", icon: CalendarRange },
  { id: "activities", label: "Activities", icon: Activity },
  { id: "analytics", label: "Analytics", icon: ChartNoAxesCombined },
  { id: "shoes", label: "Shoes", icon: Footprints },
  { id: "settings", label: "Settings", icon: Settings },
] as const;

export default function App() {
  const { ready, recoveryError, retryLoading } = useAppData();
  const [screen, setScreen] = useState<Screen>("today");
  const [trainingView, setTrainingView] = useState<TrainingView>("plan");
  const [activitiesView, setActivitiesView] =
    useState<ActivitiesView>("history");
  const [reviewActivityId, setReviewActivityId] = useState<string>();
  const [requestedActivity, setRequestedActivity] = useState<{
    id: string;
    openAnalysis: boolean;
  }>();
  const [collapsed, setCollapsed] = useState(false);
  useEffect(() => {
    const listener = (event: KeyboardEvent) => {
      if (event.altKey && /^[1-6]$/.test(event.key)) {
        setRequestedActivity(undefined);
        setReviewActivityId(undefined);
        setScreen(nav[Number(event.key) - 1].id);
        document.getElementById("main-content")?.focus();
      }
    };
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);
  if (recoveryError)
    return (
      <main className="screen" id="main-content">
        <section
          className="panel"
          role="alert"
          aria-labelledby="recovery-title"
        >
          <h1 id="recovery-title">Your saved data needs attention</h1>
          <p>
            <strong>
              {recoveryError.kind === "unsupported"
                ? "Unsupported data version"
                : recoveryError.kind === "corrupted"
                  ? "Invalid saved data"
                  : "Storage unavailable"}
            </strong>
          </p>
          <p>{recoveryError.message}</p>
          <p>
            Application writes are disabled. Your stored data and any safety
            copies are retained. Do not reset or delete your profile. Use the
            application version that created it, or correct the storage problem
            before retrying.
          </p>
          <button className="button primary" onClick={retryLoading}>
            Retry loading
          </button>
        </section>
      </main>
    );
  if (!ready)
    return (
      <div className="loading">
        <Footprints size={28} />
        <span>Opening your plan…</span>
      </div>
    );
  function openConfirmedActivity(activityId: string, openAnalysis = false) {
    setReviewActivityId(undefined);
    setRequestedActivity({ id: activityId, openAnalysis });
    setActivitiesView("history");
    setScreen("activities");
    document.getElementById("main-content")?.focus();
  }
  function openActivityReview(activityId?: string) {
    setRequestedActivity(undefined);
    setReviewActivityId(activityId);
    setActivitiesView("review");
    setScreen("activities");
    requestAnimationFrame(() =>
      document.getElementById("main-content")?.focus(),
    );
  }

  return (
    <div className={collapsed ? "app-shell sidebar-collapsed" : "app-shell"}>
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            <Footprints size={21} />
          </span>
          <div>
            <strong>Stride Plan</strong>
            <small>Personal running journal</small>
          </div>
        </div>
        <nav aria-label="Main navigation">
          {nav.map((item, index) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                className={screen === item.id ? "nav-item active" : "nav-item"}
                onClick={() => {
                  setRequestedActivity(undefined);
                  setReviewActivityId(undefined);
                  setScreen(item.id);
                }}
                aria-current={screen === item.id ? "page" : undefined}
                title={`${item.label} (Alt+${index + 1})`}
                aria-label={`${item.label}, Alt+${index + 1}`}
              >
                <Icon size={19} aria-hidden="true" />
                <span>{item.label}</span>
                <kbd aria-hidden="true">Alt {index + 1}</kbd>
              </button>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <p>
            <strong>Local only</strong>
            <span>Data stays on this device.</span>
          </p>
          <button
            className="collapse-button"
            onClick={() => setCollapsed((value) => !value)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
          >
            {collapsed ? (
              <PanelLeftOpen size={18} />
            ) : (
              <PanelLeftClose size={18} />
            )}
            <span>Collapse</span>
          </button>
        </div>
      </aside>
      <main id="main-content" tabIndex={-1}>
        {screen === "today" && (
          <TodayDashboard
            openActivityReview={openActivityReview}
            openConfirmedActivity={openConfirmedActivity}
            openPlan={() => {
              setTrainingView("plan");
              setScreen("training");
            }}
          />
        )}
        {screen === "training" && (
          <TrainingScreen
            view={trainingView}
            onViewChange={setTrainingView}
            onReviewImported={openActivityReview}
          />
        )}
        {screen === "activities" && (
          <ActivitiesScreen
            view={activitiesView}
            onViewChange={setActivitiesView}
            initialReviewId={reviewActivityId}
            initialActivityId={requestedActivity?.id}
            initialAnalysisOpen={requestedActivity?.openAnalysis}
          />
        )}
        {screen === "analytics" && (
          <TrendsScreen openConfirmedActivity={openConfirmedActivity} />
        )}
        {screen === "shoes" && (
          <ShoesScreen openConfirmedActivity={openConfirmedActivity} />
        )}
        {screen === "settings" && <DataScreen />}
      </main>
    </div>
  );
}
