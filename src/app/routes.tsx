import type { ScenarioViewModel } from "./scenario";
import { ComplianceScreen } from "../features/compliance/ComplianceScreen";
import { DriverScreen } from "../features/driver/DriverScreen";
import { ImpactScreen } from "../features/impact/ImpactScreen";
import { MarketplaceScreen } from "../features/marketplace/MarketplaceScreen";
import { DispatchScreen } from "../features/operations/DispatchScreen";
import { ActivityScreen } from "../features/operations/ActivityScreen";
import { FleetScreen } from "../features/fleet/FleetScreen";
import { ManageFleetScreen } from "../features/fleet/ManageFleetScreen";
import { ExceptionsScreen } from "../features/operations/ExceptionsScreen";
import { FleetPlanningScreen } from "../features/operations/FleetPlanningScreen";
import { BenchmarkLabScreen } from "../features/operations/BenchmarkLabScreen";
import { OpportunityScreen } from "../features/operations/OpportunityScreen";
import { CommercialScreen } from "../features/commercial/CommercialScreen";
import { LoadPlanScreen } from "../features/fleet/LoadPlanScreen";
import { FacilitiesScreen } from "../features/operations/FacilitiesScreen";
import { ShipperDashboardScreen } from "../features/marketplace/ShipperDashboardScreen";
import { ShipmentDetailsScreen } from "../features/marketplace/ShipmentDetailsScreen";
import { ProfileScreen } from "../features/profile/ProfileScreen";
import { ChatScreen } from "../features/chat/ChatScreen";

export function ActiveScreen({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  switch (scenario.surface) {
    case "dashboard":
      return <ShipperDashboardScreen scenario={scenario} />;
    case "dispatch":
      return <DispatchScreen scenario={scenario} />;
    case "exceptions":
      return <ExceptionsScreen scenario={scenario} />;
    case "marketplace":
      return <MarketplaceScreen scenario={scenario} />;
    case "shipment-details":
      return <ShipmentDetailsScreen scenario={scenario} />;
    case "manage-fleet":
      return <ManageFleetScreen scenario={scenario} />;
    case "fleet":
      return <FleetScreen scenario={scenario} />;
    case "driver":
      return <DriverScreen scenario={scenario} />;
    case "activity":
      return <ActivityScreen scenario={scenario} />;
    case "fleet-planning":
      return <FleetPlanningScreen scenario={scenario} />;
    case "opportunities":
      return <OpportunityScreen scenario={scenario} />;
    case "commercial":
      return <CommercialScreen scenario={scenario} />;
    case "chat":
      return <ChatScreen scenario={scenario} />;
    case "load-plan":
      return <LoadPlanScreen scenario={scenario} />;
    case "facilities":
      return <FacilitiesScreen scenario={scenario} />;
    case "benchmark":
      return <BenchmarkLabScreen scenario={scenario} />;
    case "impact":
      return <ImpactScreen scenario={scenario} />;
    case "compliance":
      return <ComplianceScreen scenario={scenario} />;
    case "profile":
      return <ProfileScreen key={scenario.role} scenario={scenario} />;
  }
}
