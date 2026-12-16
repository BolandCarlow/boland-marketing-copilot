"use client";

import { useActionState, useState } from "react";
import { ChevronLeft, ChevronRight, RefreshCw, Search, Upload } from "lucide-react";
import { euro, normalize, stockAge, vehicleName, type StockVehicle } from "@/lib/stock/model";
import { DataTable } from "../dashboard-ui";
import { refreshStockReport, uploadStockWorkbook } from "./actions";
import styles from "./stock.module.css";

const initialState = { status: "idle" as const, message: "" };
const pageSize = 20;
const number = new Intl.NumberFormat("en-IE");
const sampleHeaders = "Stock Number,Make,Model,Year,New Used,Trim,Fuel,Transmission,Body Type,Kilometres,Asking Price,Date In Stock,Status,Features";

function FormMessage({ state }: { state: { status: string; message: string } }) {
  return state.message ? <p className={styles.formMessage} data-error={state.status === "error"}
    role={state.status === "error" ? "alert" : "status"}>{state.message}</p> : null;
}

export function StockUpload({ revision }: { revision: string }) {
  const [state, action, pending] = useActionState(uploadStockWorkbook, initialState);
  return <form className={styles.upload} action={action}>
    <input type="hidden" name="revision" value={revision}/>
    <div>
      <label htmlFor="stock-workbook">Stock export (.csv or .xlsx)</label>
      <p>Upload your full Carzone export or stock file. The Carzone import keeps only Boland Carlow ads from the latest report date.</p>
    </div>
    <div className={styles.uploadControls}>
      <input id="stock-workbook" type="file" name="stockWorkbook" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" required/>
      <button className={styles.primaryButton} disabled={pending}>
        <Upload size={16} aria-hidden="true"/>{pending ? "Uploading…" : revision ? "Replace stock list" : "Upload stock"}
      </button>
    </div>
    <a className={styles.link} href={`data:text/csv;charset=utf-8,${encodeURIComponent(sampleHeaders + "\r\n")}`}
      download="boland-stock-list-columns.csv">Download column template</a>
    <FormMessage state={state}/>
  </form>;
}

export function RefreshInsights() {
  const [state, action, pending] = useActionState(refreshStockReport, initialState);
  return <form action={action} className={styles.refresh}>
    <button className={styles.button} disabled={pending}><RefreshCw size={15} aria-hidden="true"/>{pending ? "Refreshing…" : "Refresh insights"}</button>
    <FormMessage state={state}/>
  </form>;
}

export type StockTableRow = Pick<StockVehicle, "key" | "stockNumber" | "registration" | "make" | "model" | "year" | "trim" |
  "condition" | "kilometres" | "askingPrice" | "receivedOn" | "firstSeenOn" | "carzone">;

export function StockTable({ vehicles, today }: { vehicles: StockTableRow[]; today: string }) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const terms = query.trim().split(/\s+/).map(normalize).filter(Boolean);
  const filtered = vehicles.filter(item => {
    const row = normalize(`${vehicleName(item)} ${item.trim} ${item.stockNumber} ${item.registration} ${item.carzone?.adId ?? ""}`);
    return terms.every(term => row.includes(term));
  });
  const last = Math.max(0, Math.ceil(filtered.length / pageSize) - 1);
  const current = Math.min(page, last);
  const from = current * pageSize;
  const rows = filtered.slice(from, from + pageSize);
  return <div className={styles.stockTable}>
    <label className={styles.search}>
      <Search size={16} aria-hidden="true"/>
      <input aria-label="Search stock" placeholder="Search by model, registration or reference" value={query} onChange={event => {
        setQuery(event.target.value);
        setPage(0);
      }}/>
    </label>
    <DataTable label="Current stock">
      <thead><tr><th>Vehicle</th><th>Reference</th><th>Condition</th><th>Mileage</th><th>Age</th><th>Asking price</th></tr></thead>
      <tbody>{rows.length ? rows.map(item => {
        const { days, label } = stockAge(item, today);
        return <tr key={item.key}>
          <th scope="row"><strong>{vehicleName(item)}</strong>{item.trim ? <small className={styles.trim}>{item.trim}</small> : null}</th>
          <td>{item.stockNumber || item.registration || item.carzone?.adId || "—"}</td>
          <td>{item.condition || "—"}</td>
          <td>{item.kilometres == null ? "—" : `${number.format(item.kilometres)} km`}</td>
          <td>{days} days {label}</td>
          <td>{item.askingPrice == null ? "—" : euro.format(item.askingPrice)}</td>
        </tr>;
      }) : <tr><td colSpan={6}>No vehicles match this search.</td></tr>}</tbody>
    </DataTable>
    {filtered.length > 0 ? <div className={styles.pagination}>
      <span>{from + 1}–{Math.min(from + pageSize, filtered.length)} of {filtered.length} vehicles</span>
      <div>
        <button className={styles.button} type="button" aria-label="Previous stock page" disabled={current === 0} onClick={() => setPage(current - 1)}><ChevronLeft size={17} aria-hidden="true"/></button>
        <button className={styles.button} type="button" aria-label="Next stock page" disabled={current === last} onClick={() => setPage(current + 1)}><ChevronRight size={17} aria-hidden="true"/></button>
      </div>
    </div> : null}
  </div>;
}
