import { useContext } from "react";
import { JournalMode } from "../lib/journalMode";
import { IMPORT_TEMPLATE } from "../lib/import-format";
import { IconAnalytics, IconBehavior, IconSimulator, IconTrades } from "../components/icons";
import { useUi } from "../state/ui";

const sections = [
  { title: "Trades", icon: IconTrades, description: "Inspect individual entries, exits, and journal notes." },
  { title: "Analytics", icon: IconAnalytics, description: "Review P&L, win rate, drawdown, and performance by market or setup." },
  { title: "Behavior", icon: IconBehavior, description: "See how timing, trade size, and losing streaks relate to your decisions." },
  { title: "Simulator", icon: IconSimulator, description: "Compare what-if rules against your trading history." },
];

export default function Dashboard({ hasJournal }: { hasJournal: boolean }) {
  const setRoute = useUi((state) => state.setRoute);
  const mode = useContext(JournalMode);
  return (
    <div className="journal-home">
      <header className="glass panel journal-welcome">
        <p className="eyebrow">{mode.public ? "Private trading journal" : "Local trading journal"}</p>
        <h1 className="screen-title">Trade Ledger</h1>
        <p className="lede">Understand your trading from your own records. Import a trade history, review the results, and see which habits shape your performance.</p>
        <div className="row-actions">
          <button type="button" className="btn btn-primary" onClick={() => setRoute("import")}>Import trades</button>
          {!hasJournal && <a className="btn" href={IMPORT_TEMPLATE} download>Download template</a>}
          {hasJournal && <>
            <button type="button" className="btn" onClick={() => setRoute("trades")}>View trades</button>
            <button type="button" className="btn" onClick={() => setRoute("analytics")}>Open Analytics</button>
          </>}
        </div>
        <p className="muted">{mode.persistent ? "Your journal is saved in the API data folder. Export a backup in Settings." : "This journal starts fresh on reload. Export your journal in Settings to keep a copy."}</p>
      </header>
      <section aria-labelledby="journal-steps" className="glass panel journal-start">
        <h2 id="journal-steps" className="panel-title">Get started</h2>
        <ol>
          <li>Download a Trade History CSV from your exchange or broker.</li>
          <li>Upload the file and review the detected columns and record counts.</li>
          <li>Confirm the import to open Analytics and review your results.</li>
        </ol>
      </section>
      <section aria-labelledby="journal-sections">
        <h2 id="journal-sections" className="panel-title">Explore your journal</h2>
        <div className="journal-sections">
          {sections.map(({ title, icon: Icon, description }) => (
            <article className="glass panel" key={title}>
              <Icon />
              <h3>{title}</h3>
              <p className="muted">{description}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
