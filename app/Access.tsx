"use client";

import { useState, type FormEvent } from "react";
import { ArrowRight, ChevronDown, Eye, EyeOff, LoaderCircle } from "lucide-react";
import type { Account } from "../lib/accounts";
import { languages } from "../lib/languages";
import { api, message } from "./client";

export function Brand() {
  return <div className="brand" aria-label="CompilerX">
    <img src="/favicon.svg" width="36" height="34" alt=""/>
    <span>Compiler<span>X</span></span>
  </div>;
}

export function Access({ enter }: { enter: (account: Account) => void }) {
  const [signup, setSignup] = useState(false);
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    setError("");
    setBusy(true);
    try {
      const result = await api<{account: Account}>(signup ? "signup" : "session", "POST", fields);
      enter(result.account);
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }

  function switchMode() {
    setError("");
    setVisible(false);
    setSignup(!signup);
  }

  return <main className="shell access-page">
    <section className="access-panel">
      <Brand/>
      <form key={String(signup)} onSubmit={submit}>
        <h1>{signup ? "Create a student account" : "Sign in to your workspace"}</h1>
        {signup && <label className="field">Full name
          <input name="name" autoComplete="name" placeholder="First and last name" maxLength={100} required/>
        </label>}
        <label className="field">{signup ? "Email address" : "Email or username"}
          <input name={signup ? "email" : "login"} type={signup ? "email" : "text"}
            autoCapitalize="none" spellCheck={false} autoComplete={signup ? "email" : "username"}
            placeholder={signup ? "you@school.edu" : "Student email or teacher username"}
            maxLength={254} required/>
        </label>
        <div className="field">
          <label htmlFor="password">Password</label>
          <div className="input-wrap">
            <input id="password" name="password" type={visible ? "text" : "password"}
              autoComplete={signup ? "new-password" : "current-password"}
              placeholder={signup ? "At least 8 characters" : "Enter your password"}
              minLength={signup ? 8 : 1} maxLength={128} required/>
            <button type="button" className="icon-button" aria-label={visible ? "Hide password" : "Show password"}
              onClick={() => setVisible(!visible)}>{visible ? <EyeOff/> : <Eye/>}</button>
          </div>
        </div>
        {signup && <label className="field">Programming language
          <span className="input-wrap">
            <select name="language" defaultValue="" required>
              <option value="" disabled>Choose your language</option>
              {Object.entries(languages).map(([key, language]) =>
                <option key={key} value={key}>{language.name}</option>)}
            </select>
            <ChevronDown aria-hidden size={17}/>
          </span>
        </label>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <button type="submit" className="primary" disabled={busy}>
          {signup ? "Create account" : "Sign in"}
          {busy ? <LoaderCircle className="spin" size={18}/> : <ArrowRight size={18}/>}
        </button>
      </form>
      <p className="switch-access">{signup ? "Already registered?" : "New student?"}{" "}
        <button disabled={busy} onClick={switchMode}>{signup ? "Sign in" : "Sign up"}</button>
      </p>
    </section>
  </main>;
}
