// api/_lib/driverView.js
// What a driver may see: only their own records. Anything not listed here is left out, so new
// kinds of data stay private until someone adds them on purpose.

module.exports.driverView = function driverView(all, driverId) {
  const settings = all.cos_settings || {};
  const out = {
    cos_settings: {
      segment: settings.segment,
      companyName: settings.companyName,
      onboardingDone: true,
    },
  };
  if (!driverId) return out; // not linked to a driver record yet

  const mine = (id) => String(id) === driverId;
  const own = (key, field) => {
    if (Array.isArray(all[key])) out[key] = all[key].filter((r) => r && mine(r[field]));
  };
  own("cos_drivers", "id");
  own("cos_dispatches", "driverId");
  // A load also holds the broker's rate and the bill, which are the owner's business.
  if (out.cos_dispatches) out.cos_dispatches = out.cos_dispatches.map(({ rate, free, waitRate, stopPay, waitPay, other, extra, invoiceId, ...run }) => run);
  own("cos_payroll", "driverId");
  own("cos_hos_log", "driverId");

  // { "2026-12-27": { 0: [{driverId, driverName, route}], ... }, availability: { driverId: {...} } }
  if (all.cos_schedule_data) {
    const schedule = {};
    Object.entries(all.cos_schedule_data).forEach(([week, days]) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(week)) return;
      schedule[week] = {};
      Object.entries(days || {}).forEach(([day, list]) => {
        if (Array.isArray(list)) schedule[week][day] = list.filter((a) => a && mine(a.driverId));
      });
    });
    out.cos_schedule_data = schedule;
  }
  return out;
};
