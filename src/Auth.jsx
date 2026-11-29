import { useState } from "react";
import { supabase } from "./lib/supabase";

export default function Auth({ onLogin }) {
  const [isSignUp, setIsSignUp] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setLoading(true);
    setMessage("");

    try {
      if (isSignUp) {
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

  return (
    <section className="auth-panel">
      <h2>{isSignUp ? "Create your GoMarket account" : "Welcome back"}</h2>
      <form onSubmit={handleSubmit}>
        {isSignUp && (
          <label>
            Your name
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
          </label>
        )}
        <label>
          Email
          <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
        </label>
        <label>
          Password
          <input type="password" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required />
        </label>
        <button className="primary-button full-button" type="submit" disabled={loading}>
          {loading ? "Please wait..." : isSignUp ? "Create account" : "Log in"}
        </button>
      </form>
      {message && <p role="status" className="auth-message">{message}</p>}
      <p className="auth-switch">
        {isSignUp ? "Already registered?" : "Don't have an account?"}{" "}
        <button type="button" className="text-button" onClick={() => { setIsSignUp(!isSignUp); setMessage(""); }}>
          {isSignUp ? "Log in" : "Sign up"}
        </button>
      </p>
    </section>
  );
}
