"use client";

import { useActionState } from "react";
import { importFuzeyEnquiries, saveFuzeySnapshot, type FuzeyActionState } from "./fuzey-actions";
import type { FuzeySnapshot } from "./fuzey-data";

const initialState: FuzeyActionState = { status: "idle", message: "" };
const dayLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "UTC" });
const refreshedLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin" });
const displayDay = (value: string) => dayLabel.format(new Date(value + "T00:00:00Z"));

export function FuzeyReport({ report, start, end, unavailable }: {
  report: FuzeySnapshot | null; start: string; end: string; unavailable: boolean
}) {
  const [snapshotState, snapshotAction, saving] = useActionState(saveFuzeySnapshot, initialState);
  const [importState, importAction, importing] = useActionState(importFuzeyEnquiries, initialState);
  const sources = report?.source_counts ?? [];
  const total = sources.reduce((sum, source) => sum + source.leads, 0);

  return <section className="section card section-card" aria-labelledby="fuzey-source-breakdown">
    <div className="section-heading">
      <div>
        <h2 className="section-title" id="fuzey-source-breakdown">Fuzey lead source breakdown</h2>
        <p className="section-description">
          {report ? `${displayDay(report.period_start)} to ${displayDay(report.period_end)} · Boland Carlow` : "Rolling 30 complete days for Boland Carlow"}
        </p>
      </div>
      {report ? <strong>{total.toLocaleString("en-IE")} leads</strong> : null}
    </div>
    {unavailable ? <p role="status" className="notice">The Fuzey breakdown is temporarily unavailable.</p> : null}
    {report ? <>
      <div className="table-scroll">
        <table className="data-table" aria-label="Fuzey 30-day lead counts">
          <thead><tr><th scope="col">Source</th><th scope="col">Leads</th></tr></thead>
          <tbody>{sources.map(({ source, leads }) => <tr key={source}><th scope="row">{source}</th><td>{leads.toLocaleString("en-IE")}</td></tr>)}</tbody>
        </table>
      </div>
      <p className="small">Last saved {refreshedLabel.format(new Date(report.captured_at))} Dublin time.</p>
    </> : !unavailable ? <p className="small">Save a verified Fuzey report to see the breakdown here.</p> : null}
    <details className="mt-4">
      <summary className="cursor-pointer">Update Fuzey totals</summary>
      <form className="form-grid mt-3" action={snapshotAction}>
        <div className="leads-form-two">
          <label>Report start date<input name="period_start" required defaultValue={start} placeholder="YYYY-MM-DD"/></label>
          <label>Report end date<input name="period_end" required defaultValue={end} placeholder="YYYY-MM-DD"/></label>
        </div>
        <label>Source counts
          <textarea name="source_counts" required rows={4} maxLength={2400} placeholder={"Website,78\nWhatsApp,51"}/>
        </label>
        <p className="small">Enter one source and count per line, separated by a comma.</p>
        <button type="submit" className="button primary" disabled={saving}>{saving ? "Saving…" : "Save Fuzey totals"}</button>
      </form>
      {snapshotState.message ? <p className="notice" role={snapshotState.status === "error" ? "alert" : "status"}>{snapshotState.message}</p> : null}
    </details>
    <details className="mt-4">
      <summary className="cursor-pointer">Import Fuzey enquiries</summary>
      <form className="form-grid mt-3" action={importAction}>
        <p className="small">Choose a lead export from Fuzey Analytics for Boland Carlow. Previously imported enquiries are recognised automatically.</p>
        <label>Fuzey lead export<input name="fuzey_csv" type="file" accept=".csv,text/csv" required/></label>
        <button type="submit" className="button" disabled={importing}>{importing ? "Importing…" : "Import Fuzey CSV"}</button>
      </form>
      {importState.message ? <p className="notice" role={importState.status === "error" ? "alert" : "status"}>{importState.message}</p> : null}
    </details>
  </section>;
}
