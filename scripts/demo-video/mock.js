/* In-browser stand-in for the Tauri backend, used only to record the demo
 * video. Injected before the app loads; never shipped. */
(() => {
  const ASSET = "https://assets.noota.test/";
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const iso = (minsAgo = 0) => new Date(Date.now() - minsAgo * 60000).toISOString();
  let seq = 100;
  const uid = (p) => `${p}-${++seq}`;

  const para = (text) => ({ type: "paragraph", content: text });
  const h2 = (text) => ({ type: "heading", props: { level: 2 }, content: text });
  const bullet = (text) => ({ type: "bulletListItem", content: text });
  const check = (text, checked = false) => ({
    type: "checkListItem",
    props: { checked },
    content: text,
  });

  const MESSY =
    "we should freeze features by thursday and fix the bugs that users reported in beta then ship the launch build on friday";
  const FIXED =
    "We should freeze features by Thursday, fix the bugs that users reported in the beta, and ship the launch build on Friday.";

  const launchBlocks = [
    para(
      "Everything for the v1 launch lives on this page. Notes stay on this Mac: no account, no sync, no waiting.",
    ),
    h2("Goals"),
    bullet("Ship the offline editor with PDF export"),
    bullet("Publish the landing page and the macOS download"),
    bullet("Get the first 50 people writing in Noota"),
    para(
      "A calm launch matters more than a loud one. Every task below should make the first ten minutes with the app better.",
    ),
    h2("Timeline"),
    para("Private beta starts Monday. Public release follows the week after."),
    para(MESSY),
    para(
      "Anything that slips goes to the next point release, so the launch date stays put.",
    ),
    h2("Launch checklist"),
    check("Record the product demo video", true),
    check("Write the release notes", true),
    check("Test the DMG on a clean Mac"),
    check("Announce on launch day"),
    h2("Assets"),
    para("Screenshots, the demo video and the sample PDF go here."),
    para(""),
  ];

  const pages = [
    {
      id: "p-launch",
      parent_id: null,
      title: "Product launch plan",
      icon: "🚀",
      content: launchBlocks,
      created_at: iso(900),
      updated_at: iso(3),
    },
    {
      id: "p-meet",
      parent_id: null,
      title: "Weekly meeting notes",
      icon: "📝",
      content: [para("Agenda, decisions and follow-ups.")],
      created_at: iso(800),
      updated_at: iso(60),
    },
    {
      id: "p-read",
      parent_id: null,
      title: "Reading list",
      icon: "📚",
      content: [para("Books and articles to get through this quarter.")],
      created_at: iso(700),
      updated_at: iso(300),
    },
    {
      id: "p-trip",
      parent_id: null,
      title: "Trip to Lisbon",
      icon: "✈️",
      content: [para("Flights, hotel, and a few places to eat.")],
      created_at: iso(600),
      updated_at: iso(1200),
    },
    {
      id: "p-ideas",
      parent_id: "p-launch",
      title: "Launch ideas",
      icon: "💡",
      content: [para("Rough ideas that did not make the plan.")],
      created_at: iso(500),
      updated_at: iso(1500),
    },
  ].map((p) => ({
    cover: "",
    cover_position_y: 50,
    full_width: true,
    font_style: "default",
    deleted_at: null,
    ...p,
    content_json: JSON.stringify(p.content),
  }));

  const toSummary = (p) => ({
    id: p.id,
    parent_id: p.parent_id,
    title: p.title,
    icon: p.icon,
    created_at: p.created_at,
    updated_at: p.updated_at,
    child_count: pages.filter((c) => c.parent_id === p.id).length,
    deleted_at: null,
  });

  const files = [
    ["moodboard-v2.jpg", "Moodboard for the launch visuals", "image/jpeg", "a-1.jpg", 412000],
    ["team-offsite.jpg", "Team offsite, Lisbon", "image/jpeg", "a-2.jpg", 536000],
    ["pricing-sheet.pdf", "", "application/pdf", "", 188000],
    ["brand-colors.jpg", "Violet palette used across the brand", "image/jpeg", "a-3.jpg", 298000],
    ["release-notes.txt", "", "text/plain", "", 4200],
    ["app-icon.jpg", "Icon exploration, round 3", "image/jpeg", "a-4.jpg", 210000],
  ].map(([name, caption, mime, asset, size], i) => ({
    id: `f-${i + 1}`,
    name,
    caption,
    mime,
    size,
    path: asset ? ASSET + asset : `${ASSET}doc-${i}`,
    created_at: iso(2000 - i * 90),
  }));

  const AI_META = {
    "IMG_4021.jpg": {
      name: "violet pink gradient",
      caption: "A soft gradient sweeping from deep violet to pink.",
    },
  };

  const handlers = {
    get_data_dir: () => "~/Library/Application Support/Noota",
    list_all_pages: () => pages.filter((p) => !p.deleted_at).map(toSummary),
    open_home_page: () => pages[0],
    open_page: ({ id }) => pages.find((p) => p.id === id),
    create_new_page: ({ parentId, title, icon }) => {
      const p = {
        id: uid("p"),
        parent_id: parentId,
        title,
        icon,
        cover: "",
        cover_position_y: 50,
        full_width: true,
        font_style: "default",
        content_json: "[]",
        created_at: iso(),
        updated_at: iso(),
        deleted_at: null,
      };
      pages.push(p);
      return p;
    },
    upsert_page: (a) => {
      const p = pages.find((x) => x.id === a.id);
      if (!p) return null;
      Object.assign(p, {
        title: a.title,
        icon: a.icon,
        cover: a.cover,
        content_json: a.contentJson,
        font_style: a.fontStyle,
        updated_at: iso(),
      });
      return p;
    },
    search_all_pages: () => [],
    list_trash: () => [],
    files_list: () => files.slice().sort((a, b) => b.created_at.localeCompare(a.created_at)),
    files_add: async ({ data, fileName }) => {
      const blob = new Blob([new Uint8Array(data)], { type: "image/jpeg" });
      const entry = {
        id: uid("f"),
        name: fileName,
        caption: "",
        mime: /\.jpe?g$/i.test(fileName) ? "image/jpeg" : "image/png",
        size: data.length,
        path: URL.createObjectURL(blob),
        created_at: iso(),
      };
      files.unshift(entry);
      await sleep(900);
      return entry;
    },
    files_update: ({ id, name, caption }) => {
      const f = files.find((x) => x.id === id);
      Object.assign(f, { name, caption });
      return f;
    },
    files_delete: ({ id }) => {
      const i = files.findIndex((x) => x.id === id);
      if (i >= 0) files.splice(i, 1);
    },
    write_attachment_file: ({ data, fileName }) =>
      URL.createObjectURL(new Blob([new Uint8Array(data)])),
    ai_has_key: () => true,
    ai_save_key: () => null,
    ai_remove_key: () => null,
    ai_chat: async ({ messages }) => {
      const last = messages[messages.length - 1];
      await sleep(1300);
      if (Array.isArray(last.content)) {
        const text = last.content.find((c) => c.type === "text")?.text || "";
        const key = Object.keys(AI_META).find((k) => text.includes(k));
        return JSON.stringify(
          AI_META[key] || { name: "untitled image", caption: "An image." },
        );
      }
      const t = String(last.content);
      if (t.includes("Fix spelling")) return FIXED;
      if (t.includes("Summarize the following note page"))
        return "- Ship the offline editor and PDF export\n- Beta Monday, public release the week after";
      return "Connected.";
    },
  };

  const internals = {
    invoke: async (cmd, args) => {
      const h = handlers[cmd];
      if (!h) {
        console.warn("[mock] unhandled command", cmd);
        return null;
      }
      return JSON.parse(JSON.stringify((await h(args || {})) ?? null));
    },
    transformCallback: () => 0,
    convertFileSrc: (p) => p,
    metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main" } },
  };
  window.__TAURI_INTERNALS__ = internals;
  window.isTauri = true;

  // Theme + AI settings so the recording starts in the intended state.
  try {
    localStorage.setItem("noota.uiTheme", "light");
    localStorage.setItem(
      "noota.pdfPrintSettings",
      JSON.stringify({
        pageDividers: false,
        footerBorder: {
          enabled: true,
          color1: "#7c48ee",
          color2: "#ff7ab8",
          thickness1: 1.5,
          thickness2: 0.8,
          gap: 2,
        },
        generatedCovers: { enabled: true, style: "brand" },
      }),
    );
    localStorage.setItem(
      "noota.aiSettings",
      JSON.stringify({
        enabled: true,
        provider: "grok",
        models: {},
        baseUrls: {},
        autoImageMeta: true,
      }),
    );
  } catch {
    /* ignore */
  }

  // Fake cursor so the video shows where the "user" is pointing.
  window.addEventListener("DOMContentLoaded", () => {
    const style = document.createElement("style");
    style.textContent = `
      #demo-cursor{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;
        width:26px;height:26px;transform:translate(-100px,-100px);
        filter:drop-shadow(0 2px 3px rgba(0,0,0,.35));transition:none}
      .demo-ripple{position:fixed;z-index:2147483646;pointer-events:none;width:12px;height:12px;
        margin:-6px 0 0 -6px;border-radius:50%;background:rgba(124,72,238,.35);
        animation:demo-ripple .55s ease-out forwards}
      @keyframes demo-ripple{to{transform:scale(4.2);opacity:0}}
    `;
    document.head.appendChild(style);
    const c = document.createElement("div");
    c.id = "demo-cursor";
    c.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26"><path d="M4 2.5v17l4.6-4.1 3 6.6 2.7-1.2-3-6.5H18z" fill="#111" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    document.body.appendChild(c);
    window.addEventListener(
      "mousemove",
      (e) => {
        c.style.transform = `translate(${e.clientX - 4}px, ${e.clientY - 2}px)`;
      },
      true,
    );
    window.addEventListener(
      "mousedown",
      (e) => {
        const r = document.createElement("div");
        r.className = "demo-ripple";
        r.style.left = e.clientX + "px";
        r.style.top = e.clientY + "px";
        document.body.appendChild(r);
        setTimeout(() => r.remove(), 700);
      },
      true,
    );
  });
})();
