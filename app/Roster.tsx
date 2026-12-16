"use client";
import { TeacherHelp } from "./Help";

import { useCallback, useEffect, useRef, useState } from "react";
import { CodeXml, LogOut, RefreshCw, Search, UsersRound, X } from "lucide-react";
import { languages } from "../lib/languages";
import type { Student } from "../lib/accounts";
import { Brand } from "./Access";
import { api, message } from "./client";
import { LangIcon } from "./LanguagePicker";

const date = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });
const time = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });

type Props = { openEditor: () => void; signOut: () => void };

export function Roster({ openEditor, signOut }: Props) {
  const [students, setStudents] = useState<Student[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const pending = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    setLoading(true);
    try {
      const data = await api<{students: Student[]}>("students", "GET", undefined, request.signal);
      if (!request.signal.aborted) {
        setStudents(data.students);
        setError("");
      }
    } catch (err) {
      if (!request.signal.aborted) {
        setError(message(err));
        setStudents(null);
      }
    } finally {
      if (!request.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh();
    }, 30000);
    return () => {
      pending.current?.abort();
      window.clearInterval(timer);
    };
  }, [refresh]);

  const term = search.trim().toLowerCase();
  const rows = students?.filter(student =>
    [student.name, student.email, languages[student.language].name]
      .some(value => value.toLowerCase().includes(term)));

  return <div className="shell roster-page">
    <header className="roster-header">
      <Brand/>
      <span className="teacher-label">Teacher</span>
      <button className="neutral-button" onClick={openEditor} aria-label="Open editor">
        <CodeXml size={17}/><span>Open editor</span>
      </button>
      <button className="sign-out" onClick={signOut} aria-label="Sign out">
        <LogOut size={17}/><span>Sign out</span>
      </button>
    </header>
    <main>
      <TeacherHelp/>
      <div className="roster-tools">
        <h1>Students {students && <span>{students.length}</span>}</h1>
        <div className="student-search">
          <Search size={18} aria-hidden/>
          <input type="text" value={search} onChange={e => setSearch(e.target.value)}
            aria-label="Search students" placeholder="Find a name, email or language"/>
          {search && <button className="icon-button" aria-label="Clear search" onClick={() => setSearch("")}>
            <X size={16}/>
          </button>}
        </div>
        <button className="neutral-button refresh" onClick={refresh} title="Refresh students"
          aria-label="Refresh students" disabled={loading}><RefreshCw size={17} className={loading ? "spin" : ""}/></button>
      </div>
      {error && <p role="alert" className="form-error">{error}</p>}
      <div className="table-scroll" tabIndex={0} role="region" aria-label="Class roster">
        <table aria-label="Students">
          <thead><tr>
            <th scope="col">Name</th><th scope="col">Email</th><th scope="col">Language</th>
            <th scope="col">Joined</th><th scope="col">Last sign-in</th>
          </tr></thead>
          <tbody>
            {rows?.map(student => <tr key={student.id}>
              <th scope="row">{student.name}</th>
              <td>{student.email}</td>
              <td><span className="student-language">
                <LangIcon language={student.language}/>{languages[student.language].name}
              </span></td>
              <td>{date.format(new Date(student.createdAt))}</td>
              <td>{student.lastLoginAt
                ? <time dateTime={student.lastLoginAt}>{date.format(new Date(student.lastLoginAt))} <span>{time.format(new Date(student.lastLoginAt))}</span></time>
                : "Never"}</td>
            </tr>)}
          </tbody>
        </table>
        {!rows?.length && !error && <div className="roster-empty" role="status">
          <UsersRound size={34}/>
          {students === null ? <p>Loading students…</p> : students.length === 0
            ? <><strong>No students yet</strong><p>Students will appear here when they sign up.</p></>
            : <><strong>No matching students</strong><button onClick={() => setSearch("")}>Clear search</button></>}
        </div>}
      </div>
    </main>
  </div>;
}

