/**
 * dsh-connection-manager — browser half.
 *
 * One tab on the official Plugins page: 「能力面」. It answers "who put this
 * tool / command / prompt section / route / UI slot into my session" and lets
 * the user switch a single row off without touching the rest of its bundle.
 *
 * Transport: same-origin fetch to the host half mounted at /plugin-console.
 * Only `react` and `react-dom` are required from the platform module table, so
 * a DSH upgrade that reshuffles client packages cannot break this bundle.
 */

window.__ModuleLoader__.load({
  id: "dsh-connection-manager",
  factory: (require) => {
    var module = { exports: {} };
    var exports = module.exports;

    const React = require("react");
    const h = React.createElement;
    const { useCallback, useEffect, useMemo, useRef, useState } = React;

    const SLOT_ID = "console";
    const PANEL_ID = "connections";
    const ENDPOINT = "/plugin-console";
    const KIND_ORDER = ["tool", "command", "prompt", "route", "slot"];

    const isZh =
      typeof navigator !== "undefined" && /^zh/i.test(String(navigator.language || ""));

    const TEXT = {
      tab: isZh ? "能力面" : "Surfaces",
      title: isZh ? "插件能力面" : "Plugin capability surfaces",
      subtitle: isZh
        ? "看清每一行插件往会话里塞了什么：工具、命令、提示词段、路由、UI 槽位。停用只影响这一行。"
        : "See what each plugin row puts into the session — tools, commands, prompt sections, routes and UI slots. Switching one off affects that row only.",
      refresh: isZh ? "重新扫描" : "Rescan",
      export: isZh ? "导出 JSON" : "Export JSON",
      search: isZh ? "搜索能力、模块或行 id…" : "Search a capability, module or row id…",
      all: isZh ? "全部" : "All",
      tool: isZh ? "工具" : "Tools",
      command: isZh ? "命令" : "Commands",
      prompt: isZh ? "提示词段" : "Prompt sections",
      route: isZh ? "路由" : "Routes",
      slot: isZh ? "UI 槽位" : "UI slots",
      bundles: isZh ? "插件" : "Plugins",
      rows: isZh ? "行" : "rows",
      enabled: isZh ? "启用" : "On",
      disabled: isZh ? "已停用" : "Off",
      failed: isZh ? "加载失败" : "Failed",
      pending: isZh ? "等待中" : "Pending",
      turnOff: isZh ? "停用" : "Turn off",
      turnOn: isZh ? "启用" : "Turn on",
      confirmOff: isZh ? "确认停用？" : "Confirm?",
      copy: isZh ? "复制 id" : "Copy id",
      copied: isZh ? "已复制" : "Copied",
      detail: isZh ? "来源" : "Source",
      noHit: isZh ? "未扫到静态注册点" : "No static registration found",
      loading: isZh ? "正在读取插件树…" : "Reading the plugin tree…",
      empty: isZh ? "没有匹配结果" : "Nothing matches",
      errorTitle: isZh ? "读取失败" : "Could not read",
      retry: isZh ? "重试" : "Retry",
      staticNote: isZh
        ? "能力来自静态扫描：运行时拼接出来的名字扫不到；显示的是该行声明的注册点，不代表当前一定生效。"
        : "Surfaces come from a static scan: names computed at runtime are invisible, and a declared registration does not prove the row is live.",
      rowsOf: isZh ? "行" : "rows",
      capabilities: isZh ? "项能力" : "surfaces",
      official: isZh ? "官方" : "Official",
      thirdParty: isZh ? "第三方" : "Third-party",
      failNote: isZh ? "该行加载失败，详情见诊断" : "This row failed to load",
      emptySurfaces: isZh ? "这一行没有扫到能力" : "No surface found in this row",
      filterHint: isZh ? "按能力类型筛选" : "Filter by surface kind",
      presets: isZh ? "Agent 预设" : "Agent presets",
      presetDefault: isZh ? "默认" : "default",
      presetBroken: isZh ? "组合读不出来" : "composition unreadable",
      conditional: isZh ? "按条件挂载" : "Conditional",
      showOff: isZh ? "含本层已停用" : "Include off rows",
      offCount: isZh ? "行停用" : "rows off",
      offRow: isZh ? "本层停用" : "off here",
      presetNote: isZh
        ? "应用层停用不等于会话里没有：模型可见的工具通常由 Agent 预设按会话挂载，上面这一区才是真正面向模型的那份组合。预设里的行属于组合声明，不能在应用层单独关。"
        : "Off at the app layer does not mean gone from a session: model-facing tools are usually mounted per session by an Agent preset, and that composition is the section above. Preset rows are declarations and cannot be switched off from the app layer.",
      appLayer: isZh ? "应用层" : "App layer",
      copyEntry: isZh ? "复制 entry" : "Copy entry",
      builtInReadOnly: isZh ? "内置 · 只读" : "Built-in · read-only",
      builtInNote: isZh
        ? "内置插件的行只读：它们构成应用本身，关掉会让 profile 起不来。要从这里管理，请先在「插件管理」里看已安装的插件。"
        : "Rows of built-in plugins are read-only: they make up the app, and closing one can stop the profile from booting.",
      showEmptyRows: (count) => (isZh ? `显示 ${count} 行没有能力的行` : `Show ${count} rows without surfaces`),
      hideEmptyRows: (count) => (isZh ? `收起 ${count} 行没有能力的行` : `Hide ${count} rows without surfaces`),
    };

    const KIND_LABEL = {
      tool: TEXT.tool,
      command: TEXT.command,
      prompt: TEXT.prompt,
      route: TEXT.route,
      slot: TEXT.slot,
    };

    const KIND_COLOR = {
      tool: "var(--dsw-alias-state-business-primary, #3b6ef5)",
      command: "var(--dsw-alias-state-success-primary, #12a150)",
      prompt: "var(--dsw-alias-state-warn-primary, #c27c0e)",
      route: "var(--dsw-alias-link, #3b6ef5)",
      slot: "var(--dsw-alias-label-secondary, #6b7280)",
    };

    let stylesInjected = false;
    function ensureStyles() {
      if (stylesInjected || typeof document === "undefined") return;
      stylesInjected = true;
      const style = document.createElement("style");
      style.setAttribute("data-dsh-plugin-console", "");
      style.textContent = `
.dsh-console-search{position:relative;margin:0 0 10px;max-width:520px}
.dsh-console-search-box{display:flex;align-items:center;gap:6px;border:1px solid var(--dsw-alias-border-secondary,#d8dbe0);border-radius:8px;background:var(--dsw-alias-bg-primary,#fff);padding:0 8px;height:30px}
.dsh-console-search-box:focus-within{border-color:var(--dsw-alias-state-business-primary,#3b6ef5)}
.dsh-console-search-icon{color:var(--dsw-alias-label-tertiary,#8a9099);font-size:13px}
.dsh-console-search-box input{flex:1;border:0;outline:0;background:transparent;font:inherit;font-size:12.5px;color:inherit;height:100%}
.dsh-console-search-clear{border:0;background:transparent;color:var(--dsw-alias-label-tertiary,#8a9099);cursor:pointer;font-size:14px;line-height:1;padding:2px}
.dsh-console-search-panel{position:absolute;z-index:40;left:0;right:0;top:34px;background:var(--dsw-alias-bg-elevated,#fff);border:1px solid var(--dsw-alias-border-secondary,#dde1e6);border-radius:10px;box-shadow:0 10px 28px rgba(15,23,42,.14);padding:6px;max-height:420px;overflow:auto}
.dsh-console-search-group{padding:4px 6px 2px;font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-console-search-row{display:flex;align-items:center;gap:8px;width:100%;border:0;background:transparent;text-align:left;padding:6px 8px;border-radius:6px;cursor:pointer;font:inherit;color:inherit}
.dsh-console-search-row:hover,.dsh-console-search-row[data-active="true"]{background:var(--dsw-alias-bg-secondary,#f3f5f8)}
.dsh-console-search-row b{font-weight:600;font-size:12.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-console-search-row span{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);white-space:nowrap}
.dsh-console-search-empty{padding:10px;font-size:12px;color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-console-panel{height:100%;overflow:auto;padding:26px 32px 48px;box-sizing:border-box;color:var(--dsw-alias-label-primary,#1f2329)}
.dsh-console-panel-head{margin:0 0 10px}
.dsh-console-panel-title{margin:0;font-size:20px;font-weight:600;letter-spacing:.01em}
.dsh-console-panel-intro{margin:6px 0 0;font-size:12.5px;color:var(--dsw-alias-label-tertiary,#8a9099);max-width:72ch}
.dsh-console-rail-icon{display:block}
.dsh-surface{color:var(--dsw-alias-label-primary,#1f2329);font:13px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;padding:2px 2px 24px;box-sizing:border-box}
.dsh-surface *{box-sizing:border-box}
.dsh-surface-head{display:flex;align-items:flex-start;gap:12px;flex-wrap:wrap;margin:4px 0 12px}
.dsh-surface-head h3{margin:0;font-size:15px;font-weight:600;letter-spacing:.01em}
.dsh-surface-sub{margin:4px 0 0;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:12px;max-width:62ch}
.dsh-surface-actions{margin-left:auto;display:flex;gap:8px;flex-wrap:wrap}
.dsh-btn{appearance:none;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary,#1f2329);border-radius:8px;padding:4px 10px;font:inherit;font-size:12px;cursor:pointer;transition:background .12s,border-color .12s}
.dsh-btn:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.04))}
.dsh-btn[disabled]{opacity:.5;cursor:default}
.dsh-switch{appearance:none;border:0;background:none;padding:2px;cursor:pointer;display:inline-flex;align-items:center}
.dsh-switch-track{position:relative;display:block;width:30px;height:18px;border-radius:999px;background:var(--dsw-alias-border-secondary,#cfd3dc);transition:background .16s}
.dsh-switch-knob{position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;background:#fff;box-shadow:0 1px 2px rgba(16,24,40,.22);transition:transform .16s}
.dsh-switch.is-on .dsh-switch-track{background:var(--dsw-alias-state-success-primary,#12a150)}
.dsh-switch.is-on .dsh-switch-knob{transform:translateX(12px)}
.dsh-switch[disabled]{opacity:.45;cursor:not-allowed}
.dsh-btn-danger{color:var(--dsw-alias-state-error-primary,#d1242f);border-color:var(--dsw-alias-border-l3,rgba(0,0,0,.16))}
.dsh-btn-ghost{border-color:transparent;background:transparent;padding:3px 6px}
.dsh-stats{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 12px}
.dsh-chip{display:inline-flex;align-items:center;gap:5px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:999px;padding:2px 9px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#5b6169);background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-chip b{font-weight:600;color:var(--dsw-alias-label-primary,#1f2329);font-variant-numeric:tabular-nums}
.dsh-chip .dsh-dot{width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.7}
.dsh-controls{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin:0 0 10px}
.dsh-actions-row{display:flex;gap:8px;align-items:center;margin:0 0 8px}
.dsh-search{flex:1 1 220px;min-width:180px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));background:var(--dsw-alias-bg-base,#fff);color:inherit;border-radius:8px;padding:5px 9px;font:inherit;font-size:12.5px;outline:none}
.dsh-search:focus{border-color:var(--dsw-alias-state-business-primary,#3b6ef5)}
.dsh-seg{display:inline-flex;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.12));border-radius:9px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-seg button{appearance:none;border:0;background:transparent;color:var(--dsw-alias-label-secondary,#5b6169);font:inherit;font-size:12px;padding:4px 9px;cursor:pointer;white-space:nowrap}
.dsh-seg button[data-on="true"]{background:var(--dsw-alias-bg-layer-3,rgba(0,0,0,.06));color:var(--dsw-alias-label-primary,#1f2329);font-weight:600}
.dsh-list{display:flex;flex-direction:column;gap:8px}
.dsh-pkg{border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:10px;background:var(--dsw-alias-bg-layer-1,#fff);overflow:hidden}
.dsh-pkg-head{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:pointer;user-select:none}
.dsh-pkg-head:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.03))}
.dsh-caret{width:12px;flex:0 0 12px;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:10px;transition:transform .12s}
.dsh-caret[data-open="true"]{transform:rotate(90deg)}
.dsh-pkg-name{font-weight:600;font-size:12.5px;word-break:break-all}
.dsh-pkg-meta{color:var(--dsw-alias-label-tertiary,#8a9099);font-size:11.5px;margin-left:auto;white-space:nowrap}
.dsh-badge{font-size:10.5px;line-height:1;padding:2px 6px;border-radius:5px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));color:var(--dsw-alias-label-secondary,#5b6169);white-space:nowrap}
.dsh-badge-off{color:var(--dsw-alias-label-tertiary,#8a9099);border-style:dashed}
.dsh-badge-fail{color:var(--dsw-alias-state-error-primary,#d1242f);border-color:currentColor}
.dsh-badge-live{color:var(--dsw-alias-state-success-primary,#12a150);border-color:currentColor}
.dsh-mg-bar{display:flex;flex-wrap:wrap;gap:8px;align-items:center;margin:12px 0 4px}
.dsh-mg-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:10px;align-items:start;padding:9px 10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05))}
.dsh-mg-row:first-child{border-top:0}
.dsh-mg-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.02))}
.dsh-mg-title{display:flex;gap:6px;align-items:center;flex-wrap:wrap;font-size:13px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329);word-break:break-all}
.dsh-mg-meta{margin-top:3px;font-size:11px;line-height:1.7;color:var(--dsw-alias-label-tertiary,#8a9099);word-break:break-all}
.dsh-mg-meta em{font-style:normal;color:var(--dsw-alias-label-secondary,#5b6169)}
.dsh-mg-side{display:flex;gap:6px;align-items:center;flex-wrap:wrap;justify-content:flex-end}
.dsh-console-nav{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:2px 0 8px}
.dsh-scope-note{flex:1 1 100%;margin:0 2px 0;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:11px;line-height:1.55}
.dsh-layout-seg{margin-left:auto}
.dsh-list[data-layout="grid"]{display:grid;grid-template-columns:repeat(auto-fill,minmax(310px,1fr));gap:8px;align-items:stretch}
.dsh-list[data-layout="grid"] .dsh-card{display:grid;grid-template-columns:28px minmax(0,1fr) auto;grid-template-rows:auto auto;column-gap:8px;row-gap:5px;align-items:start;height:auto;padding:9px 10px}
.dsh-list[data-layout="grid"] .dsh-card-main{grid-column:2;grid-row:1;min-width:0}
.dsh-list[data-layout="grid"] .dsh-card-switch{grid-column:3;grid-row:1;justify-self:end;align-self:start}
.dsh-list[data-layout="grid"] .dsh-card-head{flex-wrap:wrap;row-gap:3px}
.dsh-list[data-layout="grid"] .dsh-card-name{flex:1 1 100%;white-space:normal;overflow:visible;text-overflow:clip;word-break:break-all}
.dsh-list[data-layout="grid"] .dsh-card-actions{grid-column:1 / -1;justify-content:flex-end;flex-wrap:wrap}
.dsh-list[data-layout="grid"] .dsh-card-desc{white-space:normal;overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;line-height:1.45}
.dsh-card{display:flex;gap:10px;align-items:center;padding:7px 10px;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:9px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-card:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.02))}
.dsh-card-main{flex:1 1 auto;min-width:0}
.dsh-card-head{display:flex;gap:6px;align-items:center;min-width:0}
.dsh-card-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-border-l3,rgba(0,0,0,.2));flex:0 0 auto}
.dsh-card-dot[data-on="true"]{background:var(--dsw-alias-state-success-primary,#12a150)}
.dsh-card-mark{position:relative;width:28px;height:28px;flex:0 0 auto}
.dsh-icon{position:relative;display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:8px;overflow:hidden;background:linear-gradient(135deg,#4f7df3,#7c5cfc)}
.dsh-icon[data-kind="builtin"]{background:linear-gradient(135deg,#374151,#6b7280)}
.dsh-icon[data-kind="skill"]{background:linear-gradient(135deg,#7c5cfc,#b36bff)}
.dsh-icon[data-kind="mcp"]{background:linear-gradient(135deg,#0e9f6e,#34d399)}
.dsh-icon[data-kind="agent"]{background:linear-gradient(135deg,#d97706,#f59e0b)}
.dsh-icon-letter{font-size:12px;font-weight:700;line-height:1;color:#fff;letter-spacing:0}
.dsh-icon img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;background:#fff}
.dsh-card-status{position:absolute;right:-2px;bottom:-2px;width:8px;height:8px;border-radius:50%;border:1.5px solid var(--dsw-alias-bg-layer-1,#fff);background:var(--dsw-alias-border-l3,rgba(0,0,0,.2))}
.dsh-card-status[data-on="true"]{background:var(--dsw-alias-state-success-primary,#12a150)}
.dsh-card-name{font-size:12.5px;font-weight:600;color:var(--dsw-alias-label-primary,#1f2329);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-card-ver{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);white-space:nowrap}
.dsh-card-desc{margin-top:2px;font-size:11.5px;line-height:1.4;color:var(--dsw-alias-label-secondary,#5b6169);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dsh-card-actions{flex:0 0 auto;display:flex;gap:4px;align-items:center}
.dsh-card-switch{flex:0 0 auto}
.dsh-btn-xs{padding:2px 7px;font-size:11.5px;border-radius:7px}
.dsh-sim{display:flex;flex-direction:column;gap:6px;max-height:46vh;overflow:auto;margin:4px 0 6px}
.dsh-sim-item{border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:8px;padding:6px 8px}
.dsh-sim-head{display:flex;gap:6px;align-items:center;min-width:0}
.dsh-sim-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;color:var(--dsw-alias-label-primary,#1f2329);word-break:break-all}
.dsh-sim-desc{margin-top:2px;font-size:11px;line-height:1.45;color:var(--dsw-alias-label-secondary,#5b6169)}
.dsh-sim-link{margin-left:auto;font-size:11px;color:var(--dsw-alias-state-business-primary,#3b6ef5);text-decoration:none;white-space:nowrap}
.dsh-switch{position:relative;width:30px;height:17px;border-radius:9px;border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.16));background:var(--dsw-alias-bg-layer-3,rgba(0,0,0,.06));cursor:pointer;padding:0;flex:0 0 auto}
.dsh-switch[data-on="true"]{background:var(--dsw-alias-state-success-primary,#12a150);border-color:transparent}
.dsh-switch i{position:absolute;top:2px;left:2px;width:11px;height:11px;border-radius:50%;background:#fff;transition:left .14s ease}
.dsh-switch[data-on="true"] i{left:15px}
.dsh-switch[disabled]{opacity:.45;cursor:default}
.dsh-mg-detail{padding:10px 12px 14px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));background:var(--dsw-alias-bg-layer-1,#fbfbfc)}
.dsh-mg-facts{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:4px 18px;font-size:11.5px;line-height:1.7}
.dsh-mg-fact{display:flex;gap:8px;min-width:0}
.dsh-mg-fact b{flex:0 0 auto;font-weight:500;color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-mg-fact span{color:var(--dsw-alias-label-secondary,#5b6169);word-break:break-all}
.dsh-mg-sect{margin-top:10px;font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-mg-block{margin-top:8px;font-size:12px;color:var(--dsw-alias-label-secondary,#5b6169);line-height:1.7}
.dsh-mg-rows{margin-top:4px;border:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));border-radius:8px;overflow:hidden;background:var(--dsw-alias-bg-layer-1,#fff);max-height:280px;overflow-y:auto}
.dsh-mg-rowline{display:flex;gap:8px;align-items:center;padding:5px 9px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05));font-size:11.5px}
.dsh-mg-rowline:first-child{border-top:0}
.dsh-mg-rowline code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-primary,#1f2329);word-break:break-all}
.dsh-mg-rowline .dsh-mg-grow{flex:1 1 auto;min-width:0}
.dsh-danger-zone{margin-top:12px;padding-top:10px;border-top:1px dashed var(--dsw-alias-border-l2,rgba(0,0,0,.12));display:flex;gap:8px;flex-wrap:wrap}
.dsh-notice{margin:8px 0 0;padding:7px 10px;border-radius:8px;font-size:12px;line-height:1.6;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-notice[data-kind="ok"]{color:var(--dsw-alias-state-success-primary,#12a150);border-color:currentColor}
.dsh-notice[data-kind="warn"]{color:var(--dsw-alias-state-warn-primary,#c27c0e);border-color:currentColor}
.dsh-notice[data-kind="err"]{color:var(--dsw-alias-state-error-primary,#d1242f);border-color:currentColor}
.dsh-overlay{position:fixed;inset:0;z-index:80;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.42)}
.dsh-dialog{width:min(540px,calc(100vw - 32px));max-height:calc(100vh - 80px);overflow:auto;border-radius:12px;padding:16px 18px;background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 16px 48px rgba(0,0,0,.22)}
.dsh-dialog h3{margin:0 0 6px;font-size:14px;color:var(--dsw-alias-label-primary,#1f2329)}
.dsh-dialog p{margin:0 0 8px;font-size:12px;line-height:1.7;color:var(--dsw-alias-label-secondary,#5b6169)}
.dsh-dialog ul{margin:4px 0 10px;padding-left:18px;font-size:12px;line-height:1.8;color:var(--dsw-alias-label-secondary,#5b6169)}
.dsh-dialog-actions{display:flex;justify-content:flex-end;gap:8px;margin-top:6px}
.dsh-btn-primary{background:var(--dsw-alias-state-business-primary,#3b6ef5);border-color:transparent;color:#fff}
.dsh-btn-primary:hover{background:var(--dsw-alias-state-business-primary,#3b6ef5);opacity:.9}
.dsh-btn-success{background:var(--dsw-alias-state-success-primary,#12a150);border-color:transparent;color:#fff}
.dsh-btn-success:hover{background:var(--dsw-alias-state-success-primary,#12a150);opacity:.9}
.dsh-btn-updatable{color:var(--dsw-alias-state-success-primary,#12a150);border-color:currentColor}
.dsh-ver{display:flex;align-items:center;gap:8px;padding:5px 0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05));font-size:12px}
.dsh-ver:first-child{border-top:0}
.dsh-ver code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.dsh-rows{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06))}
.dsh-rows{max-height:560px;overflow:auto}
.dsh-more-rows{display:block;width:100%;padding:6px 10px;border:0;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05));background:transparent;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:11px;text-align:left;cursor:pointer}
.dsh-more-rows:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.02));color:var(--dsw-alias-label-secondary,#6b7280)}
.dsh-legend{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.dsh-legend-item{display:inline-flex;gap:4px;align-items:center}
.dsh-dot{width:7px;height:7px;border-radius:2px;display:inline-block}
.dsh-row{display:flex;gap:8px;align-items:flex-start;padding:7px 10px;border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.05))}
.dsh-row:first-child{border-top:0}
.dsh-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.02))}
.dsh-row-main{flex:1 1 auto;min-width:0}
.dsh-row-id{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11.5px;word-break:break-all;color:var(--dsw-alias-label-primary,#1f2329)}
.dsh-row-mod{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);word-break:break-all;margin-top:1px}
.dsh-tags{display:flex;gap:4px;flex-wrap:wrap;margin-top:5px}
.dsh-tag{font-size:10.5px;line-height:1.5;padding:1px 6px;border-radius:5px;border:1px solid currentColor;background:color-mix(in srgb, currentColor 8%, transparent);max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-tag-more{color:var(--dsw-alias-label-tertiary,#8a9099);border-color:var(--dsw-alias-border-l3,rgba(0,0,0,.14));background:transparent}
.dsh-row-side{flex:0 0 auto;display:flex;gap:4px;align-items:center;padding-top:1px}
.dsh-detail{margin:0 10px 9px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.03));font-size:11.5px;color:var(--dsw-alias-label-secondary,#5b6169)}
.dsh-detail dl{display:grid;grid-template-columns:auto 1fr;gap:3px 10px;margin:0}
.dsh-detail dt{color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-detail dd{margin:0;word-break:break-all;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px}
.dsh-hits{margin:7px 0 0;padding:0;list-style:none;display:flex;flex-direction:column;gap:3px}
.dsh-hit{display:flex;gap:6px;align-items:baseline;word-break:break-all}
.dsh-hit code{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;color:var(--dsw-alias-label-primary,#1f2329)}
.dsh-hit span{color:var(--dsw-alias-label-tertiary,#8a9099);font-size:10.5px}
.dsh-diag{margin:6px 0 0;color:var(--dsw-alias-state-error-primary,#d1242f);white-space:pre-wrap;word-break:break-word}
.dsh-empty{padding:28px 12px;text-align:center;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:12.5px}
.dsh-note{margin:14px 0 0;color:var(--dsw-alias-label-tertiary,#8a9099);font-size:11px;line-height:1.6}
.dsh-flat{display:flex;flex-direction:column;gap:6px}
.dsh-flat-item{display:flex;gap:8px;align-items:flex-start;border:1px solid var(--dsw-alias-border-l2,rgba(0,0,0,.1));border-radius:9px;padding:7px 10px;background:var(--dsw-alias-bg-layer-1,#fff)}
.dsh-flat-name{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;word-break:break-all}
.dsh-flat-sub{font-size:11px;color:var(--dsw-alias-label-tertiary,#8a9099);word-break:break-all;margin-top:1px}
.dsh-kicker{font-size:10.5px;letter-spacing:.04em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#8a9099)}
.dsh-toggle{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--dsw-alias-label-secondary,#5b6169);cursor:pointer;user-select:none}
.dsh-toggle input{accent-color:var(--dsw-alias-state-business-primary,#3b6ef5)}
.dsh-presets{display:flex;flex-direction:column;gap:8px;margin-bottom:4px}
.dsh-preset{border:1px solid var(--dsw-alias-border-l3,rgba(0,0,0,.14));border-radius:10px;background:var(--dsw-alias-bg-layer-2,rgba(0,0,0,.02));overflow:hidden}
.dsh-preset-head{display:flex;align-items:center;gap:8px;padding:8px 10px;cursor:pointer;user-select:none}
.dsh-preset-name{font-weight:600;font-size:12.5px}
.dsh-preset-rows{border-top:1px solid var(--dsw-alias-border-l1,rgba(0,0,0,.06));padding:2px 0}
.dsh-preset-row{display:flex;gap:8px;align-items:flex-start;padding:5px 10px;font-size:11.5px}
.dsh-preset-row:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(0,0,0,.02))}
.dsh-preset-mod{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;word-break:break-all;flex:1 1 auto;min-width:0}
.dsh-pre{margin:8px 0 0;padding:8px 10px;max-height:320px;overflow:auto;border-radius:8px;background:var(--dsw-alias-bg-layer-2,#f6f7f8);font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:11px;line-height:1.45;white-space:pre-wrap;word-break:break-all}
.dsh-section-label{font-size:10.5px;letter-spacing:.06em;text-transform:uppercase;color:var(--dsw-alias-label-tertiary,#8a9099);margin:6px 2px 0}
`;
      document.head.appendChild(style);
    }

    function fmtBytes(bytes) {
      if (!bytes) return "0 B";
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
      return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
    }

    function shortModule(name) {
      const text = String(name || "");
      return text.replace(/^@deepseek-ai\//, "");
    }

    /** Official means shipped by the DSH project, not merely "selected by the template". */
    function isOfficial(pkg) {
      return Boolean(pkg.official) || String(pkg.name || "").startsWith("@deepseek-ai/");
    }

    function stateOf(row) {
      if (row.fiberPhase === "failed") return { label: TEXT.failed, cls: "dsh-badge-fail" };
      if (!row.enabled) return { label: TEXT.offRow, cls: "dsh-badge-off" };
      if (row.fiberPhase === "pending" || row.fiberPhase === "loading") {
        return { label: TEXT.pending, cls: "dsh-badge" };
      }
      return { label: TEXT.enabled, cls: "dsh-badge-live" };
    }

    function allCapabilities(packages) {
      const items = [];
      for (const pkg of packages) {
        for (const row of pkg.rows) {
          for (const kind of KIND_ORDER) {
            for (const hit of row.scan?.surfaces?.[kind] ?? []) {
              items.push({ kind, hit, row, pkg });
            }
          }
        }
      }
      return items;
    }


    const MTEXT = {
      tab: isZh ? "连接管理" : "Connections",
      title: isZh ? "连接管理" : "Connections",
      subtitle: isZh
        ? "插件、技能、MCP、智能体统一入口：装配类动作仍走各自的官方服务。"
        : "Plugins, skills, MCP and Agent presets in one entry; writes still go through their official services.",
      globalSearch: isZh ? "搜插件、技能、MCP、智能体，或直接说类型" : "Search plugins, skills, MCP, agents — or a section name",
      searchEmpty: isZh ? "没有匹配。试试「技能」「内置」「MCP」这类说法。" : "Nothing matched. Try a section word such as skills, built-in or MCP.",
      searchJump: isZh ? "跳转" : "Open",
      panelIntro: isZh
        ? "只管理已经装好的连接：用户装的与系统自带的各成一套清单，系统侧默认只读。"
        : "Manage what is already installed: user-installed and system-shipped connections stay in separate lists; the system side is read-only by default.",
      refresh: isZh ? "刷新" : "Refresh",
      viewList: isZh ? "列表" : "List",
      viewGrid: isZh ? "网格" : "Grid",
      layoutLabel: isZh ? "视图" : "View",
      snapshot: isZh ? "打快照" : "Snapshot",
      snapshots: isZh ? "快照" : "Snapshots",
      search: isZh ? "搜索插件名或简介…" : "Search name or description…",
      all: isZh ? "全部" : "All",
      on: isZh ? "已启用" : "On",
      off: isZh ? "已停用" : "Off",
      broken: isZh ? "异常" : "Broken",
      updatable: isZh ? "可更新" : "Updatable",
      plugins: isZh ? "插件" : "plugins",
      enabled: isZh ? "启用" : "on",
      disabled: isZh ? "停用" : "off",
      failedRows: isZh ? "异常行" : "failed rows",
      removable: isZh ? "可卸载" : "removable",
      detail: isZh ? "详情" : "Details",
      hide: isZh ? "收起" : "Fold",
      rows: isZh ? "行" : "rows",
      size: isZh ? "体积" : "Size",
      deps: isZh ? "依赖" : "Deps",
      source: isZh ? "来源" : "Source",
      dir: isZh ? "目录" : "Directory",
      version: isZh ? "版本" : "Version",
      official: isZh ? "官方" : "Official",
      thirdParty: isZh ? "第三方" : "Third-party",
      available: isZh ? "安装形态" : "Availability",
      updateMode: isZh ? "更新方式" : "Update",
      overrides: isZh ? "覆盖的内置行" : "Overrides",
      installScripts: isZh ? "安装脚本" : "Install scripts",
      checkUpdate: isZh ? "检查更新" : "Check updates",
      update: isZh ? "更新" : "Update",
      updating: isZh ? "更新中…" : "Updating…",
      uninstall: isZh ? "卸载" : "Uninstall",
      copyDir: isZh ? "复制目录" : "Copy path",
      turnOn: isZh ? "启用" : "Enable",
      turnOff: isZh ? "停用" : "Disable",
      noDesc: isZh ? "未提供功能简介" : "No description",
      noZh: isZh ? "暂无中文简介" : "No Chinese description",
      similar: isZh ? "搜同款" : "Similar",
      similarTitle: (name) => (isZh ? `和 ${name} 同类的插件` : `Plugins like ${name}`),
      similarLead: isZh
        ? "来自 npm registry 的同类候选，按名称与简介的相关度排序；已装的会标出来。这里只做参考，安装仍走官方入口。"
        : "Registry candidates ranked by name and description overlap. Installed ones are marked; installing stays with the official entry.",
      similarNone: isZh ? "没搜到同类插件" : "No similar plugin found",
      similarRefused: isZh ? "搜不到：registry 无法访问或超时" : "Search failed: registry unreachable",
      installedBadge: isZh ? "已装" : "installed",
      close: isZh ? "关闭" : "Close",
      updateMore: (count) => (isZh ? `另有 ${count} 个更新版本，取最新的这一个` : `${count} more versions available; newest picked`),
      updateLead: (from, to) => `v${from ?? "—"} → v${to}`,
      rowOff: isZh ? "本层停用" : "off",
      rowOn: isZh ? "启用" : "on",
      loading: isZh ? "正在读取已装插件…" : "Reading installed plugins…",
      empty: isZh ? "没有匹配的插件" : "No plugin matches",
      emptyManaged: isZh ? "还没有通过 dsh plugin add 安装的插件" : "Nothing installed with dsh plugin add yet",
      hiddenNote: (bundles, rows) =>
        isZh
          ? `另有 ${bundles} 个内置插件（${rows} 行）在「内置插件」页单独管理：开关带风险确认，改前打快照。`
          : `${bundles} built-in plugins (${rows} rows) live on their own page, behind confirmation and a snapshot.`,
      noManager: isZh ? "这个运行环境没有可管理的 profile，管理动作不可用。" : "No manageable profile in this deployment.",
      busy: isZh ? "处理中…" : "Working…",
      cancel: isZh ? "取消" : "Cancel",
      confirm: isZh ? "确认" : "Confirm",
      uninstallTitle: (name) => (isZh ? `卸载 ${name}？` : `Uninstall ${name}?`),
      uninstallLead: isZh ? "卸载会改动当前 profile，先看清单再决定：" : "This changes the current profile. Read the list first:",
      uninstallRows: (rows, overrides) =>
        isZh ? `移除它声明的 ${rows} 行组件${overrides > 0 ? `，并撤销对 ${overrides} 个内置行的覆盖` : ""}` : `Removes ${rows} declared rows${overrides > 0 ? ` and ${overrides} built-in overrides` : ""}`,
      uninstallSize: (size) => (isZh ? `释放约 ${size}` : `Frees about ${size}`),
      uninstallManifest: isZh ? "同时从 profile 的 package.json 依赖里移除" : "Also drops it from the profile manifest",
      uninstallRestart: isZh ? "可能需要重启 DSH 才能完全生效" : "A restart may be required",
      uninstallSnapshot: isZh ? "卸载前会自动保存一份控制文件快照，可回滚" : "A control-file snapshot is taken first and can be restored",
      uninstallDone: (name) => (isZh ? `${name} 已卸载` : `${name} uninstalled`),
      restoreTitle: (label) => (isZh ? `回滚到快照「${label}」？` : `Restore snapshot "${label}"?`),
      restoreLead: isZh
        ? "会用快照里的 package.json / cordis.patch.yml 等控制文件覆盖当前值。已经装上的包文件不会回退，回滚后可能需要重新安装依赖并重启。"
        : "Control files are overwritten with the snapshot. Installed packages are not rolled back; dependencies may need a reinstall and a restart.",
      restoreDone: isZh ? "控制文件已恢复，请重启 DSH 使配置生效" : "Control files restored; restart DSH to apply",
      snapshotDone: isZh ? "快照已保存" : "Snapshot saved",
      updateTitle: (name) => (isZh ? `${name} 的可用版本` : `Available versions of ${name}`),
      updateNone: isZh ? "没有更新的版本" : "Nothing newer",
      updateRefused: (reason) => (isZh ? `查不到版本：${reason}` : `Cannot list versions: ${reason}`),
      updateDone: (version) => (isZh ? `已升级到 ${version}，重启后生效的情况见结果` : `Updated to ${version}`),
      updateSnapshot: isZh ? "升级前自动打快照" : "Snapshot before update",
      notRemovable: isZh ? "安装自带，不可卸载" : "Shipped with the installation",
      missingFiles: isZh ? "找不到包文件" : "Package files missing",
      applied: isZh ? "已生效" : "Applied",
      restart: isZh ? "需重启" : "Restart needed",
      overridden: isZh ? "被覆盖" : "Overridden",
      failed: isZh ? "失败" : "Failed",
      cancelled: isZh ? "已取消" : "Cancelled",
      snapEmpty: isZh ? "还没有快照" : "No snapshots yet",
      rollback: isZh ? "回滚" : "Restore",
      files: isZh ? "文件" : "files",
      snapshotAt: isZh ? "时间" : "When",
      availability: {
        installation: isZh ? "安装自带" : "Shipped",
        profile: isZh ? "profile 安装" : "Profile install",
        missing: isZh ? "包文件缺失" : "Files missing",
      },
      updateModes: {
        registry: isZh ? "registry 升级" : "registry",
        git: isZh ? "git 提交升级" : "git commit",
      },
      refusal: {
        "not-updatable": isZh
          ? "这个插件不是从 registry 安装的（本地链接、Git 或安装自带），没有可升级版本"
          : "Not installed from a registry: nothing to update",
        "not-found": isZh ? "registry 上找不到这个包" : "Package not found on the registry",
        network: isZh ? "registry 无法访问" : "Registry unreachable",
        unknown: isZh ? "原因未知" : "Unknown reason",
      },
      current: isZh ? "当前" : "current",
      builtinTab: isZh ? "内置插件" : "Built-ins",
      builtinTitle: isZh ? "内置插件" : "Built-in plugins",
      builtinSubtitle: isZh
        ? "构成 DSH 本身的捆绑包：改动要过确认，改前自动打快照。"
        : "Bundles that make up DSH itself: changes need confirmation and leave a snapshot.",
      builtinCore: isZh ? "核心" : "core",
      builtinOptional: isZh ? "可选" : "optional",
      builtinRows: (count) => (isZh ? `${count} 行` : `${count} rows`),
      builtinSearch: isZh ? "搜索内置插件…" : "Search built-ins…",
      builtinOn: isZh ? "启用" : "On",
      builtinOff: isZh ? "已停用" : "Off",
      builtinAll: isZh ? "全部" : "All",
      builtinOnlyCore: isZh ? "核心" : "Core",
      builtinOnlyOptional: isZh ? "可选" : "Optional",
      builtinOffFilter: isZh ? "已停用" : "Off",
      builtinToggleOn: isZh ? "启用" : "Enable",
      builtinToggleOff: isZh ? "停用" : "Disable",
      builtinWarnOptional: (name, rows) =>
        isZh
          ? `停用后，它声明的 ${rows} 行能力会从会话里消失；需要重启才完全生效。`
          : `Its ${rows} rows leave the session; a restart may be needed.`,
      builtinWarnCoreEnable: (name) =>
        isZh
          ? `这是核心 bundle：启用会改动启动链路，出问题同样只能手改 cordis.patch.yml 恢复。`
          : "Core bundle: enabling touches the boot chain; recover by editing cordis.patch.yml.",
      builtinWarnCore: (name) =>
        isZh
          ? `这是核心 bundle：停用后 DSH 可能无法启动，得手动改 cordis.patch.yml 才能恢复。`
          : "This is a core bundle: disabling it can stop DSH from booting.",
      builtinTypedHint: (name) => (isZh ? `输入 ${name} 以确认` : `Type ${name} to confirm`),
      builtinApplied: (name, on) =>
        isZh ? `${name} 已${on ? "启用" : "停用"}` : `${name} ${on ? "enabled" : "disabled"}`,
      builtinSnapshot: isZh ? "改前自动保存一份控制文件快照" : "A control-file snapshot is taken first",
      builtinRowsNote: isZh
        ? "行级开关仍不开放：要单独关某一行，请直接编辑 cordis.patch.yml，风险自担。"
        : "Row-level switches stay closed: edit cordis.patch.yml for that.",
      builtinEmpty: isZh ? "没有匹配的内置插件" : "No built-in matches",
      pageSubtitle: isZh
        ? "一处管三件：你装的、内置的、每个插件往会话里塞了什么。子页各自独立，切换不丢状态。"
        : "Three views in one page: yours, built-ins, and what each plugin injects.",
      subInstalled: isZh ? "插件" : "Plugins",
      subSkills: isZh ? "技能" : "Skills",
      subMcp: isZh ? "MCP" : "MCP",
      subAgents: isZh ? "智能体" : "Agents",
      subBuiltin: isZh ? "内置插件" : "Built-ins",
      subSurfaces: isZh ? "能力面" : "Surfaces",
      connTab: isZh ? "连接管理" : "Connections",
      connTitle: isZh ? "连接管理" : "Connections",
      connSubtitle: isZh
        ? "一处看全：插件、技能、MCP 服务器与智能体。插件与内置包走官方 PluginManager；技能停用是可逆的文件移动；MCP 与智能体写的是官方 Settings 命名空间。"
        : "One place for plugins, skills, MCP servers and Agent presets. Plugins go through PluginManager; skills move reversibly; MCP and presets write the official Settings namespaces.",
      scopeUser: isZh ? "用户" : "User",
      scopeSystem: isZh ? "系统" : "System",
      scopeNoteUser: isZh
        ? "你通过 dsh plugin add 装的插件、放在用户或项目技能根的技能、Settings 里配置的 MCP、自己声明的智能体。"
        : "Plugins you added, skills in your own or the project's roots, MCP servers in your Settings patch, and presets you declared.",
      scopeNoteSystem: isZh
        ? "随 DSH 安装或由插件自带的连接。默认只读；内置插件的启停仍要确认并打快照。"
        : "Connections shipped with DSH or provided by plugins. Read-only by default; built-in plugin switches still need confirmation and a snapshot.",
      systemBadge: isZh ? "内置" : "built-in",
      readonlyBadge: isZh ? "只读" : "read-only",
      skillNoneUser: isZh ? "还没有用户技能：把 SKILL.md 放进 ~/.dsh/skills 或项目 .dsh/skills" : "No user skill yet: put a SKILL.md in ~/.dsh/skills or the project's .dsh/skills",
      skillNoneSystem: isZh ? "没有系统技能" : "No system skill",
      mcpLocal: isZh ? "本机 MCP 服务：由 DSH 启动的本地进程。" : "Local MCP server started by DSH.",
      mcpRemote: isZh ? "远程 MCP 服务：通过 HTTP 接入。" : "Remote MCP server over HTTP.",
      mcpRegistered: isZh ? "由插件注册的 MCP 服务。" : "MCP server registered by a plugin.",
      mcpEmptyUser: isZh ? "还没有配置 MCP 服务器" : "No MCP server configured",
      mcpEmptySystem: isZh ? "没有系统提供的 MCP 服务器" : "No MCP server from the installation",
      mcpEmptyHintUser: isZh
        ? "服务器加在官方 Settings 的 MCP 页；这里只做清单、启停、重启与探测。"
        : "Add servers in the official MCP settings page; this view lists, switches, restarts and probes.",
      mcpEmptyHintSystem: isZh
        ? "这一层来自安装自带或插件注册；本页只读，只提供连通测试。"
        : "This layer comes from the installation or a plugin; it stays read-only and only offers a probe.",
      agentEmptyUser: isZh ? "还没有自定义预设：当前预设都由 DSH 或插件声明" : "No user preset yet: every preset here is declared by DSH or a plugin",
      agentEmptySystem: isZh ? "没有内置智能体预设" : "No built-in Agent preset",
      skillSearch: isZh ? "搜索技能名或简介…" : "Search a skill…",
      skillEmpty: isZh ? "没有匹配的技能" : "No skill matches",
      skillNone: isZh ? "还没有可管理的技能" : "No manageable skill yet",
      skillAll: isZh ? "全部" : "All",
      skillOn: isZh ? "启用" : "On",
      skillOff: isZh ? "已停用" : "Off",
      skillParked: isZh ? "已停用" : "Off",
      skillReadOnly: isZh ? "内置技能只读" : "Built-in, read-only",
      skillOffTitle: (name) => (isZh ? `停用技能 ${name}？` : `Disable skill ${name}?`),
      skillOffLead: isZh
        ? "DSH 没有单技能开关，所以这一份会从技能目录移动到当前 profile 的停放区。改名、内容都不动，随时可以启用回来。"
        : "DSH has no per-skill switch, so this copy moves from its root into the profile's parked area. Nothing is rewritten and it can be restored.",
      skillOffLines: (source) => [
        isZh ? `来源：${source}` : `Source: ${source}`,
        isZh ? "新会话不再加载它；已加载的会话保留当前上下文" : "New sessions stop loading it; live sessions keep their context",
        isZh ? "停用记录写在 profile 内，DSH 重启后仍保持" : "The record lives in the profile and survives a restart",
      ],
      skillOnDone: (name) => (isZh ? `${name} 已启用` : `${name} enabled`),
      skillOffDone: (name) => (isZh ? `${name} 已停用` : `${name} disabled`),
      skillNoProfile: isZh ? "没有 profile，技能无法移动" : "No profile to park a skill in",
      mcpSearch: isZh ? "搜索 MCP 服务器…" : "Search servers…",
      mcpEmpty: isZh ? "还没有配置 MCP 服务器" : "No MCP server configured",
      mcpEmptyHint: isZh
        ? "服务器加在官方 Settings 的 MCP 页；这里只做清单、启停、重启与探测。"
        : "Add servers in the official MCP settings page; this view lists, switches, restarts and probes.",
      mcpAll: isZh ? "全部" : "All",
      mcpOn: isZh ? "启用" : "On",
      mcpOff: isZh ? "已停用" : "Off",
      mcpFailed: isZh ? "异常" : "Failed",
      mcpTools: (count) => (isZh ? `${count} 个工具` : `${count} tools`),
      mcpRestart: isZh ? "重启" : "Restart",
      mcpProbe: isZh ? "测试" : "Test",
      mcpToggleOn: isZh ? "启用" : "Enable",
      mcpToggleOff: isZh ? "停用" : "Disable",
      mcpProbeTitle: (name) => (isZh ? `${name} 的探测结果` : `Probe result for ${name}`),
      mcpProbeOk: isZh ? "连接成功" : "Connected",
      mcpProbeFail: isZh ? "连接失败" : "Failed",
      mcpProbeLead: isZh ? "只连接、列工具、再关闭；不会替换正在运行的实例。" : "Connect, list tools, close. The live instance is untouched.",
      mcpRestarted: (name) => (isZh ? `${name} 已重启` : `${name} restarted`),
      mcpRemove: isZh ? "删除" : "Remove",
      mcpRemoveTitle: (name) => (isZh ? `从配置里删除 ${name}？` : `Remove ${name}?`),
      mcpRemoveLead: isZh
        ? "只删 Settings 里的这条服务器配置，不碰任何文件。正在运行的实例会卸载，它的工具随之从会话里消失。"
        : "This removes the Settings entry only; no files change. The live instance unmounts and its tools leave the session.",
      mcpRemoveDone: (name) => (isZh ? `${name} 已从配置删除` : `${name} removed`),
      mcpToggleDone: (name, on) => (isZh ? `${name} 已${on ? "启用" : "停用"}` : `${name} ${on ? "enabled" : "disabled"}`),
      mcpStatus: {
        connected: isZh ? "已连接" : "Connected",
        connecting: isZh ? "连接中" : "Connecting",
        reconnecting: isZh ? "重连中" : "Reconnecting",
        failed: isZh ? "失败" : "Failed",
        closed: isZh ? "已关闭" : "Closed",
        disabled: isZh ? "已停用" : "Disabled",
        "waiting-credentials": isZh ? "缺凭据" : "Credentials",
        unmounted: isZh ? "未挂载" : "Unmounted",
        unknown: isZh ? "未知" : "Unknown",
      },
      agentSearch: isZh ? "搜索智能体…" : "Search agents…",
      agentEmpty: isZh ? "没有可用的智能体预设" : "No Agent preset",
      agentDefault: isZh ? "默认" : "default",
      agentRows: (count) => (isZh ? `${count} 行组成` : `${count} rows`),
      agentMakeDefault: isZh ? "设为默认" : "Set default",
      agentDetail: isZh ? "详情" : "Rows",
      agentDefaultDone: (name) => (isZh ? `${name} 已设为默认，下一个新会话生效` : `${name} is now the default for new sessions`),
      agentDetailTitle: (name) => (isZh ? `${name} 的行组成` : `Rows in ${name}`),
      agentDetailLead: isZh ? "这个预设实际挂载的 loader 行；停用其中一行要改组合，不在本页做。" : "Loader rows this preset mounts; switching one off is a composition edit, not offered here.",
      agentRowsEmpty: isZh ? "拿不到行组成" : "Row composition unavailable",
      connLoading: isZh ? "正在读取连接…" : "Reading connections…",
      connRefresh: isZh ? "刷新" : "Refresh",
      connFailed: (reason) => (isZh ? `读取失败：${reason}` : `Read failed: ${reason}`),
      connCounts: (plugins, skills, mcp, agents) =>
        isZh
          ? `${plugins} 插件 · ${skills} 技能 · ${mcp} MCP · ${agents} 智能体`
          : `${plugins} plugins · ${skills} skills · ${mcp} MCP · ${agents} agents`,
      scopeCounts: (scope, counts) => {
        const label = scope === "system" ? (isZh ? "系统" : "System") : (isZh ? "用户" : "User");
        const parts = [
          `${counts.plugins ?? 0} ${isZh ? "插件" : "plugins"}`,
          `${counts.skills ?? 0} ${isZh ? "技能" : "skills"}`,
          `${counts.mcp ?? 0} MCP`,
          `${counts.agents ?? 0} ${isZh ? "智能体" : "agents"}`,
        ];
        return `${label}：${parts.join(" · ")}`;
      },
      sourceLabels: {
        "user-dsh": isZh ? "用户" : "user",
        "user-agents": isZh ? "用户" : "user",
        "project-dsh": isZh ? "项目" : "project",
        "project-agents": isZh ? "项目" : "project",
        bundled: isZh ? "内置" : "built-in",
        custom: isZh ? "自定义" : "custom",
      },
      transportLabels: { stdio: "stdio", "streamable-http": "HTTP" },
      catalogued: isZh ? "市场收录" : "in catalog",
      marketLoading: isZh ? "正在加载 DSH 市场目录…（首次约 22 MB，之后走本地缓存）" : "Loading the DSH catalog… (22 MB once, then cached)",
      marketUnavailable: (reason) => (isZh ? `市场目录不可用：${reason}。卡片退回包自带简介。` : `Catalog unavailable: ${reason}`),
      marketRetry: isZh ? "重试" : "Retry",
      marketRefresh: isZh ? "更新目录" : "Refresh catalog",
      marketAhead: (version) => (isZh ? `市场有 ${version}` : `market ${version}`),
      namesake: isZh ? "同名包在市场" : "namesake in market",
      namesakeNote: isZh
        ? "这一份是本地安装（tgz/link），市场里同名条目是另一个项目，不借用它的简介与数据。"
        : "This copy is installed locally; the catalog's same-name entry is another project.",
      stars: isZh ? "星" : "stars",
      similarFromCatalog: isZh ? "同类来自市场分类，按下载量排序" : "Same market category, by downloads",
      marketPage: isZh ? "市场页 ↗" : "market ↗",
      builtinLocked: isZh ? "锁定" : "locked",
      readOnlyReasons: {
        "management-required": isZh
          ? "这个 bundle 由 DSH 自身管理，界面不能停用：它属于启动链路，只能由官方 CLI 处理"
          : "Managed by DSH itself; only the official CLI may switch it",
      },
      builtinErrors: {
        "unsupported-platform": isZh ? "当前平台不支持" : "Unsupported on this platform",
      },
    };

    /** Chinese copy for the bundles shipped with DSH: the manifest only has English. */
    const BUNDLE_ZH = {
      "@deepseek-ai/dsh-base": "DSH 共享内核：所有 profile 的第一层补丁，把核心行挂到空白根上。",
      "@deepseek-ai/dsh-web-app": "DSH Web 工作台：浏览器界面、前端分发、运行时变量与会话 HTTP 服务。",
      "@deepseek-ai/dsh-acp-app": "DSH 的 ACP profile：面向自动化的 JSON-RPC stdio 与进程生命周期。",
      "@deepseek-ai/dsh-experimental-inspector-profile": "会话原始日志与 Chat 节点检查的 Web 工具。",
      "@deepseek-ai/dsh-headless": "一次性运行：直接起 Agent / Session，不依赖 Host、HTTP 或浏览器。",
      "@deepseek-ai/dsh-sdk-app": "DSH SDK profile：stdio JSON-RPC 服务与进程生命周期。",
      "@deepseek-ai/dsh-sdk-minimal": "极简 SDK profile：JSON-RPC、一个 DeepSeek 适配器、持久 Shell 与 JSONL 会话。",
      "@deepseek-ai/dsh-experimental-voice-input-bundle": "实验性语音输入：本地 SenseVoice，首次使用才下载运行时。",
      "@deepseek-ai/dsh-experimental-auto-review": "Auto 权限预设的逐工具 LLM 授权审核。",
      "@deepseek-ai/dsh-experimental-cot-translation-bundle": "实验性机器翻译：把展开的推理内容译成目标语言。",
      "@deepseek-ai/dsh-experimental-badge-skill-bundle": "让智能体给文档、PR 等输出加「powered by dsh」徽标。",
      "@deepseek-ai/dsh-experimental-ralph-bundle": "按明确请求，用全新智能体重复执行同一件工作。",
      "@deepseek-ai/dsh-experimental-session-titles-bundle": "有新的人类提示时，自动刷新会话标题。",
      "@deepseek-ai/dsh-experimental-terminal-bundle": "让智能体在侧边栏可见的终端里运行长驻命令。",
      "@deepseek-ai/dsh-experimental-liveshare": "可选 LiveShare 宿主：通过独立 Relay 分享会话，支持分叉与附件上传开关。",
      "@deepseek-ai/dsh-experimental-session-search": "给智能体搜索并读取当前工作区历史会话的工具。",
      "@deepseek-ai/dsh-experimental-tool-worktree": "创建一个新 Git worktree 并进入其中的模型工具。",
      "@deepseek-ai/dsh-cua-bundle": "可选的 macOS 电脑操作与权限配置。",
      "@deepseek-ai/dsh-experimental-plugin-market-bundle": "实验性插件市场：Discover 页浏览并安装自定义索引里的 bundle。",
      "@deepseek-ai/dsh-personalized-recommendations": "回答下方以卡片形式给出个性化页面与插件推荐。",
      "@deepseek-ai/dsh-experimental-forge-bundle": "实验性变更请求面板与 Git 仓库会话的 worktree 选项。",
      "@deepseek-ai/dsh-deepseek-chat-import": "把 DeepSeek 聊天导出导入为指定工作区里的会话。",
      "@deepseek-ai/dsh-subagent-claude-code": "把 Claude Code 接入为 DSH 子智能体。",
      "@deepseek-ai/dsh-subagent-codex": "把 Codex 接入为 DSH 子智能体。",
    };

    /** Chinese copy for the virtual skills DSH ships; filesystem skills keep their own text. */
    const SKILL_ZH = {
      office: "创建、检查并编辑 Office 文件与 PDF；渲染、转换、重算前先加载。",
      "office-docx": "创建、读取、编辑并校验 Word 文档（.docx）。",
      "office-pptx": "创建、读取、编辑并校验 PowerPoint 演示文稿（.pptx）。",
      "office-xlsx": "读取、创建、编辑并校验 Excel 工作簿、数据与公式（.xlsx）。",
    };

    const CJK = /[\u3400-\u9fff]/;

    function hasCjk(text) {
      return CJK.test(String(text ?? ""));
    }

    /** Prefer an explicit Chinese field; keep the original as a last resort. */
    function pickChinese(...candidates) {
      return candidates.find((text) => typeof text === "string" && hasCjk(text)) ?? candidates.find(Boolean) ?? "";
    }

    function pluginDescription(pkg) {
      // Every card must read Chinese: catalog copy first, then the manifest's
      // own Chinese field, then the seed/override dictionary, then the built-in
      // table. A non-Chinese package description is never shown as the summary;
      // it stays available in the tooltip.
      return pickChinese(
        pkg.market?.description?.zh,
        pkg.market?.zhDescription,
        pkg.manifest?.descriptionZh,
        pkg.zhDescription,
        BUNDLE_ZH[pkg.name],
        hasCjk(pkg.description) ? pkg.description : null,
      ) || MTEXT.noZh;
    }

    function skillDescription(skill) {
      return pickChinese(
        SKILL_ZH[skill.name],
        hasCjk(skill.description) ? skill.description : null,
      ) || MTEXT.noZh;
    }

    function iconSource(value) {
      const text = String(value ?? "").trim();
      if (text.length > 1200) return null;
      if (/^https?:\/\//i.test(text)) return text;
      if (/^data:image\/(?:png|jpeg|webp|gif|svg\+xml);/i.test(text)) return text;
      return null;
    }

    function iconLabel(name) {
      const bare = String(name ?? "")
        .replace(/^@[^/]+\//, "")
        .replace(/^dsh[-_]/, "");
      const first = bare.match(/[A-Za-z0-9\u3400-\u9fff]/);
      return first ? first[0].toUpperCase() : "•";
    }

    function ItemIcon(props) {
      const src = iconSource(props.src);
      return h(
        "span",
        { className: "dsh-icon", "data-kind": props.kind ?? "plugin", "aria-hidden": "true" },
        h("span", { className: "dsh-icon-letter" }, iconLabel(props.label)),
        src
          ? h("img", {
              src,
              alt: "",
              loading: "lazy",
              referrerPolicy: "no-referrer",
              onError: (event) => { event.currentTarget.style.display = "none"; },
            })
          : null,
      );
    }

    function CardMark(props) {
      return h(
        "span",
        { className: "dsh-card-mark" },
        h(ItemIcon, { src: props.src, label: props.label, kind: props.kind }),
        h("span", { className: "dsh-card-status", "data-on": props.on ? "true" : "false" }),
      );
    }

    /** A localized field is either a string or `{zh,en}`; React wants a string. */
    function label(value) {
      if (typeof value === "string") return value;
      if (!value || typeof value !== "object") return "";
      return value.zh ?? value.en ?? Object.values(value).find((text) => typeof text === "string") ?? "";
    }

    function formatBytes(bytes) {
      if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
      const units = ["B", "KB", "MB", "GB"];
      let value = bytes;
      let index = 0;
      while (value >= 1024 && index < units.length - 1) {
        value /= 1024;
        index += 1;
      }
      return `${value >= 10 || index === 0 ? Math.round(value) : value.toFixed(1)} ${units[index]}`;
    }

    function applicationLabel(application) {
      if (application === "applied") return MTEXT.applied;
      if (application === "restart-required") return MTEXT.restart;
      if (application === "overridden") return MTEXT.overridden;
      if (application === "cancelled") return MTEXT.cancelled;
      if (application === "failed") return MTEXT.failed;
      return String(application ?? "");
    }

    async function manageRequest(path, body) {
      const response = await fetch(`${ENDPOINT.replace("/plugin-console", "/plugin-manage")}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "same-origin",
      });
      const payload = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
      if (!response.ok || payload.ok === false) throw new Error(payload.error ?? `HTTP ${response.status}`);
      return payload;
    }

    function Dialog(props) {
      const { title, lead, lines, body, confirmLabel, confirmDisabled, danger, success, busy, closeOnly, onCancel, onConfirm } = props;
      return h(
        "div",
        { className: "dsh-overlay", role: "presentation", onClick: (event) => { if (event.target === event.currentTarget) onCancel(); } },
        h(
          "div",
          { className: "dsh-dialog", role: "dialog", "aria-modal": "true" },
          h("h3", null, title),
          lead ? h("p", null, lead) : null,
          body ?? null,
          lines && lines.length > 0 ? h("ul", null, ...lines.map((line, index) => h("li", { key: index }, line))) : null,
          h(
            "div",
            { className: "dsh-dialog-actions" },
            h("button", { type: "button", className: "dsh-btn", onClick: onCancel, disabled: busy }, closeOnly ? MTEXT.close : MTEXT.cancel),
            closeOnly
              ? null
              : h(
                  "button",
                  {
                    type: "button",
                    className: `dsh-btn ${danger ? "dsh-btn-danger" : success ? "dsh-btn-success" : "dsh-btn-primary"}`,
                    onClick: onConfirm,
                    disabled: busy || confirmDisabled === true,
                  },
                  busy ? MTEXT.busy : confirmLabel ?? MTEXT.confirm,
                ),
          ),
        ),
      );
    }

    /** Semver enough to answer "is there a newer release", not a solver. */
    function parseVersion(text) {
      const match = String(text ?? "").trim().split("+")[0].match(/^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
      if (!match) return null;
      return { parts: [Number(match[1]), Number(match[2]), Number(match[3])], pre: match[4] ?? "" };
    }

    function isNewer(candidate, current) {
      const next = parseVersion(candidate);
      const now = parseVersion(current);
      if (!next) return false;
      if (!now) return true;
      for (let index = 0; index < 3; index += 1) {
        if (next.parts[index] !== now.parts[index]) return next.parts[index] > now.parts[index];
      }
      if (next.pre === now.pre) return false;
      if (next.pre === "") return true;
      if (now.pre === "") return false;
      return next.pre > now.pre;
    }

    /** Capsule switch: one click flips state; the caller keeps the busy guard. */
    function ToggleSwitch(props) {
      return h(
        "button",
        {
          type: "button",
          role: "switch",
          "aria-checked": props.on ? "true" : "false",
          className: `dsh-switch${props.on ? " is-on" : ""}${props.className ? ` ${props.className}` : ""}`,
          title: props.title ?? "",
          disabled: Boolean(props.disabled),
          onClick: props.onClick,
        },
        h("span", { className: "dsh-switch-track" }, h("span", { className: "dsh-switch-knob" })),
      );
    }

    /**
     * The installed-plugin list: one compact card per plugin, four actions,
     * nothing else. Directory, source and size are deliberately absent — a
     * manager needs to decide, not to audit the disk.
     */
    function ManageTab(props) {
      const layout = props?.layout === "grid" ? "grid" : "list";
      useEffect(() => {
        if (!props?.seed?.nonce) return;
        setQuery(String(props.seed.query ?? ""));
        setFilter("all");
      }, [props?.seed?.nonce]);

      const [data, setData] = useState(() => consoleCache.manage?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.manage ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [filter, setFilter] = useState("all");
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const [dialog, setDialog] = useState(null);
      const [shelf, setShelf] = useState(false);
      const [updates, setUpdates] = useState(() => consoleCache.updates ?? {});
      const catalogAsked = useRef(false);

      const load = useCallback(async () => {
        try {
          const payload = await sharedRequest("manage", () => manageRequest("/overview"));
          consoleCache.manage = { data: payload.overview, at: Date.now() };
          setData(payload.overview);
          setStatus("ready");
          setError("");
        } catch (cause) {
          if (consoleCache.manage) return;
          setError(String(cause.message ?? cause));
          setStatus("error");
        }
      }, []);

      const refreshUpdates = useCallback(async (force = false) => {
        try {
          const payload = await manageRequest(`/updates${force ? "?refresh=1" : ""}`);
          const map = {};
          for (const row of payload.updates ?? []) {
            if (row?.name && row?.latest) map[row.name] = row.latest;
          }
          consoleCache.updates = map;
          setUpdates(map);
        } catch {
          /* offline: keep the last known update map */
        }
      }, []);

      useEffect(() => {
        load();
        refreshUpdates(false);
      }, [load, refreshUpdates]);

      // The catalog is 22 MB on first use: load it once in the background and
      // let the cards improve when it lands. Nothing here blocks the page.
      useEffect(() => {
        const state = data?.market?.status;
        if (state === "unavailable" || state === "ready" || state === "stale") return;
        if (!catalogAsked.current) {
          catalogAsked.current = true;
          manageRequest("/market").catch(() => {});
        }
        const timer = setTimeout(() => load(), 3000);
        return () => clearTimeout(timer);
      }, [data?.market?.status, load]);

      const packages = data?.packages ?? [];
      const totals = data?.totals ?? null;
      const needle = query.trim().toLowerCase();

      /** Highest version we know about: npm latest first, market catalog second. */
      const latestOf = (pkg) => {
        const candidates = [updates[pkg.name], pkg.market?.namesake ? null : pkg.market?.version].filter(
          (value) => typeof value === "string" && value,
        );
        if (candidates.length === 0) return null;
        return candidates.sort((left, right) => (isNewer(left, right) ? -1 : isNewer(right, left) ? 1 : 0))[0];
      };
      const hasUpdate = (pkg) => {
        const latest = latestOf(pkg);
        return Boolean(latest && pkg.version && isNewer(latest, pkg.version));
      };

      const shown = useMemo(
        () =>
          packages.filter((pkg) => {
            if (filter === "on" && !pkg.enabled) return false;
            if (filter === "off" && pkg.enabled) return false;
            if (filter === "broken" && pkg.health.failed === 0 && !pkg.error && !pkg.health.missing) return false;
            if (filter === "updatable" && !hasUpdate(pkg)) return false;
            if (!needle) return true;
            return (
              String(pkg.name).toLowerCase().includes(needle) ||
              String(pkg.description ?? "").toLowerCase().includes(needle)
            );
          }),
        [packages, filter, needle, updates],
      );

      const toggleBundle = async (pkg) => {
        setBusy(`bundle:${pkg.name}`);
        try {
          const payload = await manageRequest("/bundle-toggle", { name: pkg.name, enabled: !pkg.enabled });
          const application = payload.result?.application;
          setNotice({
            kind: application === "failed" ? "err" : "ok",
            text: `${pkg.name} · ${applicationLabel(application)}`,
          });
          await load();
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const doUninstall = async (name) => {
        setBusy(`uninstall:${name}`);
        try {
          const payload = await manageRequest("/uninstall", { name });
          setDialog(null);
          setNotice({
            kind: payload.result?.application === "failed" ? "err" : "ok",
            text: `${MTEXT.uninstallDone(name)} · ${applicationLabel(payload.result?.application)}`,
          });
          await load();
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const askUninstall = async (pkg) => {
        setBusy(`preview:${pkg.name}`);
        try {
          const payload = await manageRequest("/uninstall/preview", { name: pkg.name });
          const preview = payload.preview;
          if (!preview.removable) {
            setNotice({
              kind: "warn",
              text: `${pkg.name}: ${preview.readOnlyReason ?? preview.error?.code ?? MTEXT.notRemovable}`,
            });
            return;
          }
          setDialog({
            title: MTEXT.uninstallTitle(pkg.name),
            lead: MTEXT.uninstallLead,
            lines: [
              MTEXT.uninstallRows(preview.rows.length, preview.overrides.length),
              MTEXT.uninstallSize(formatBytes(preview.size.bytes)),
              preview.removesFromManifest ? MTEXT.uninstallManifest : null,
              preview.needsRestart ? MTEXT.uninstallRestart : null,
              MTEXT.uninstallSnapshot,
            ].filter(Boolean),
            confirmLabel: MTEXT.uninstall,
            danger: true,
            onConfirm: () => doUninstall(pkg.name),
          });
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const doUpdate = async (name, version) => {
        setDialog(null);
        setBusy(`update:${name}`);
        try {
          const payload = await manageRequest("/update", { name, version });
          setDialog(null);
          setNotice({
            kind: payload.result?.result?.application === "failed" ? "err" : "ok",
            text: `${name} ${MTEXT.updateDone(version)} · ${applicationLabel(payload.result?.result?.application)}`,
          });
          await load();
          await refreshUpdates(true);
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      /** The target version is already known, so the dialog opens at once; the
       *  actual registry work only starts after the user confirms. */
      const startUpdate = (pkg) => {
        const target = latestOf(pkg);
        if (!target || !isNewer(target, pkg.version)) {
          setNotice({ kind: "ok", text: `${pkg.name} · ${MTEXT.updateNone}` });
          return;
        }
        setDialog({
          title: MTEXT.updateTitle(pkg.name),
          lead: MTEXT.updateLead(pkg.version, target),
          lines: [MTEXT.updateSnapshot],
          confirmLabel: MTEXT.update,
          success: true,
          onConfirm: () => doUpdate(pkg.name, target),
        });
      };

      const findSimilar = async (pkg) => {
        setBusy(`similar:${pkg.name}`);
        try {
          const payload = await manageRequest("/similar", { name: pkg.name });
          if (payload.status !== "ok") {
            setNotice({ kind: "warn", text: MTEXT.similarRefused });
            return;
          }
          if (!payload.results || payload.results.length === 0) {
            setNotice({ kind: "ok", text: MTEXT.similarNone });
            return;
          }
          setDialog({
            title: MTEXT.similarTitle(pkg.name),
            lead: payload.source === "catalog" ? MTEXT.similarFromCatalog : MTEXT.similarLead,
            closeOnly: true,
            body: h(
              "div",
              { className: "dsh-sim" },
              ...payload.results.map((item) =>
                h(
                  "div",
                  { className: "dsh-sim-item", key: item.name },
                  h(
                    "div",
                    { className: "dsh-sim-head" },
                    h("span", { className: "dsh-sim-name" }, item.name),
                    item.version ? h("span", { className: "dsh-card-ver" }, `v${item.version}`) : null,
                    label(item.category) ? h("span", { className: "dsh-badge" }, label(item.category)) : null,
                    Number.isFinite(item.stars) && item.stars > 0 ? h("span", { className: "dsh-card-ver" }, `★ ${item.stars}`) : null,
                    Number.isFinite(item.downloads) && item.downloads > 0
                      ? h("span", { className: "dsh-card-ver" }, `${item.downloads.toLocaleString()} ↓`)
                      : null,
                    item.installed ? h("span", { className: "dsh-badge dsh-badge-live" }, MTEXT.installedBadge) : null,
                    h(
                      "a",
                      { className: "dsh-sim-link", href: item.url, target: "_blank", rel: "noreferrer" },
                      payload.source === "catalog" ? MTEXT.marketPage : "npm ↗",
                    ),
                  ),
                  item.description ? h("div", { className: "dsh-sim-desc" }, item.description) : null,
                ),
              ),
            ),
          });
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const takeSnapshot = async () => {
        setBusy("snapshot");
        try {
          const payload = await manageRequest("/snapshot", { label: "manual" });
          setNotice({ kind: "ok", text: MTEXT.snapshotDone });
          setShelf(true);
          setData((current) =>
            current ? { ...current, snapshots: [payload.snapshot, ...(current.snapshots ?? [])] } : current,
          );
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const doRestore = async (id) => {
        setBusy(`restore:${id}`);
        try {
          await manageRequest("/restore", { id });
          setDialog(null);
          setNotice({ kind: "warn", text: MTEXT.restoreDone });
          await load();
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      return h(
        "div",
        { className: "dsh-surface", "data-dsh-plugin-console-manage": "true" },
        h(
          "div",
          { className: "dsh-surface-head" },
          h(
            "div",
            null,
            props?.embedded ? null : h("h3", null, MTEXT.title),
            props?.embedded ? null : h("p", { className: "dsh-surface-sub" }, MTEXT.subtitle),
          ),
          h(
            "div",
            { className: "dsh-surface-actions" },
            h("button", { type: "button", className: "dsh-btn dsh-btn-xs", onClick: takeSnapshot, disabled: busy === "snapshot" }, MTEXT.snapshot),
            h("button", { type: "button", className: "dsh-btn dsh-btn-xs", onClick: () => setShelf((value) => !value) }, MTEXT.snapshots),
            h("button", {
              type: "button",
              className: "dsh-btn dsh-btn-xs",
              onClick: () => { load(); refreshUpdates(true); },
              disabled: status === "loading",
            }, MTEXT.refresh),
          ),
        ),

        totals
          ? h(
              "div",
              { className: "dsh-stats" },
              h("span", { className: "dsh-chip" }, h("b", null, totals.bundles), MTEXT.plugins),
              h(
                "span",
                { className: "dsh-chip", style: { color: "var(--dsw-alias-state-success-primary,#12a150)" } },
                h("span", { className: "dsh-dot" }),
                h("b", null, totals.enabled),
                MTEXT.enabled,
              ),
              h("span", { className: "dsh-chip" }, h("b", null, totals.disabled), MTEXT.disabled),
              h(
                "span",
                { className: "dsh-chip", style: totals.failed > 0 ? { color: "var(--dsw-alias-state-error-primary,#d1242f)" } : undefined },
                h("b", null, totals.failed),
                MTEXT.failedRows,
              ),
              h(
                "span",
                { className: "dsh-chip", title: data?.market?.source ?? "" },
                h("b", null, totals.catalogued ?? 0),
                MTEXT.catalogued,
              ),
              totals.hidden > 0
                ? h(
                    "span",
                    { className: "dsh-chip", title: MTEXT.hiddenNote(totals.hidden, totals.hiddenRows) },
                    h("b", null, totals.hidden),
                    isZh ? "内置包（另页）" : "built-ins",
                  )
                : null,
            )
          : null,

        h(
          "div",
          { className: "dsh-controls" },
          h("input", {
            className: "dsh-search",
            value: query,
            placeholder: MTEXT.search,
            onChange: (event) => setQuery(event.target.value),
          }),
          h(
            "div",
            { className: "dsh-seg", role: "group" },
            ...[
              ["all", MTEXT.all, totals?.bundles],
              ["on", MTEXT.on, totals?.enabled],
              ["off", MTEXT.off, totals?.disabled],
              ["broken", MTEXT.broken, totals?.failed],
              ["updatable", MTEXT.updatable, packages.filter(hasUpdate).length],
            ].map(([value, label, count]) =>
              h(
                "button",
                { key: value, type: "button", "data-on": filter === value ? "true" : "false", onClick: () => setFilter(value) },
                count ? `${label} ${count}` : label,
              ),
            ),
          ),
        ),

        notice ? h("p", { className: "dsh-notice", "data-kind": notice.kind }, notice.text) : null,

        shelf
          ? h(
              "div",
              { className: "dsh-mg-detail" },
              h("div", { className: "dsh-mg-sect" }, `${MTEXT.snapshots} · ${(data?.snapshots ?? []).length}`),
              (data?.snapshots ?? []).length === 0
                ? h("div", { className: "dsh-mg-meta" }, MTEXT.snapEmpty)
                : h(
                    "div",
                    { className: "dsh-mg-rows" },
                    ...(data?.snapshots ?? []).map((item) =>
                      h(
                        "div",
                        { className: "dsh-mg-rowline", key: item.id },
                        h("span", { className: "dsh-mg-grow" }, `${item.label} · ${new Date(item.createdAt).toLocaleString()} · ${item.files.length} ${MTEXT.files}`),
                        h(
                          "button",
                          {
                            type: "button",
                            className: "dsh-btn dsh-btn-xs dsh-btn-danger",
                            onClick: () =>
                              setDialog({
                                title: MTEXT.restoreTitle(item.label),
                                lead: MTEXT.restoreLead,
                                lines: [item.files.join(" · ")],
                                confirmLabel: MTEXT.rollback,
                                danger: true,
                                onConfirm: () => doRestore(item.id),
                              }),
                          },
                          MTEXT.rollback,
                        ),
                      ),
                    ),
                  ),
            )
          : null,

        status === "loading"
          ? h("div", { className: "dsh-empty" }, MTEXT.loading)
          : status === "error"
            ? h("div", { className: "dsh-empty" }, `${MTEXT.noManager} (${error})`)
            : shown.length === 0
              ? h("div", { className: "dsh-empty" }, packages.length === 0 ? MTEXT.emptyManaged : MTEXT.empty)
              : h(
                  "div",
                  { className: "dsh-list", "data-dsh-plugin-manage-list": "true", "data-layout": layout },
                  ...shown.map((pkg) =>
                    h(
                      "section",
                      { className: "dsh-card", key: pkg.name, "data-dsh-plugin-manage-bundle": pkg.name },
                      h(CardMark, {
                        src: pkg.market?.icon ?? pkg.manifest?.icon,
                        label: pkg.name,
                        kind: "plugin",
                        on: pkg.enabled,
                      }),
                      h(
                        "div",
                        { className: "dsh-card-main" },
                        h(
                          "div",
                          { className: "dsh-card-head" },
                          h("span", { className: "dsh-card-name", title: pkg.name }, layout === "grid" ? shortModule(pkg.name) : pkg.name),
                          h("span", { className: "dsh-card-ver" }, `v${pkg.version ?? "—"}`),
                          pkg.market?.namesake
                            ? h(
                                "a",
                                {
                                  className: "dsh-badge dsh-badge-off",
                                  href: pkg.market.page ?? "#",
                                  target: "_blank",
                                  rel: "noreferrer",
                                  title: MTEXT.namesakeNote,
                                },
                                MTEXT.namesake,
                              )
                            : null,
                          pkg.market?.categoryTitle
                            ? h(
                                "a",
                                {
                                  className: "dsh-badge",
                                  href: pkg.market.page ?? "#",
                                  target: "_blank",
                                  rel: "noreferrer",
                                  title: pkg.market.title?.zh ?? pkg.market.title?.en ?? pkg.market.categoryTitle,
                                },
                                label(pkg.market.categoryTitle),
                              )
                            : null,
                          !pkg.market?.namesake && Number.isFinite(pkg.market?.stars) && pkg.market.stars > 0
                            ? h("span", { className: "dsh-card-ver" }, `★ ${pkg.market.stars}`)
                            : null,
                          pkg.enabled ? null : h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.disabled),
                          pkg.health.failed > 0 || pkg.error
                            ? h("span", { className: "dsh-badge dsh-badge-fail" }, MTEXT.broken)
                            : null,
                          pkg.health.missing ? h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.missingFiles) : null,
                          hasUpdate(pkg)
                            ? h("span", {
                                className: "dsh-badge dsh-badge-live",
                                title: `${pkg.version} → ${latestOf(pkg)}`,
                              }, `${MTEXT.updatable} ${latestOf(pkg)}`)
                            : null,
                        ),
                        h(
                          "div",
                          { className: "dsh-card-desc", title: pkg.market?.description?.en ?? pkg.description ?? "" },
                          pluginDescription(pkg),
                        ),
                      ),
                      h(
                        "div",
                        { className: "dsh-card-actions" },
                        h(
                          "button",
                          {
                            type: "button",
                            className: "dsh-btn dsh-btn-xs",
                            disabled: busy === `similar:${pkg.name}`,
                            onClick: () => findSimilar(pkg),
                          },
                          busy === `similar:${pkg.name}` ? MTEXT.busy : MTEXT.similar,
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            className: `dsh-btn dsh-btn-xs${hasUpdate(pkg) ? " dsh-btn-updatable" : ""}`,
                            disabled: !hasUpdate(pkg) || busy === `update:${pkg.name}`,
                            title: hasUpdate(pkg) ? `${pkg.version} → ${latestOf(pkg)}` : "",
                            onClick: () => startUpdate(pkg),
                          },
                          busy === `update:${pkg.name}`
                            ? MTEXT.updating
                            : hasUpdate(pkg)
                              ? MTEXT.updatable
                              : MTEXT.update,
                        ),
                        h(
                          "button",
                          {
                            type: "button",
                            className: "dsh-btn dsh-btn-xs dsh-btn-danger",
                            disabled: !pkg.removable || busy === `uninstall:${pkg.name}` || busy === `preview:${pkg.name}`,
                            title: pkg.removable ? "" : pkg.readOnlyReason ?? MTEXT.notRemovable,
                            onClick: () => askUninstall(pkg),
                          },
                          MTEXT.uninstall,
                        ),
                      ),
                      h(ToggleSwitch, {
                        className: "dsh-card-switch",
                        on: pkg.enabled,
                        disabled: Boolean(pkg.readOnlyReason) || Boolean(pkg.error) || busy === `bundle:${pkg.name}`,
                        title: pkg.enabled ? MTEXT.turnOff : MTEXT.turnOn,
                        onClick: () => toggleBundle(pkg),
                      }),
                    ),
                  ),
                ),

        data?.market?.status === "absent" || data?.market?.status === "loading"
          ? h("p", { className: "dsh-note" }, `${MTEXT.marketLoading} · ${data?.market?.source ?? ""}`)
          : data?.market?.status === "unavailable"
            ? h(
                "p",
                { className: "dsh-note" },
                `${MTEXT.marketUnavailable(data.market.error ?? "—")} `,
                h(
                  "button",
                  {
                    type: "button",
                    className: "dsh-btn dsh-btn-xs",
                    onClick: () => {
                      setBusy("catalog");
                      manageRequest("/market/refresh", {})
                        .then(() => load())
                        .catch((cause) => setNotice({ kind: "err", text: String(cause.message ?? cause) }))
                        .finally(() => setBusy(""));
                    },
                    disabled: busy === "catalog",
                  },
                  busy === "catalog" ? MTEXT.busy : MTEXT.marketRetry,
                ),
              )
            : null,
        h(
          "p",
          { className: "dsh-note" },
          isZh
            ? "启停、更新与卸载都走官方 PluginManager；动作前自动打快照。「搜同款」查市场目录与 npm 做参考，不安装任何东西。"
            : "Switch, update and uninstall go through the official PluginManager with a snapshot first. Similar only queries the registry for reference.",
        ),

        dialog ? h(Dialog, { ...(dialog.kind === "builtin" ? dialogProps(dialog) : dialog), busy: Boolean(busy), onCancel: () => setDialog(null) }) : null,
      );
    }


    async function connectionRequest(path, body) {
      const base = ENDPOINT.replace("/plugin-console", "/connections");
      const response = await fetch(`${base}${path}`, {
        method: body === undefined ? "GET" : "POST",
        headers: body === undefined ? undefined : { "content-type": "application/json" },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: "same-origin",
      });
      const payload = await response.json().catch(() => ({ ok: false, error: `HTTP ${response.status}` }));
      if (!response.ok || payload.ok === false) throw new Error(payload.error ?? `HTTP ${response.status}`);
      return payload;
    }

    function sourceLabel(source) {
      return MTEXT.sourceLabels[source] ?? String(source ?? "");
    }

    function mcpState(status) {
      const text = MTEXT.mcpStatus[status] ?? status;
      const cls = status === "connected" ? "dsh-badge-live" : status === "failed" ? "dsh-badge-fail" : status === "disabled" || status === "closed" ? "dsh-badge-off" : "dsh-badge";
      return { text, cls };
    }

    function Notice(props) {
      if (!props.notice) return null;
      return h("p", {
        className: "dsh-note",
        style: { color: props.notice.kind === "warn" ? "var(--dsw-alias-state-error-primary,#d1242f)" : undefined },
      }, props.notice.text);
    }

    function EmptyState(props) {
      return h("p", { className: "dsh-note", style: { padding: "18px 4px" } }, props.text);
    }

    /**
     * Skills: DSH discovers them from user and project roots. There is no
     * per-skill switch, so a disable is a reversible move into the profile's
     * parked area; bundled virtual skills stay read-only.
     */
    function SkillsTab(props) {
      const scope = props?.scope === "system" ? "system" : "user";
      const layout = props?.layout === "grid" ? "grid" : "list";
      useEffect(() => {
        if (!props?.seed?.nonce) return;
        setQuery(String(props.seed.query ?? ""));
        setFilter("all");
      }, [props?.seed?.nonce]);

      const [data, setData] = useState(() => consoleCache.connections?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.connections ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [filter, setFilter] = useState("all");
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const [dialog, setDialog] = useState(null);

      const load = useCallback(async () => {
        try {
          const payload = await sharedRequest("connections", () => connectionRequest("/overview"));
          consoleCache.connections = { data: payload.connections, at: Date.now() };
          setData(payload.connections);
          setStatus("ready");
          setError("");
        } catch (cause) {
          if (consoleCache.connections) return;
          setError(String(cause.message ?? cause));
          setStatus("error");
        }
      }, []);

      useEffect(() => { load(); }, [load]);

      const items = (data?.skills ?? []).filter((item) => (item.scope ?? "user") === scope);
      const needle = query.trim().toLowerCase();
      const shown = useMemo(
        () => items.filter((item) => {
          if (filter === "on" && !item.enabled) return false;
          if (filter === "off" && item.enabled) return false;
          if (!needle) return true;
          return `${item.name} ${item.description}`.toLowerCase().includes(needle);
        }),
        [items, filter, needle],
      );

      const toggle = async (skill, enabled) => {
        setBusy(skill.name);
        setDialog(null);
        try {
          await connectionRequest("/skill/toggle", { name: skill.name, enabled, acknowledge: true });
          await load();
          setNotice({ kind: "ok", text: enabled ? MTEXT.skillOnDone(skill.name) : MTEXT.skillOffDone(skill.name) });
        } catch (cause) {
          setNotice({ kind: "warn", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      if (status === "loading") return h(EmptyState, { text: MTEXT.connLoading });
      if (status === "error") return h(EmptyState, { text: MTEXT.connFailed(error) });

      return h(
        "div",
        null,
        h("div", { className: "dsh-actions-row" },
          h("input", {
            className: "dsh-search",
            placeholder: MTEXT.skillSearch,
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          h("div", { className: "dsh-seg" },
            ...[["all", MTEXT.skillAll], ["on", MTEXT.skillOn], ["off", MTEXT.skillOff]].map(([id, label]) =>
              h("button", {
                key: id, type: "button", "data-on": filter === id ? "true" : "false",
                onClick: () => setFilter(id),
              }, label),
            ),
          ),
        ),
        h(Notice, { notice }),
        items.length === 0
          ? h(EmptyState, { text: scope === "system" ? MTEXT.skillNoneSystem : MTEXT.skillNoneUser })
          : shown.length === 0
            ? h(EmptyState, { text: MTEXT.skillEmpty })
            : h("div", { className: "dsh-list", "data-layout": layout },
                ...shown.map((skill) =>
                  h("div", { key: skill.name, className: "dsh-card", "data-dsh-plugin-console-skill": skill.name },
                    h(CardMark, { src: skill.icon, label: skill.name, kind: "skill", on: skill.enabled }),
                    h("div", { className: "dsh-card-main" },
                      h("div", { className: "dsh-card-head" },
                        h("span", { className: "dsh-card-name" }, skill.name),
                        scope === "system" || skill.reason === "virtual"
                          ? h("span", { className: "dsh-badge dsh-badge-off", title: skill.provider }, MTEXT.systemBadge + " · " + MTEXT.readonlyBadge)
                          : h("span", { className: "dsh-badge" }, sourceLabel(skill.source)),
                        !skill.enabled ? h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.skillParked) : null,
                      ),
                      h("div", { className: "dsh-card-desc", title: skill.description }, skillDescription(skill)),
                    ),
                    skill.manageable
                      ? h(ToggleSwitch, {
                          className: "dsh-card-switch",
                          on: skill.enabled,
                          disabled: Boolean(busy),
                          title: skill.enabled ? MTEXT.mcpToggleOff : MTEXT.mcpToggleOn,
                          onClick: () => (skill.enabled ? setDialog({ skill }) : toggle(skill, true)),
                        })
                      : null,
                  ),
                ),
              ),
        dialog
          ? h(Dialog, {
              title: MTEXT.skillOffTitle(dialog.skill.name),
              lead: MTEXT.skillOffLead,
              lines: MTEXT.skillOffLines(sourceLabel(dialog.skill.source)),
              danger: true,
              busy: Boolean(busy),
              confirmLabel: MTEXT.mcpToggleOff,
              onCancel: () => setDialog(null),
              onConfirm: () => toggle(dialog.skill, false),
            })
          : null,
      );
    }

    /**
     * MCP servers: the list is the manager's configured entries plus any
     * plugin-registered ones. Writes go through the `mcp-manager` Settings
     * namespace, the same one the official form edits.
     */
    function McpTab(props) {
      const scope = props?.scope === "system" ? "system" : "user";
      const layout = props?.layout === "grid" ? "grid" : "list";
      useEffect(() => {
        if (!props?.seed?.nonce) return;
        setQuery(String(props.seed.query ?? ""));
        setFilter("all");
      }, [props?.seed?.nonce]);

      const [data, setData] = useState(() => consoleCache.connections?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.connections ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [filter, setFilter] = useState("all");
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const [dialog, setDialog] = useState(null);

      const load = useCallback(async () => {
        try {
          const payload = await sharedRequest("connections", () => connectionRequest("/overview"));
          consoleCache.connections = { data: payload.connections, at: Date.now() };
          setData(payload.connections);
          setStatus("ready");
          setError("");
        } catch (cause) {
          if (consoleCache.connections) return;
          setError(String(cause.message ?? cause));
          setStatus("error");
        }
      }, []);

      useEffect(() => { load(); }, [load]);

      const items = (data?.mcp ?? []).filter((item) => (item.scope ?? "user") === scope);
      const needle = query.trim().toLowerCase();
      const shown = items.filter((item) => {
        if (filter === "on" && !item.enabled) return false;
        if (filter === "off" && item.enabled) return false;
        if (filter === "failed" && item.status !== "failed") return false;
        return !needle || `${item.name} ${item.endpoint} ${item.transport}`.toLowerCase().includes(needle);
      });

      const toggle = async (item) => {
        setBusy(item.name);
        try {
          await connectionRequest("/mcp/toggle", { name: item.name, enabled: !item.enabled });
          await load();
          setNotice({ kind: "ok", text: MTEXT.mcpToggleDone(item.name, !item.enabled) });
        } catch (cause) {
          setNotice({ kind: "warn", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const restart = async (item) => {
        setBusy(item.name);
        try {
          await connectionRequest("/mcp/restart", { name: item.name });
          await load();
          setNotice({ kind: "ok", text: MTEXT.mcpRestarted(item.name) });
        } catch (cause) {
          setNotice({ kind: "warn", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const remove = async (item) => {
        setBusy(item.name);
        setDialog(null);
        try {
          await connectionRequest("/mcp/remove", { name: item.name, acknowledge: true });
          await load();
          setNotice({ kind: "ok", text: MTEXT.mcpRemoveDone(item.name) });
        } catch (cause) {
          setNotice({ kind: "warn", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const probe = async (item) => {
        setBusy(item.name);
        try {
          const payload = await connectionRequest("/mcp/probe", { name: item.name, timeoutMs: 20000 });
          const result = payload.result?.probe ?? {};
          setDialog({ probe: result, name: item.name });
        } catch (cause) {
          setDialog({ probe: { ok: false, error: String(cause.message ?? cause) }, name: item.name });
        } finally {
          setBusy("");
        }
      };

      if (status === "loading") return h(EmptyState, { text: MTEXT.connLoading });
      if (status === "error") return h(EmptyState, { text: MTEXT.connFailed(error) });

      return h(
        "div",
        null,
        h("div", { className: "dsh-actions-row" },
          h("input", {
            className: "dsh-search",
            placeholder: MTEXT.mcpSearch,
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
          h("div", { className: "dsh-seg" },
            ...[["all", MTEXT.mcpAll], ["on", MTEXT.mcpOn], ["off", MTEXT.mcpOff], ["failed", MTEXT.mcpFailed]].map(([id, label]) =>
              h("button", {
                key: id, type: "button", "data-on": filter === id ? "true" : "false",
                onClick: () => setFilter(id),
              }, label),
            ),
          ),
        ),
        h(Notice, { notice }),
        items.length === 0 ? h(EmptyState, { text: scope === "system" ? MTEXT.mcpEmptySystem : MTEXT.mcpEmptyUser }) : null,
        items.length === 0 ? h("p", { className: "dsh-note" }, scope === "system" ? MTEXT.mcpEmptyHintSystem : MTEXT.mcpEmptyHintUser) : null,
        shown.length === 0 && items.length > 0 ? h(EmptyState, { text: MTEXT.skillEmpty }) : null,
        shown.length > 0
          ? h("div", { className: "dsh-list", "data-layout": layout },
              ...shown.map((item) => {
                const state = mcpState(item.status);
                return h("div", { key: item.name, className: "dsh-card", "data-dsh-plugin-console-mcp": item.name },
                  h(CardMark, { src: item.icon, label: item.name, kind: "mcp", on: item.status === "connected" }),
                  h("div", { className: "dsh-card-main" },
                    h("div", { className: "dsh-card-head" },
                      h("span", { className: "dsh-card-name" }, item.name),
                      h("span", { className: `dsh-badge ${state.cls}` }, state.text),
                      item.transport ? h("span", { className: "dsh-badge" }, MTEXT.transportLabels[item.transport] ?? item.transport) : null,
                      item.tools ? h("span", { className: "dsh-card-ver" }, MTEXT.mcpTools(item.tools)) : null,
                      item.scope === "system" ? h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.systemBadge) : null,
                      item.overridden ? h("span", { className: "dsh-badge" }, isZh ? "已被用户覆盖" : "user override") : null,
                      item.transient ? h("span", { className: "dsh-badge dsh-badge-off" }, isZh ? "插件注册" : "registered") : null,
                    ),
                    h("div", { className: "dsh-card-desc", title: item.error ? String(item.error) : "" },
                      item.descriptionZh ||
                        (item.transport === "streamable-http"
                          ? MTEXT.mcpRemote
                          : item.transport === "stdio"
                            ? MTEXT.mcpLocal
                            : MTEXT.mcpRegistered),
                    ),
                  ),
                  h("div", { className: "dsh-card-actions" },
                    ...(scope === "system"
                      ? [
                          h("button", {
                            key: "probe",
                            type: "button", className: "dsh-btn dsh-btn-xs",
                            disabled: Boolean(busy) || item.transient,
                            onClick: () => probe(item),
                          }, MTEXT.mcpProbe),
                        ]
                      : [
                          h("button", {
                            key: "restart",
                            type: "button", className: "dsh-btn dsh-btn-xs",
                            disabled: Boolean(busy) || !item.enabled || item.transient,
                            onClick: () => restart(item),
                          }, MTEXT.mcpRestart),
                          h("button", {
                            key: "probe",
                            type: "button", className: "dsh-btn dsh-btn-xs",
                            disabled: Boolean(busy) || item.transient,
                            onClick: () => probe(item),
                          }, MTEXT.mcpProbe),
                          h("button", {
                            key: "remove",
                            type: "button", className: "dsh-btn dsh-btn-xs dsh-btn-danger",
                            disabled: Boolean(busy) || item.transient,
                            onClick: () => setDialog({ remove: item }),
                          }, MTEXT.mcpRemove),
                        ]),
                  ),
                  scope === "user"
                    ? h(ToggleSwitch, {
                        className: "dsh-card-switch",
                        on: item.enabled,
                        disabled: Boolean(busy) || item.transient,
                        title: item.enabled ? MTEXT.mcpToggleOff : MTEXT.mcpToggleOn,
                        onClick: () => toggle(item),
                      })
                    : null,
                );
              }),
            )
          : null,
        dialog?.remove
          ? h(Dialog, {
              title: MTEXT.mcpRemoveTitle(dialog.remove.name),
              lead: MTEXT.mcpRemoveLead,
              danger: true,
              busy: Boolean(busy),
              confirmLabel: MTEXT.mcpRemove,
              onCancel: () => setDialog(null),
              onConfirm: () => remove(dialog.remove),
            })
          : null,
        dialog?.probe
          ? h(Dialog, {
              title: MTEXT.mcpProbeTitle(dialog.name),
              lead: dialog.probe?.ok ? MTEXT.mcpProbeOk : MTEXT.mcpProbeFail,
              lines: [
                dialog.probe?.stage ? `${isZh ? "阶段" : "stage"}: ${dialog.probe.stage}` : null,
                Number.isFinite(dialog.probe?.durationMs) ? `${Number(dialog.probe.durationMs)} ms` : null,
                dialog.probe?.closeConfirmed === false ? (isZh ? "传输关闭未确认" : "transport close unconfirmed") : null,
                dialog.probe?.message ? String(dialog.probe.message).slice(0, 600) : null,
                dialog.probe?.error ? String(dialog.probe.error).slice(0, 600) : null,
              ].filter(Boolean),
              closeOnly: true,
              onCancel: () => setDialog(null),
            })
          : null,
      );
    }

    /**
     * Agent presets: the list is the registry roster; the default write goes
     * through the same `agent-preset-registry` Settings field the official
     * preset selector edits. Row composition stays read-only.
     */
    function AgentsTab(props) {
      const scope = props?.scope === "system" ? "system" : "user";
      const layout = props?.layout === "grid" ? "grid" : "list";
      useEffect(() => {
        if (!props?.seed?.nonce) return;
        setQuery(String(props.seed.query ?? ""));
        setFilter("all");
      }, [props?.seed?.nonce]);

      const [data, setData] = useState(() => consoleCache.connections?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.connections ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const [dialog, setDialog] = useState(null);

      const load = useCallback(async () => {
        try {
          const payload = await sharedRequest("connections", () => connectionRequest("/overview"));
          consoleCache.connections = { data: payload.connections, at: Date.now() };
          setData(payload.connections);
          setStatus("ready");
          setError("");
        } catch (cause) {
          if (consoleCache.connections) return;
          setError(String(cause.message ?? cause));
          setStatus("error");
        }
      }, []);

      useEffect(() => { load(); }, [load]);

      const items = (data?.agents ?? []).filter((item) => (item.scope ?? "user") === scope);
      const needle = query.trim().toLowerCase();
      const shown = items.filter((item) => !needle || `${item.id} ${item.name} ${item.description}`.toLowerCase().includes(needle));

      const makeDefault = async (item) => {
        setBusy(item.id);
        try {
          await connectionRequest("/agent/default", { id: item.id });
          await load();
          setNotice({ kind: "ok", text: MTEXT.agentDefaultDone(item.name) });
        } catch (cause) {
          setNotice({ kind: "warn", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      if (status === "loading") return h(EmptyState, { text: MTEXT.connLoading });
      if (status === "error") return h(EmptyState, { text: MTEXT.connFailed(error) });

      return h(
        "div",
        null,
        h("div", { className: "dsh-actions-row" },
          h("input", {
            className: "dsh-search",
            placeholder: MTEXT.agentSearch,
            value: query,
            onChange: (event) => setQuery(event.target.value),
          }),
        ),
        h(Notice, { notice }),
        items.length === 0 ? h(EmptyState, { text: scope === "system" ? MTEXT.agentEmptySystem : MTEXT.agentEmptyUser }) : null,
        shown.length > 0
          ? h("div", { className: "dsh-list", "data-layout": layout },
              ...shown.map((item) =>
                h("div", { key: item.id, className: "dsh-card", "data-dsh-plugin-console-agent": item.id },
                  h(CardMark, { src: item.icon, label: item.name, kind: "agent", on: item.isDefault }),
                  h("div", { className: "dsh-card-main" },
                    h("div", { className: "dsh-card-head" },
                      h("span", { className: "dsh-card-name" }, item.name),
                      item.name !== item.id ? h("span", { className: "dsh-card-ver" }, item.id) : null,
                      item.scope === "system" ? h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.systemBadge) : null,
                      item.isDefault ? h("span", { className: "dsh-badge dsh-badge-live" }, MTEXT.agentDefault) : null,
                      item.broken ? h("span", { className: "dsh-badge dsh-badge-fail", title: item.broken }, MTEXT.failed) : null,
                      h("span", { className: "dsh-card-ver" }, MTEXT.agentRows(item.rows.length)),
                    ),
                    h("div", { className: "dsh-card-desc", title: item.description ?? "" },
                      pickChinese(item.description) || MTEXT.noZh,
                    ),
                  ),
                  h("div", { className: "dsh-card-actions" },
                    h("button", {
                      type: "button", className: "dsh-btn dsh-btn-xs",
                      disabled: Boolean(busy) || item.isDefault,
                      onClick: () => makeDefault(item),
                    }, busy === item.id ? "…" : MTEXT.agentMakeDefault),
                    h("button", {
                      type: "button", className: "dsh-btn dsh-btn-xs",
                      onClick: () => setDialog({ agent: item }),
                    }, MTEXT.agentDetail),
                  ),
                ),
              ),
            )
          : null,
        dialog
          ? h(Dialog, {
              title: MTEXT.agentDetailTitle(dialog.agent.name),
              lead: MTEXT.agentDetailLead,
              body: dialog.agent.rows.length === 0
                ? h("p", null, MTEXT.agentRowsEmpty)
                : h("div", { className: "dsh-rows", style: { maxHeight: 360 } },
                    ...dialog.agent.rows.map((row, index) =>
                      h("div", { key: `${row.module}-${index}`, className: "dsh-row" },
                        h("div", { className: "dsh-row-main" }, h("div", { className: "dsh-row-id" }, row.module)),
                        h("div", { className: "dsh-row-side" },
                          h("span", { className: `dsh-badge ${row.enabled ? "dsh-badge-live" : "dsh-badge-off"}` },
                            row.enabled ? MTEXT.skillOn : MTEXT.skillOff),
                        ),
                      ),
                    ),
                  ),
              closeOnly: true,
              onCancel: () => setDialog(null),
            })
          : null,
      );
    }

    /**
     * Page-level cache. Reopening 连接管理 paints the last payload immediately
     * and revalidates in the background; tabs share one in-flight request, so a
     * revisit never reloads every section from scratch.
     */
    const consoleCache = {
      manage: null,
      builtins: null,
      connections: null,
      surfaces: null,
      updates: null,
      counts: null,
      visited: new Set(),
    };
    const consoleInFlight = new Map();
    function sharedRequest(key, run) {
      if (!consoleInFlight.has(key)) {
        consoleInFlight.set(key, Promise.resolve().then(run).finally(() => consoleInFlight.delete(key)));
      }
      return consoleInFlight.get(key);
    }

    const CONSOLE_SCOPE_KEY = "dsh-plugin-console:scope";
    const CONSOLE_VIEW_KEY = "dsh-plugin-console:view";
    const CONSOLE_LAYOUT_KEY = "dsh-plugin-console:layout:v2";
    const CONSOLE_SCOPES = ["user", "system"];
    const CONSOLE_VIEWS = {
      user: ["installed", "skills", "mcp", "agents"],
      system: ["builtin", "skills", "mcp", "agents", "surfaces"],
    };
    const DEFAULT_VIEW = { user: "installed", system: "builtin" };

    /**
     * One page, two ownership layers, each with its own sub-views.
     *
     * User: what the user installed or authored. System: what ships with the
     * installation or comes from a plugin. The split is structural, not a
     * filter chip: every layer has its own tab row, so the two lists never
     * share a card, a count or an action.
     */
    function ConsolePage() {
      const [scope, setScope] = useState(() => {
        try {
          const saved = localStorage.getItem(CONSOLE_SCOPE_KEY);
          return CONSOLE_SCOPES.includes(saved) ? saved : "user";
        } catch {
          return "user";
        }
      });
      const [view, setView] = useState(() => {
        try {
          const saved = localStorage.getItem(CONSOLE_VIEW_KEY);
          const layer = localStorage.getItem(CONSOLE_SCOPE_KEY) === "system" ? "system" : "user";
          return CONSOLE_VIEWS[layer].includes(saved) ? saved : DEFAULT_VIEW[layer];
        } catch {
          return "installed";
        }
      });
      const [visited, setVisited] = useState(() => {
        const seed = new Set(consoleCache.visited);
        seed.add(view);
        return seed;
      });
      const markVisited = (next) => {
        consoleCache.visited.add(next);
        setVisited((current) => (current.has(next) ? current : new Set(current).add(next)));
      };
      const [layout, setLayout] = useState(() => {
        // Grid is the default. The v2 key deliberately ignores the old
        // list-by-default value, so existing profiles see the new default once;
        // an explicit 列表 choice after this point still persists.
        try {
          return localStorage.getItem(CONSOLE_LAYOUT_KEY) === "list" ? "list" : "grid";
        } catch {
          return "grid";
        }
      });
      const [counts, setCounts] = useState(() => consoleCache.counts);
      const [seed, setSeed] = useState(null);
      const [search, setSearch] = useState("");
      const [hits, setHits] = useState(null);
      const [searchBusy, setSearchBusy] = useState(false);
      const [searchOpen, setSearchOpen] = useState(false);

      useEffect(() => {
        const query = search.trim();
        if (!query) {
          setHits(null);
          setSearchBusy(false);
          return;
        }
        let live = true;
        setSearchBusy(true);
        const timer = setTimeout(() => {
          connectionRequest(`/search?q=${encodeURIComponent(query)}`)
            .then((payload) => { if (live) setHits(payload); })
            .catch(() => { if (live) setHits(null); })
            .finally(() => { if (live) setSearchBusy(false); });
        }, 180);
        return () => { live = false; clearTimeout(timer); };
      }, [search]);

      useEffect(() => {
        let live = true;
        sharedRequest("connections", () => connectionRequest("/overview"))
          .then((payload) => {
            const next = payload.connections?.counts ?? null;
            consoleCache.counts = next;
            if (live) setCounts(next);
          })
          .catch(() => {});
        return () => { live = false; };
      }, []);

      const remember = (nextScope, nextView) => {
        try {
          localStorage.setItem(CONSOLE_SCOPE_KEY, nextScope);
          localStorage.setItem(CONSOLE_VIEW_KEY, nextView);
        } catch {
          /* private mode: the choice just does not persist */
        }
      };

      const choose = (next) => {
        setView(next);
        markVisited(next);
        remember(scope, next);
      };

      const chooseLayout = (next) => {
        setLayout(next);
        try {
          localStorage.setItem(CONSOLE_LAYOUT_KEY, next);
        } catch {
          /* private mode: the choice just does not persist */
        }
      };

      const jumpTo = (target, query) => {
        if (!target) return;
        const nextScope = target.scope === "system" ? "system" : "user";
        const allowed = CONSOLE_VIEWS[nextScope] ?? [];
        const nextView = allowed.includes(target.view) ? target.view : DEFAULT_VIEW[nextScope];
        setScope(nextScope);
        setView(nextView);
        markVisited(nextView);
        remember(nextScope, nextView);
        setSeed({ query: query ?? "", nonce: Date.now() });
        setSearch("");
        setHits(null);
        setSearchOpen(false);
      };

      const targetOf = (item) => ({
        scope: item.scope === "system" ? "system" : "user",
        view: item.type === "plugins" ? "installed" : item.type === "builtin" ? "builtin" : item.type,
      });

      const chooseScope = (next) => {
        if (next === scope) return;
        setScope(next);
        const kept = CONSOLE_VIEWS[next].includes(view) ? view : DEFAULT_VIEW[next];
        setView(kept);
        markVisited(kept);
        remember(next, kept);
      };

      const labels = {
        installed: MTEXT.subInstalled,
        skills: MTEXT.subSkills,
        mcp: MTEXT.subMcp,
        agents: MTEXT.subAgents,
        builtin: MTEXT.subBuiltin,
        surfaces: MTEXT.subSurfaces,
      };
      const scopeCounts = counts?.byScope?.[scope] ?? (scope === "user"
        ? { plugins: counts?.plugins ?? 0, skills: counts?.skills ?? 0, mcp: counts?.mcp ?? 0, agents: counts?.agents ?? 0 }
        : { plugins: counts?.builtinPlugins ?? 0, skills: 0, mcp: 0, agents: 0 });

      const searchItems = hits?.items ?? [];
      const searchSections = hits?.sections ?? [];
      const typeName = isZh
        ? { plugins: "插件", builtin: "内置", skills: "技能", mcp: "MCP", agents: "智能体" }
        : { plugins: "plugin", builtin: "built-in", skills: "skill", mcp: "MCP", agents: "agent" };

      return h(
        "div",
        { "data-dsh-plugin-console-page": "true", "data-scope": scope },
        h(
          "div",
          { className: "dsh-console-search" },
          h(
            "div",
            { className: "dsh-console-search-box" },
            h("span", { className: "dsh-console-search-icon", "aria-hidden": "true" }, "⌕"),
            h("input", {
              type: "text",
              value: search,
              placeholder: MTEXT.globalSearch,
              "data-dsh-plugin-console-search": "true",
              onFocus: () => setSearchOpen(true),
              onBlur: () => setTimeout(() => setSearchOpen(false), 140),
              onChange: (event) => {
                setSearch(event.target.value);
                setSearchOpen(true);
              },
              onKeyDown: (event) => {
                if (event.key === "Escape") {
                  setSearchOpen(false);
                  return;
                }
                if (event.key !== "Enter") return;
                if (searchItems[0]) jumpTo(targetOf(searchItems[0]), searchItems[0].name);
                else if (searchSections[0]) jumpTo(searchSections[0].target);
              },
            }),
            search
              ? h("button", {
                  type: "button",
                  className: "dsh-console-search-clear",
                  "aria-label": "clear",
                  onClick: () => {
                    setSearch("");
                    setHits(null);
                  },
                }, "×")
              : null,
          ),
          searchOpen && search.trim()
            ? h(
                "div",
                { className: "dsh-console-search-panel", "data-dsh-plugin-console-search-panel": "true" },
                searchSections.length
                  ? h("div", null,
                      h("div", { className: "dsh-console-search-group" }, isZh ? "按类型跳转" : "Sections"),
                      ...searchSections.slice(0, 4).map((section) =>
                        h(
                          "button",
                          {
                            key: section.id,
                            type: "button",
                            className: "dsh-console-search-row",
                            onClick: () => jumpTo(section.target),
                          },
                          h("b", null, section.label),
                          h("span", null, MTEXT.searchJump),
                        ),
                      ),
                    )
                  : null,
                searchItems.length
                  ? h("div", null,
                      h("div", { className: "dsh-console-search-group" }, isZh ? "对象" : "Objects"),
                      ...searchItems.map((item) =>
                        h(
                          "button",
                          {
                            key: `${item.type}:${item.scope}:${item.id}`,
                            type: "button",
                            className: "dsh-console-search-row",
                            "data-hit-type": item.type,
                            onClick: () => jumpTo(targetOf(item), item.name),
                          },
                          h("b", null, item.name),
                          h("span", null, `${item.scope === "system" ? (isZh ? "系统" : "system") : (isZh ? "用户" : "user")} · ${typeName[item.type] ?? item.type}`),
                        ),
                      ),
                    )
                  : searchBusy || searchSections.length
                    ? null
                    : h("div", { className: "dsh-console-search-empty" }, MTEXT.searchEmpty),
              )
            : null,
        ),
        h(
          "div",
          { className: "dsh-console-nav" },
          h(
            "div",
            { className: "dsh-seg", role: "tablist", "aria-label": isZh ? "归属" : "Ownership" },
            ...CONSOLE_SCOPES.map((id) =>
              h(
                "button",
                {
                  key: id,
                  type: "button",
                  role: "tab",
                  "aria-selected": scope === id ? "true" : "false",
                  "data-on": scope === id ? "true" : "false",
                  "data-dsh-plugin-console-scope": id,
                  onClick: () => chooseScope(id),
                },
                id === "user" ? MTEXT.scopeUser : MTEXT.scopeSystem,
              ),
            ),
          ),
          h("p", { className: "dsh-note dsh-scope-note" }, scope === "user" ? MTEXT.scopeNoteUser : MTEXT.scopeNoteSystem),
          h(
            "div",
            { className: "dsh-seg", role: "tablist" },
            ...CONSOLE_VIEWS[scope].map((id) =>
              h(
                "button",
                {
                  key: id,
                  type: "button",
                  role: "tab",
                  "aria-selected": view === id ? "true" : "false",
                  "data-on": view === id ? "true" : "false",
                  "data-dsh-plugin-console-nav": id,
                  onClick: () => choose(id),
                },
                labels[id],
              ),
            ),
          ),
          h(
            "div",
            { className: "dsh-seg dsh-layout-seg", role: "group", "aria-label": MTEXT.layoutLabel },
            ...[["list", MTEXT.viewList], ["grid", MTEXT.viewGrid]].map(([id, text]) =>
              h("button", {
                key: id,
                type: "button",
                "data-on": layout === id ? "true" : "false",
                "data-dsh-plugin-console-layout": id,
                onClick: () => chooseLayout(id),
              }, text),
            ),
          ),
        ),
        counts
          ? h("p", { className: "dsh-note", style: { margin: "0 2px 8px" } }, MTEXT.scopeCounts(scope, scopeCounts))
          : null,
        h(
          "div",
          { style: { display: scope === "user" && view === "installed" ? undefined : "none" } },
          visited.has("installed") ? h(ManageTab, { embedded: true, layout, seed }) : null,
        ),
        h(
          "div",
          { style: { display: scope === "system" && view === "builtin" ? undefined : "none" } },
          visited.has("builtin") ? h(BuiltinTab, { embedded: true, layout, seed }) : null,
        ),
        h(
          "div",
          { style: { display: view === "skills" ? undefined : "none" } },
          visited.has("skills") ? h(SkillsTab, { scope, layout, seed }) : null,
        ),
        h(
          "div",
          { style: { display: view === "mcp" ? undefined : "none" } },
          visited.has("mcp") ? h(McpTab, { scope, layout, seed }) : null,
        ),
        h(
          "div",
          { style: { display: view === "agents" ? undefined : "none" } },
          visited.has("agents") ? h(AgentsTab, { scope, layout, seed }) : null,
        ),
        h(
          "div",
          { style: { display: scope === "system" && view === "surfaces" ? undefined : "none" } },
          visited.has("surfaces") ? h(Tab, { embedded: true }) : null,
        ),
      );
    }

    /**
     * Built-in bundles: same compact card, one switch, and a confirmation that
     * scales with the damage — core bundles must be typed out by name.
     */
    function BuiltinTab(props) {
      const layout = props?.layout === "grid" ? "grid" : "list";
      useEffect(() => {
        if (!props?.seed?.nonce) return;
        setQuery(String(props.seed.query ?? ""));
        setFilter("all");
      }, [props?.seed?.nonce]);

      const [data, setData] = useState(() => consoleCache.builtins?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.builtins ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [filter, setFilter] = useState("all");
      const [busy, setBusy] = useState("");
      const [notice, setNotice] = useState(null);
      const [dialog, setDialog] = useState(null);
      const catalogAsked = useRef(false);

      const load = useCallback(async () => {
        try {
          const payload = await sharedRequest("builtins", () => manageRequest("/builtins"));
          consoleCache.builtins = { data: payload.overview, at: Date.now() };
          setData(payload.overview);
          setStatus("ready");
          setError("");
        } catch (cause) {
          if (consoleCache.builtins) return;
          setError(String(cause.message ?? cause));
          setStatus("error");
        }
      }, []);

      useEffect(() => { load(); }, [load]);

      // The catalog is 22 MB on first use: load it once in the background and
      // let the cards improve when it lands. Nothing here blocks the page.
      useEffect(() => {
        const state = data?.market?.status;
        if (state === "unavailable" || state === "ready" || state === "stale") return;
        if (!catalogAsked.current) {
          catalogAsked.current = true;
          manageRequest("/market").catch(() => {});
        }
        const timer = setTimeout(() => load(), 3000);
        return () => clearTimeout(timer);
      }, [data?.market?.status, load]);

      const packages = data?.packages ?? [];
      const totals = data?.totals ?? null;
      const needle = query.trim().toLowerCase();

      const shown = useMemo(
        () =>
          packages.filter((pkg) => {
            if (filter === "on" && !pkg.enabled) return false;
            if (filter === "off" && pkg.enabled) return false;
            if (filter === "core" && !pkg.core) return false;
            if (filter === "optional" && !pkg.optional) return false;
            if (!needle) return true;
            return (
              String(pkg.name).toLowerCase().includes(needle) ||
              String(pkg.description ?? "").toLowerCase().includes(needle)
            );
          }),
        [packages, filter, needle],
      );

      const apply = async (pkg, enabled) => {
        setBusy(`toggle:${pkg.name}`);
        try {
          const payload = await manageRequest("/bundle-toggle", {
            name: pkg.name,
            enabled,
            scope: "built-in",
            acknowledge: true,
            typed: pkg.name,
          });
          const application = payload.result?.application;
          setDialog(null);
          setNotice({
            kind: "warn",
            text: `${MTEXT.builtinApplied(pkg.name, enabled)} · ${applicationLabel(application)}${
              payload.snapshot ? ` · ${MTEXT.snapshotDone}` : ""
            }`,
          });
          await load();
        } catch (cause) {
          setNotice({ kind: "err", text: String(cause.message ?? cause) });
        } finally {
          setBusy("");
        }
      };

      const askToggle = (pkg) => {
        setDialog({ kind: "builtin", pkg, wanted: !pkg.enabled, typed: "" });
      };

      /** Confirm-before-switch props for a built-in bundle. */
      const dialogProps = (d) => ({
        title: `${d.wanted ? MTEXT.builtinToggleOn : MTEXT.builtinToggleOff} ${d.pkg.name}？`,
        lead: d.pkg.core
          ? d.wanted
            ? MTEXT.builtinWarnCoreEnable(d.pkg.name)
            : MTEXT.builtinWarnCore(d.pkg.name)
          : MTEXT.builtinWarnOptional(d.pkg.name, d.pkg.rows),
        lines: [MTEXT.builtinRows(d.pkg.rows), d.pkg.optional ? MTEXT.builtinOptional : MTEXT.builtinCore],
        body: h(
          "div",
          null,
          d.pkg.core
            ? h("input", {
                className: "dsh-search",
                value: d.typed ?? "",
                placeholder: MTEXT.builtinTypedHint(d.pkg.name),
                onChange: (event) => setDialog((current) => ({ ...current, typed: event.target.value })),
              })
            : null,
          h("p", { className: "dsh-note" }, MTEXT.builtinSnapshot),
        ),
        confirmLabel: d.wanted ? MTEXT.builtinToggleOn : MTEXT.builtinToggleOff,
        danger: !d.wanted,
        confirmDisabled: d.pkg.core && (d.typed ?? "") !== d.pkg.name,
        onConfirm: () => apply(d.pkg, d.wanted),
      });

      return h(
        "div",
        { className: "dsh-surface", "data-dsh-plugin-console-builtin": "true" },
        h(
          "div",
          { className: "dsh-surface-head" },
          h(
            "div",
            null,
            props?.embedded ? null : h("h3", null, MTEXT.builtinTitle),
            props?.embedded ? null : h("p", { className: "dsh-surface-sub" }, MTEXT.builtinSubtitle),
          ),
          h(
            "div",
            { className: "dsh-surface-actions" },
            h("button", { type: "button", className: "dsh-btn dsh-btn-xs", onClick: load, disabled: status === "loading" }, MTEXT.refresh),
          ),
        ),

        totals
          ? h(
              "div",
              { className: "dsh-stats" },
              h("span", { className: "dsh-chip" }, h("b", null, totals.bundles), MTEXT.plugins),
              h("span", { className: "dsh-chip" }, h("b", null, totals.enabled), MTEXT.enabled),
              h("span", { className: "dsh-chip" }, h("b", null, totals.disabled), MTEXT.disabled),
              h("span", { className: "dsh-chip" }, h("b", null, totals.core), MTEXT.builtinCore),
              h("span", { className: "dsh-chip" }, h("b", null, totals.optional), MTEXT.builtinOptional),
            )
          : null,

        h(
          "div",
          { className: "dsh-controls" },
          h("input", {
            className: "dsh-search",
            value: query,
            placeholder: MTEXT.builtinSearch,
            onChange: (event) => setQuery(event.target.value),
          }),
          h(
            "div",
            { className: "dsh-seg", role: "group" },
            ...[
              ["all", MTEXT.builtinAll, totals?.bundles],
              ["on", MTEXT.enabled, totals?.enabled],
              ["off", MTEXT.builtinOffFilter, totals?.disabled],
              ["core", MTEXT.builtinCore, totals?.core],
              ["optional", MTEXT.builtinOptional, totals?.optional],
            ].map(([value, label, count]) =>
              h(
                "button",
                { key: value, type: "button", "data-on": filter === value ? "true" : "false", onClick: () => setFilter(value) },
                count ? `${label} ${count}` : label,
              ),
            ),
          ),
        ),

        notice ? h("p", { className: "dsh-notice", "data-kind": notice.kind }, notice.text) : null,

        status === "loading"
          ? h("div", { className: "dsh-empty" }, MTEXT.loading)
          : status === "error"
            ? h("div", { className: "dsh-empty" }, `${MTEXT.noManager} (${error})`)
            : shown.length === 0
              ? h("div", { className: "dsh-empty" }, MTEXT.builtinEmpty)
              : h(
                  "div",
                  { className: "dsh-list", "data-dsh-plugin-console-builtin-list": "true", "data-layout": layout },
                  ...shown.map((pkg) =>
                    h(
                      "section",
                      { className: "dsh-card", key: pkg.name, "data-dsh-plugin-console-builtin-bundle": pkg.name },
                      h(CardMark, {
                        src: pkg.manifest?.icon,
                        label: pkg.name,
                        kind: "builtin",
                        on: pkg.enabled,
                      }),
                      h(
                        "div",
                        { className: "dsh-card-main" },
                        h(
                          "div",
                          { className: "dsh-card-head" },
                          h("span", { className: "dsh-card-name", title: pkg.name }, layout === "grid" ? shortModule(pkg.name) : pkg.name),
                          h("span", { className: "dsh-card-ver" }, `v${pkg.version ?? "—"}`),
                          h("span", { className: `dsh-badge ${pkg.core ? "" : "dsh-badge-off"}` }, pkg.core ? MTEXT.builtinCore : MTEXT.builtinOptional),
                          pkg.enabled ? null : h("span", { className: "dsh-badge dsh-badge-off" }, MTEXT.builtinOff),
                          pkg.error ? h("span", { className: "dsh-badge dsh-badge-fail" }, MTEXT.broken) : null,
                          pkg.readOnlyReason || pkg.error
                            ? h(
                                "span",
                                {
                                  className: "dsh-badge dsh-badge-off",
                                  title:
                                    MTEXT.readOnlyReasons[pkg.readOnlyReason] ??
                                    MTEXT.builtinErrors[pkg.error?.code] ??
                                    pkg.readOnlyReason ??
                                    pkg.error?.code ??
                                    "",
                                },
                                MTEXT.builtinLocked,
                              )
                            : null,
                        ),
                        h(
                          "div",
                          { className: "dsh-card-desc", title: pkg.description ?? "" },
                          `${pluginDescription(pkg)} · ${MTEXT.builtinRows(pkg.rows)}`,
                        ),
                      ),
                      h(ToggleSwitch, {
                        className: "dsh-card-switch",
                        on: pkg.enabled,
                        disabled: Boolean(pkg.readOnlyReason) || Boolean(pkg.error) || busy === `toggle:${pkg.name}`,
                        title:
                          MTEXT.readOnlyReasons[pkg.readOnlyReason] ??
                          MTEXT.builtinErrors[pkg.error?.code] ??
                          pkg.readOnlyReason ??
                          pkg.error?.code ??
                          (pkg.enabled ? MTEXT.builtinToggleOff : MTEXT.builtinToggleOn),
                        onClick: () => askToggle(pkg),
                      }),
                    ),
                  ),
                ),

        h("p", { className: "dsh-note" }, MTEXT.builtinRowsNote),

        dialog
          ? h(Dialog, {
              title: `${dialog.wanted ? MTEXT.builtinToggleOn : MTEXT.builtinToggleOff} ${dialog.pkg.name}？`,
              lead: dialog.pkg.core
                ? dialog.wanted
                  ? MTEXT.builtinWarnCoreEnable(dialog.pkg.name)
                  : MTEXT.builtinWarnCore(dialog.pkg.name)
                : MTEXT.builtinWarnOptional(dialog.pkg.name, dialog.pkg.rows),
              lines: [MTEXT.builtinRows(dialog.pkg.rows), dialog.pkg.optional ? MTEXT.builtinOptional : MTEXT.builtinCore],
              body: h(
                "div",
                null,
                dialog.pkg.core
                  ? h("input", {
                      className: "dsh-search",
                      value: dialog.typed ?? "",
                      placeholder: MTEXT.builtinTypedHint(dialog.pkg.name),
                      onChange: (event) => setDialog((current) => ({ ...current, typed: event.target.value })),
                    })
                  : null,
                h("p", { className: "dsh-note" }, MTEXT.builtinSnapshot),
              ),
              confirmLabel: dialog.wanted ? MTEXT.builtinToggleOn : MTEXT.builtinToggleOff,
              danger: !dialog.wanted,
              confirmDisabled: dialog.pkg.core && (dialog.typed ?? "") !== dialog.pkg.name,
              busy: Boolean(busy),
              onCancel: () => setDialog(null),
              onConfirm: () => apply(dialog.pkg, dialog.wanted),
            })
          : null,
      );
    }

    function Tab(props) {
      const [overview, setOverview] = useState(() => consoleCache.surfaces?.data ?? null);
      const [status, setStatus] = useState(() => (consoleCache.surfaces ? "ready" : "loading"));
      const [error, setError] = useState("");
      const [query, setQuery] = useState("");
      const [filter, setFilter] = useState("all");
      const [open, setOpen] = useState({});
      const [detail, setDetail] = useState({});
      const [showOff, setShowOff] = useState(false);
      const [confirmId, setConfirmId] = useState("");
      const [busyId, setBusyId] = useState("");
      const [copied, setCopied] = useState("");
      const confirmTimer = useRef(null);

      const load = useCallback(async (rescan) => {
        setStatus((prev) => (prev === "ready" ? "refreshing" : "loading"));
        setError("");
        try {
          const payload = await sharedRequest(rescan ? "surfaces:rescan" : "surfaces", async () => {
            const response = await fetch(`${ENDPOINT}/${rescan ? "rescan" : "overview"}`, {
              method: rescan ? "POST" : "GET",
              headers: rescan ? { "content-type": "application/json" } : undefined,
              body: rescan ? "{}" : undefined,
              credentials: "same-origin",
            });
            const body = await response.json();
            if (!response.ok || !body?.ok) throw new Error(body?.error || `HTTP ${response.status}`);
            return body;
          });
          consoleCache.surfaces = { data: payload.overview, at: Date.now() };
          setOverview(payload.overview);
          setStatus("ready");
        } catch (cause) {
          if (consoleCache.surfaces) return;
          setError(String(cause?.message ?? cause));
          setStatus("error");
        }
      }, []);

      useEffect(() => {
        load(false);
        return () => {
          if (confirmTimer.current) clearTimeout(confirmTimer.current);
        };
      }, [load]);

      const packages = overview?.packages ?? [];
      const presets = overview?.presets ?? [];

      const toggleRow = useCallback(
        async (row) => {
          if (!row.entryId || busyId) return;
          if (row.enabled && confirmId !== row.rowId) {
            setConfirmId(row.rowId);
            if (confirmTimer.current) clearTimeout(confirmTimer.current);
            confirmTimer.current = setTimeout(() => setConfirmId(""), 4000);
            return;
          }
          setConfirmId("");
          setBusyId(row.rowId);
          try {
            const response = await fetch(`${ENDPOINT}/toggle`, {
              method: "POST",
              headers: { "content-type": "application/json" },
              credentials: "same-origin",
              body: JSON.stringify({ entryId: row.entryId, enabled: !row.enabled }),
            });
            const payload = await response.json();
            if (!response.ok || !payload?.ok) throw new Error(payload?.error || `HTTP ${response.status}`);
            const application = payload?.result?.application;
            await load(false);
            if (application && application !== "applied") {
              setError(
                isZh
                  ? `已写入，但需要重启才完全生效（${application}）。`
                  : `Written, but a restart is needed (${application}).`,
              );
            }
          } catch (cause) {
            setError(String(cause?.message ?? cause));
          } finally {
            setBusyId("");
          }
        },
        [busyId, confirmId, load],
      );

      const copy = useCallback(async (text) => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(text);
          setTimeout(() => setCopied((current) => (current === text ? "" : current)), 1600);
        } catch {
          /* clipboard denied — the value stays selectable in the detail panel */
        }
      }, []);

      const exportJson = useCallback(() => {
        if (!overview) return;
        const blob = new Blob([JSON.stringify(overview, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `dsh-plugin-console-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
      }, [overview]);

      const totals = overview?.totals;
      const needle = query.trim().toLowerCase();
      const matches = useCallback(
        (text) => !needle || String(text ?? "").toLowerCase().includes(needle),
        [needle],
      );

      const filteredPackages = useMemo(() => {
        if (!needle && filter === "all") return packages;
        return packages
          .map((pkg) => {
            const rows = pkg.rows.filter((row) => {
              if (filter !== "all" && (row.scan?.surfaces?.[filter]?.length ?? 0) === 0) return false;
              if (!needle) return true;
              if (matches(pkg.name) || matches(pkg.label)) return true;
              if (matches(row.rowId) || matches(row.moduleName)) return true;
              return KIND_ORDER.some((kind) =>
                (row.scan?.surfaces?.[kind] ?? []).some((hit) => matches(hit.name)),
              );
            });
            return rows.length > 0 || ((!needle || matches(pkg.name)) && pkg.rows.length === 0)
              ? { ...pkg, rows }
              : null;
          })
          .filter(Boolean);
      }, [packages, filter, needle, matches, showOff]);

      // One capability can be declared by several rows (a bundle mounted at the
      // app layer and inside a preset). Group them: the list answers "what does
      // this session get", not "how many times was it declared".
      const flatItems = useMemo(() => {
        if (filter === "all") return [];
        const grouped = new Map();
        for (const item of allCapabilities(packages)) {
          if (item.kind !== filter) continue;
          if (!showOff && !item.row.enabled) continue;
          if (
            needle &&
            !(
              matches(item.hit.name) ||
              matches(item.row.moduleName) ||
              matches(item.row.rowId) ||
              matches(item.pkg.name)
            )
          ) {
            continue;
          }
          const key = `${item.kind}:${item.hit.name}`;
          const seen = grouped.get(key);
          if (seen) {
            if (!seen.rows.some((row) => row.rowId === item.row.rowId)) seen.rows.push(item.row);
            continue;
          }
          grouped.set(key, { kind: item.kind, hit: item.hit, rows: [item.row], managed: item.pkg.managed === true });
        }
        return [...grouped.values()];
      }, [packages, filter, needle, matches, showOff]);

      const kindCount = (kind) => (totals ? totals[kind] ?? 0 : 0);

      const filters = ["all", ...KIND_ORDER].map((kind) => ({
        kind,
        label: kind === "all" ? TEXT.all : KIND_LABEL[kind],
        count: kind === "all" ? totals?.rows ?? 0 : kindCount(kind),
      }));

      return h(
        "div",
        { className: "dsh-surface", "data-dsh-plugin-console-tab": "surfaces" },
        h(
          "div",
          { className: "dsh-surface-head" },
          h(
            "div",
            null,
            props?.embedded ? null : h("h3", null, TEXT.title),
            h("p", { className: "dsh-surface-sub" }, TEXT.subtitle),
          ),
          h(
            "div",
            { className: "dsh-surface-actions" },
            h(
              "button",
              {
                type: "button",
                className: "dsh-btn",
                onClick: () => load(true),
                disabled: status === "loading" || status === "refreshing",
              },
              status === "refreshing" ? `${TEXT.refresh}…` : TEXT.refresh,
            ),
            h(
              "button",
              { type: "button", className: "dsh-btn", onClick: exportJson, disabled: !overview },
              TEXT.export,
            ),
          ),
        ),
        totals
          ? h(
              "div",
              { className: "dsh-stats" },
              h("span", { className: "dsh-chip", style: { borderStyle: "dashed" } }, TEXT.appLayer),
              h("span", { className: "dsh-chip" }, h("b", null, totals.bundles), TEXT.bundles),
              h(
                "span",
                { className: "dsh-chip" },
                h("b", null, totals.rows),
                TEXT.rows,
                h("span", { className: "dsh-dot", style: { color: "var(--dsw-alias-state-success-primary, #12a150)" } }),
                h("b", null, totals.enabledRows),
                TEXT.enabled,
              ),
              totals.failedRows > 0
                ? h(
                    "span",
                    { className: "dsh-chip", style: { color: "var(--dsw-alias-state-error-primary, #d1242f)" } },
                    h("b", null, totals.failedRows),
                    TEXT.failed,
                  )
                : null,
              totals.presets > 0
                ? h("span", { className: "dsh-chip" }, h("b", null, totals.presets), TEXT.presets)
                : null,
              totals.rows - totals.enabledRows > 0
                ? h(
                    "span",
                    {
                      className: "dsh-chip",
                      title: isZh
                        ? `这些行已停用；它们名下还有 ${totals.disabled} 项能力，不计入上面五类`
                        : `These rows are off; they still declare ${totals.disabled} surfaces, not counted above`,
                    },
                    h("b", null, totals.rows - totals.enabledRows),
                    TEXT.offCount,
                  )
                : null,
              ...KIND_ORDER.map((kind) =>
                h(
                  "span",
                  { className: "dsh-chip", key: kind, style: { color: KIND_COLOR[kind] } },
                  h("span", { className: "dsh-dot" }),
                  h("b", null, kindCount(kind)),
                  KIND_LABEL[kind],
                ),
              ),
            )
          : null,
        h(
          "div",
          { className: "dsh-controls" },
          h("input", {
            className: "dsh-search",
            value: query,
            placeholder: TEXT.search,
            onChange: (event) => setQuery(event.target.value),
            "aria-label": TEXT.search,
          }),
          h(
            "div",
            { className: "dsh-seg", role: "group", "aria-label": TEXT.filterHint },
            ...filters.map((item) =>
              h(
                "button",
                {
                  key: item.kind,
                  type: "button",
                  "data-on": filter === item.kind ? "true" : "false",
                  onClick: () => setFilter(item.kind),
                },
                item.count === undefined ? item.label : `${item.label} ${item.count}`,
              ),
            ),
          ),
          filter === "all"
            ? null
            : h(
                "label",
                { className: "dsh-toggle" },
                h("input", {
                  type: "checkbox",
                  checked: showOff,
                  onChange: (event) => setShowOff(event.target.checked),
                }),
                TEXT.showOff,
              ),
        ),
        status === "loading"
          ? h("div", { className: "dsh-empty" }, TEXT.loading)
          : status === "error"
            ? h(
                "div",
                { className: "dsh-empty" },
                h("div", null, `${TEXT.errorTitle}: ${error}`),
                h(
                  "button",
                  { type: "button", className: "dsh-btn", style: { marginTop: 10 }, onClick: () => load(false) },
                  TEXT.retry,
                ),
              )
            : h(
                "div",
                { className: "dsh-list" },
                status === "refreshing"
                  ? h("div", { className: "dsh-note", style: { marginTop: 0 } }, `${TEXT.refresh}…`)
                  : null,
                filter === "all" && presets.length > 0
                  ? h(PresetSection, {
                      presets,
                      open,
                      onToggle: (id) =>
                        setOpen((current) => ({ ...current, [`preset:${id}`]: !current[`preset:${id}`] })),
                    })
                  : null,
                filter === "all"
                  ? filteredPackages.length === 0
                    ? h("div", { className: "dsh-empty" }, TEXT.empty)
                    : filteredPackages.map((pkg) =>
                        h(PackageCard, {
                          key: pkg.name,
                          pkg,
                          isOpen: open[pkg.name] ?? Boolean(needle),
                          detail,
                          confirmId,
                          busyId,
                          copied,
                          onToggleOpen: () =>
                            setOpen((current) => ({ ...current, [pkg.name]: !(current[pkg.name] ?? Boolean(needle)) })),
                          onToggleRow: toggleRow,
                          onDetail: (rowId) =>
                            setDetail((current) => ({ ...current, [rowId]: !current[rowId] })),
                          onCopy: copy,
                        }),
                      )
                  : flatItems.length === 0
                    ? h("div", { className: "dsh-empty" }, TEXT.empty)
                    : h(
                        "div",
                        { className: "dsh-flat" },
                        ...flatItems.map((item) =>
                          h(FlatItem, {
                            key: `${item.rows[0].rowId}:${item.kind}:${item.hit.name}`,
                            item,
                            confirmId,
                            busyId,
                            onToggleRow: toggleRow,
                          }),
                        ),
                      ),
              ),
        h(
          "p",
          { className: "dsh-note dsh-legend" },
          ...KIND_ORDER.map((kind, index) =>
            h(
              "span",
              { className: "dsh-legend-item", key: kind },
              h("i", { className: "dsh-dot", style: { background: KIND_COLOR[kind] } }),
              KIND_LABEL[kind],
            ),
          ),
        ),
        h("p", { className: "dsh-note" }, TEXT.builtInNote),
        h("p", { className: "dsh-note" }, TEXT.staticNote),
        presets.length > 0 && filter === "all" ? h("p", { className: "dsh-note" }, TEXT.presetNote) : null,
      );
    }


    function PresetSection(props) {
      const { presets, open, onToggle } = props;
      return h(
        "div",
        { className: "dsh-presets" },
        h("div", { className: "dsh-section-label" }, `${TEXT.presets} · ${presets.length}`),
        ...presets.map((preset) => {
          const key = `preset:${preset.id}`;
          const isOpen = Boolean(open[key]);
          const enabledRows = preset.rows.filter((row) => row.enabled === true).length;
          const capCount = preset.rows.reduce(
            (sum, row) =>
              sum + KIND_ORDER.reduce((inner, kind) => inner + (row.scan?.surfaces?.[kind]?.length ?? 0), 0),
            0,
          );
          return h(
            "section",
            { className: "dsh-preset", key: preset.id, "data-dsh-plugin-console-preset": preset.id },
            h(
              "header",
              {
                className: "dsh-preset-head",
                role: "button",
                tabIndex: 0,
                onClick: () => onToggle(preset.id),
                onKeyDown: (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    onToggle(preset.id);
                  }
                },
              },
              h("span", { className: "dsh-caret", "data-open": isOpen ? "true" : "false" }, "▶"),
              h("span", { className: "dsh-preset-name" }, preset.name),
              preset.isDefault ? h("span", { className: "dsh-badge" }, TEXT.presetDefault) : null,
              preset.broken ? h("span", { className: "dsh-badge dsh-badge-fail" }, TEXT.presetBroken) : null,
              h(
                "span",
                { className: "dsh-pkg-meta" },
                `${preset.rows.length} ${TEXT.rows} · ${enabledRows} ${TEXT.enabled} · ${capCount} ${TEXT.capabilities}`,
              ),
            ),
            isOpen
              ? h(
                  "div",
                  { className: "dsh-preset-rows" },
                  ...preset.rows.map((row, index) => {
                    const tags = [];
                    for (const kind of KIND_ORDER) {
                      for (const hit of row.scan?.surfaces?.[kind] ?? []) tags.push({ kind, name: hit.name });
                    }
                    const visible = tags.slice(0, 5);
                    const rest = tags.length - visible.length;
                    const state =
                      row.enabled === true
                        ? { label: TEXT.enabled, cls: "dsh-badge-live" }
                        : row.enabled === "conditional"
                          ? { label: TEXT.conditional, cls: "dsh-badge" }
                          : { label: TEXT.offRow, cls: "dsh-badge-off" };
                    return h(
                      "div",
                      { className: "dsh-preset-row", key: `${row.entryId ?? row.moduleName}:${index}` },
                      h(
                        "div",
                        { className: "dsh-row-main" },
                        h("div", { className: "dsh-preset-mod" }, shortModule(row.moduleName)),
                        tags.length > 0
                          ? h(
                              "div",
                              { className: "dsh-tags" },
                              ...visible.map((tag, tagIndex) =>
                                h(
                                  "span",
                                  {
                                    key: `${tag.kind}:${tag.name}:${tagIndex}`,
                                    className: "dsh-tag",
                                    style: { color: KIND_COLOR[tag.kind] },
                                  },
                                  tag.name,
                                ),
                              ),
                              rest > 0 ? h("span", { className: "dsh-tag dsh-tag-more" }, `+${rest}`) : null,
                            )
                          : null,
                      ),
                      h("span", { className: `dsh-badge ${state.cls}` }, state.label),
                    );
                  }),
                )
              : null,
          );
        }),
      );
    }

    function PackageCard(props) {
      const { pkg, isOpen, detail, confirmId, busyId, copied, onToggleOpen, onToggleRow, onDetail, onCopy } = props;
      const [showEmptyRows, setShowEmptyRows] = useState(false);
      const enabledRows = pkg.rows.filter((row) => row.enabled).length;
      const capCount = pkg.rows.reduce(
        (sum, row) => sum + KIND_ORDER.reduce((inner, kind) => inner + (row.scan?.surfaces?.[kind]?.length ?? 0), 0),
        0,
      );
      const hasSurface = (row) => KIND_ORDER.some((kind) => (row.scan?.surfaces?.[kind]?.length ?? 0) > 0);
      const emptyRows = pkg.rows.filter((row) => !hasSurface(row));
      const visibleRows = showEmptyRows ? pkg.rows : pkg.rows.filter(hasSurface);
      const rowNodes = visibleRows.map((row) =>
        h(RowItem, {
          key: row.rowId,
          row,
          pkg,
          isOpen: Boolean(detail[row.rowId]),
          confirm: confirmId === row.rowId,
          busy: busyId === row.rowId,
          copied,
          onToggle: () => onToggleRow(row),
          onDetail: () => onDetail(row.rowId),
          onCopy,
        }),
      );
      if (emptyRows.length > 0) {
        rowNodes.push(
          h(
            "button",
            {
              key: "__more",
              className: "dsh-more-rows",
              onClick: () => setShowEmptyRows((value) => !value),
            },
            showEmptyRows ? TEXT.hideEmptyRows(emptyRows.length) : TEXT.showEmptyRows(emptyRows.length),
          ),
        );
      }
      return h(
        "section",
        { className: "dsh-pkg", "data-dsh-plugin-console-package": pkg.name },
        h(
          "header",
          {
            className: "dsh-pkg-head",
            onClick: onToggleOpen,
            role: "button",
            tabIndex: 0,
            onKeyDown: (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onToggleOpen();
              }
            },
          },
          h("span", { className: "dsh-caret", "data-open": isOpen ? "true" : "false" }, "▶"),
          h("span", { className: "dsh-pkg-name" }, pkg.name),
          h("span", { className: "dsh-badge" }, isOfficial(pkg) ? TEXT.official : TEXT.thirdParty),
          pkg.enabled ? null : h("span", { className: "dsh-badge dsh-badge-off" }, TEXT.disabled),
          h(
            "span",
            { className: "dsh-pkg-meta" },
            `${pkg.version ?? "—"} · ${pkg.rows.length} ${TEXT.rows} · ${enabledRows}/${pkg.rows.length} ${TEXT.enabled} · ${capCount} ${TEXT.capabilities}`,
          ),
        ),
        isOpen
          ? h(
              "div",
              { className: "dsh-rows" },
              pkg.rows.length === 0 ? h("div", { className: "dsh-empty" }, TEXT.empty) : rowNodes,
            )
          : null,
      );
    }

    function RowItem(props) {
      const { row, pkg, isOpen, confirm, busy, copied, onToggle, onDetail, onCopy } = props;
      const state = stateOf(row);
      const tags = [];
      for (const kind of KIND_ORDER) {
        for (const hit of row.scan?.surfaces?.[kind] ?? []) {
          tags.push({ kind, name: hit.name });
        }
      }
      const visible = tags.slice(0, 6);
      const rest = tags.length - visible.length;
      return h(
        "div",
        { className: "dsh-row", "data-dsh-plugin-console-row": row.rowId },
        h(
          "div",
          { className: "dsh-row-main" },
          h("div", { className: "dsh-row-id" }, row.rowId),
          h("div", { className: "dsh-row-mod" }, shortModule(row.moduleName)),
          tags.length > 0
            ? h(
                "div",
                { className: "dsh-tags" },
                ...visible.map((tag, index) =>
                  h(
                    "span",
                    {
                      key: `${tag.kind}:${tag.name}:${index}`,
                      className: "dsh-tag",
                      style: { color: KIND_COLOR[tag.kind] },
                      title: `${KIND_LABEL[tag.kind]}: ${tag.name}`,
                    },
                    tag.name,
                  ),
                ),
                rest > 0 ? h("span", { className: "dsh-tag dsh-tag-more" }, `+${rest}`) : null,
              )
            : h("div", { className: "dsh-tags" }, h("span", { className: "dsh-tag dsh-tag-more" }, TEXT.emptySurfaces)),
          isOpen
            ? h(
                "div",
                { className: "dsh-detail" },
                h(
                  "dl",
                  null,
                  h("dt", null, "entry"),
                  h("dd", null, row.entryId ?? "—"),
                  h("dt", null, "module"),
                  h("dd", null, row.moduleName),
                  h("dt", null, "package"),
                  h("dd", null, row.scan?.root ?? (row.scan?.error || "—")),
                  h("dt", null, "scan"),
                  h(
                    "dd",
                    null,
                    `${row.scan?.status ?? "?"} · ${row.scan?.files ?? 0} files · ${fmtBytes(row.scan?.bytes ?? 0)}`,
                  ),
                  pkg.overrides?.includes(row.rowId)
                    ? [h("dt", { key: "ot" }, "override"), h("dd", { key: "od" }, "declared by another layer")]
                    : null,
                ),
                tags.length > 0
                  ? h(
                      "ul",
                      { className: "dsh-hits" },
                      ...tags.map((tag, index) =>
                        h(
                          "li",
                          { className: "dsh-hit", key: `${tag.kind}:${index}` },
                          h("code", null, tag.name),
                          h("span", null, `${KIND_LABEL[tag.kind]} · ${findHit(row, tag.kind, tag.name)}`),
                        ),
                      ),
                    )
                  : null,
                row.diagnostic ? h("p", { className: "dsh-diag" }, row.diagnostic) : null,
                h(
                  "div",
                  { style: { marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" } },
                  h(
                    "button",
                    {
                      type: "button",
                      className: "dsh-btn dsh-btn-ghost",
                      onClick: () => onCopy(row.rowId),
                    },
                    copied === row.rowId ? TEXT.copied : TEXT.copy,
                  ),
                  row.entryId
                    ? h(
                        "button",
                        {
                          type: "button",
                          className: "dsh-btn dsh-btn-ghost",
                          onClick: () => onCopy(row.entryId),
                        },
                        copied === row.entryId ? TEXT.copied : TEXT.copyEntry,
                      )
                    : null,
                ),
              )
            : null,
        ),
        h(
          "div",
          { className: "dsh-row-side" },
          h("span", { className: `dsh-badge ${state.cls}` }, state.label),
          h(
            "button",
            {
              type: "button",
              className: "dsh-btn dsh-btn-ghost",
              onClick: onDetail,
              "aria-expanded": isOpen,
            },
            TEXT.detail,
          ),
          pkg.managed && row.entryId
            ? h(
                "button",
                {
                  type: "button",
                  className: `dsh-btn ${row.enabled ? "dsh-btn-danger" : ""}`,
                  onClick: onToggle,
                  disabled: busy,
                },
                busy ? "…" : confirm ? TEXT.confirmOff : row.enabled ? TEXT.turnOff : TEXT.turnOn,
              )
            : row.entryId
              ? h("span", { className: "dsh-badge dsh-badge-off", title: TEXT.builtInNote }, TEXT.builtInReadOnly)
              : null,
        ),
      );
    }

    function findHit(row, kind, name) {
      const hit = (row.scan?.surfaces?.[kind] ?? []).find((item) => item.name === name);
      return hit ? `${hit.file}:${hit.line}` : "";
    }

    function FlatItem(props) {
      const { item, confirmId, busyId, onToggleRow } = props;
      const { hit, kind } = item;
      const row = item.rows[0];
      const extra = item.rows.length - 1;
      const managed = item.managed === true;
      const state = stateOf(row);
      const busy = busyId === row.rowId;
      return h(
        "div",
        { className: "dsh-flat-item" },
        h(
          "div",
          { className: "dsh-row-main" },
          h("div", { className: "dsh-flat-name" }, hit.name),
          h(
            "div",
            { className: "dsh-flat-sub" },
            `${KIND_LABEL[kind]} · ${row.rowId}${extra > 0 ? ` +${extra}` : ""} · ${shortModule(row.moduleName)}`,
          ),
          h("div", { className: "dsh-flat-sub" }, `${hit.file}:${hit.line}`),
        ),
        h(
          "div",
          { className: "dsh-row-side" },
          h("span", { className: `dsh-badge ${state.cls}` }, state.label),
          managed && row.entryId
            ? h(
                "button",
                {
                  type: "button",
                  className: `dsh-btn ${row.enabled ? "dsh-btn-danger" : ""}`,
                  onClick: () => onToggleRow(row),
                  disabled: busy,
                },
                busy ? "…" : confirmId === row.rowId ? TEXT.confirmOff : row.enabled ? TEXT.turnOff : TEXT.turnOn,
              )
            : row.entryId
              ? h("span", { className: "dsh-badge dsh-badge-off", title: TEXT.builtInNote }, TEXT.builtInReadOnly)
              : null,
        ),
      );
    }

    function ConsolePanelPage() {
      return h(
        "div",
        { className: "dsh-console-panel", "data-dsh-plugin-console-panel": PANEL_ID },
        h(
          "div",
          { className: "dsh-console-panel-head" },
          h("h1", { className: "dsh-console-panel-title" }, MTEXT.title),
          h("p", { className: "dsh-console-panel-intro" }, MTEXT.panelIntro),
        ),
        h(ConsolePage, null),
      );
    }

    function RailIcon({ size }) {
      const px = Number(size) || 18;
      return h(
        "svg",
        {
          className: "dsh-console-rail-icon",
          width: px,
          height: px,
          viewBox: "0 0 24 24",
          fill: "none",
          "aria-hidden": "true",
        },
        h("path", {
          d: "M12 12 5.6 6.4M12 12l6.4-5.6M12 12v7.2",
          stroke: "currentColor",
          "stroke-width": "1.7",
          "stroke-linecap": "round",
        }),
        h("circle", { cx: "12", cy: "12", r: "2.9", stroke: "currentColor", "stroke-width": "1.7" }),
        h("circle", { cx: "4.6", cy: "5.4", r: "1.9", stroke: "currentColor", "stroke-width": "1.7" }),
        h("circle", { cx: "19.4", cy: "5.4", r: "1.9", stroke: "currentColor", "stroke-width": "1.7" }),
        h("circle", { cx: "12", cy: "20.4", r: "1.9", stroke: "currentColor", "stroke-width": "1.7" }),
      );
    }

    const inject = ["slots"];

    function apply(ctx) {
      ensureStyles();
      const offConsole = ctx.slots.inject("plugins.tab", () =>
        ctx.slots.register(
          {
            name: "plugins.tab",
            id: SLOT_ID,
            label: MTEXT.tab,
            order: 12,
          },
          (props) => h(ConsolePage, props),
        ),
      );
      const offPanel = ctx.slots.inject("main", () =>
        ctx.slots.register(
          {
            name: "main",
            key: PANEL_ID,
          },
          () => h(ConsolePanelPage, null),
        ),
      );
      const offRail = ctx.slots.inject("sidebar.panellist", () =>
        ctx.slots.register(
          {
            name: "sidebar.panellist",
            id: PANEL_ID,
            order: 5,
            label: () => MTEXT.tab,
          },
          (props) => h(RailIcon, props),
        ),
      );
      ctx.effect(
        () => () => {
          offPanel();
          offRail();
        },
        "dsh-plugin-console: sidebar entry lifecycle",
      );
      ctx.effect(() => () => offConsole(), "dsh-plugin-console: console tab lifecycle");
    }

    exports.apply = apply;
    exports.inject = inject;
    exports.SLOT_ID = SLOT_ID;
    exports.PANEL_ID = PANEL_ID;
    return module.exports;
  },
});
