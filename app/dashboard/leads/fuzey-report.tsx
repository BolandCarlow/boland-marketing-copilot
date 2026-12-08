"use client";

import { useActionState } from "react";
import { classifyFuzeyEnquiry, importFuzeyEnquiries, recordOpenFuzeyEnquiries, type FuzeyActionState } from "./fuzey-actions";
import type { FuzeyReviewLead, FuzeySalesBreakdown } from "./fuzey-data";

const initialState: FuzeyActionState = { status: "idle", message: "" };
const dayLabel = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeZone: "UTC" });
const enquiryTime = new Intl.DateTimeFormat("en-IE", { dateStyle: "medium", timeStyle: "short", timeZone: "Europe/Dublin" });
const displayDay = (value: string) => dayLabel.format(new Date(value + "T00:00:00Z"));

function FuzeyReviewRow({ lead }: { lead: FuzeyReviewLead }) {
  const [state, action, pending] = useActionState(classifyFuzeyEnquiry, initialState);
  return <tr>
    <td>{enquiryTime.format(new Date(lead.received))}</td>
    <td><a href={lead.url} target="_blank" rel="noopener noreferrer">{lead.customer} <span className="sr-only">(open in Fuzey)</span></a></td>
    <td>{lead.source}</td>
    <td>
      <form className="import-actions" action={action}>
        <input type="hidden" name="enquiry_id" value={lead.id}/>
        <select name="enquiry_kind" aria-label="Enquiry type" defaultValue={lead.kind} key={lead.kind}>
          <option value="unverified">Needs review</option>
          <option value="sales">Vehicle enquiry</option>
          <option value="service">Service or aftersales</option>
        </select>
        <button type="submit" className="button" disabled={pending}>{pending ? "Saving…" : "Save classification"}</button>
      </form>
      {state.message ? <p className="small" role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null}
    </td>
  </tr>;
}

export function FuzeyReport({ report, start, end, unavailable, review }: {
  report: FuzeySalesBreakdown | null; start: string; end: string; unavailable: boolean; review: FuzeyReviewLead[];
}) {
  const [importState, importAction, importing] = useActionState(importFuzeyEnquiries, initialState);
  const [recordState, recordAction, recording] = useActionState(recordOpenFuzeyEnquiries, initialState);
  const sources = report?.source_counts ?? [];
  const total = sources.reduce((sum, source) => sum + source.leads, 0);

  return <section className="section card section-card" aria-labelledby="fuzey-source-breakdown">
    <div className="section-heading">
      <div>
        <h2 className="section-title" id="fuzey-source-breakdown">Fuzey vehicle enquiries by source</h2>
        <p className="section-description">
          {displayDay(start)} to {displayDay(end)} · Boland Carlow
        </p>
      </div>
      {report ? <strong>{total.toLocaleString("en-IE")} vehicle enquiries</strong> : null}
    </div>
    {unavailable ? <p role="status" className="notice">The Fuzey breakdown is temporarily unavailable.</p> : null}
    {report ? <>
      {sources.length ? <div className="table-scroll">
        <table className="data-table" aria-label="Fuzey 30-day vehicle enquiries by source">
          <thead><tr><th scope="col">Source</th><th scope="col">Vehicle enquiries</th></tr></thead>
          <tbody>{sources.map(({ source, leads }) => <tr key={source}><th scope="row">{source}</th><td>{leads.toLocaleString("en-IE")}</td></tr>)}</tbody>
        </table>
      </div> : <p className="small">No Fuzey vehicle enquiries in this period.</p>}
      <p className="small">{report.unverified.toLocaleString("en-IE")} awaiting review · {report.service.toLocaleString("en-IE")} classified as service or aftersales</p>
    </> : null}
    {review.length ? <details className="mt-4">
      <summary className="cursor-pointer">Review Fuzey enquiries</summary>
      <p className="small mt-3">Count requests about buying, viewing, financing or trading a vehicle. Leave service bookings out.</p>
      <div className="table-scroll">
        <table className="data-table" aria-label="Review imported Fuzey enquiries">
          <thead><tr><th scope="col">Received</th><th scope="col">Enquiry</th><th scope="col">Source</th><th scope="col">Classification</th></tr></thead>
          <tbody>{review.map(lead => <FuzeyReviewRow key={lead.id} lead={lead}/>)}</tbody>
        </table>
      </div>
    </details> : null}
    <details className="mt-4">
      <summary className="cursor-pointer">Record Open inbox enquiries</summary>
      <form className="form-grid mt-3" action={recordAction}>
        <label>Vehicle enquiries
          <textarea name="open_enquiries" required rows={5} maxLength={150000} aria-describedby="open-enquiry-format"/>
        </label>
        <p id="open-enquiry-format" className="small">One enquiry per line. Separate the Dublin date and time (YYYY-MM-DD HH:mm), source, Fuzey inbox or contact link and optional vehicle with tabs.</p>
        <div className="import-actions"><button type="submit" className="button" disabled={recording}>{recording ? "Saving…" : "Record vehicle enquiries"}</button></div>
        {recordState.message ? <p className="notice" role={recordState.status === "error" ? "alert" : "status"}>{recordState.message}</p> : null}
      </form>
    </details>
    <details className="mt-4">
      <summary className="cursor-pointer">Import Fuzey enquiries</summary>
      <form className="form-grid mt-3" action={importAction}>
        <p className="small">Choose a Boland Carlow lead export. New enquiries enter the review list, and previously imported enquiries are recognised automatically.</p>
        <label>Fuzey lead export<input name="fuzey_csv" type="file" accept=".csv,text/csv" required/></label>
        <button type="submit" className="button" disabled={importing}>{importing ? "Importing…" : "Import Fuzey CSV"}</button>
      </form>
      {importState.message ? <p className="notice" role={importState.status === "error" ? "alert" : "status"}>{importState.message}</p> : null}
    </details>
  </section>;
}
