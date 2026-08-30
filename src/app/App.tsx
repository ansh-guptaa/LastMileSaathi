import { useEffect, useRef, useState } from "react";
import {
  Check,
  Bell,
  ChevronDown,
  Download,
  LogOut,
  Monitor,
  Moon,
  Sun,
  Upload,
} from "lucide-react";
import { useAuth } from "../adapters/firebase/AuthProvider";
import { firebaseInitialization } from "../adapters/firebase/firebaseApp";
import { markNotificationRead, subscribeToNotifications } from "../adapters/firebase/notifications";
import type { AppNotification } from "../adapters/firebase/logisticsTypes";
import { roleLabel } from "../domain/identity";
import { demoRoles } from "./product";
import { AppNavigation } from "./AppNavigation";
import { ActiveScreen } from "./routes";
import { useScenario } from "./scenario";
import { type ThemeMode, useTheme } from "./useTheme";
import { workspaceIdentity } from "./headerIdentity";
import { AppLogo } from "../shared/components/AppLogo";
import { LanguageSelector } from "../shared/components/LanguageSelector";
import { localApiBaseUrl } from "../adapters/local/api";

const themeOptions: readonly {
  readonly mode: ThemeMode;
  readonly label: string;
  readonly Icon: typeof Sun;
}[] = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "system", label: "System", Icon: Monitor },
];

