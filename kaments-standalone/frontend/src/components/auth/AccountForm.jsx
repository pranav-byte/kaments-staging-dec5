import { useState } from "react";
import { Link, Navigate } from "react-router-dom";
import { Eye, EyeOff } from "lucide-react";
import { useAuth } from "./LocalAuthProvider";
import { api, errMsg } from "@/lib/api";

const inputStyle = "w-full h-9 px-3 rounded-md border border-[#dedad1] bg-white text-sm text-[#111] outline-none focus:ring-2 focus:ring-[#a9cf00]";
const labelStyle = "block mb-1.5 text-sm font-medium";

export default function AccountForm({ mode }) {
  const { isLoaded, isSignedIn, authenticate } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [visible, setVisible] = useState(false);
  const [verification, setVerification] = useState(null);
  const [notice, setNotice] = useState("");
  const signup = mode === "sign-up";

  if (isSignedIn) return <Navigate to="/" replace />;

  async function sendCode(email) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const { data } = await api.post("/auth/sign-up/code", { email });
      setVerification({ email, challenge: data.challenge });
      setNotice(`We sent a six-digit code to ${email}. It expires in 10 minutes.`);
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (signup && !verification) {
      await sendCode(values.email);
      return;
    }
    setBusy(true);
    setError("");
    try {
      await authenticate(mode, verification ? { ...values, email: verification.email, challenge: verification.challenge } : values);
    } catch (error) {
      setError(errMsg(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="w-full max-w-[400px] overflow-hidden rounded-xl border border-[#ede9df] bg-[#fffdf9] text-[#111] shadow-[0_3px_12px_#0002]">
      <div className="px-8 pt-8 pb-7">
        <h1 className="text-center text-xl font-semibold">{verification ? "Verify your email" : signup ? "Create your account" : "Sign in to Kaments"}</h1>
        <p className="mt-1 text-center text-sm text-[#57544f]">
          {verification ? `Enter the six-digit code sent to ${verification.email}. It expires in 10 minutes.` : signup ? "Welcome! Please fill in the details to get started." : "Welcome back! Please sign in to continue"}
        </p>
        <form className="mt-6 space-y-4" onSubmit={submit}>
          <div hidden={Boolean(verification)} className="space-y-4">
            {signup && (
              <div className="grid grid-cols-2 gap-3">
                <label className="min-w-0"><span className={labelStyle}>First name</span><input className={inputStyle} name="first_name" autoComplete="given-name" maxLength={80} /></label>
                <label className="min-w-0"><span className={labelStyle}>Last name</span><input className={inputStyle} name="last_name" autoComplete="family-name" maxLength={80} /></label>
              </div>
            )}
            <label className="block">
              <span className={labelStyle}>Email address</span>
              <input className={inputStyle} name="email" type="email" autoComplete="email" placeholder="Enter your email address" maxLength={254} required />
            </label>
            <div>
              <label className={labelStyle} htmlFor="account-password">Password</label>
              <div className="relative">
                <input id="account-password" className={`${inputStyle} pr-10`} name="password" type={visible ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} placeholder="Enter your password" minLength={signup ? 10 : undefined} maxLength={128} required />
                <button type="button" className="absolute inset-y-0 right-0 px-3 text-[#57544f]" onClick={() => setVisible(!visible)} aria-label={visible ? "Hide password" : "Show password"}>
                  {visible ? <EyeOff size={16} /> : <Eye size={16} />}
                </button>
              </div>
            </div>
          </div>
          {!signup && <Link to="/forgot-password" className="block text-right text-sm font-semibold underline">Forgot password?</Link>}
          {verification && (
            <div className="space-y-3">
              <label className="block">
                <span className={labelStyle}>Verification code</span>
                <input key={verification.challenge} className={inputStyle} name="code" type="text" inputMode="numeric"
                  autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required />
              </label>
              <div className="flex flex-wrap justify-between gap-2 text-sm">
                <button type="button" className="font-semibold underline disabled:opacity-60" disabled={busy}
                  onClick={() => sendCode(verification.email)}>Resend code</button>
                <button type="button" className="font-semibold underline disabled:opacity-60" disabled={busy}
                  onClick={() => { setVerification(null); setError(""); setNotice(""); }}>Change email</button>
              </div>
            </div>
          )}
          {notice && <p role="status" className="sr-only">{notice}</p>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          <button type="submit" disabled={busy || !isLoaded} className="h-9 w-full rounded-md border border-[#111] bg-[#CCFF00] text-sm font-semibold disabled:opacity-60">
            {busy ? "Please wait…" : verification ? "Verify and create account" : signup ? "Register" : "Continue"}
          </button>
        </form>
      </div>
      <p className="border-t border-[#ede9df] bg-[#f6f3eb] px-4 py-4 text-center text-sm text-[#57544f]">
        {signup ? "Already have an account? " : "Don’t have an account? "}
        <Link className="font-semibold text-[#111] hover:underline" to={signup ? "/sign-in" : "/sign-up"}>{signup ? "Sign in" : "Sign up"}</Link>
      </p>
    </section>
  );
}
