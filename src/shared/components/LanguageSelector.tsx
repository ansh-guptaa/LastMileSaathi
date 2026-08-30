import { Languages } from "lucide-react";
import { useEffect, useId, useState } from "react";

declare global {
  interface Window {
    googleTranslateElementInit?: () => void;
    google?: { translate?: { TranslateElement?: new (options: Record<string, unknown>, elementId: string) => unknown } };
  }
}

let translationScriptPromise: Promise<void> | undefined;
function loadTranslationScript() {
  translationScriptPromise ??= new Promise<void>((resolve, reject) => {
    if (window.google?.translate?.TranslateElement) { resolve(); return; }
    const existing = document.getElementById("google-translate-element-script") as HTMLScriptElement | null;
    const callbackName = "googleTranslateElementInit";
    window[callbackName] = () => resolve();
    if (existing) { existing.addEventListener("error", () => reject(new Error("Translation service unavailable.")), { once: true }); return; }
    const script = document.createElement("script");
    script.id = "google-translate-element-script";
    script.src = `https://translate.google.com/translate_a/element.js?cb=${callbackName}`;
    script.async = true;
    script.addEventListener("error", () => reject(new Error("Translation service unavailable.")), { once: true });
    document.head.appendChild(script);
  });
  return translationScriptPromise;
}

/** No-key whole-page translation. The selected language persists for this origin. */
export function LanguageSelector({ compact = false }: { readonly compact?: boolean }) {
  const reactId = useId();
  const elementId = `google_translate_element_${reactId.replaceAll(":", "")}`;
  const [unavailable, setUnavailable] = useState(false);
  useEffect(() => {
    let active = true;
    void loadTranslationScript().then(() => {
      if (!active) return;
      const Constructor = window.google?.translate?.TranslateElement;
      if (!Constructor) { setUnavailable(true); return; }
      const target = document.getElementById(elementId);
      if (target && !target.childElementCount) new Constructor({ pageLanguage: "en", autoDisplay: false }, elementId);
    }).catch(() => { if (active) setUnavailable(true); });
    return () => { active = false; };
  }, [elementId]);
  return <div className={`language-selector ${compact ? "language-selector--compact" : ""}`} title="Translate the complete application">
    <Languages size={16} aria-hidden="true" />
    {!compact && <span>Language</span>}
    {unavailable ? <small>Translation unavailable</small> : <div id={elementId} className="google-translate-host" />}
  </div>;
}
