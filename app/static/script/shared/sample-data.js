// Accounts stand-in (no sample data). TODO: delete this file once the real API exists and
// load the accounts from your backend instead (e.g. fetch("/api/accounts")).
// Load after layout.js.

(function () {
  "use strict";

  // No sample accounts. Only the signed-in user is listed until accounts load
  // from the backend (GET /api/accounts).
  function accounts() {
    const me = REQ.getUser();
    if (!me) return [];
    return [{
      id: me.employeeId, first: me.first, middle: me.middle, last: me.last, suffix: me.suffix,
      email: me.email, role: me.role, active: true, lastSignIn: new Date(),
    }];
  }

  window.REQSample = { accounts };
})();
