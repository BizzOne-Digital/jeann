"use client";

import { useCallback, useEffect, useState } from "react";

type Doc = { id: string; title: string; category: string; filename: string; size: number; uploadedAt: string };
type Data = {
  user: { id: string; name: string; email: string; status: string; lastLoginAt: string | null };
  roleLabels: string;
  profile: { jobTitle: string; department: string; reportsToUserId: string; employmentType: string; startDate: string; managerNotes: string };
  people: { id: string; name: string }[];
  application: null | {
    reference: string; position: string; submittedAt: string | null; status: string; fullName: string; email: string; phone: string; location: string;
    dossierFilename: string;
    questionnaire: {
      education: { highestLevel: string; fieldOfStudy: string; institution: string; countryGraduation: string; certifications?: string };
      experience: { recent: { jobTitle: string; companyName: string; startDate: string; endDate: string; details: string }; previous?: { jobTitle: string; companyName: string; startDate: string; endDate: string; details: string } };
      hr: { employmentStatus: string; workAuthorization: string; startDate: string; salaryExpectation: string };
    };
  };
  documents: Doc[];
};

const CATEGORIES: Record<string, string> = { identification: "Identification", contract: "Contract", offer_letter: "Offer letter", tax_and_payroll: "Tax and payroll forms", certificate: "Certificate", other: "Other" };
const TYPES: Record<string, string> = { "": "Not set", full_time: "Full time", part_time: "Part time", contract: "Contract" };

