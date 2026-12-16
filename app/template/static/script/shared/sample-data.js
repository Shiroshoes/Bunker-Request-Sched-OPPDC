// Sample staff accounts. TODO: delete this file once the real API exists and
// load the accounts from your backend instead (e.g. fetch("/api/accounts")).
// Load after layout.js.

(function () {
  "use strict";

  function when(daysAgo, hour, minute) {
    const d = new Date();
    d.setDate(d.getDate() - daysAgo);
    d.setHours(hour, minute, 0, 0);
    return d;
  }

  // a fresh copy every call, so a page can change it freely
  function accounts() {
    const me = REQ.getUser();
    const staff = (id, letter, role, last, active = true) => ({
      id, first: "Staff", middle: "", last: `Member ${letter}`, suffix: "",
      email: `staff.${letter.toLowerCase()}@gmail.com`,
      role, active, lastSignIn: last,
    });

    return [
      staff("OPPDC-0101", "A", "staff", when(0, 9, 2)),
      staff("OPPDC-0102", "B", "staff", when(2, 16, 30)),
      staff("OPPDC-0103", "C", "manager", when(0, 15, 21)),
      staff("OPPDC-0104", "D", "manager", when(3, 10, 15)),
      {
        id: me.employeeId, first: me.first, middle: me.middle, last: me.last, suffix: me.suffix,
        email: me.email, role: me.role, active: true, lastSignIn: when(0, 8, 40),
      },
      staff("OPPDC-0106", "F", "staff", when(0, 8, 40)),
      staff("OPPDC-0107", "G", "manager", when(18, 14, 10), false),
    ];
  }

  window.REQSample = { accounts };
})();
