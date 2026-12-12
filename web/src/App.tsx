import { lazy, Suspense, useEffect, useLayoutEffect, useState } from "react";
import { useIsFetching } from "@tanstack/react-query";

import { ActivityOnly } from "./components/Availability";
import { FilterBar } from "./components/FilterBar";
import { FilterSlot } from "./components/FilterSheet";
import { HealthBadge } from "./components/HealthBadge";
import { Shell } from "./components/Shell";
import { Information, Navigation, ScreenBoundary } from "./components/Navigation";
import { useImportSession } from "./lib/import-session";
import { useAvailability, useFilterOptions, useJournalStatus } from "./lib/queries";
import { ROUTE_LABELS } from "./routes";
import { useHealth } from "./lib/useHealth";
import { useSmoothScroll } from "./lib/useSmoothScroll";
import { useUi, applyColorBlind } from "./state/ui";

const DashboardScreen = lazy(() => import("./screens/Dashboard"));
const AnalyticsScreen = lazy(() => import("./screens/Analytics"));
const BehaviorScreen = lazy(() => import("./screens/Behavior"));
const SimulatorScreen = lazy(() => import("./screens/Simulator"));
const SettingsScreen = lazy(() => import("./screens/Settings"));
const TradesScreen = lazy(() => import("./screens/Trades"));
const ImportScreen = lazy(() => import("./screens/Import"));

const ImportNotice = lazy(() => import("./screens/Import").then((module) => ({ default: module.ImportNotice })));
const CoachDrawer = lazy(() => import("./components/coach/CoachDrawer").then((module) => ({ default: module.CoachDrawer })));

const EMPTY_OPTIONS = { accounts: [], symbols: [], setups: [], sides: [] };

function ScreenFallback() {
  return (
    <div className="dashboard" role="status" aria-busy="true" aria-label="Loading screen">
      <div className="glass panel skeleton skeleton-tall" />
    </div>
  );
}

function JournalActivity() {
  const availability = useAvailability("");
  if (availability.isPending) return <ScreenFallback />;
  if (availability.isError) return (
    <section className="glass panel" role="alert">
      <p>Could not load order activity.</p>
      <button type="button" className="btn" onClick={() => void availability.refetch()}>Try again</button>
    </section>
  );
  return <>
    <h1 className="screen-title">Trades</h1>
    <ActivityOnly data={availability.data} heading="Order activity" />
  </>;
}

export function App() {
  useSmoothScroll();
  const hasImportNotice = useImportSession((state) => state.files.length > 0);
  const route = useUi((state) => state.route);
  const importScope = useUi((state) => state.selection?.source === "import");
  const journal = useJournalStatus();
  const hasTrades = (journal.data?.trades ?? 0) > 0;
  const hasJournal = hasTrades || (journal.data?.activity_events ?? 0) > 0;
  const needsJournal = route === "trades" || route === "analytics" || route === "behavior" || route === "simulator";
  const showFilters = hasTrades && needsJournal && (route !== "trades" || !importScope);
  const setRoute = useUi((state) => state.setRoute);
  const colorBlind = useUi((state) => state.colorBlind);
  const coachOpen = useUi((state) => state.coachOpen);
  const [coachVisited, setCoachVisited] = useState(false);
  const setCoachOpen = useUi((state) => state.setCoachOpen);
  const health = useHealth();
  const options = useFilterOptions(showFilters);
  const fetching = useIsFetching() > 0;
  useLayoutEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: "instant" });
  }, [route]);
  useEffect(() => {
    applyColorBlind(colorBlind);
  }, [colorBlind]);

  const screen =
    route === "missing" || route === "privacy" ? (
      <Information missing={route === "missing"} />
    ) : route === "dashboard" ? (
      <DashboardScreen hasJournal={hasJournal} />
    ) : needsJournal && journal.isPending ? (
      <ScreenFallback />
    ) : needsJournal && journal.isError && !journal.data ? (
      <section className="glass panel" role="alert">
        <h1 className="screen-title">{ROUTE_LABELS[route]}</h1>
        <p>Could not load your journal.</p>
        <button className="btn" type="button" onClick={() => void journal.refetch()}>Try again</button>
      </section>
    ) : needsJournal && !hasJournal ? (
      <section className="glass panel journal-welcome">
        <h1 className="screen-title">{ROUTE_LABELS[route]}</h1>
        <p>Import your trade history to use this section.</p>
        <button className="btn btn-primary" type="button" onClick={() => setRoute("import")}>Import trades</button>
      </section>
    ) : route === "analytics" ? (
      <AnalyticsScreen />
    ) : route === "behavior" ? (
      <BehaviorScreen />
    ) : route === "simulator" ? (
      <SimulatorScreen />
    ) : route === "settings" ? (
      <SettingsScreen />
    ) : route === "trades" ? (
      hasTrades ? <TradesScreen /> : <JournalActivity />
    ) : (
      <ImportScreen />
    );

  return (
    <>
      <Shell
        route={route}
        busy={fetching || health.state.status === "loading"}
        onNavigate={setRoute}
        coachOpen={hasTrades && coachOpen}
        showCoach={hasTrades}
        onToggleCoach={() => {
          setCoachVisited(true);
          setCoachOpen(!coachOpen);
        }}
        filters={showFilters && (
          <FilterSlot>
            <FilterBar options={options.data ?? EMPTY_OPTIONS} />
          </FilterSlot>
        )}
        status={<HealthBadge state={health.state} onRecheck={health.refresh} />}
      >
        {(route === "dashboard" || route === "trades" || route === "analytics") && hasImportNotice && (
          <Suspense fallback={null}><ImportNotice /></Suspense>
        )}
        <Navigation route={route} />
        <ScreenBoundary key={route}><Suspense fallback={<ScreenFallback />}>{screen}</Suspense></ScreenBoundary>
      </Shell>
      {hasTrades && (coachVisited || coachOpen) && <Suspense fallback={null}><CoachDrawer /></Suspense>}
    </>
  );
}
