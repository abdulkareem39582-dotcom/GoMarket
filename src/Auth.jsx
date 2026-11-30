import { useState } from "react";
import { supabase } from "./lib/supabase";

export default function Auth({ onLogin, recoveryMode = false }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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
      } else if (isForgotPassword) {
        const { error } = await supabase.auth.resetPasswordForEmail(email, {
          redirectTo: `${window.location.origin}/?flow=recovery`
        });
        if (error) throw error;
        setMessage("Password reset email sent. Check your inbox and follow the link to choose a new password.");
      } else if (isSignUp) {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { display_name: displayName }, emailRedirectTo: window.location.origin }
        });
        if (error) throw error;
        if (data.session) onLogin?.();
        else setMessage("Account created. Check your email to confirm your account.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        onLogin?.();
      }
    } catch (error) {
      setMessage(error.message || "Something went wrong. Please try again.");
    } finally {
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
                minLength={6}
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
            {(recoveryMode || isSignUp) && <small className="password-hint">Use at least 6 characters.</small>}
          </label>
        )}
        <button className="primary-button full-button" type="submit" disabled={loading}>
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
          }}>
            {isForgotPassword || isSignUp ? "Log in" : "Sign up"}
          </button>
        </p>
      )}
      {!recoveryMode && !isSignUp && !isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(true); setMessage(""); setPassword(""); setShowPassword(false); }}>
            Forgot password?
          </button>
        </p>
      )}
      {isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(false); setMessage(""); }}>
            Back to login
          </button>
        </p>
      )}
    </section>
  );
}
