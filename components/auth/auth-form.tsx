"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Code2, LoaderCircle, LockKeyhole, Mail, UserRound } from "lucide-react";
import { authClient } from "@/lib/auth-client";

type AuthFormProps = {
  mode: "sign-in" | "sign-up";
  providers: {
    google: boolean;
    github: boolean;
  };
};

export function AuthForm({ mode, providers }: AuthFormProps) {
  const router = useRouter();
  const isSignUp = mode === "sign-up";
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [isForgotPassword, setIsForgotPassword] = useState(false);
  const [isCodeSent, setIsCodeSent] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isPending, setIsPending] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsPending(true);

    try {
      if (isForgotPassword) {
        if (isCodeSent && password !== confirmPassword) {
          setError("The passwords do not match.");
          return;
        }

        const result = isCodeSent
          ? await authClient.emailOtp.resetPassword({ email, otp, password })
          : await authClient.emailOtp.requestPasswordReset({ email });

        if (result.error) {
          setError(result.error.message || "We couldn't complete your request. Please try again.");
          return;
        }

        if (isCodeSent) {
          setIsForgotPassword(false);
          setIsCodeSent(false);
          setOtp("");
          setPassword("");
          setConfirmPassword("");
          setSuccess("Your password has been reset. Sign in with your new password.");
        } else {
          setIsCodeSent(true);
          setSuccess("If an account exists for this email, a six-digit reset code has been sent.");
        }
        return;
      }

      const result = isSignUp
        ? await authClient.signUp.email({
            name,
            email,
            password,
            callbackURL: "/",
          })
        : await authClient.signIn.email({
            email,
            password,
            callbackURL: "/",
          });

      if (result.error) {
        setError(result.error.message || "We couldn't complete your request. Please try again.");
        return;
      }

      router.replace("/");
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "We couldn't complete your request. Please try again.",
      );
    } finally {
      setIsPending(false);
    }
  }

  async function handleSocialSignIn(provider: "google" | "github") {
    setError("");
    setSuccess("");
    setIsPending(true);

    try {
      const result = await authClient.signIn.social({
        provider,
        callbackURL: "/",
      });

      if (result.error) {
        setError(result.error.message || "Social sign-in could not be started. Please try again.");
        setIsPending(false);
      }
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Social sign-in could not be started. Please try again.",
      );
      setIsPending(false);
    }
  }

  return (
    <main className="auth-shell">
      <div className="auth-card">
        <aside className="auth-aside">
          <Link className="auth-brand" href="/">
            <span className="auth-brand-mark"><Code2 size={19} strokeWidth={2.5} /></span>
            <span>devcrew</span>
          </Link>

          <div className="auth-aside-copy">
            <span className="auth-eyebrow"><span /> BUILT FOR TEAMS THAT BUILD</span>
            <h2>Make room for<br />your next big idea.</h2>
            <p>Bring your people, projects, and progress together in one thoughtful workspace.</p>
          </div>

          <div className="auth-aside-footer">
            <span className="auth-orbit auth-orbit-one" />
            <span className="auth-orbit auth-orbit-two" />
            <span className="auth-orbit auth-orbit-three" />
            <p>Good work happens<br />when we build together.</p>
            <span className="auth-aside-caption">YOUR CREW IS WAITING</span>
          </div>
        </aside>

        <section className="auth-panel" aria-labelledby="auth-title">
          <Link className="auth-mobile-brand" href="/">
            <span className="auth-brand-mark"><Code2 size={19} strokeWidth={2.5} /></span>
            <span>devcrew</span>
          </Link>

          <div className="auth-heading">
            <span className="auth-kicker">
              {isSignUp ? "GET STARTED" : isForgotPassword ? "ACCOUNT RECOVERY" : "WELCOME BACK"}
            </span>
            <h1 id="auth-title">
              {isSignUp
                ? "Create your account"
                : isForgotPassword
                  ? isCodeSent
                    ? "Check your email"
                    : "Reset your password"
                  : "Sign in to DevCrew"}
            </h1>
            <p>
              {isSignUp
                ? "Your next great project starts with a great team."
                : isForgotPassword
                  ? isCodeSent
                    ? "Enter the code we sent and choose a new password."
                    : "Enter your account email and we'll send a reset code."
                  : "Pick up right where your team left off."}
            </p>
          </div>

          {!isForgotPassword && (
            <>
              <div className="auth-social-buttons">
                <button
                  className="auth-social-button"
                  type="button"
                  disabled={isPending || !providers.google}
                  title={providers.google ? undefined : "Google sign-in is not configured"}
                  onClick={() => handleSocialSignIn("google")}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="auth-google-icon">
                    <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.27-4.74 3.27-8.1Z" />
                    <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.65l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.15v2.84A11 11 0 0 0 12 23Z" />
                    <path fill="#FBBC05" d="M5.84 14.11a6.6 6.6 0 0 1 0-4.22V7.05H2.15a11 11 0 0 0 0 9.9l3.69-2.84Z" />
                    <path fill="#EA4335" d="M12 5.36c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.05 14.97 1 12 1a11 11 0 0 0-9.85 6.05l3.69 2.84C6.71 7.29 9.14 5.36 12 5.36Z" />
                  </svg>
                  Continue with Google
                </button>
                <button
                  className="auth-social-button"
                  type="button"
                  disabled={isPending || !providers.github}
                  title={providers.github ? undefined : "GitHub sign-in is not configured"}
                  onClick={() => handleSocialSignIn("github")}
                >
                  <svg aria-hidden="true" viewBox="0 0 24 24" className="auth-github-icon">
                    <path fill="currentColor" d="M12 .9a11.1 11.1 0 0 0-3.51 21.63c.56.1.76-.24.76-.54v-2.1c-3.1.68-3.76-1.32-3.76-1.32-.5-1.3-1.24-1.64-1.24-1.64-1.02-.7.08-.69.08-.69 1.12.08 1.72 1.15 1.72 1.15 1 .1.59 1.72 3.14 1.25.1-.73.39-1.24.7-1.53-2.47-.28-5.07-1.23-5.07-5.48 0-1.21.43-2.2 1.15-2.98-.12-.28-.5-1.42.11-2.95 0 0 .94-.3 3.05 1.14a10.6 10.6 0 0 1 5.55 0c2.12-1.44 3.05-1.14 3.05-1.14.61 1.53.23 2.67.11 2.95.72.78 1.15 1.77 1.15 2.98 0 4.26-2.6 5.2-5.08 5.48.4.35.75 1.02.75 2.06v3.05c0 .3.2.65.77.54A11.1 11.1 0 0 0 12 .9Z" />
                  </svg>
                  Continue with GitHub
                </button>
              </div>
              {(!providers.google || !providers.github) && (
                <p className="auth-provider-note">
                  {!providers.google && !providers.github
                    ? "Google and GitHub sign-in are unavailable until their OAuth credentials are added."
                    : !providers.google
                      ? "Google sign-in is unavailable until its OAuth credentials are added."
                      : "GitHub sign-in is unavailable until its OAuth credentials are added."}
                </p>
              )}
              <div className="auth-divider"><span>or continue with email</span></div>
            </>
          )}

          <form className="auth-form" onSubmit={handleSubmit}>
            {isSignUp && (
              <label className="auth-field">
                <span>Full name</span>
                <span className="auth-input-wrap">
                  <UserRound size={17} aria-hidden="true" />
                  <input
                    autoComplete="name"
                    name="name"
                    placeholder="Your name"
                    required
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                  />
                </span>
              </label>
            )}

            <label className="auth-field">
              <span>Email address</span>
              <span className="auth-input-wrap">
                <Mail size={17} aria-hidden="true" />
                <input
                  autoComplete="email"
                  name="email"
                  placeholder="you@company.com"
                  required
                  type="email"
                  readOnly={isForgotPassword && isCodeSent}
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                />
              </span>
            </label>

            {isForgotPassword && isCodeSent && (
              <label className="auth-field">
                <span>Email verification code</span>
                <span className="auth-input-wrap">
                  <Mail size={17} aria-hidden="true" />
                  <input
                    autoComplete="one-time-code"
                    inputMode="numeric"
                    maxLength={6}
                    name="otp"
                    pattern="[0-9]{6}"
                    placeholder="6-digit code"
                    required
                    value={otp}
                    onChange={(event) => setOtp(event.target.value)}
                  />
                </span>
              </label>
            )}

            {(!isForgotPassword || isCodeSent) && (
              <label className="auth-field">
                <span>{isForgotPassword ? "New password" : "Password"}</span>
                <span className="auth-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    autoComplete={isSignUp || isForgotPassword ? "new-password" : "current-password"}
                    minLength={isSignUp || isForgotPassword ? 8 : undefined}
                    name="password"
                    placeholder={
                      isSignUp || isForgotPassword
                        ? "At least 8 characters"
                        : "Enter your password"
                    }
                    required
                    type="password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                  />
                </span>
              </label>
            )}

            {isForgotPassword && isCodeSent && (
              <label className="auth-field">
                <span>Confirm new password</span>
                <span className="auth-input-wrap">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    autoComplete="new-password"
                    minLength={8}
                    name="confirm-password"
                    placeholder="Enter your new password again"
                    required
                    type="password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                  />
                </span>
              </label>
            )}

            {!isSignUp && !isForgotPassword && (
              <div className="auth-forgot-row">
                <button
                  className="auth-forgot-link"
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(true);
                    setIsCodeSent(false);
                    setPassword("");
                    setError("");
                    setSuccess("");
                  }}
                >
                  Forgot password?
                </button>
              </div>
            )}

            {error && <p className="auth-error" role="alert">{error}</p>}
            {success && <p className="auth-success" role="status">{success}</p>}

            <button className="auth-submit" type="submit" disabled={isPending}>
              {isPending ? (
                <>
                  <LoaderCircle className="auth-spinner" size={18} />
                  Please wait…
                </>
              ) : (
                <>
                  {isSignUp
                    ? "Create account"
                    : isForgotPassword
                      ? isCodeSent
                        ? "Reset password"
                        : "Send reset code"
                      : "Sign in"}
                  <ArrowRight size={17} />
                </>
              )}
            </button>
          </form>

          <p className="auth-switch">
            {isForgotPassword ? (
              <>
                Remembered your password?{" "}
                <button
                  type="button"
                  onClick={() => {
                    setIsForgotPassword(false);
                    setIsCodeSent(false);
                    setOtp("");
                    setPassword("");
                    setConfirmPassword("");
                    setError("");
                    setSuccess("");
                  }}
                >
                  Back to sign in
                </button>
                {isCodeSent && (
                  <>
                    {" "}·{" "}
                    <button
                      type="button"
                      onClick={() => {
                        setIsCodeSent(false);
                        setOtp("");
                        setPassword("");
                        setConfirmPassword("");
                        setError("");
                        setSuccess("");
                      }}
                    >
                      Use a different email
                    </button>
                  </>
                )}
              </>
            ) : (
              <>
                {isSignUp ? "Already have an account?" : "New to DevCrew?"}{" "}
                <Link href={isSignUp ? "/sign-in" : "/sign-up"}>
                  {isSignUp ? "Sign in" : "Create an account"}
                </Link>
              </>
            )}
          </p>
          <p className="auth-terms">Sign in securely with your email or a trusted provider.</p>
        </section>
      </div>
    </main>
  );
}
