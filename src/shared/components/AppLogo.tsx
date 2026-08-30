import logoMark from "../../assets/last-mile-saathi-mark.svg";

export function AppLogo({ subtitle, className = "" }: { readonly subtitle?: string; readonly className?: string }) {
  return (
    <span className={`app-logo-lockup ${className}`.trim()} aria-label="LastMileSaathi">
      <img className="app-logo-mark" src={logoMark} alt="" aria-hidden="true" />
      <span className="app-logo-copy">
        <strong className="app-logo-wordmark">LastMileSaathi</strong>
        {subtitle && <small className="app-logo-subtitle">{subtitle}</small>}
      </span>
    </span>
  );
}
