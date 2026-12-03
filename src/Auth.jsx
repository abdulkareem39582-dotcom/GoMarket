import { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase";
import { translate as translateText } from "./i18n";

const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY;

const authWords = {
EN: ["Choose a new password","Reset your password","Create your GoMarket account","Welcome back","Email","Your name","New password","Password","Hide","Show","Use at least 8 characters.","Loading security check…","Security check is temporarily unavailable.","Please wait...","Save new password","Send reset email","Create account","Log in","Sign up","Forgot password?","Back to login"],
KA: ["აირჩიეთ ახალი პაროლი","პაროლის აღდგენა","შექმენით GoMarket ანგარიში","კეთილი იყოს თქვენი დაბრუნება","ელფოსტა","თქვენი სახელი","ახალი პაროლი","პაროლი","დამალვა","ჩვენება","გამოიყენეთ მინიმუმ 8 სიმბოლო.","უსაფრთხოების შემოწმება იტვირთება…","უსაფრთხოების შემოწმება დროებით მიუწვდომელია.","გთხოვთ დაელოდოთ...","ახალი პაროლის შენახვა","აღდგენის წერილის გაგზავნა","ანგარიშის შექმნა","შესვლა","რეგისტრაცია","დაგავიწყდათ პაროლი?","შესვლაზე დაბრუნება"],
RU: ["Создайте новый пароль","Сбросить пароль","Создать аккаунт GoMarket","С возвращением","Электронная почта","Ваше имя","Новый пароль","Пароль","Скрыть","Показать","Используйте не менее 8 символов.","Загрузка проверки безопасности…","Проверка безопасности временно недоступна.","Подождите...","Сохранить новый пароль","Отправить письмо для сброса","Создать аккаунт","Войти","Регистрация","Забыли пароль?","Вернуться ко входу"]
};
export default function Auth({ language = "EN", onLogin, recoveryMode = false }) {
  const words = authWords[language] || authWords.EN;
  const authText = (value) => translateText(language, value);
  const tr = (index) => words[index];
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
    let script = null;

    const showCaptchaError = (errorCode) => {
      if (cancelled) return;
      if (errorCode) {
        // Keep the diagnostic code visible in DevTools without exposing any secrets.
        console.error("GoMarket Turnstile error:", errorCode);
      }
      setCaptchaReady(false);
      setCaptchaToken("");
      setMessage(authText("Security check is temporarily unavailable. Please refresh the page and try again."));
    };

    const renderWidget = () => {
      if (cancelled || !window.turnstile || !captchaContainer.current || captchaWidgetId.current !== null) return;
      try {
        captchaWidgetId.current = window.turnstile.render(captchaContainer.current, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: (token) => setCaptchaToken(token),
          "expired-callback": () => setCaptchaToken(""),
          "error-callback": (errorCode) => {
            showCaptchaError(errorCode);
            return false;
          }
        });
        setCaptchaReady(true);
      } catch {
        showCaptchaError();
      }
    };

    if (window.turnstile) {
      renderWidget();
    } else {
      script = document.querySelector('script[data-gomarket-turnstile="true"]');
      if (!script) {
        script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.async = true;
        script.defer = true;
        script.dataset.gomarketTurnstile = "true";
      }

      // Attach listeners before appending, then re-check the global. This
      // covers a script that finishes loading between the initial check
      // and listener registration, as well as an existing shared script.
      script.addEventListener("load", renderWidget);
      script.addEventListener("error", showCaptchaError);
      if (!script.isConnected) document.head.appendChild(script);
      if (window.turnstile) renderWidget();
    }

    return () => {
      cancelled = true;
      if (script) {
        script.removeEventListener("load", renderWidget);
        script.removeEventListener("error", showCaptchaError);
      }
      if (captchaWidgetId.current !== null && window.turnstile) {
        window.turnstile.remove(captchaWidgetId.current);
        captchaWidgetId.current = null;
      }
      setCaptchaToken("");
      setCaptchaReady(false);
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
        setMessage(authText("Your password has been updated. You are now signed in."));
        window.history.replaceState({}, document.title, window.location.pathname);
        onLogin?.();
      } else {
        if (!captchaConfigured) throw new Error(authText("CAPTCHA is not configured yet. Please try again later."));
        if (!captchaToken) throw new Error(authText("Please complete the CAPTCHA verification."));

        if (isForgotPassword) {
          const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/?flow=recovery`,
            captchaToken
          });
          if (error) throw error;
          setMessage(authText("Password reset email sent. Check your inbox and follow the link to choose a new password."));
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
          else setMessage(authText("Account created. Check your email to confirm your account."));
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
      setMessage(error.message || authText("Something went wrong. Please try again."));
    } finally {
      if (!recoveryMode) resetCaptcha();
      setLoading(false);
    }
  }

  const heading = recoveryMode ? tr(0) : isForgotPassword ? tr(1) : isSignUp ? tr(2) : tr(3);

  return (
    <section className="auth-panel">
      <h2>{heading}</h2>
      <form onSubmit={handleSubmit}>
        {!recoveryMode && (
          <label>
            {tr(4)}
            <input type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} required />
          </label>
        )}
        {isSignUp && !recoveryMode && !isForgotPassword && (
          <label>
            {tr(5)}
            <input value={displayName} onChange={(event) => setDisplayName(event.target.value)} required />
          </label>
        )}
        {!isForgotPassword && (
          <label>
            {recoveryMode ? tr(6) : tr(7)}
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
                {showPassword ? tr(8) : tr(9)}
              </button>
            </span>
            {(recoveryMode || isSignUp) && <small className="password-hint">{authText("Use at least 8 characters.")}</small>}
          </label>
        )}
        {needsCaptcha && (
          <div className="gomarket-captcha">
            {captchaConfigured ? (
              <>
                <div ref={captchaContainer} />
                {!captchaReady && <small>{authText("Loading security check…")}</small>}
              </>
            ) : (
              <small>{authText("Security check is temporarily unavailable.")}</small>
            )}
          </div>
        )}
        <button className="primary-button full-button" type="submit" disabled={loading || (needsCaptcha && (!captchaConfigured || !captchaToken))}>
          {loading ? tr(13) : recoveryMode ? tr(14) : isForgotPassword ? tr(15) : isSignUp ? tr(16) : tr(17)}
        </button>
      </form>
      {message && <p role="status" className="auth-message">{message}</p>}
      {!recoveryMode && (
        <p className="auth-switch">
          {isForgotPassword ? authText("Remembered your password?") : isSignUp ? authText("Already registered?") : authText("Don't have an account?")}{" "}
          <button type="button" className="text-button" onClick={() => {
            setIsForgotPassword(false);
            setIsSignUp(!isSignUp);
            setMessage("");
            setPassword("");
            setShowPassword(false);
            resetCaptcha();
          }}>
            {isForgotPassword || isSignUp ? tr(17) : tr(18)}
          </button>
        </p>
      )}
      {!recoveryMode && !isSignUp && !isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(true); setMessage(""); setPassword(""); setShowPassword(false); resetCaptcha(); }}>
            {tr(19)}
          </button>
        </p>
      )}
      {isForgotPassword && (
        <p className="auth-switch">
          <button type="button" className="text-button" onClick={() => { setIsForgotPassword(false); setMessage(""); resetCaptcha(); }}>
            {tr(20)}
          </button>
        </p>
      )}
    </section>
  );
}
