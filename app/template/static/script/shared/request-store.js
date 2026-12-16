// REQSched request data, shared by the Staff, Manager and Admin pages.
//
// This is a stand-in for the real backend. It keeps the requests and the audit
// log in the browser (localStorage) so a request recorded by Staff shows up for
// the Manager, and a released request leaves the Admin's monitoring board.
//
// TODO: when the API exists, replace load()/save()/log() with fetch() calls and
// keep the helper functions (labels, dates, priority) as they are.
// To start over with the sample data, run  REQStore.reset()  in the console.
//
// Load after layout.js.

(function () {
  "use strict";

  const KEY = "reqsched.data";
  const H = 3600000, D = 24 * H;
  let memory = null; // used when localStorage is blocked

  // ---------------- labels ----------------
  const TYPES = [
    { id: "dataset", label: "Dataset" },
    { id: "other", label: "Other data transaction" },
  ];
  const typeLabel = (id) => (TYPES.find((t) => t.id === id) || TYPES[0]).label;

  const OFFICES = [
    "Provincial Agriculture Office", "Provincial Assessor’s Office", "Provincial DRRM Office",
    "Provincial Engineering Office", "Provincial Health Office", "Provincial Social Welfare Office",
    "Provincial Tourism Office", "Provincial Treasurer’s Office",
  ];

  // ---------------- sample data ----------------
  function seed() {
    const t0 = new Date(); t0.setMinutes(0, 0, 0);
    const at = (h) => t0.getTime() + h * H; // hours from now, on the hour
    const mk = (n, office, type, status, dl, recvAgo, extra) => ({
      ref: `OPPDC-2026-${n}`, office, type, status,
      deadline: at(dl), received: at(-recvAgo),
      contact: "", desc: "", sensitive: false,
      timeline: [{ t: at(-recvAgo), text: "Request recorded by Staff" }],
      ...extra,
    });
    const requests = [
      mk("0136", "Provincial Assessor’s Office", "dataset", "On-going", -52, 190, { contact: "Maria Santos", desc: "Land parcel and tax declaration summary per municipality." }),
      mk("0142", "Provincial Health Office", "dataset", "On-going", -30, 150, { contact: "Dr. R. Villanueva", desc: "Barangay-level health facility counts, 2024 to 2026.", sensitive: true }),
      mk("0139", "Provincial Agriculture Office", "dataset", "Pending", 8, 60, { contact: "Eduardo Ramos", desc: "Rice and corn production by municipality for the last 3 cropping seasons." }),
      mk("0144", "Provincial Engineering Office", "other", "Pending", 40, 30, { contact: "Engr. L. Cruz", desc: "Certified copy of the road network map." }),
      mk("0137", "Provincial DRRM Office", "dataset", "On-going", 64, 120, { contact: "Ana Dizon", desc: "Flood-prone area list with population counts." }),
      mk("0145", "Provincial Treasurer’s Office", "other", "Pending", 108, 20, { contact: "J. Mendoza", desc: "Data sharing agreement for the revenue forecasting project." }),
      mk("0141", "Provincial Social Welfare Office", "dataset", "On-going", 156, 100, { contact: "Grace Aquino", desc: "Poverty incidence by municipality." }),
      mk("0143", "Provincial Tourism Office", "dataset", "Pending", 360, 10, { contact: "Carlo Bautista", desc: "Visitor arrivals per tourist site, 2025." }),
      mk("0131", "Provincial Health Office", "dataset", "Complete", -200, 400, {
        file: { name: "health-facilities-2025.xlsx", size: "1.2 MB" }, delivery: "link", releasedAt: at(-210), releasedBy: "Manager", message: "Your requested dataset is ready.",
        timeline: [
          { t: at(-400), text: "Request recorded by Staff" },
          { t: at(-300), text: "Reviewed and scheduled by Manager" },
          { t: at(-299), text: "Status set to On-going" },
          { t: at(-210), text: "Data released by Manager via secure download link" },
          { t: at(-209), text: "Status set to Complete" },
        ],
      }),
      mk("0128", "Provincial Engineering Office", "other", "Complete", -300, 500, {
        file: { name: "bridge-inventory.pdf", size: "3.4 MB" }, delivery: "email", releasedAt: at(-310), releasedBy: "Manager",
        timeline: [
          { t: at(-500), text: "Request recorded by Staff" },
          { t: at(-310), text: "Data released by Manager via official email" },
          { t: at(-309), text: "Status set to Complete" },
        ],
      }),
      mk("0125", "Provincial Agriculture Office", "dataset", "Complete", -420, 600, {
        file: { name: "crop-calendar.csv", size: "0.4 MB" }, delivery: "hand", releasedAt: at(-430), releasedBy: "Manager",
        timeline: [
          { t: at(-600), text: "Request recorded by Staff" },
          { t: at(-430), text: "Data released by Manager via hand-over" },
          { t: at(-429), text: "Status set to Complete" },
        ],
      }),
    ];
    const audit = [
      { t: at(-209), user: "Manager", role: "Data Release", action: "Status set to Complete", record: "OPPDC-2026-0131" },
      { t: at(-210), user: "Manager", role: "Data Release", action: "Released data", record: "OPPDC-2026-0131" },
      { t: at(-299), user: "Manager", role: "Review & Scheduling", action: "Status set to On-going", record: "OPPDC-2026-0131" },
      { t: at(-190), user: "Staff", role: "Receiving", action: "Recorded new request", record: "OPPDC-2026-0136" },
      { t: at(-150), user: "Staff", role: "Receiving", action: "Recorded new request", record: "OPPDC-2026-0142" },
      { t: at(-60), user: "Staff", role: "Receiving", action: "Recorded new request", record: "OPPDC-2026-0139" },
      { t: at(-30), user: "Staff", role: "Receiving", action: "Recorded new request", record: "OPPDC-2026-0144" },
      { t: at(-20), user: "Staff", role: "Receiving", action: "Recorded new request", record: "OPPDC-2026-0145" },
    ];
    return { requests, audit };
  }

  // ---------------- load / save ----------------
  function load() {
    let data = null;
    try { data = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) { data = memory; }
    if (!data || !Array.isArray(data.requests)) { data = seed(); save(data); }
    return data;
  }
  function save(data) {
    memory = data;
    try { localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { /* storage blocked: memory only */ }
    return data;
  }
  function reset() { try { localStorage.removeItem(KEY); } catch (e) { /* ignore */ } memory = null; return load(); }

  // add a line to the audit log (newest first)
  function log(data, user, role, action, record) {
    data.audit.unshift({ t: Date.now(), user, role, action, record });
  }

  function nextRef(data) {
    const max = data.requests.reduce((m, r) => Math.max(m, parseInt(String(r.ref).split("-").pop(), 10) || 0), 0);
    return `OPPDC-2026-${String(max + 1).padStart(4, "0")}`;
  }

  // ---------------- dates ----------------
  const pad = (n) => String(n).padStart(2, "0");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateShort = (t) => { const d = new Date(t); return `${MON[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`; };
  const time12 = (t) => new Date(t).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const when = (t) => `${dateShort(t)} · ${time12(t)}`;
  const ymd = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const hm = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const parseDT = (date, time) => new Date(`${date}T${time || "00:00"}`).getTime();

  // ---------------- time left and priority ----------------
  // Urgent: overdue or 1 day or less. High: 2 to 3 days. Medium: 4 to 7. Low: more than 7.
  // (the same rules as the Admin board and the Help page)
  const left = (r) => r.deadline - Date.now();
  function fmtLeft(ms) {
    const over = ms < 0, a = Math.abs(ms);
    const d = Math.floor(a / D), h = Math.floor((a % D) / H), m = Math.floor((a % H) / 60000);
    const t = d >= 2 ? `${d}d ${h}h` : `${Math.floor(a / H)}h ${m}m`;
    return over ? `Overdue by ${t}` : `${t} left`;
  }
  function level(r, modeOverride) {
    const ms = left(r), mode = modeOverride || r.priorityMode || "auto";
    let l = ms <= D ? "Urgent" : ms <= 3 * D ? "High" : ms <= 7 * D ? "Medium" : "Low";
    if (mode === "urgent") l = "Urgent";
    else if (mode === "notUrgent" && l === "Urgent") l = "High";
    return l;
  }
  const priorityPill = (l) => `<span class="pill ${l.toLowerCase()}"><i></i>${l}</span>`;
  const statusPill = (s) => `<span class="pill ${s === "On-going" ? "ongoing" : s === "Complete" ? "complete" : "pending"}"><i></i>${s}</span>`;

  window.REQStore = {
    TYPES, OFFICES, typeLabel,
    load, save, reset, log, nextRef,
    dateShort, time12, when, ymd, hm, parseDT,
    left, fmtLeft, level, priorityPill, statusPill,
  };
})();
