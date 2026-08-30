import { ActionButton } from "@hackathon-os/product-ui";
import { Filter, Plus, Search } from "lucide-react";
import { useMemo, useState } from "react";
import type { ScenarioViewModel } from "../../app/scenario";
import { corridor } from "../../domain/fixtures";
import { Economics } from "../impact/components/Economics";
import { LoadRow } from "./components/LoadRow";
import {
  lifecycleFilters,
  matchesMarketplaceFilters,
  type LifecycleFilter,
  type OutcomeFilter,
} from "./marketplaceFilters";
import { ShipmentDrawer } from "./ShipmentDrawer";
import { FleetQuoteDrawer } from "./FleetQuoteDrawer";

export function MarketplaceScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const selected = scenario.result?.selected;
  const [query, setQuery] = useState("");
  const [lifecycle, setLifecycle] = useState<LifecycleFilter>("all");
  const [outcome, setOutcome] = useState<OutcomeFilter>("any");
  const [cargo, setCargo] = useState<"all" | "general" | "food" | "fragile" | "hazmat">("all");
  const [openLoadId, setOpenLoadId] = useState<string | "new">();
  const [quoteLoadId, setQuoteLoadId] = useState<string>();
  const activeOpenLoadId = openLoadId;
  const packageDetailLoads = useMemo(() => {
    const plannedIds = new Set(selected?.loadIds ?? []);
    return scenario.loads.filter(
      (load) =>
        plannedIds.has(load.id) &&
        load.status !== "cancelled" &&
        !(load.cargoUnits?.length),
    );
  }, [scenario.loads, selected?.loadIds]);
  const visibleLoads = useMemo(
    () =>
      scenario.loads.filter((load) => {
        if (scenario.role === "fleet" && !["open", "quoted", "released"].includes(load.status)) return false;
        const decision = scenario.decisions.get(load.id);
        return matchesMarketplaceFilters(load, decision, {
          query,
          lifecycle: scenario.role === "fleet" ? "all" : lifecycle,
          outcome: scenario.role === "fleet" ? "any" : outcome,
          cargo,
        });
      }),
    [cargo, lifecycle, outcome, query, scenario.decisions, scenario.loads, scenario.role],
  );
  const openLoad =
    activeOpenLoadId === "new"
      ? undefined
      : scenario.loads.find((load) => load.id === activeOpenLoadId);
  const quoteLoad = scenario.loads.find((load) => load.id === quoteLoadId);
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">Marketplace</span>
          <h1>{scenario.role === "fleet" ? "Available shipments" : "Shipment requests"}</h1>
          <p>
            {scenario.role === "fleet"
              ? "Review open consignments, choose your truck, and send your own price quote."
              : "Create, review and update requests on the Raipur–Nagpur return corridor."}
          </p>
        </div>
        {scenario.role === "shipper" && (
          <ActionButton onPress={() => { scenario.clearMarketplaceFocus(); setOpenLoadId("new"); }}>
            <Plus size={16} /> Create shipment
          </ActionButton>
        )}
      </div>
      {scenario.role === "fleet" && scenario.loadPlan.status === "PARTIAL_INFORMATION" && packageDetailLoads.length > 0 && (
        <section className="panel">
          <div className="section-heading">
            <div>
              <span className="eyebrow">Load-plan requirement</span>
              <h2>Add physical package details</h2>
            </div>
          </div>
          <p className="inline-note">Choose a shipment below to add its package type, dimensions, weight, and stacking rules. Only these physical fields can be changed in Fleet package-detail mode.</p>
          <div className="heading-actions">
            {packageDetailLoads.map((load) => (
                <button key={load.id} className="action-button action-button--primary" onClick={() => { scenario.clearMarketplaceFocus(); setOpenLoadId(load.id); }}>
                Add details · {load.shipper}
              </button>
            ))}
          </div>
        </section>
      )}
      <div className={`marketplace-layout ${selected ? "" : "marketplace-layout--full"}`}>
        <section className="market-board">
          <div className="market-toolbar">
            <label className="search-field">
              <Search size={16} />
              <span className="sr-only">Search shipments</span>
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search shipper, commodity or location"
              />
            </label>
            {scenario.role !== "fleet" && <label className="select-field">
              <Filter size={15} />
              <span className="sr-only">Filter by lifecycle</span>
              <select
                aria-label="Filter by lifecycle"
                value={lifecycle}
                onChange={(event) => setLifecycle(event.target.value as LifecycleFilter)}
              >
                {lifecycleFilters.map((filter) => (
                  <option key={filter.value} value={filter.value}>
                    {filter.label}
                  </option>
                ))}
              </select>
            </label>}
            {scenario.role !== "fleet" && <label className="select-field">
              <span className="sr-only">Filter by latest optimizer outcome</span>
              <select
                aria-label="Filter by latest optimizer outcome"
                value={outcome}
                onChange={(event) => setOutcome(event.target.value as OutcomeFilter)}
              >
                <option value="any">Any optimizer outcome</option>
                <option value="included">Included in latest run</option>
                <option value="rejected">Rejected in latest run</option>
              </select>
            </label>}
            <label className="select-field">
              <span className="sr-only">Filter by cargo</span>
              <select
                value={cargo}
                onChange={(event) =>
                  setCargo(
                    event.target.value as
                      | "all"
                      | "general"
                      | "food"
                      | "fragile"
                      | "hazmat",
                  )
                }
              >
                <option value="all">All cargo</option>
                <option value="general">General</option>
                <option value="food">Food</option>
                <option value="fragile">Fragile</option>
                <option value="hazmat">Hazmat</option>
              </select>
            </label>
          </div>
          <div className="market-meta">
            <span>{corridor.name}</span>
            <span>{visibleLoads.length} {scenario.role === "fleet" ? "available for quote" : "shipments"}</span>
          </div>
          <div className="market-column-head" aria-hidden="true">
            <span>Shipment</span>
            <span>Route &amp; capacity</span>
            <span>Reference rate</span>
            <span>Status &amp; action</span>
          </div>
          <div className="load-list">
            {visibleLoads.length ? (
              visibleLoads.map((load) => (
                <LoadRow
                  key={load.id}
                  load={load}
                  decision={scenario.decisions.get(load.id)}
                  onOpen={() => scenario.openMarketplaceShipment(load.id)}
                  onQuote={scenario.role === "fleet" ? () => setQuoteLoadId(load.id) : undefined}
                  fleetQuote={scenario.role === "fleet" ? scenario.fleetQuotes.find((quote) => quote.shipmentId === load.id && (quote.status === "PENDING" || quote.status === "ACCEPTED")) : undefined}
                />
              ))
            ) : (
              <div className="empty-state">
                <b>{outcome !== "any" && !scenario.result ? "No optimizer outcome is available yet" : query || lifecycle !== "all" || cargo !== "all" ? "No shipments match the current filters" : "No shipments match these filters"}</b>
                <span>{outcome !== "any" && !scenario.result ? "Run optimization to review included or rejected shipments from the latest run." : query || lifecycle !== "all" || cargo !== "all" ? "Try clearing a filter or adjusting your search. Your shipments are preserved and will reappear." : "Create a new shipment or clear your filters to see existing requests."}</span>
                {(query || lifecycle !== "all" || cargo !== "all" || outcome !== "any") && <button onClick={() => { setQuery(""); setLifecycle("all"); setOutcome("any"); setCargo("all"); }}>Clear all filters</button>}
              </div>
            )}
          </div>
        </section>
        {selected && <Economics bundle={selected} loads={scenario.loads} />}
      </div>
      {activeOpenLoadId && (
        <ShipmentDrawer
          scenario={scenario}
          load={openLoad}
          onClose={() => { scenario.clearMarketplaceFocus(); setOpenLoadId(undefined); }}
        />
      )}
      {quoteLoad && (
        <FleetQuoteDrawer
          scenario={scenario}
          load={quoteLoad}
          onClose={() => setQuoteLoadId(undefined)}
        />
      )}
    </>
  );
}