export function AdminEmployeeProfile({ userId }: { userId: string }) {
  const base = `/api/admin/employees/${userId}/profile`;
  const [data, setData] = useState<Data | null>(null);
  const [form, setForm] = useState<Data["profile"] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("identification");
  const [file, setFile] = useState<File | null>(null);

  const load = useCallback(async () => {
    const res = await fetch(base);
    if (!res.ok) { setMsg({ ok: false, text: "Could not load this employee." }); return; }
    const j: Data = await res.json();
    setData(j);
    setForm(j.profile);
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  async function save() {
    if (!form) return;
    setBusy(true); setMsg(null);
    const res = await fetch(base, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(form) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    setMsg(res.ok ? { ok: true, text: "Profile saved." } : { ok: false, text: j.error ?? "Could not save." });
  }

  async function upload() {
    if (!file) return;
    setBusy(true); setMsg(null);
    const fd = new FormData();
    fd.append("file", file); fd.append("title", title); fd.append("category", category);
    const res = await fetch(`${base}/documents`, { method: "POST", body: fd });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (res.ok) { setFile(null); setTitle(""); setMsg({ ok: true, text: "Document added to the folder." }); void load(); }
    else setMsg({ ok: false, text: j.error ?? "Could not upload." });
  }

  async function remove(id: string) {
    if (!window.confirm("Remove this document from the folder?")) return;
    const res = await fetch(`${base}/documents?docId=${id}`, { method: "DELETE" });
    setMsg(res.ok ? { ok: true, text: "Document removed." } : { ok: false, text: "Could not remove it." });
    if (res.ok) void load();
  }

  if (!data || !form) return <p className="text-sm text-[var(--stone)]">{msg?.text ?? "Loading..."}</p>;
  const a = data.application;
  const set = (k: keyof Data["profile"], v: string) => setForm({ ...form, [k]: v });

  return (
    <div className="space-y-6">
      {msg && <p className={`rounded border border-[var(--line)] bg-white px-3 py-2 text-sm ${msg.ok ? "text-green-700" : "text-red-700"}`}>{msg.text}</p>}

      <section className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="font-semibold text-[var(--navy)]">{data.user.name}</h2>
        <p className="text-sm text-[var(--stone)]">{data.user.email} · Role: <strong>{data.roleLabels}</strong> · Account: {data.user.status.replace(/_/g, " ")} · Last login: {data.user.lastLoginAt ? new Date(data.user.lastLoginAt).toLocaleString() : "never"}</p>
        <p className="text-xs text-[var(--stone)]">The role and access are changed in the Employees and Roles list.</p>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-sm">Position (job title)<input className="input w-full" value={form.jobTitle} onChange={(e) => set("jobTitle", e.target.value)} /></label>
          <label className="text-sm">Department<input className="input w-full" value={form.department} onChange={(e) => set("department", e.target.value)} /></label>
          <label className="text-sm">Reports to
            <select className="input w-full" value={form.reportsToUserId} onChange={(e) => set("reportsToUserId", e.target.value)}>
              <option value="">Nobody</option>
              {data.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </label>
          <label className="text-sm">Employment type
            <select className="input w-full" value={form.employmentType} onChange={(e) => set("employmentType", e.target.value)}>
              {Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
          </label>
          <label className="text-sm">Start date<input type="date" className="input w-full" value={form.startDate} onChange={(e) => set("startDate", e.target.value)} /></label>
        </div>
        <label className="block text-sm">Manager notes (private)<textarea className="input min-h-24 w-full" value={form.managerNotes} onChange={(e) => set("managerNotes", e.target.value)} /></label>
        <button type="button" className="btn btn-primary text-sm" disabled={busy} onClick={save}>Save profile</button>
      </section>

      <section className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="font-semibold text-[var(--navy)]">Career application</h2>
        {!a ? (
          <p className="text-sm text-[var(--stone)]">No career application found for this person. Documents can still be added to the folder below.</p>
        ) : (
          <div className="space-y-2 text-sm">
            <p>Reference {a.reference} · Submitted {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString() : "-"} · {a.fullName} · {a.phone}{a.location ? ` · ${a.location}` : ""}</p>
            <p><strong>Education:</strong> {a.questionnaire.education.highestLevel}, {a.questionnaire.education.fieldOfStudy}, {a.questionnaire.education.institution} ({a.questionnaire.education.countryGraduation}){a.questionnaire.education.certifications ? `. Certifications: ${a.questionnaire.education.certifications}` : ""}</p>
            <p><strong>Most recent job:</strong> {a.questionnaire.experience.recent.jobTitle}, {a.questionnaire.experience.recent.companyName} ({a.questionnaire.experience.recent.startDate} to {a.questionnaire.experience.recent.endDate}). {a.questionnaire.experience.recent.details}</p>
            {a.questionnaire.experience.previous && <p><strong>Previous job:</strong> {a.questionnaire.experience.previous.jobTitle}, {a.questionnaire.experience.previous.companyName} ({a.questionnaire.experience.previous.startDate} to {a.questionnaire.experience.previous.endDate}). {a.questionnaire.experience.previous.details}</p>}
            <p><strong>Work authorization:</strong> {a.questionnaire.hr.workAuthorization} · <strong>Available from:</strong> {a.questionnaire.hr.startDate} · <strong>Salary expectation:</strong> {a.questionnaire.hr.salaryExpectation}</p>
            <a className="underline" href={`${base}/application`}>Download dossier ({a.dossierFilename})</a>
          </div>
        )}
      </section>

      <section className="space-y-3 rounded-lg border border-[var(--line)] bg-white p-5">
        <h2 className="font-semibold text-[var(--navy)]">Documents folder</h2>
        <p className="text-xs text-[var(--stone)]">Private and encrypted. Only managers can open it, and every download is recorded.</p>
        {data.documents.length === 0 ? <p className="text-sm text-[var(--stone)]">No documents yet.</p> : (
          <ul className="divide-y divide-[var(--line)] text-sm">
            {data.documents.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                <span><strong>{d.title}</strong> · {CATEGORIES[d.category] ?? d.category} · {d.filename} · {new Date(d.uploadedAt).toLocaleDateString()}</span>
                <span className="flex gap-3"><a className="underline" href={`${base}/documents?docId=${d.id}`}>Download</a><button type="button" className="text-red-700 underline" onClick={() => remove(d.id)}>Remove</button></span>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <input className="input" placeholder="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} />
          <select className="input" value={category} onChange={(e) => setCategory(e.target.value)}>{Object.entries(CATEGORIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
          <input type="file" accept=".pdf,.doc,.docx,image/png,image/jpeg" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
          <button type="button" className="btn text-sm" disabled={busy || !file} onClick={upload}>Add document</button>
        </div>
      </section>
    </div>
  );
}
