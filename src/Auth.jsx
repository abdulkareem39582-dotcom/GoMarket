import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;

export default function Auth({ onLogin, recoveryMode = false }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [captchaToken, setCaptchaToken] = useState("");
  const [captchaReady, setCaptchaReady] = useState(false);
  const captchaContainer = useRef(null);
  const captchaWidgetId = useRef(null);

  const needsCaptcha = !recoveryMode;
  const captchaConfigured = Boolean(TURNSTILE_SITE_KEY);

  useEffect(() => {
    if (!needsCaptcha || !captchaConfigured || !captchaContainer.current) return undefined;

    let cancelled = false;
    const renderWidget = () => {
      if (cancelled || !window.turnstile || !captchaContainer.current || captchaWidgetId.current !== null) return;
      captchaWidgetId.current = window.turnstile.render(captchaContainer.current, {
        sitekey: TURNSTILE_SITE_KEY,
        callback: (token) => setCaptchaToken(token),
        "expired-callback": () => setCaptchaToken(""),
        "error-callback": () => {
          setCaptchaToken("");
          setMessage("CAPTCHA could not load. Please refresh the page and try again.");
        }
      });
      setCaptchaReady(true);
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      let script = document.querySelector('script[data-gomarket-turnstile="true"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.gomarketTurnstile = "true";
        document.head.appendChild(script);
      }
      script.addEventListener("load", renderWidget);
      return () => {
        cancelled = true;
        script.removeEventListener("load", renderWidget);
        if (captchaWidgetId.current !== null && window.turnstile) {
          window.turnstile.remove(captchaWidgetId.current);
          captchaWidgetId.current = null;
        }
      };
    }

    return () => {
      cancelled = true;
      if (captchaWidgetId.current !== null && window.turnstile) {
        window.turnstile.remove(captchaWidgetId.current);
        captchaWidgetId.current = null;
      }
    };
  }, [needsCaptcha, captchaConfigured]);

  function resetCaptcha() {
    setCaptchaToken("");
    if (captchaWidgetId.current !== null && window.turnstile) {
      window.turnstile.reset(captchaWidgetId.current);
    }
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (recoveryMode) {
        const { error } = await supabase.auth.updateUser({ password });
        if (error) throw error;
        setMessage("Your password has been updated. You are now signed in.");
        window.history.replaceState({}, document.title, window.location.pathname);
        onLogin?.();
      } else {
        if (!captchaConfigured) throw new Error("CAPTCHA is not configured yet. Please try again later.");
        if (!captchaToken) throw new Error("Please complete the CAPTCHA verification.");

        if (isForgotPassword) {
          const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/?flow=recovery`,
            captchaToken
          });
          if (error) throw error;
          setMessage("Password reset email sent. Check your inbox and follow the link to choose a new password.");
        } else if (isSignUp) {
          const { data, error } = await supabase.auth.signUp({
            email,
            password,
            options: {
              data: { display_name: displayName },
              emailRedirectTo: window.location.origin,
              captchaToken
            }
          });
          if (error) throw error;
          if (data.session) onLogin?.();
          else setMessage("Account created. Check your email to confirm your account.");
        } else {
          const { error } = await supabase.auth.signInWithPassword({
            email,
            password,
            options: { captchaToken }
          });
          if (error) throw error;
          onLogin?.();
        }
      }
    } catch (error) {
      setMessage(error.message || "Something went wrong. Please try again.");
    } finally {
      if (!recoveryMode) resetCaptcha();
      setLoading(false);
    }
  }

  const heading = recoveryMode ? "Choose a new password" : isForgotPassword ? "Reset your password" : isSignUp ? "Create your GoMarket account" : "Welcome back";

  return (
    <section className="auth-panel">
      <h2>{heading}</h2>
      <form onSubmit={handleSubmit}>
        {!recoveryMode && (
          <label>
            Email
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
        )}
        {isSignUp && !recoveryMode && !isForgotPassword && (
          <label>
            Your name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
          </label>
        )}
        {!isForgotPassword && (
          <label>
            {recoveryMode ? "New password" : "Password"}
            <span className="password-field">
              <input
                type={showPassword ? "text" : "password"}
                autoComplete={recoveryMode || isSignUp ? "new-password" : "current-password"}
                minLength={recoveryMode || isSignUp ? 8 : undefined}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                required
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "Hide password" : "Show password"}
                aria-pressed={showPassword}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </span>
            {(recoveryMode || isSignUp) && <small className="password-hint">Use at least 8 characters.</small>}
          </label>
        )}
        {needsCaptcha && (
          <div className="gomarket-captcha">
            {captchaConfigured ? (
              <>
                <div ref={captchaContainer} />
                {!captchaReady && <small>Loading security check…</small>}
              </>
            ) : (
              <small>Security check is temporarily unavailable.</small>
            )}
          </div>
        )}
        <button className="primary-button full-button" type="submit" disabled={loading || (needsCaptcha && (!captchaConfigured || !captchaToken))}>
          {loading ? "Please wait..." : recoveryMode ? "Save new password" : isForgotPassword ? "Send reset email" : isSignUp ? "Create account" : "Log in"}
        </button>
      </form>
      {message && <p role="status" className="auth-message">{message}</p>}
      {!recoveryMode && (
        <p className="auth-switch">
          {isForgotPassword ? "Remembered your password?" : isSignUp ? "Already registered?" : "Don't have an account?"}{" "}
          <button type="button" className="text-button" onClick={() => {
            setIsForgotPassword(false);
            setIsSignUp(!isSignUp);
            setMessage("");
            setPassword("");
            setShowPassword(false);
            resetCaptcha();
          }}>
            {isForgotPassword || isSignUp ? "Log in" : "Sign up"}
          </button>
        </p>
      )}
      {!recoveryMode && !isSignUp && !isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(true); setMessage(""); setPassword(""); setShowPassword(false); resetCaptcha(); }}>
            Forgot password?
          </button>
        </p>
      )}
      {isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(false); setMessage(""); resetCaptcha(); }}>
            Back to login
          </button>
        </p>
      )}
    </section>
  );
}
