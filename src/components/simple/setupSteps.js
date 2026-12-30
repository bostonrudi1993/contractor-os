// The steps that take a new company from an empty Today to a filled-in one. Each type needs different things.
// Nothing about progress is saved: a step is done when the data it asks for is there.
//
// A step: { id, title, text, done, optional, wait, open }
//   optional = Today works without it
//   wait     = why it can't be opened yet
//   open     = the panel to open, or a function
import { dayRoutes, drives } from "../../routeDay.js";
import { loadsIn } from "../../loads.js";
import { tripsOn } from "../../tripDay.js";

const DATES = [["insuranceExpiry", "Insurance"], ["registration", "Registration"], ["dotInspection", "Inspection"]];

export function setupSteps({ segment, locked, vans, trucks, working, routes, dispatches, settings, D, addTruck }) {
  const otr = segment === "otr", az = segment === "amazon", us = segment === "usps", fx = segment === "fedex";
  const runs = dispatches.filter((d) => d.status !== "cancelled"), first = trucks[0];
  const truck = { id: "truck", title: vans(otr ? "Add your truck" : "Add a truck"), text: vans("A name or number is enough to start."), done: trucks.length > 0, open: addTruck };
  const missing = first && DATES.find(([k]) => !first[k]);
  const papers = {
    id: "papers", title: `Add the dates on ${first ? `${first.name}’s` : vans("your truck’s")} papers`, text: "Insurance, registration and inspection. Today warns you before one runs out.",
    optional: true, done: !!first && !missing, wait: !first && vans("Add a truck first."), open: missing && { form: "date", truck: first.id, k: missing[0], label: missing[1], date: "" },
  };
  // Without daily work in the plan, Today only shows what is about to run out.
  if (locked(otr ? "loads" : "dispatch")) return [truck, papers];
  if (otr) return [
    truck,
    { id: "numbers", title: "Enter your cost per mile", text: "It is used to show what a load leaves you.", optional: true, done: !!settings.loadRules, open: { form: "numbers" } },
    { id: "load", title: "Book your first load", text: "It shows on Today from pickup to delivery.", done: loadsIn(dispatches).length > 0, open: { form: "load" } },
    papers,
  ];
  const drivers = working.filter(drives);
  if (!fx && !az && !us) return [
    truck,
    { id: "person", title: "Add your people", text: "The drivers and helpers on your trucks, with their pay.", done: working.length > 0, open: { form: "person" } },
    { id: "assign", title: first ? `Pick who is on ${first.name}` : "Pick who is on each truck", text: "Then mark the truck Out or Done during the day.", done: runs.some((d) => d.driverId && d.vehicleName), wait: !first ? "Add a truck first." : !working.length && "Add a person first.", open: first && { form: "crew", id: first.id } },
    papers,
  ];
  const assigned = runs.some((d) => d.driverId && d.routeName);
  const person = { id: "person", title: "Add your drivers", text: "Their name and what you pay them.", done: drivers.length > 0, open: { form: "person" } };
  const assign = (word, list, open) => ({
    id: "assign", title: list.length ? `Pick a driver for ${list[0].routeName || list[0].name}` : `Pick a driver for a ${word}`, text: us ? "Then tap when it leaves and when it arrives." : "Then mark the route Out or Done during the day.", done: assigned,
    wait: !drivers.length ? "Add a driver first." : !list.length && (us && routes.length ? "No trip runs on this day. Use the arrows at the top to pick a day that has one." : `Add a ${word} first.`), open: list.length > 0 && open(list[0]),
  });
  const day = az ? dayRoutes(dispatches, D) : us ? tripsOn(dispatches, D, routes) : routes;
  return [
    { ...truck, optional: true }, person,
    az ? { id: "route", title: "Add today’s routes", text: "Paste the list from Amazon, or type one route on each line.", done: day.length > 0 || assigned, open: { form: "paste" } }
      : us ? { id: "route", title: "Add your usual trips", text: "Where each one goes, when it leaves and which days it runs.", done: routes.length > 0, open: { form: "usual" } }
        : { id: "route", title: "Add your routes", text: "You add each one once. It is there every day after that.", done: routes.length > 0, open: { form: "route" } },
    assign(us ? "trip" : "route", day, (r) => (us ? { form: "trip", name: r.name } : { form: "run", route: az ? r.routeName : r.id })),
    papers,
  ];
}

export const needsSetup = (steps) => steps.some((s) => !s.done && !s.optional);
