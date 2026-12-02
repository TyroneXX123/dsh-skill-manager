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
  const active = (0, import_react.useRef)(null);
  (0, import_react.useEffect)(() => () => active.current?.abort(), []);
  async function submit(event) {
    event.preventDefault();
    const term = query.trim();
    if (term.length < 2) return;
    active.current?.abort();
    const request = new AbortController();
    active.current = request;
    setSearch({ phase: "loading" });
    try {
      const url = new URL("api/dsh-skill-manager/search", document.baseURI);
      url.searchParams.set("q", term);
      const response = await fetch(url, { signal: request.signal });
      if (!response.ok) throw new Error("Search unavailable");
      const { skills } = await response.json();
      if (active.current === request) setSearch({ phase: "results", skills });
    } catch {
      if (!request.signal.aborted && active.current === request) setSearch({ phase: "error" });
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
        ] })
      ] }, skill.id)) }))
    ] })
  ] });
}
var styles = `
  .dsh-skill-market { padding: 20px; max-width: 52rem; }
  .dsh-skill-market h2 { font-size: 1.35rem; margin: 0 0 1.1rem; }
  .dsh-skill-market form { display: grid; gap: .5rem; }
  .dsh-skill-search-row { display: flex; gap: .6rem; }
  .dsh-skill-search-row input { flex: 1; min-width: 0; }
  .dsh-skill-search-row :is(input, button) {
    font: inherit; color: inherit; background: transparent; border: 1px solid currentColor;
    border-radius: .5rem; padding: .55rem .75rem;
  }
  .dsh-skill-search-row button { cursor: pointer; }
  .dsh-skill-search-row button:disabled { cursor: default; opacity: .45; }
  .dsh-skill-results { list-style: none; margin: 1rem 0 0; padding: 0; }
  .dsh-skill-results li { border-top: 1px solid color-mix(in srgb, currentColor 16%, transparent); padding: .8rem 0; }
  .dsh-skill-results h3 { font-size: 1rem; margin: 0; overflow-wrap: anywhere; }
  .dsh-skill-results p { margin: .35rem 0; overflow-wrap: anywhere; }
  .dsh-skill-results small { opacity: .75; }
`;
return module.exports; } });
