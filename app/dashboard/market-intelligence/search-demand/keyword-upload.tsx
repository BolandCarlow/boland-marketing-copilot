"use client";

import { useActionState } from "react";
import { uploadKeywordReport } from "./actions";
import styles from "./search-demand.module.css";

const initialState = { status: "idle" as const, message: "" };

export function KeywordUpload() {
  const [state, action, pending] = useActionState(uploadKeywordReport, initialState);
  return <details className={styles.upload} open={state.status !== "idle" ? true : undefined}>
    <summary>Upload Keyword Planner report</summary>
    <form action={action}>
      <label htmlFor="keyword-report">Historical metrics CSV</label>
      <p className="small">In Keyword Planner, select Ireland and Google Search, then download Plan historical metrics as a CSV.</p>
      <div className={styles.uploadControls}>
        <input type="file" id="keyword-report" name="keywordReport" accept=".csv,text/csv,text/tab-separated-values" required/>
        <button className="button primary" disabled={pending}>{pending ? "Saving…" : "Save report"}</button>
      </div>
      {state.message ? <p role={state.status === "error" ? "alert" : "status"} className={styles.uploadStatus}>{state.message}</p> : null}
    </form>
  </details>;
}
