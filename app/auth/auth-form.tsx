"use client";

import { ArrowRight, Mail } from "lucide-react";
import Image from "next/image";
import { type FormEvent, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AUTH_CALLBACK_URL } from "@/lib/supabase/config";
import styles from "./auth.module.css";
import bolandCarlowLogo from "./boland-carlow-logo.png";

export function AuthForm({ initialMessage }: { initialMessage?: string }) {
  const [email, setEmail] = useState("");
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(
    initialMessage ? { text: initialMessage, error: true } : null
  );
  const [busy, setBusy] = useState<"email" | "google" | null>(null);

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy("email");
    setFeedback(null);
    try {
      const { error } = await createClient().auth.signInWithOtp({
        email: email.trim(),
        options: { emailRedirectTo: AUTH_CALLBACK_URL }
      });
      setFeedback({
        text: error?.message ?? "Check your inbox for a secure sign-in link.",
        error: Boolean(error)
      });
    } catch {
      setFeedback({ text: "The email request failed. Please try again.", error: true });
    } finally {
      setBusy(null);
    }
  }

  async function signInWithGoogle() {
    setBusy("google");
    setFeedback(null);
    try {
      const { error } = await createClient().auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: AUTH_CALLBACK_URL }
      });
      if (!error) return;
      setFeedback({ text: error.message, error: true });
    } catch {
      setFeedback({ text: "Google sign-in could not start. You can try again or sign in by email.", error: true });
    }
    setBusy(null);
  }

  return (
    <main className={styles.shell}>
      <div className={styles.layout}>
        <div className={styles.brandPanel}>
          <div className={styles.brand}>
            <Image src={bolandCarlowLogo} alt="Boland Carlow" unoptimized/>
          </div>
          <p>Marketing <br/>Copilot</p>
        </div>
        <section className={styles.signIn} aria-labelledby="sign-in-title">
          <div className={styles.signInBody}>
            <h1 id="sign-in-title">Sign in</h1>
            <p className={styles.intro}>Use your work email to access Marketing Copilot.</p>
            <form onSubmit={signIn} className={styles.form}>
              <label htmlFor="sign-in-email">Work email</label>
              <input
                id="sign-in-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                disabled={busy !== null}
                placeholder="you@boland.ie"
                onChange={(event) => setEmail(event.target.value)}
              />
              <button className="button primary" disabled={busy !== null}>
                <Mail aria-hidden="true" size={17}/>
                {busy === "email" ? "Sending…" : "Email me a sign-in link"}
                <ArrowRight className={styles.arrow} aria-hidden="true" size={16}/>
              </button>
            </form>
            <div className={styles.divider}>or</div>
            <button type="button" className={["button", styles.google].join(" ")} disabled={busy !== null} onClick={signInWithGoogle}>
              {busy === "google" ? "Connecting…" : "Continue with Google"}
            </button>
            {feedback ? <p className={styles.feedback} data-error={feedback.error} role={feedback.error ? "alert" : "status"}>{feedback.text}</p> : null}
          </div>
        </section>
      </div>
    </main>
  );
}
