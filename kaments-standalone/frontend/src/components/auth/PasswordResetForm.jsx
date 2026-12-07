import { useState } from "react";
import { Link } from "react-router-dom";
import { api, errMsg } from "@/lib/api";

const inputStyle = "h-9 w-full rounded-md border border-[#dedad1] bg-white px-3 text-sm outline-none focus:ring-2 focus:ring-[#a9cf00]";
const labelStyle = "mb-1.5 block text-sm font-medium";

export default function PasswordResetForm() {
  const [email, setEmail] = useState("");
  const [challenge, setChallenge] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);

  async function requestCode() {
    const { data } = await api.post("/auth/password-reset/code", { email });
    setChallenge(data.challenge);
  }

  async function run(action) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  function restart() {
    setChallenge("");
    setToken("");
    setError("");
  }

  function submit(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    return run(async () => {
      if (token) {
        const password = fields.get("password");
        if (password !== fields.get("confirmation")) {
          setError("The passwords do not match.");
          return;
        }
        await api.post("/auth/password-reset", { token, password });
        restart();
        setDone(true);
      } else if (challenge) {
        const { data } = await api.post("/auth/password-reset/verify", { challenge, code: fields.get("code") });
        setToken(data.token);
        setChallenge("");
      } else {
        await requestCode();
      }
    });
  }

  const title = done ? "Password updated" : token ? "Set a new password" : challenge ? "Verify your reset code" : "Reset your password";
  const buttonLabel = token ? "Update password" : challenge ? "Verify code" : "Send reset code";
  return (
    <section className="w-full max-w-[400px] overflow-hidden rounded-xl border border-[#ede9df] bg-[#fffdf9] text-[#111] shadow-[0_3px_12px_#0002]">
      <div className="px-8 pt-8 pb-7">
        <h1 className="text-center text-xl font-semibold">{title}</h1>
        {done ? (
          <p role="status" className="mt-2 text-center text-sm">You can now sign in with your new password.</p>
        ) : (
          <form className="mt-6 space-y-4" onSubmit={submit}>
            {token ? (
              <>
                <label className="block">
                  <span className={labelStyle}>New password</span>
                  <input className={inputStyle} name="password" type="password" autoComplete="new-password"
                    minLength={10} maxLength={128} required />
                </label>
                <label className="block">
                  <span className={labelStyle}>Confirm new password</span>
                  <input className={inputStyle} name="confirmation" type="password" autoComplete="new-password"
                    minLength={10} maxLength={128} required />
                </label>
              </>
            ) : challenge ? (
              <>
                <p key={challenge} role="status" className="text-sm text-[#57544f]">
                  If an account exists for {email}, check your inbox for a six-digit code. It expires in 10 minutes.
                </p>
                <label className="block">
                  <span className={labelStyle}>Reset code</span>
                  <input key={challenge} className={inputStyle} name="code" inputMode="numeric" autoComplete="one-time-code"
                    pattern="[0-9]{6}" maxLength={6} required />
                </label>
              </>
            ) : (
              <label className="block">
                <span className={labelStyle}>Email address</span>
                <input className={inputStyle} name="email" type="email" autoComplete="email" maxLength={254} required
                  value={email} onChange={(event) => setEmail(event.target.value)} disabled={busy} />
              </label>
            )}
            {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
            <button type="submit" disabled={busy} className="h-9 w-full rounded-md border border-[#111] bg-[#CCFF00] text-sm font-semibold disabled:opacity-60">
              {busy ? "Please wait…" : buttonLabel}
            </button>
            {(challenge || token) && (
              <div className="flex flex-wrap gap-4 text-sm font-semibold">
                {challenge && <button type="button" className="underline" disabled={busy} onClick={() => run(requestCode)}>Resend code</button>}
                <button type="button" className="underline" disabled={busy} onClick={restart}>
                  {token ? "Start over" : "Change email"}
                </button>
              </div>
            )}
          </form>
        )}
      </div>
      <p className="border-t border-[#ede9df] bg-[#f6f3eb] px-4 py-4 text-center text-sm">
        <Link className="font-semibold hover:underline" to="/sign-in">{done ? "Sign in" : "Back to sign in"}</Link>
      </p>
    </section>
  );
}
