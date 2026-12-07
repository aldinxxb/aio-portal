import { useEffect, useRef, useState } from "react";
import {
  getDatasets,
  getMethod,
  getChains,
  getOptions,
  recommend,
  type Dataset,
  type Draft,
  type MethodProfile,
  type Recommendation,
  type RecommendRequest,
  type Chain,
  type ChainRecommendation,
  type Licence,
} from "./api";
import DataEntry, { type DataState } from "./components/DataEntry";
import type { DataItem } from "./dataApi";
import Credits from "./components/Credits";
import EntryCards, { type Entry } from "./components/EntryCards";
import OntologyEntry from "./components/OntologyEntry";
import FilterBar from "./components/FilterBar";
import Reasoning from "./components/Reasoning";
import MethodCard from "./components/MethodCard";
import OpenDataLayer from "./components/OpenDataLayer";
import SearchBar from "./components/SearchBar";
import SummaryGraph from "./components/SummaryGraph";
import SetupEntry, { type SetupState } from "./components/SetupEntry";
import type { SetupRequest } from "./setupApi";
import Wizard, { type WizardStart } from "./components/Wizard";
import Answer from "./components/Answer";
import Home from "./components/Home";
import More from "./components/More";
import { CompareAll } from "./components/Popup";
import Valley, { EMPTY_VIEW, type ValleyView } from "./components/Valley";
import { setExpert, useExpert } from "./view";
import StudyBridge from "./components/StudyBridge";
import type { Go } from "./searchIndex";
import WorkflowSection from "./components/WorkflowSection";
import { CHALLENGE_STEPS, DATA_STEPS, SOFTWARE_STEPS } from "./steps";
import {
  addressOf, ago, dropDraft, fullSetupRequest, isHome, loadDraft, readAddress, saveDraft, writeAddress, type Draft as SavedDraft,
} from "./share";

// The Water Challenge results as kept in the address: the answers and how to name them.
type ChallengeState = { answers: Draft; labels: Record<string, string>; licence?: Licence; software?: string | null; focus?: string | null };


// The wizard answers of Entry 1 in the shape the backend expects (a URR).
function toRequest(draft: Draft): RecommendRequest {
  return {
    challenge: draft.challenge ?? "",
    processes: draft.processes ?? [],
    available_variables: draft.available_variables ?? [],
    scales: draft.scales ?? [],
    time_steps: draft.time_steps ?? [],
    data_time_step: draft.data_time_step,
    objective: draft.objective,
    entity: draft.entity,
    drivers: draft.drivers ?? [],
    outputs: draft.outputs ?? [],
  };
}

