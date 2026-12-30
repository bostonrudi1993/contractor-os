import { useEffect, useRef } from "react";
import { KEYS, DEFAULT_FILINGS, stor } from "../config/keys.js";

// Load all data from Supabase on mount
export function useDataLoader(db, {
  setCompliance, setVehicles, setDrivers, setMaintenance, setExpenses, setRevenue,
  setRoutes, setContracts, setIncidents, setBrokers, setLoads, setUsers, setCurrentUser,
  setNotifications, setFilings, setPayroll, setFuelLog, setInvoices, setOdometer,
  setTires, setDocuments, setDispatches, setContacts, setHosLog,
  setStopProfitLog, setSettlementLog, setScheduleData, setCoachingLog, setAppearanceLog,
  setDnrLog, setTripSheets, setVanInspectionLog, setBidTracker, setDeadMilesLog, setLoadHistory,
  setWhiteGloveLog, setCalloutLog, setDamageClaims, setFuelCardImports,
  setAssetsList, setDebtList, setPayablesList, setHealthScoreHistory, setScorecardData, setPaySheet,
  setDbLoaded, setLoadError,
}) {
  useEffect(() => {
    let cancelled = false;
    (async () => {
     try {
      const D = KEYS;
      const all = await db.getAll();
      const pick = (key, fallback) => (key in all ? all[key] : fallback);
      const [
        _compliance, _vehicles, _drivers, _maintenance, _expenses, _revenue,
        _routes, _contracts, _incidents, _brokers, _loads, _users, _currentUser,
        _notifications, _filings, _payroll, _fuelLog, _invoices, _odometer,
        _tires, _documents, _dispatches, _contacts, _hosLog,
        _stopProfitLog, _settlementLog, _scheduleData, _coachingLog, _appearanceLog,
        _dnrLog, _tripSheets, _vanInspectionLog, _bidTracker, _deadMilesLog, _loadHistory, _whiteGloveLog,
        _calloutLog, _damageClaims, _fuelCardImports,
        _assetsList, _debtList, _payablesList, _healthScoreHistory,
      ] = [
        pick(D.compliance,  {trucks:[],drivers:[]}),
        pick(D.vehicles,    []),
        pick(D.drivers,     []),
        pick(D.maintenance, []),
        pick(D.expenses,    []),
        pick(D.revenue,     []),
        pick(D.routes,      []),
        pick(D.contracts,   []),
        pick(D.incidents,   []),
        pick(D.brokers,     []),
        pick(D.loads,       []),
        pick(D.users,       []),
        pick(D.currentUser, {id:"owner",name:"Owner",role:"owner",pin:""}),
        pick(D.notifications, []),
        pick(D.filings,     null),
        pick(D.payroll,     []),
        pick(D.fuelLog,     []),
        pick(D.invoices,    []),
        pick(D.odometer,    []),
        pick(D.tires,       []),
        pick(D.documents,   []),
        pick(D.dispatches,  []),
        pick(D.contacts,    []),
        pick(D.hosLog,      []),
        pick(D.stopProfitLog, []),
        pick(D.settlementLog, []),
        pick(D.scheduleData, {}),
        pick(D.coachingLog, []),
        pick(D.appearanceLog, []),
        pick(D.dnrLog, []),
        pick(D.tripSheets, []),
        pick(D.vanInspectionLog, []),
        pick(D.bidTracker, []),
        pick(D.deadMilesLog, []),
        pick(D.loadHistory, []),
        pick(D.whiteGloveLog, []),
        pick(D.calloutLog, []),
        pick(D.damageClaims, []),
        pick(D.fuelCardImports, []),
        pick(D.assetsList, []),
        pick(D.debtList, []),
        pick(D.payablesList, []),
        pick(D.healthScoreHistory, []),
      ];
      if (cancelled) return;
      setCompliance(_compliance);
      setVehicles(_vehicles);
      setDrivers(_drivers);
      setMaintenance(_maintenance);
      setExpenses(_expenses);
      setRevenue(_revenue);
      setRoutes(_routes);
      setContracts(_contracts);
      setIncidents(_incidents);
      setBrokers(_brokers);
      setLoads(_loads);
      setUsers(_users);
      setCurrentUser(_currentUser);
      setNotifications(_notifications);
      if (_filings) {
        const saved = _filings; const merged = [...DEFAULT_FILINGS];
        merged.forEach((f, i) => { const s = saved.find(x => x.id === f.id); if (s) { merged[i] = f.federal ? {...f, ...s, name: f.name} : {...f, ...s}; } });
        saved.filter(s => !DEFAULT_FILINGS.find(f => f.id === s.id)).forEach(s => merged.push(s));
        setFilings(merged);
      }
      setPayroll(_payroll);
      setPaySheet(pick(D.paySheet, []));
      setFuelLog(_fuelLog);
      setInvoices(_invoices);
      setOdometer(_odometer);
      setTires(_tires);
      setDocuments(_documents);
      setDispatches(_dispatches);
      setContacts(_contacts);
      setHosLog(_hosLog);
      setStopProfitLog(_stopProfitLog);
      setSettlementLog(_settlementLog);
      setScheduleData(_scheduleData);
      setCoachingLog(_coachingLog);
      setAppearanceLog(_appearanceLog);
      setDnrLog(_dnrLog);
      setTripSheets(_tripSheets);
      setVanInspectionLog(_vanInspectionLog);
      setBidTracker(_bidTracker);
      setDeadMilesLog(_deadMilesLog);
      setLoadHistory(_loadHistory);
      setWhiteGloveLog(_whiteGloveLog);
      setCalloutLog(_calloutLog);
      setDamageClaims(_damageClaims);
      setFuelCardImports(_fuelCardImports);
      setAssetsList(_assetsList);
      setDebtList(_debtList);
      setPayablesList(_payablesList);
      setHealthScoreHistory(_healthScoreHistory);
      // Scorecards used to live only in this browser. Move them to the cloud once.
      if (D.scorecardData in all) setScorecardData(all[D.scorecardData]);
      else {
        const old = stor.get(D.scorecardData, []);
        if (Array.isArray(old) && old.length) {
          setScorecardData(old);
          db.setLocal(D.scorecardData, old);
          db.save(D.scorecardData).then((ok) => { if (ok) localStorage.removeItem(D.scorecardData); });
        }
      }
      setDbLoaded(true);
     } catch (err) {
      // Leave dbLoaded false: saving stays off, so blanks can't overwrite real data.
      if (!cancelled) setLoadError(err.message || "Could not read your data.");
     }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}

const DEBOUNCE_MS = 1500;

function useDebouncedSave(db, dbLoaded, key, value) {
  const loaded = useRef(false);
  useEffect(() => {
    if (!dbLoaded) return;
    db.setLocal(key, value);
    // The first run is the data we just read. Only save real changes after that.
    if (!loaded.current) { loaded.current = true; return; }
    let t;
    const stop = () => { clearTimeout(t); document.removeEventListener("visibilitychange", onHide); };
    const save = () => { stop(); db.save(key); };
    // Phones can close a page soon after you switch to another app, so save right away then.
    const onHide = () => { if (document.visibilityState === "hidden") save(); };
    t = setTimeout(save, DEBOUNCE_MS);
    document.addEventListener("visibilitychange", onHide);
    return stop;
  }, [value, dbLoaded]);
}

// Save all state to cloud whenever it changes (debounced 1500ms).
// state = { drivers, vehicles, ... } using the names in KEYS. The list never changes length,
// so calling a hook for each one is safe.
export function useDataSaver(db, dbLoaded, state) {
  Object.keys(state).forEach((name) => useDebouncedSave(db, dbLoaded, KEYS[name], state[name]));
}
