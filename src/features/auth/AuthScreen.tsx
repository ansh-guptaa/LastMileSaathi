import { Eye, EyeOff, KeyRound, UserPlus } from "lucide-react";
import { useState, type FormEvent } from "react";
import { type SignupRole } from "../../domain/identity";
import { useAuth } from "../../adapters/firebase/AuthProvider";
import { loginValidation, signupValidation } from "./authForms";
import { AppLogo } from "../../shared/components/AppLogo";
import { LanguageSelector } from "../../shared/components/LanguageSelector";

type Mode = "login" | "signup" | "reset";
const roleOptions: readonly { readonly role: SignupRole; readonly title: string; readonly detail: string }[] = [
  { role: "SHIPPER", title: "MSME / Shipper", detail: "Book and monitor freight." },
  { role: "FLEET_OPERATOR", title: "Fleet Operator", detail: "Manage capacity and routes." },
  { role: "DRIVER", title: "Driver", detail: "Execute assigned trips and find return loads." },
];
const initialSignup = { displayName: "", email: "", password: "", confirmPassword: "", role: undefined as SignupRole | undefined };

function GoogleProfileSetupScreen() {
  const auth = useAuth();
  const [displayName, setDisplayName] = useState(() => auth.user?.displayName?.trim() ?? "");
  const [role, setRole] = useState<SignupRole>(); const [error, setError] = useState<string>(); const [submitting, setSubmitting] = useState(false);
  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!displayName.trim()) { setError("Enter your full name."); return; }
    if (!role) { setError("Select an account type."); return; }
    setSubmitting(true); setError(undefined);
    try { await auth.completeGoogleProfile({ displayName, role }); }
    catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create your account profile."); }
    finally { setSubmitting(false); }
  };
  return (
    <main className="auth-shell new-auth">
      <div className="auth-language"><LanguageSelector /></div>
      <section className="auth-panel-centered">
        <AppLogo className="auth-logo-lockup" />
        <h2>Choose your workspace</h2>
        <p className="auth-subtitle">Select an account type before we create your secure profile.</p>
        {error && <p className="form-error" role="alert">{error}</p>}
        <form className="auth-form" onSubmit={submit}>
          <label>Full name<input autoComplete="name" value={displayName} onChange={(event) => setDisplayName(event.target.value)} disabled={submitting} required /></label>
          <label>Email<input type="email" value={auth.user?.email ?? ""} disabled /></label>
          <fieldset><legend>Account type</legend>{roleOptions.map((option) => <label className="role-choice" key={option.role}><input type="radio" name="google-role" value={option.role} checked={role === option.role} disabled={submitting} onChange={() => setRole(option.role)}/><span><b>{option.title}</b><small>{option.detail}</small></span></label>)}</fieldset>
          <button className="primary-action" disabled={submitting}><UserPlus size={16}/>{submitting ? "Creating profile…" : "Create secure profile"}</button>
          <button type="button" className="text-button centered-text" disabled={submitting} onClick={() => void auth.signOut()}>Log out</button>
        </form>
      </section>
    </main>
  );
}