export default function App() {
  // The portal opens where the address says (a shared link, a reload), else on the start page.
  const start = useRef(readAddress());
  const [entry, setEntry] = useState<Entry | null>(isHome() ? null : start.current.entry);   // null: the start page
  const expert = useExpert();
  const [view, setView] = useState<ValleyView>(EMPTY_VIEW);
  const [comparing, setComparing] = useState(false);              // the pop-up comparing every workflow       // what the valley shows
  const [editing, setEditing] = useState(false);           // the answers of the study, being changed
  const ontologyTerm = useRef<string | null>(start.current.term);
  // the study an entry starts from: a link, a reload or a resumed draft
  const [saved, setSaved] = useState<unknown | null>(start.current.state);
  // an unfinished study of this entry, offered back when the address holds none
  const [resume, setResume] = useState<SavedDraft | null>(() =>
    isHome() || start.current.state || start.current.entry === "ontology" ? null : loadDraft(start.current.entry));
  const current = useRef<unknown | null>(start.current.state);   // the entry's study, as last reported
  const diagnosisState = useRef<unknown | null>(start.current.diagnosis);   // the open diagnosis, as last reported
  const pushedDiagnosis = useRef(false);                         // opened here (back works) or from a link
  const [copied, setCopied] = useState(false);
  const [wizardStart, setWizardStart] = useState<WizardStart | null>(null);   // the challenge questions, partly answered
  const ontologyQuery = useRef<string | null>(null);                            // a search to run in the ontology page
  const [run, setRun] = useState(0);                       // bumped to restart the wizard
  const [answers, setAnswers] = useState<Draft | null>(null);
  const [labels, setLabels] = useState<Record<string, string>>({});
  const [result, setResult] = useState<Recommendation | null>(null);
  const [profiles, setProfiles] = useState<MethodProfile[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [chains, setChains] = useState<ChainRecommendation | null>(null);   // recommended workflows
  const [licence, setLicence] = useState<Licence>(null);                    // software licence filter
  const [chainSoftware, setChainSoftware] = useState<string | null>(null);  // the software the user works in
  const [handover, setHandover] = useState<SetupRequest | null>(null);      // a workflow sent to the diagnosis
  const [focus, setFocus] = useState<string | null>(null);         // the workflow the summary focuses on
  // A workflow's diagnosis opened from the results. The results stay mounted (hidden), so
  // coming back finds them as they were: filters, opened cards, focus; the scroll is restored.
  const [adjusting, setAdjusting] = useState<SetupRequest | null>(() =>
    fullSetupRequest((start.current.diagnosis as { request?: unknown } | null)?.request));
  const [adjustRun, setAdjustRun] = useState(0);
  const savedScroll = useRef(0);
  const adjustingRef = useRef(!!start.current.diagnosis);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState(false);       // the open data catalogue, slid in from the right

  const lastRequest = useRef(0);   // only the answer to the latest request is shown

  async function handleFinish(draft: Draft, readable: Record<string, string>, which: Entry | null = entry) {
    const mine = ++lastRequest.current;
    const latest = () => mine === lastRequest.current;
    setAnswers(draft);
    setLabels(readable);
    setLoading(true);
    setError(null);
    try {
      if (which === "software") {
        let ids = draft.methods ?? [];
        if (ids.length === 0) {
          // no preference: take every method of the software
          const all = await getOptions("method", draft);
          ids = all.filter((o) => o.enabled).map((o) => o.id);
        }
        const found = await Promise.all(ids.map(getMethod));
        if (latest()) setProfiles(found);
      } else if (which === "challenge") {
        const found = await recommend(toRequest(draft));
        if (latest()) setResult(found);
      }
    } catch (e) {
      if (latest()) setError(String(e));
    } finally {
      if (latest()) setLoading(false);
    }
  }

  // ---- the address -------------------------------------------------------------------------
  // An entry reports its study on every change: it goes to the address (no new history step)
  // and, once there is something to keep, to the draft of that entry.
  const entryRef = useRef(entry);
  entryRef.current = entry;
  function report(which: Entry, state: unknown | null, summary: string) {
    if (which !== entryRef.current) return;
    current.current = state;
    writeAddress(addressOf(which, state, adjustingRef.current ? diagnosisState.current : null));
    if (summary) {
      saveDraft(which, state, summary);
      setResume(null);    // a new study replaces the one offered back
    }
  }
  function reportDiagnosis(state: unknown) {
    if (!adjustingRef.current) return;
    diagnosisState.current = state;
    if (entryRef.current && entryRef.current !== "ontology") writeAddress(addressOf(entryRef.current, current.current, state));
  }

  // Restore Water Challenge results from a link or a draft: the answers are asked again.
  function restoreChallenge(state: unknown) {
    const st = state as ChallengeState | null;
    if (!st?.answers?.challenge) return false;
    setLicence(st.licence ?? null);
    setChainSoftware(st.software ?? null);
    setFocus(st.focus ?? null);
    handleFinish(st.answers, st.labels ?? {}, "challenge");
    return true;
  }

  // A filter was changed or removed on the results page: same request, new answers.
  function changeFilters(draft: Draft, extraLabels: Record<string, string>) {
    setFocus(null);    // the focused workflow may no longer be in the list
    handleFinish(draft, { ...labels, ...extraLabels });
  }

  // Clicking an entry card (even the selected one) starts that flow from scratch.
  // "Check and adjust this workflow": the chain goes to the Modeling Approach diagnosis with the
  // study already described here (challenge, goal, outputs, data in hand). One engine judges both.
  function adjust(chain: Chain) {
    if (!answers) return;
    const reference = chain.kind === "reference";
    const request: SetupRequest = {
      setup: {
        software: chainSoftware,
        reference_chain: reference ? chain.id : null,
        // always the full list of methods: a later change (swap, leave out) edits this list
        methods: chain.steps.map((s) => s.method.id),
        roles: reference ? {} : Object.fromEntries(chain.steps.map((s) => [s.method.id, s.roles.map((r) => r.id)])),
      },
      context: {
        challenge: answers.challenge ?? null,
        objective: answers.objective ?? null,
        intent: null,
        scenario: null,
        outputs: answers.outputs ?? [],
        output_step: answers.time_steps?.[0] ?? null,
        entity: answers.entity ?? null,
      },
      data: (answers.available_variables ?? []).map((variable) => ({
        variable, source: "own" as const, dataset: null, step: answers.data_time_step ?? null, resolution_m: null,
      })),
    };
    openDiagnosis(request);
  }

  // "Open its diagnosis" from the Start-from-data entry: the study described there.
  function adjustFromData(chain: Chain, study: { challenge: string; objective: string | null; outputs: string[]; data: DataItem[] }) {
    const reference = chain.kind === "reference";
    openDiagnosis({
      setup: {
        software: null,
        reference_chain: reference ? chain.id : null,
        methods: chain.steps.map((s) => s.method.id),
        roles: reference ? {} : Object.fromEntries(chain.steps.map((s) => [s.method.id, s.roles.map((r) => r.id)])),
      },
      context: {
        challenge: study.challenge, objective: study.objective, intent: null, scenario: null,
        outputs: study.outputs, output_step: null, entity: null,
      },
      data: study.data.map((d) => ({
        variable: d.variable, source: d.source, dataset: d.dataset, step: d.step, resolution_m: null,
      })),
    });
  }

  function openDiagnosis(request: SetupRequest) {
    savedScroll.current = window.scrollY;
    adjustingRef.current = true;
    setAdjusting(request);
    setAdjustRun((n) => n + 1);
    diagnosisState.current = { step: request.context.objective ? 3 : 1, request };
    pushedDiagnosis.current = true;
    // a new history step: the browser's back button comes back to the results
    window.history.pushState({ aio: "diagnosis" }, "", window.location.pathname + window.location.search
      + addressOf(entryRef.current!, current.current, diagnosisState.current));
    window.scrollTo({ top: 0 });
  }

  // "Back to the results": the history step when there is one, else (a diagnosis opened from a link) directly
  function leaveDiagnosis() {
    if (pushedDiagnosis.current) { window.history.back(); return; }
    closeDiagnosis();
    writeAddress(addressOf(entryRef.current!, current.current));
  }

  function closeDiagnosis() {
    adjustingRef.current = false;
    pushedDiagnosis.current = false;
    diagnosisState.current = null;
    setAdjusting(null);
    // after the results are shown again, put the page where it was
    requestAnimationFrame(() => requestAnimationFrame(() => window.scrollTo({ top: savedScroll.current })));
  }

  // Back, forward, or a link opened while the portal is open: follow the address.
  function followAddress() {
    if (isHome()) { if (entryRef.current) home(false); return; }
    const found = readAddress();
    if (found.entry === "ontology") {
      // the ontology page follows its own terms; from another entry, open it on that term
      if (entryRef.current !== "ontology") { ontologyTerm.current = found.term; open("ontology", null); setResume(null); }
      return;
    }
    const same = found.entry === entryRef.current
      && addressOf(found.entry, found.state) === addressOf(found.entry, current.current);
    // another study (a link pasted in an open portal): open it, and its diagnosis if the link has one
    if (!same) open(found.entry, found.state);
    const shown = adjustingRef.current ? addressOf(found.entry, null, diagnosisState.current) : null;
    const wanted = found.diagnosis ? addressOf(found.entry, null, found.diagnosis) : null;
    if (!wanted) {
      if (adjustingRef.current) closeDiagnosis();
    } else if (wanted !== shown) {
      const request = fullSetupRequest((found.diagnosis as { request?: unknown }).request);
      if (request) {
        adjustingRef.current = true;
        diagnosisState.current = found.diagnosis;
        setAdjusting(request);
        setAdjustRun((n) => n + 1);
        writeAddress(addressOf(found.entry, current.current, found.diagnosis));
      }
    }
  }
  const follow = useRef(followAddress);
  follow.current = followAddress;

  // the challenge results of a link or a reload are asked once the page is up
  useEffect(() => {
    if (start.current.entry === "challenge" && start.current.state) restoreChallenge(start.current.state);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onHash = () => follow.current();
    window.addEventListener("hashchange", onHash);
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setCatalogue(false); };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("hashchange", onHash);
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  useEffect(() => {
    const onBack = () => follow.current();
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  // Clicking an entry tab (even the selected one) starts that flow from scratch; an unfinished
  // study of that entry is offered back.
  function choose(next: Entry) {
    if (next === "ontology") ontologyTerm.current = null;
    ontologyQuery.current = null;
    open(next, null);
    setResume(next === "ontology" ? null : loadDraft(next));
  }

  function resumeDraft() {
    if (!resume || !entry) return;
    open(entry, resume.state);
    setResume(null);
  }

  function discardDraft() {
    if (entry) dropDraft(entry);
    setResume(null);
  }

  async function copyLink() {
    const link = window.location.href;
    let done = false;
    try {
      await navigator.clipboard.writeText(link);
      done = true;
    } catch {
      // no clipboard access (http page, embedded view): copy from a hidden field instead
      const field = document.createElement("textarea");
      field.value = link;
      field.setAttribute("readonly", "");
      field.style.position = "fixed";
      field.style.opacity = "0";
      document.body.appendChild(field);
      field.select();
      try { done = document.execCommand("copy"); } catch { done = false; }
      field.remove();
    }
    if (!done) { window.prompt("Copy this link:", link); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  // A suggestion of the search or an example of the start page: open its entry already filled in.
  function goTo(go: Go) {
    setResume(null);
    if (go.kind === "data") open("data", go.state);
    else if (go.kind === "setup") open("software", go.state);
    else if (go.kind === "results") open("challenge", go.state);
    else if (go.kind === "challenge") {
      open("challenge", null);
      setWizardStart({ draft: go.draft, labels: go.labels, preselect: go.preselect });
    } else {
      ontologyTerm.current = null;
      ontologyQuery.current = go.query;
      if (window.location.hash !== "#/ontology") window.location.hash = "/ontology";
      open("ontology", null);
    }
    window.scrollTo({ top: 0 });
  }

  // the start page: what was being done stays in its draft
  function home(push = true) {
    setResume(null);
    clear(null);
    if (push && !isHome()) window.history.pushState(null, "", window.location.pathname + window.location.search);
    window.scrollTo({ top: 0 });
  }

  // open an entry, empty or on a study (from a link or a draft)
  function open(next: Entry, state: unknown | null) {
    // from the start page, a history step: the browser's back button returns to it
    if (!entryRef.current && next !== "ontology") {
      window.history.pushState(null, "", window.location.pathname + window.location.search + addressOf(next, state));
    }
    if (next === "ontology") {
      if (!window.location.hash.startsWith("#/ontology")) window.location.hash = "/ontology";
    } else {
      writeAddress(addressOf(next, state));
    }
    clear(next, state);
    if (next === "challenge" && state) restoreChallenge(state);
  }

  // forget the study on screen and show an entry (or the start page)
  function clear(next: Entry | null, state: unknown | null = null) {
    current.current = state;
    entryRef.current = next;
    setWizardStart(null);
    setEditing(false);
    setSaved(state);
    pushedDiagnosis.current = false;
    diagnosisState.current = null;
    setHandover(null);
    adjustingRef.current = false;
    setAdjusting(null);
    setFocus(null);
    lastRequest.current++;   // forget any answer still on its way
    setLoading(false);
    setEntry(next);
    setRun((n) => n + 1);
    setAnswers(null);
    setResult(null);
    setProfiles([]);
    setError(null);
    setLicence(null);
    setChainSoftware(null);
  }

  const text = (id: string) => labels[id] ?? id;
  // The data layer lists open datasets for what the focused workflow (else the first one) still needs.
  const shownChain = chains?.chains.find((c) => c.id === focus) ?? chains?.chains[0] ?? null;
  const wanted = shownChain
    ? [...new Set(shownChain.inputs.filter((i) => i.state !== "have").map((i) => i.id))].sort()
    : [];
  const wantedKey = wanted.join(",");

  // Ask the backend which open datasets provide that data.
  useEffect(() => {
    if (!wantedKey) {
      setDatasets([]);
      return;
    }
    let cancelled = false;
    getDatasets(wantedKey.split(","))
      .then((found) => {
        if (!cancelled) setDatasets(found);
      })
      .catch(() => {
        if (!cancelled) setDatasets([]);
      });
    return () => {
      cancelled = true;
    };
  }, [wantedKey]);
  // The recommended workflows (chains of methods) follow the answers and the licence filter.
  useEffect(() => {
    if (entry !== "challenge" || !result || !answers) {
      setChains(null);
      return;
    }
    let cancelled = false;
    getChains({ ...toRequest(answers), licence, software: chainSoftware })
      .then((found) => {
        if (!cancelled) setChains(found);
      })
      .catch(() => {
        if (!cancelled) setChains({ note: null, templates: [], chains: [] });
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result, licence, chainSoftware]);
  // the Water Challenge results go to the address once answered (the wizard itself is not kept)
  useEffect(() => {
    if (entry !== "challenge") return;
    if (!answers) { if (!loading) report("challenge", null, ""); return; }
    const ids = new Set(Object.values(answers).flat().filter((x): x is string => typeof x === "string"));
    const named = Object.fromEntries(Object.entries(labels).filter(([id]) => ids.has(id)));
    report("challenge", { answers, labels: named, licence, software: chainSoftware, focus } satisfies ChallengeState,
           `${labels[answers.challenge ?? ""] ?? answers.challenge ?? ""} · results`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry, JSON.stringify(answers), licence, chainSoftware, focus]);

  const steps =
    entry === "challenge" ? CHALLENGE_STEPS : entry === "software" ? SOFTWARE_STEPS : DATA_STEPS;
  const filters = answers !== null && (
    <FilterBar steps={steps.filter((x) => !x.skipWhen?.(answers))} answers={answers} text={text} onChange={changeFilters} />
  );
  const restart = entry !== null && (
    <div className="actions">
      <button className="btn" onClick={() => (entry === "challenge" ? home() : choose(entry))}>
        Start again
      </button>
    </div>
  );

  // the valley stands behind the start page and the results of a water problem
  // every workflow side by side: a pop-up opened from a card beside the simpler one
  const compareAll = (tile: boolean) => chains && (
    <CompareAll count={chains.chains.length} hint="software, licence and inputs, side by side" tile={tile} inline={!tile}
                open={comparing} onOpen={setComparing}>
              <WorkflowSection
                chains={chains}
                licence={licence}
                onLicence={setLicence}
                software={chainSoftware}
                onSoftware={setChainSoftware}
                onAdjust={adjust}
              />
    </CompareAll>
  );
  const onStage = !entry || (entry === "challenge" && answers !== null && !adjusting);

  return (
    <>
      {/* one slim bar: the logo leads to the start page */}
      <header className="topbar">
        <div className="topbar-in">
          <button className="topbar-logo" onClick={() => home()} title="Start page">
            <img src="/aio-logo.png" alt="AIO – Agir et Innover pour l'Eau: start page" />
          </button>
          <EntryCards selected={entry ?? "challenge"} onChoose={(next) => (next === "challenge" ? home() : choose(next))} />
          {entry && <SearchBar onGo={goTo} />}
          <div className="topbar-tools">
            <button className={entry === "ontology" ? "on" : ""} onClick={() => choose("ontology")}>Ontology</button>
            <button aria-expanded={catalogue} onClick={() => setCatalogue(!catalogue)}>Open data</button>
            {entry && <button onClick={copyLink} title="Copy a link to this page as it is now">
              <span aria-live="polite">{copied ? "Link copied" : "Share"}</span>
            </button>}
            <button className="view-switch" role="switch" aria-checked={expert} onClick={() => setExpert(!expert)}
                    title="Show method names, parameters and how each rule was judged">
              <i aria-hidden="true" />Expert view
            </button>
          </div>
        </div>
      </header>

      {onStage && <Valley view={view} />}
      <main className={`page${entry === "ontology" || adjusting ? " wide" : ""}${onStage ? " over-valley" : " land"}`}>
        {resume && entry && entry !== "ontology" && !adjusting && (
          <div className="resume-bar" role="status">
            <span><strong>Continue where you left off?</strong> <span className="muted">Your last study here, {ago(resume.saved)}: {resume.summary}</span></span>
            <span className="resume-actions">
              <button className="btn btn-primary" onClick={resumeDraft}>Resume</button>
              <button className="link-btn" onClick={discardDraft}>Discard</button>
            </span>
          </div>
        )}

        {!entry && <Home onView={setView} onStart={(next) => { choose(next); setResume(null); }} onGo={goTo} onResume={(which, state) => open(which, state)} />}

        {/* left: the entry · right: the open data layer. "Start from data" has its own open data
            page and a large map, so it takes the whole width. */}
        <div className="full">
        <div className="split-main">
        {entry === "ontology" && <OntologyEntry key={`onto-${run}`} initial={ontologyTerm.current} initialQuery={ontologyQuery.current} />}

        {/* Modeling Approach: its own flow (set-up, study, data, diagnosis and improvements) */}
        {entry === "software" && (
          <SetupEntry key={`setup-${run}`} initial={handover} saved={saved as SetupState | null} onGo={goTo}
                      onState={(state, summary) => report("software", state, summary)} />
        )}

        {entry === "data" && (
          <div hidden={!!adjusting}>
            <DataEntry key={`data-${run}`} onAdjust={adjustFromData} initial={saved as DataState | null} onGo={goTo}
                       onState={(state, summary) => report("data", state, summary)} />
          </div>
        )}

        {entry === "challenge" && answers === null && (
          <Wizard key={`${entry}-${run}`} steps={steps.filter((s) => !s.refine)} onFinish={handleFinish} initial={wizardStart} />
        )}

        {entry === "software" && answers !== null && (
          <section className="panel">
            <div className="panel-head">
              <div>
                <h2 className="panel-title">Methods you can run in {text(answers.software ?? "")}</h2>
                <p className="panel-sub">
                  {profiles.length} method(s). Open one to add your data, see where the rest can come
                  from, and combine it with other methods.
                </p>
              </div>
            </div>
            {filters}
            {loading && <p className="muted">Loading method details…</p>}
            {error && <p className="error">{error}</p>}
            <div className="results-scroll">
            {profiles.map((p) => (
              <MethodCard key={p.id} profile={p} software={answers.software} />
            ))}
            </div>
            {restart}
          </section>
        )}

        {/* a workflow's diagnosis, opened from the results: "back" returns to them as they were */}
        {(entry === "challenge" || entry === "data") && adjusting && (
          <>
            <div className="back-bar">
              <button className="btn" onClick={leaveDiagnosis}>Back to the results</button>
            </div>
            <SetupEntry key={`adjust-${adjustRun}`} initial={adjusting}
                        saved={diagnosisState.current && (diagnosisState.current as SetupState).request
                          ? { ...(diagnosisState.current as SetupState), request: adjusting } : null}
                        onState={reportDiagnosis} />
          </>
        )}

        {entry === "challenge" && answers !== null && (
          <div hidden={!!adjusting}>
          <div className="qbar">
            <span className="qbar-text">
              <strong>{text(answers.challenge ?? "")}</strong>
              {[answers.objective, ...(answers.outputs ?? []), ...(answers.drivers ?? []), ...(answers.available_variables ?? [])]
                .filter((id): id is string => !!id).map((id) => <span key={id}>{text(id)}</span>)}
            </span>
            <button className="link-btn" aria-expanded={editing} onClick={() => setEditing(!editing)}>{editing ? "Done" : "Edit"}</button>
          </div>
          {editing && <div className="qbar-edit">{filters}{restart}</div>}
          {(loading || (result && !chains)) && <p className="muted answer-wait">Looking for the right workflow…</p>}
          {error && <p className="error">{error}</p>}

          {result && chains && (
            <Answer key={JSON.stringify([answers, licence, chainSoftware])} chains={chains.chains} onAdjust={adjust} onView={setView}
                    challenge={answers.challenge} output={answers.outputs?.[0] ?? null}
                    best={chains.chains.find((c) => c.status === "runnable") ?? null}
                    outputs={(answers.outputs ?? []).map(text)}
                    beside={chains.chains.length > 0 && compareAll(true)} />
          )}
          {result && chains && chains.chains.length === 0 && compareAll(false)}
          {result && chains && (
            <More title="How the portal got there" hint="what you asked, the rules it sets, the methods and data that follow" startOpen>
              <Reasoning result={result} />
              <SummaryGraph result={result} chains={chains.chains} focus={focus} onFocus={setFocus}
                            challenge={text(answers.challenge ?? "")} />
            </More>
          )}
          {result && (
            <StudyBridge from="challenge" onGo={goTo} study={{
              challenge: answers.challenge ? { id: answers.challenge, label: text(answers.challenge) } : null,
              objective: answers.objective ? { id: answers.objective, label: text(answers.objective) } : null,
              outputs: (answers.outputs ?? []).map((id) => ({ id, label: text(id) })),
              data: (answers.available_variables ?? []).map((id) => ({ variable: { id, label: text(id) }, step: answers.data_time_step ?? null })),
            }} />
          )}
          </div>
        )}
        </div>

        </div>

      </main>
      <Credits />

      {/* the open data catalogue: always one click away, without taking room from the pages */}
      {catalogue && <div className="drawer-backdrop" onClick={() => setCatalogue(false)} />}
      <div className={`drawer${catalogue ? " open" : ""}`} aria-hidden={!catalogue} inert={!catalogue} role="dialog" aria-label="Open data catalogue">
        <button className="drawer-close" onClick={() => setCatalogue(false)} title="Close (Esc)">×</button>
        <OpenDataLayer
          datasets={entry === "challenge" ? datasets : []}
          scope={entry === "challenge" && shownChain ? `for what “${shownChain.label}” still needs` : null}
          nothingMissing={wanted.length === 0}
        />
      </div>
    </>
  );
}