import {
  BarChart3,
  FileCheck2,
  Gauge,
  History,
  MessageCircle,
  Navigation,
  PanelTop,
  TriangleAlert,
  Truck,
  User,
  UsersRound,
} from "lucide-react";
import type { ScenarioViewModel } from "./scenario";
import { surfaces, type Surface } from "./navigation";
import { useChatUnreadCount } from "../features/chat/useChatContacts";

const icons: Readonly<Record<Surface, React.ReactNode>> = {
  dispatch: <PanelTop size={17} />,
  exceptions: <TriangleAlert size={17} />,
  marketplace: <UsersRound size={17} />,
  "shipment-details": <FileCheck2 size={17} />,
  fleet: <Truck size={17} />,
  "manage-fleet": <Truck size={17} />,
  driver: <Navigation size={17} />,
  activity: <History size={17} />,
  "fleet-planning": <Truck size={17} />,
  opportunities: <Gauge size={17} />,
  commercial: <FileCheck2 size={17} />,
  chat: <MessageCircle size={17} />,
  "load-plan": <Truck size={17} />,
  facilities: <PanelTop size={17} />,
  benchmark: <BarChart3 size={17} />,
  impact: <Gauge size={17} />,
  compliance: <FileCheck2 size={17} />,
  dashboard: <Gauge size={17} />,
  profile: <User size={17} />,
};

export function AppNavigation({
  scenario,
}: {
  readonly scenario: ScenarioViewModel;
}) {
  const unreadCount = useChatUnreadCount();
  const group = (label: string, ids: readonly Surface[]) => (
    <div className="nav-group" key={label}>
      <span className="side-label">{label}</span>
      {surfaces
        .filter((item) => ids.includes(item.id))
        .map(({ id, label: itemLabel }) => (
          <button
            key={id}
            className={`nav-item ${scenario.surface === id ? "active" : ""}`}
            onClick={() => scenario.setSurface(id)}
          >
            {icons[id]}
            <span>{itemLabel}</span>
            {id === "chat" && unreadCount > 0 && <span className="chat-unread-badge" aria-label={`${unreadCount} unread messages`}>{unreadCount > 99 ? "99+" : unreadCount}</span>}
            {id === "driver" && scenario.accepted && <i />}
          </button>
        ))}
    </div>
  );
  const allowed: Readonly<Record<typeof scenario.role, readonly Surface[]>> = {
    shipper: ["dashboard", "marketplace", "commercial", "chat", "facilities", "impact", "profile"],
    fleet: ["marketplace", "fleet", "manage-fleet", "fleet-planning", "opportunities", "exceptions", "commercial", "chat", "load-plan", "facilities", "profile"],
    driver: ["driver", "chat", "load-plan", "facilities", "profile"],
    operations: [
      "dispatch",
      "exceptions",
      "marketplace",
      "fleet",
      "manage-fleet",
      "driver",
      "activity",
      "fleet-planning",
      "opportunities",
      "benchmark",
      "impact",
      "compliance",
      "commercial",
      "chat",
      "load-plan",
      "facilities",
      "profile",
    ],
  };
  return (
    <aside className="sidebar">
      {group(
        "Operations",
        allowed[scenario.role].filter((id) =>
          [
            "dispatch",
            "dashboard",
            "exceptions",
            "marketplace",
            "fleet",
            "manage-fleet",
            "driver",
            "activity",
            "commercial",
            "chat",
            "facilities",
            "profile",
            ...(scenario.role === "shipper" ? ["impact"] : []),
          ].includes(id),
        ),
      )}
      {scenario.role === "operations" && (
        <>
          {group("Evaluation", [
            "opportunities",
            "fleet-planning",
            "benchmark",
            "impact",
          ])}
          {group("Compliance", ["compliance"])}
        </>
      )}
      {scenario.role === "fleet" &&
        group("Planning", ["opportunities", "fleet-planning", "load-plan"])}
    </aside>
  );
}