export function App({ authenticatedRole, demoRoleSwitching }: { readonly authenticatedRole: keyof typeof demoRoles; readonly demoRoleSwitching: boolean }) {
  const auth = useAuth();
  const scenario = useScenario({ authenticatedRole, demoRoleSwitching, firebaseUid: auth.user?.uid });
  const { mode, resolved, select } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [displayName, setDisplayName] = useState(auth.profile?.displayName ?? "");
  const [profileError, setProfileError] = useState<string>();
  const [notifications, setNotifications] = useState<readonly AppNotification[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [backendOnline, setBackendOnline] = useState<boolean>();
  const accountMenu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (!accountMenu.current?.contains(event.target as Node))
        setMenuOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  useEffect(() => {
    if (!auth.user?.uid) return;
    const initialization = firebaseInitialization();
    if (initialization.kind !== "ready") return;
    return subscribeToNotifications(initialization.services.db, auth.user.uid, setNotifications, () => setNotifications([]));
  }, [auth.user?.uid]);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const check = async () => {
      const controller = new AbortController();
      const timeout = window.setTimeout(() => controller.abort(), 3_000);
      try {
        const response = await fetch(`${localApiBaseUrl}/health`, { signal: controller.signal });
        if (active) setBackendOnline(response.ok);
      } catch {
        if (active) setBackendOnline(false);
      } finally {
        window.clearTimeout(timeout);
        if (active) timer = window.setTimeout(() => void check(), 15_000);
      }
    };
    void check();
    return () => { active = false; if (timer !== undefined) window.clearTimeout(timer); };
  }, []);
  const unreadNotifications = notifications.filter((item) => !item.read);
  const currentWorkspaceName = workspaceIdentity(scenario.role, scenario.profiles[scenario.role] ?? {}, auth.profile?.displayName);
  const openNotifications = () => {
    setNotificationsOpen((open) => !open);
    setMenuOpen(false);
    const initialization = firebaseInitialization();
    if (initialization.kind === "ready") {
      unreadNotifications.forEach((item) => void markNotificationRead(initialization.services.db, item.id).catch(() => undefined));
    }
  };
  if (scenario.surface === "shipment-details") {
    return <ActiveScreen scenario={scenario} />;
  }
  return (
    <main className="app-shell">
      <header className="topbar">
        <div className="brand">
          <AppLogo subtitle="Logistics operating system" />
        </div>
        <div className="topbar-context">
          <span className="workspace-kicker">{demoRoles[scenario.role].label} workspace</span>
          <b>{currentWorkspaceName}</b>
        </div>
        <div className="topbar-actions">
          <LanguageSelector compact />
          <span className={`network-status ${backendOnline === false ? "offline" : backendOnline ? "online" : "checking"}`}><i />{backendOnline === false ? "Backend offline" : backendOnline ? "Operations live" : "Checking backend"}</span>
          <div className="notification-menu">
            <button className="notification-trigger" aria-label={`Open notifications${unreadNotifications.length ? ` (${unreadNotifications.length} unread)` : ""}`} aria-expanded={notificationsOpen} onClick={openNotifications}>
              <Bell size={17} />
              {unreadNotifications.length > 0 && <i>{unreadNotifications.length > 9 ? "9+" : unreadNotifications.length}</i>}
            </button>
            {notificationsOpen && <div className="notification-popover" role="status" aria-label="Shipment notifications">
              <div><b>Notifications</b><span>{notifications.length ? `${notifications.length} recent` : "All caught up"}</span></div>
              {notifications.length ? notifications.slice(0, 6).map((item) => <article key={item.id}><b>{item.title}</b><span>{item.body}</span><small>{item.createdAt?.toDate?.().toLocaleString("en-IN") ?? "Just now"}</small></article>) : <p>Shipment and quote updates will appear here.</p>}
            </div>}
          </div>
          <div className="account-menu" ref={accountMenu}>
            <button
              className="account-trigger"
              aria-label="Open account menu"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <span className="avatar">{(auth.profile?.displayName ?? "User").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span>
              <span className="account-name">
                {auth.profile?.displayName}
              </span>
              <ChevronDown size={14} />
            </button>
            {menuOpen && (
              <div
                className="account-popover"
                role="menu"
                aria-label="Account and appearance"
              >
                <div className="account-summary">
                  <span className="avatar">{(auth.profile?.displayName ?? "User").split(/\s+/).map((part) => part[0]).join("").slice(0, 2).toUpperCase()}</span>
                  <div>
                    <b>{auth.profile?.displayName}</b>
                    <span>{auth.profile?.email} · {auth.profile ? roleLabel(auth.profile.role) : "Account"}</span>
                  </div>
                </div>
                <div className="menu-divider" />
                {editingName ? <div className="profile-name-editor"><label>Display name<input value={displayName} onChange={(event) => setDisplayName(event.target.value)} /></label><button className="menu-action" onClick={() => void auth.updateDisplayName(displayName).then(() => { setEditingName(false); setProfileError(undefined); }).catch((error) => setProfileError(error instanceof Error ? error.message : "Unable to update name."))}>Save name</button></div> : <button className="menu-action" role="menuitem" onClick={() => setEditingName(true)}>Edit display name</button>}
                {profileError && <p className="form-error">{profileError}</p>}
                {demoRoleSwitching && <><div className="menu-divider" /><span className="menu-label">DEMO ROLE OVERRIDE</span><p className="menu-note">Presentation-only. Your Firebase profile role is unchanged.</p>{Object.entries(demoRoles).map(([key, item]) => (
                  <button
                    key={key}
                    role="menuitemradio"
                    aria-checked={scenario.role === key}
                    className="theme-option"
                    onClick={() =>
                      scenario.setRole(key as keyof typeof demoRoles)
                    }
                  >
                    <span>{item.label}</span>
                    {scenario.role === key && <Check size={15} />}
                  </button>
                ))}</>}
                <div className="menu-divider" />
                <span className="menu-label">Scenario</span>
                <button
                  className="menu-action"
                  role="menuitem"
                  onClick={scenario.exportScenario}
                >
                  <Download size={15} /> Export scenario
                </button>
                <label className="menu-action import-action">
                  <Upload size={15} /> Import scenario
                  <input
                    aria-label="Import scenario JSON"
                    type="file"
                    accept="application/json"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (!file) return;
                      void file.text().then((raw) => {
                        scenario.importScenario(raw);
                      });
                    }}
                  />
                </label>
                <div className="menu-divider" />
                <span className="menu-label">Appearance</span>
                {themeOptions.map(({ mode: option, label, Icon }) => (
                  <button
                    key={option}
                    role="menuitemradio"
                    aria-checked={mode === option}
                    className="theme-option"
                    onClick={() => select(option)}
                  >
                    <Icon size={15} />
                    <span>{label}</span>
                    {mode === option && <Check size={15} />}
                  </button>
                ))}
                <p className="menu-note">Using {resolved} appearance</p>
                <div className="menu-divider" />
                <button className="menu-action" role="menuitem" onClick={() => void auth.signOut()}><LogOut size={15} /> Log out</button>
              </div>
            )}
          </div>
        </div>
      </header>
      <div className="workspace">
        <AppNavigation scenario={scenario} />
        <section className={`content ${scenario.surface === "chat" ? "content--chat" : ""}`}>
          <div className="notice" role="status">
            <span>{scenario.notice}</span>
            <span className="notice-status">
              {scenario.accepted ? "Trip accepted" : "Planning"}
            </span>
          </div>
          <ActiveScreen scenario={scenario} />
        </section>
      </div>
    </main>
  );
}
