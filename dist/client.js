window.__ModuleLoader__.load({ id: "dsh-skill-manager", factory(require) {
        const module = { exports: {} };
        const exports = module.exports;
"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/client.tsx
var client_exports = {};
__export(client_exports, {
  apply: () => apply,
  inject: () => inject
});
module.exports = __toCommonJS(client_exports);
var import_react = require("react");
var import_jsx_runtime = require("react/jsx-runtime");
var slot = "settings.section";
var inject = ["slots"];
function apply(ctx) {
  ctx.slots.inject(slot, () => ctx.slots.register({
    name: slot,
    id: "dsh-skill-manager",
    order: 80,
    label: "\u6280\u80FD\u7BA1\u7406"
  }, SkillSearch));
}
function SkillSearch() {
  const [query, setQuery] = (0, import_react.useState)("");
  const [search, setSearch] = (0, import_react.useState)({ phase: "idle" });
  const [installed, setInstalled] = (0, import_react.useState)(null);
  const [installedReadError, setInstalledReadError] = (0, import_react.useState)(false);
  const [busy, setBusy] = (0, import_react.useState)(null);
  const [checks, setChecks] = (0, import_react.useState)({});
  const [notice, setNotice] = (0, import_react.useState)(null);
  const active = (0, import_react.useRef)(null);
  const activeList = (0, import_react.useRef)(null);
  async function refreshInstalled() {
    activeList.current?.abort();
    const request = new AbortController();
    activeList.current = request;
    setInstalledReadError(false);
    try {
      const response = await fetch(endpoint("managed"), { signal: request.signal });
      if (!response.ok) throw new Error("Installed skills unavailable");
      const { skills } = await response.json();
      if (!request.signal.aborted) setInstalled(skills);
    } catch {
      if (!request.signal.aborted) setInstalledReadError(true);
    }
  }
  (0, import_react.useEffect)(() => {
    void refreshInstalled();
    return () => {
      active.current?.abort();
      activeList.current?.abort();
    };
  }, []);
  async function submit(event) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setSearch({ phase: "loading" });
    try {
      const url = endpoint("search");
      url.searchParams.set("q", term);
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error("Search unavailable");
      const { skills } = await response.json();
      if (active.current === request) setSearch({ phase: "results", skills });
    } catch {
      if (!request.signal.aborted && active.current === request) setSearch({ phase: "error" });
    }
  }
  async function install(skill) {
    if (busy !== null) return;
    setBusy({ id: skill.id, action: "install" });
    setNotice(null);
    const request = (overwriteHash) => post("install", { id: skill.id, overwriteHash });
    try {
      let response = await request();
      if (response.status === 409) {
        const payload2 = await response.clone().json();
        if (payload2.error === "already-installed" && payload2.installed) {
          if (!window.confirm(`\u300C${skill.name}\u300D\u5DF2\u5B89\u88C5\u3002\u8981\u7528 Skills.sh \u7684\u5FEB\u7167\u8986\u76D6\u672C\u673A\u6587\u4EF6\u5417\uFF1F`)) return;
          response = await request(payload2.installed.hash);
        }
      }
      const payload = await response.json();
      if (!response.ok) {
        setNotice({ text: actionError("\u5B89\u88C5", payload.error), error: true });
        return;
      }
      setChecks((current) => ({ ...current, [skill.id]: void 0 }));
      setNotice({ text: `\u5DF2\u5B89\u88C5\u300C${payload.installed?.name ?? skill.name}\u300D\u3002` });
      await refreshInstalled();
    } catch {
      setNotice({ text: "\u5B89\u88C5\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002", error: true });
    } finally {
      setBusy(null);
    }
  }
  async function manage(skill, action) {
    if (busy !== null) return;
    const check = checks[skill.id];
    if (action === "update" && (!check?.available || check.installedHash !== skill.hash)) return;
    const labels = { "check-update": "\u68C0\u67E5\u66F4\u65B0", update: "\u66F4\u65B0", uninstall: "\u5378\u8F7D" };
    const label = labels[action];
    if (action !== "check-update" && !window.confirm(`\u786E\u8BA4${label}\u300C${skill.name}\u300D\uFF1F`)) return;
    setBusy({ id: skill.id, action });
    setNotice(null);
    try {
      const url = endpoint("check-update");
      url.searchParams.set("id", skill.id);
      const response = action === "check-update" ? await fetch(url) : await post(action, {
        id: skill.id,
        confirmed: true,
        installedHash: skill.hash,
        snapshotHash: check?.snapshotHash
      });
      if (!response.ok) {
        const { error } = await response.json();
        setChecks((current) => ({ ...current, [skill.id]: void 0 }));
        setNotice({ text: actionError(label, error), error: true });
        if (error === "install-changed" || error === "not-installed") await refreshInstalled();
        return;
      }
      if (action === "check-update") {
        const info = await response.json();
        if (info.installedHash !== skill.hash) await refreshInstalled();
        setChecks((current) => ({ ...current, [skill.id]: info }));
        return;
      }
      setChecks((current) => ({ ...current, [skill.id]: void 0 }));
      setNotice({ text: `\u5DF2${label}\u300C${skill.name}\u300D\u3002` });
      await refreshInstalled();
    } catch {
      setNotice({ text: `${label}\u8BF7\u6C42\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002`, error: true });
    } finally {
      setBusy(null);
    }
  }
  return /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dsh-skill-market", children: [
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("style", { children: styles }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h2", { children: "\u6280\u80FD\u7BA1\u7406" }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("form", { onSubmit: submit, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("label", { htmlFor: "dsh-skill-query", children: "\u641C\u7D22 Skills.sh" }),
      /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-skill-search-row", children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)(
          "input",
          {
            id: "dsh-skill-query",
            type: "search",
            value: query,
            maxLength: 150,
            placeholder: "\u8F93\u5165\u5173\u952E\u8BCD",
            onChange: (event) => setQuery(event.currentTarget.value)
          }
        ),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "submit", disabled: query.trim().length < 2, children: "\u641C\u7D22" })
      ] })
    ] }),
    notice && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { role: notice.error ? "alert" : "status", children: notice.text }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { "aria-live": "polite", "aria-busy": search.phase === "loading", children: [
      search.phase === "loading" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "\u6B63\u5728\u641C\u7D22\u2026" }),
      search.phase === "error" && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { role: "alert", children: "\u6682\u65F6\u65E0\u6CD5\u8FDE\u63A5 Skills.sh\uFF0C\u8BF7\u91CD\u8BD5\u3002" }),
      search.phase === "results" && (search.skills.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "\u6CA1\u6709\u627E\u5230\u5339\u914D\u7684\u6280\u80FD\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "dsh-skill-results", children: search.skills.map((skill) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { children: /* @__PURE__ */ (0, import_jsx_runtime.jsx)("a", { href: skill.url, target: "_blank", rel: "noreferrer", children: skill.name }) }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: skill.description ?? "\u6682\u65E0\u7B80\u4ECB" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("small", { children: [
          skill.source,
          " \xB7 ",
          skill.installs.toLocaleString(),
          " \u6B21\u5B89\u88C5"
        ] }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { className: "dsh-skill-action", type: "button", disabled: busy !== null, onClick: () => void install(skill), children: busy?.id === skill.id && busy.action === "install" ? "\u6B63\u5728\u5B89\u88C5\u2026" : installed?.some((item) => item.id === skill.id) ? "\u91CD\u65B0\u5B89\u88C5" : "\u5B89\u88C5" })
      ] }, skill.id)) }))
    ] }),
    /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("section", { className: "dsh-skill-local", "aria-label": "\u5DF2\u5B89\u88C5\u7684\u6280\u80FD", "aria-busy": installed === null && !installedReadError, children: [
      /* @__PURE__ */ (0, import_jsx_runtime.jsx)("h3", { children: "\u5DF2\u5B89\u88C5" }),
      installedReadError ? /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("p", { role: "alert", children: [
        "\u8BFB\u53D6\u5DF2\u5B89\u88C5\u6280\u80FD\u5931\u8D25\u3002 ",
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { type: "button", onClick: () => void refreshInstalled(), children: "\u91CD\u8BD5" })
      ] }) : installed === null ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "\u6B63\u5728\u8BFB\u53D6\u2026" }) : installed.length === 0 ? /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: "\u8FD8\u6CA1\u6709\u901A\u8FC7\u672C\u63D2\u4EF6\u5B89\u88C5\u7684\u6280\u80FD\u3002" }) : /* @__PURE__ */ (0, import_jsx_runtime.jsx)("ul", { className: "dsh-skill-results", children: installed.map((skill) => /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("li", { children: [
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("strong", { children: skill.name }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("p", { children: skill.description ?? "\u6682\u65E0\u7B80\u4ECB" }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsx)("small", { children: skill.id }),
        /* @__PURE__ */ (0, import_jsx_runtime.jsxs)("div", { className: "dsh-skill-manage", children: [
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { className: "dsh-skill-action", type: "button", disabled: busy !== null, onClick: () => void manage(skill, "check-update"), children: busy?.id === skill.id && busy.action === "check-update" ? "\u6B63\u5728\u68C0\u67E5\u2026" : "\u68C0\u67E5\u66F4\u65B0" }),
          checks[skill.id]?.available && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { className: "dsh-skill-action", type: "button", disabled: busy !== null, onClick: () => void manage(skill, "update"), children: busy?.id === skill.id && busy.action === "update" ? "\u6B63\u5728\u66F4\u65B0\u2026" : "\u5E94\u7528\u66F4\u65B0" }),
          /* @__PURE__ */ (0, import_jsx_runtime.jsx)("button", { className: "dsh-skill-action", type: "button", disabled: busy !== null, onClick: () => void manage(skill, "uninstall"), children: busy?.id === skill.id && busy.action === "uninstall" ? "\u6B63\u5728\u5378\u8F7D\u2026" : "\u5378\u8F7D" }),
          checks[skill.id] && /* @__PURE__ */ (0, import_jsx_runtime.jsx)("small", { role: "status", children: checks[skill.id]?.available ? "\u6709\u53EF\u7528\u66F4\u65B0" : "\u5DF2\u662F\u6700\u65B0\u7248\u672C" })
        ] })
      ] }, skill.id)) })
    ] })
  ] });
}
function endpoint(path) {
  return new URL(`api/dsh-skill-manager/${path}`, document.baseURI);
}
function post(path, body) {
  return fetch(endpoint(path), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });
}
function actionError(action, code) {
  if (code === "name-conflict") return "\u672C\u673A\u5DF2\u6709\u540C\u540D\u6280\u80FD\uFF0C\u5B89\u88C5\u5DF2\u53D6\u6D88\u3002";
  if (code === "source-unavailable") return "Skills.sh \u627E\u4E0D\u5230\u8BE5\u6280\u80FD\u7684\u53EF\u7528\u5FEB\u7167\u3002";
  if (code === "unsafe-path" || code === "invalid-skill") return "\u6280\u80FD\u5FEB\u7167\u4E0D\u7B26\u5408 DSH \u5B89\u88C5\u8981\u6C42\u3002";
  if (code === "install-changed") return "\u672C\u673A\u5B89\u88C5\u72B6\u6001\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u786E\u8BA4\u3002";
  if (code === "upstream-changed") return "Skills.sh \u7684\u7248\u672C\u5DF2\u53D8\u5316\uFF0C\u8BF7\u91CD\u65B0\u68C0\u67E5\u540E\u518D\u66F4\u65B0\u3002";
  if (code === "not-installed") return "\u672C\u673A\u627E\u4E0D\u5230\u8FD9\u9879\u53D7\u7BA1\u6280\u80FD\u3002";
  if (code === "unavailable") return "\u6682\u65F6\u65E0\u6CD5\u8FDE\u63A5 Skills.sh\uFF0C\u8BF7\u91CD\u8BD5\u3002";
  return `${action}\u5931\u8D25\uFF0C\u8BF7\u91CD\u8BD5\u3002`;
}
var styles = `
  .dsh-skill-market { padding: 20px; max-width: 52rem; }
  .dsh-skill-market h2 { font-size: 1.35rem; margin: 0 0 1.1rem; }
  .dsh-skill-market form { display: grid; gap: .5rem; }
  .dsh-skill-search-row { display: flex; gap: .6rem; }
  .dsh-skill-search-row input { flex: 1; min-width: 0; }
  .dsh-skill-search-row :is(input, button), .dsh-skill-action {
    font: inherit; color: inherit; background: transparent; border: 1px solid currentColor;
    border-radius: .5rem; padding: .55rem .75rem;
  }
  .dsh-skill-search-row button, .dsh-skill-action { cursor: pointer; }
  .dsh-skill-search-row button:disabled, .dsh-skill-action:disabled { cursor: default; opacity: .45; }
  .dsh-skill-action { margin-left: .8rem; }
  .dsh-skill-manage { display: flex; flex-wrap: wrap; align-items: center; gap: .6rem; margin-top: .6rem; }
  .dsh-skill-manage .dsh-skill-action { margin-left: 0; }
  .dsh-skill-local { margin-top: 1.6rem; }
  .dsh-skill-results { list-style: none; margin: 1rem 0 0; padding: 0; }
  .dsh-skill-results li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); padding: .8rem 0; }
  .dsh-skill-results h3 { font-size: 1rem; margin: 0; overflow-wrap: anywhere; }
  .dsh-skill-results p { margin: .35rem 0; overflow-wrap: anywhere; }
  .dsh-skill-results small { opacity: .75; }
`;
return module.exports; } });