export function AuthScreen({ googleProfileSetup = false }: { readonly googleProfileSetup?: boolean }) {
  const auth = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [showPassword, setShowPassword] = useState(false);
  const [signup, setSignup] = useState(initialSignup); const [error, setError] = useState<string>(); const [message, setMessage] = useState<string>(); const [submitting, setSubmitting] = useState(false);
  const chooseMode = (next: Mode) => { setMode(next); setError(undefined); setMessage(undefined); };
  
  const submitLogin = async (event: FormEvent) => { event.preventDefault(); const issue = loginValidation(email, password); if (issue) { setError(issue); return; } setSubmitting(true); setError(undefined); try { await auth.signIn(email, password); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign in."); } finally { setSubmitting(false); } };
  const submitSignup = async (event: FormEvent) => { event.preventDefault(); const issue = signupValidation(signup); if (issue) { setError(issue); return; } setSubmitting(true); setError(undefined); try { await auth.signUp({ displayName: signup.displayName, email: signup.email, password: signup.password, role: signup.role! }); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to create your account."); } finally { setSubmitting(false); } };
  const submitReset = async (event: FormEvent) => { event.preventDefault(); if (!email.trim()) { setError("Enter your email address."); return; } setSubmitting(true); setError(undefined); try { await auth.sendPasswordReset(email); setMessage("If an account can receive a reset email, check your inbox."); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to request a reset email."); } finally { setSubmitting(false); } };
  const submitGoogle = async () => { setSubmitting(true); setError(undefined); try { await auth.signInWithGoogle(); } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to sign in with Google."); } finally { setSubmitting(false); } };
  
  if (googleProfileSetup) return <GoogleProfileSetupScreen />;
  
  return (
    <main className="auth-shell new-auth">
      <div className="auth-language"><LanguageSelector /></div>
      <section className="auth-panel-centered">
        {mode === "login" && (
          <div className="auth-content">
            <AppLogo className="auth-logo-lockup" />
            <h1 className="auth-title">Welcome back, User</h1>
            <div className="auth-avatar-wrapper">
              <div className="auth-avatar">
                {/* Fallback avatar */}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"></path><circle cx="12" cy="7" r="4"></circle></svg>
              </div>
            </div>
            
            {error && <p className="form-error" role="alert">{error}</p>}
            
            <form className="auth-form" onSubmit={submitLogin}>
              <label>Email<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={submitting} required /></label>
              <label>Password<span className="password-input"><input type={showPassword ? "text" : "password"} autoComplete="current-password" value={password} onChange={(event) => setPassword(event.target.value)} disabled={submitting} required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span></label>
              <button className="primary-action" disabled={submitting}>{submitting ? "Signing in…" : "Log in with email"}</button>
            </form>

            <div className="auth-divider"><span>OR</span></div>
            
            <button type="button" className="google-auth-button" onClick={() => void submitGoogle()} disabled={submitting}>
              <svg width="18" height="18" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              Continue with Google
            </button>
            
            <div className="auth-footer-links">
              <button type="button" className="text-button" onClick={() => chooseMode("reset")}>Forgot password?</button>
              <button type="button" className="text-button" onClick={() => chooseMode("signup")}>Need an account? Sign up</button>
            </div>
          </div>
        )}

        {mode === "signup" && (
          <div className="auth-content">
            <AppLogo className="auth-logo-lockup" />
            <h1 className="auth-title">Create Account</h1>
            {error && <p className="form-error" role="alert">{error}</p>}
            <form className="auth-form" onSubmit={submitSignup}>
              <label>Full name<input autoComplete="name" value={signup.displayName} onChange={(event) => setSignup((current) => ({ ...current, displayName: event.target.value }))} disabled={submitting} required /></label>
              <label>Email<input type="email" autoComplete="email" value={signup.email} onChange={(event) => setSignup((current) => ({ ...current, email: event.target.value }))} disabled={submitting} required /></label>
              <label>Password<span className="password-input"><input type={showPassword ? "text" : "password"} autoComplete="new-password" value={signup.password} onChange={(event) => setSignup((current) => ({ ...current, password: event.target.value }))} disabled={submitting} required/><button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword((visible) => !visible)}>{showPassword ? <EyeOff size={16}/> : <Eye size={16}/>}</button></span></label>
              <label>Confirm password<input type={showPassword ? "text" : "password"} autoComplete="new-password" value={signup.confirmPassword} onChange={(event) => setSignup((current) => ({ ...current, confirmPassword: event.target.value }))} disabled={submitting} required /></label>
              <fieldset><legend>Account type</legend>{roleOptions.map((option) => <label className="role-choice" key={option.role}><input type="radio" name="role" value={option.role} checked={signup.role === option.role} disabled={submitting} onChange={() => setSignup((current) => ({ ...current, role: option.role }))}/><span><b>{option.title}</b><small>{option.detail}</small></span></label>)}</fieldset>
              <button className="primary-action" disabled={submitting}><UserPlus size={16}/>{submitting ? "Creating account…" : "Create account"}</button>
              <button type="button" className="text-button centered-text" onClick={() => chooseMode("login")}>Back to login</button>
            </form>
          </div>
        )}

        {mode === "reset" && (
          <div className="auth-content">
            <AppLogo className="auth-logo-lockup" />
            <h1 className="auth-title">Reset Password</h1>
            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="auth-success" role="status">{message}</p>}
            <form className="auth-form" onSubmit={submitReset}>
              <label>Email<input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} disabled={submitting} required /></label>
              <button className="primary-action" disabled={submitting}><KeyRound size={16}/>{submitting ? "Sending…" : "Send reset link"}</button>
              <button type="button" className="text-button centered-text" onClick={() => chooseMode("login")}>Back to log in</button>
            </form>
          </div>
        )}
      </section>
    </main>
  );
}
