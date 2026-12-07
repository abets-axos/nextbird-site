// 옆집참새 local prototype UI. Reads the generated snapshot (catalog.js) and the shared
// rules (core.js). No network. Saved events and interests stay in this browser only.
(() => {
  "use strict";
  const C = window.NextbirdCore;
  const snapshot = window.NEXTBIRD_SNAPSHOT;
  const main = document.querySelector("main");
  const notice = document.querySelector("#notice");
  const SAVED_KEY = "nextbird.v2.saved";
  const PREFS_KEY = "nextbird.v2.interests";
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";

  const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const icon = name => `<span class="icon ${name}-icon" aria-hidden="true"></span>`;
  const announce = text => { notice.textContent = ""; setTimeout(() => { notice.textContent = text; }, 30); };

  // A missing or invalid snapshot is a failure, never "zero results". The address is kept.
  if (!C || !C.validateSnapshot(snapshot)) {
    main.innerHTML = `<section class="collection"><div class="empty failure" role="alert">
      <img src="assets/sparrow.png" alt="" width="70" height="51"><h1>행사 정보를 불러오지 못했어요</h1>
      <p>잠시 뒤 다시 시도해 주세요. 보고 있던 주소와 검색 조건은 그대로 둘게요.</p>
      <button class="primary" type="button" data-retry>다시 시도</button></div></section>`;
    document.title = "불러오기 실패 · 옆집참새";
    document.addEventListener("click", e => { if (e.target.closest("[data-retry]")) location.reload(); });
    return;
  }

  // ---------- local storage (this browser only) ----------
  let storageOk = true;
  let unreadable = false;
  function readStore(key, fallback) {
    let raw;
    try { raw = localStorage.getItem(key); } catch { storageOk = false; return fallback; }
    if (raw === null) return fallback;
    try { return JSON.parse(raw) ?? fallback; } catch {
      // Keep the unreadable value aside instead of overwriting it on the next save.
      unreadable = true;
      try { localStorage.setItem(`${key}.unreadable`, raw); } catch { storageOk = false; }
      return fallback;
    }
  }
  function writeStore(key, value) {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(value));
    } catch { storageOk = false; }
  }
  // Saved entries are {id, savedAt}. Unknown ids are never dropped silently; old ids follow aliases.
  let saved = readStore(SAVED_KEY, []);
  saved = (Array.isArray(saved) ? saved : []).filter(x => x && typeof x.id === "string")
    .map(x => ({ id: x.id, savedAt: typeof x.savedAt === "string" ? x.savedAt : null }));
  const migrated = saved.map(x => ({ ...x, id: C.resolveId(snapshot, x.id) }));
  if (JSON.stringify(migrated) !== JSON.stringify(saved)) { saved = migrated; writeStore(SAVED_KEY, saved); }
  const isSaved = id => saved.some(x => x.id === id);
  let prefs = C.cleanPrefs(readStore(PREFS_KEY, null), snapshot);

  const footNote = document.querySelector(".foot span");
  const stamp = iso => `${C.dayLabel(iso, false)} ${iso.slice(11, 16)}`;
  // Real data: no collection time or source list under any page (Founder, 2026-12-07). Each event's page keeps its
  // own credit line and check time; the main page keeps the one licence credit. The fictional demo keeps its label.
  if (footNote) {
    if (snapshot.demo) footNote.lastChild.textContent = `가상 행사로 만든 미리보기 · ${stamp(snapshot.asOf)} 기준`;
    else footNote.hidden = true;
  }
  const sourceById = new Map(snapshot.sources.map(s => [s.id, s]));
  const events = new Map(snapshot.events.map(e => [e.id, e]));
  // Closed events (real data): kept as a record on their own page, newest first; never in today, search or briefs.
  const closedEvents = ((window.NEXTBIRD_CLOSED && window.NEXTBIRD_CLOSED.events) || []).filter(e => e && e.id && e.archive && !events.has(e.id));
  const closedById = new Map(closedEvents.map(e => [e.id, e]));
  const picks = snapshot.edition.picks.map(id => events.get(id)).filter(Boolean);
  const today = snapshot.today;

  const GONE_REASON = { curating: "행사 정보를 다시 확인하고 있어요", closed: "신청이 마감됐어요", revoked: "출처가 게시를 철회했어요", hidden: "출처가 표시를 허락하지 않아요", removed: "출처에서 내려갔어요", missing: "더 이상 찾을 수 없어요" };

  // ---------- small pieces ----------
  const statusClass = e => ({ "취소": "s-cancelled", "지난 행사": "s-past", "마감": "s-closed", "시간 변경": "s-changed", "확인 필요": "s-stale", "신청 확인 불가": "s-unknown", "접수 예정": "s-unknown" })[C.statusLabel(e)] || "s-open";
  const statusChip = e => `<span class="chip-status ${statusClass(e)}">${esc(C.statusLabel(e))}</span>`;
  const topic = e => C.topicLabel(snapshot, e.topic);
  const coverKey = e => e.cover.src.replace(/^.*\//, "").replace(/\.\w+$/, "");
  // The event's own image (cropped for the app at build time) when there is one; otherwise its drawn cover.
  // A photo licensed without changes (photo.whole) is never cropped or blurred: its frame takes the photo's own
  // proportions (photo.w x photo.h), so the photo fills it edge to edge.
  // Each photo names the list it came from (data-credit), so a page of photos can credit them (render()).
  const creditOf = e => e.photo && e.photo.credit ? ` data-credit="${esc(e.photo.credit)}"` : "";
  const poster = (e, cls = "poster") => e.photo
    ? `<img class="${cls} photo${e.photo.whole ? " whole" : ""}" src="${esc(e.photo.card)}" alt="${esc(`${e.title} 행사 이미지`)}" width="${e.photo.whole && e.photo.w ? e.photo.w : 720}" height="${e.photo.whole && e.photo.h ? e.photo.h : 900}"${creditOf(e)}>`
    : `<img class="${cls} drawn" src="${esc(e.cover.src)}" alt="${esc(e.cover.alt)}" width="1152" height="912">`;
  const thumb = e => e.photo
    ? e.photo.whole
      // A whole photo keeps its own proportions inside a fixed slot, so rows stay aligned and no band shows.
      ? `<span class="thumb-slot"><img class="thumb whole" src="${esc(e.photo.thumb)}" alt="" width="${e.photo.tw || 76}" height="${e.photo.th || 76}" loading="lazy"${creditOf(e)}></span>`
      : `<img class="thumb" src="${esc(e.photo.thumb)}" alt="" width="76" height="76" loading="lazy"${creditOf(e)}>`
    : `<img class="thumb drawn" src="${esc(e.cover.src)}" alt="" width="76" height="76" loading="lazy">`;
  const titleOf = e => e.displayTitle || e.title;
  const wholeFrame = e => (e.photo && e.photo.whole && e.photo.w ? " whole-frame" : "");
  const kicker = e => e.kicker ? `<p class="kicker">${esc(e.kicker)}</p>` : "";
  // The stage: the page takes the colour of the invitation shown (a blurred copy of its image and its tone).
  const stage = document.querySelector(".backdrop");
  let backdrop = null; // created on first use, so the page never holds an image without a source
  const themeColor = document.querySelector('meta[name="theme-color"]');
  const PAPER = themeColor ? themeColor.content : "#f8f7f1";
  function setStage(e) {
    const on = !!e;
    document.body.classList.toggle("immersive", on);
    if (on) {
      const tone = (e.photo && e.photo.tone) || "#24342b";
      document.documentElement.style.setProperty("--tone", tone);
      // The blurred backdrop uses the photo only when the photo may be changed; otherwise the tone alone.
      const src = e.photo && !e.photo.whole ? e.photo.card : e.photo ? "" : e.cover.src;
      if (!backdrop && stage) { backdrop = document.createElement("img"); backdrop.alt = ""; stage.append(backdrop); }
      if (backdrop && src) { if (backdrop.getAttribute("src") !== src) backdrop.setAttribute("src", src); backdrop.hidden = false; }
      else if (backdrop) { backdrop.removeAttribute("src"); backdrop.hidden = true; }
      if (themeColor) themeColor.content = tone;
    } else if (themeColor) themeColor.content = PAPER;
  }
  const sessionCount = e => (e.sessions || []).filter(s => !s.past).length;
  const placeLine = e => e.mode === "online" ? "온라인" : `${esc(C.placeLabel(e))}${e.venue ? `<span class="middot">·</span>${esc(e.venue)}` : ""}`;
  const when = e => { const w = C.whenParts(e); return `<span class="fact-date">${esc(w.date)}</span>${w.time ? `<span class="fact-time">${esc(w.time)}</span>` : ""}`; };
  const facts = e => `<div class="facts">
      <div>${icon("calendar")}<span>${when(e)}</span></div>
      <div>${icon("pin")}<span>${placeLine(e)}</span></div></div>`;
  const tags = e => `<div class="tags"><span class="category">${esc(topic(e))}</span><span class="fee">${esc(C.priceText(e))}</span></div>`;
  const saveButton = (e, wide) => wide
    ? `<button class="primary" type="button" data-save="${esc(e.id)}" aria-pressed="${isSaved(e.id)}">${icon(isSaved(e.id) ? "saved" : "bookmark")}${isSaved(e.id) ? "보관 해제" : "초대장 보관"}</button>`
    : `<button class="save-action" type="button" data-save="${esc(e.id)}" aria-pressed="${isSaved(e.id)}" aria-label="${isSaved(e.id) ? "보관 해제" : "초대장 보관"}">${icon(isSaved(e.id) ? "saved" : "bookmark")}</button>`;
  function row(e, extra = "") {
    return `<a href="#invite/${encodeURIComponent(e.id)}" data-event="${esc(e.id)}">${thumb(e)}
      <span><strong>${esc(e.title)}</strong><small class="row-when">${esc(C.whenLabel(e))}</small><small>${esc(C.placeLabel(e))} · ${esc(C.priceText(e))}</small>${extra}</span>
      ${statusChip(e)}</a>`;
  }
  const list = items => `<ul class="results">${items.map(e => `<li>${row(e)}</li>`).join("")}</ul>`;

  // ---------- today: a finite edition, one invitation at a time ----------
  function renderToday(arg) {
    const head = (position, total) => `<div class="issue-head"><div class="issue-heading">
        <span class="issue-date"><span class="line-mark"></span>${esc(C.dayLabel(today))} · ${snapshot.demo ? "시연판" : snapshot.editionKind === "rules" ? "분야마다 한 장씩" : "편집판"}</span>
        <h1 id="home-title" tabindex="-1">오늘의 초대장<span class="title-dot">.</span></h1></div>${position}</div>`;
    const briefCount = C.hasPrefs(prefs) ? C.brief(snapshot, prefs).items.length : null;
    const briefLink = briefCount === null ? `<a href="#brief">내 관심사로 고르기</a>`
      : `<a href="#brief" class="brief-entry">내 브리핑 ${briefCount}건</a>`;
    // Council decision (option B): the briefing entry comes before the first card. Each rule-based card says
    // in a few words why it is in the edition (its topic, and when it starts or how long it still runs).
    const reason = e => snapshot.editionKind === "rules" ? `<p class="pick-reason"><span>${esc(topic(e))}</span>${esc(C.pickReason(snapshot, e))}</p>` : "";
    const links = `<p class="issue-links">${briefLink}<a href="#today/list">목록으로 보기</a></p>`;
    if (!picks.length) {
      main.innerHTML = `<section class="discovery">${head("", 0)}<div class="empty"><h2>이번 호에 발행된 초대장이 없어요</h2>
        <p>검색으로 다른 행사를 둘러보세요.</p><a class="primary" href="#search">행사 검색${icon("arrow")}</a></div></section>`;
      return "오늘의 초대장";
    }
    if (arg === "list") {
      main.innerHTML = `<section class="collection"><a class="back" href="#today">${icon("back")}한 장씩 보기</a>
        <h1 tabindex="-1">오늘의 초대장 목록</h1><p class="list-count">${esc(C.dayLabel(today))} · ${picks.length}장</p>${list(picks)}</section>`;
      return "오늘의 초대장 목록";
    }
    const atEnd = arg === "end";
    const index = atEnd ? picks.length : Math.max(0, picks.findIndex(e => e.id === arg));
    const target = i => (i < 0 ? "#today" : i >= picks.length ? "#today/end" : `#today/${encodeURIComponent(picks[i].id)}`);
    const pager = (enabled, href, direction, label) => enabled
      ? `<a class="circle" href="${href}" aria-label="${label}">${icon(direction)}</a>`
      : `<button class="circle" type="button" disabled aria-label="${label}">${icon(direction)}</button>`;
    const fraction = atEnd
      ? `<span class="fraction" aria-label="이번 호 끝">끝</span>`
      : `<span class="fraction" aria-label="초대장 ${index + 1}장째, 전체 ${picks.length}장"><b>${String(index + 1).padStart(2, "0")}</b> / ${String(picks.length).padStart(2, "0")}</span>`;
    const position = `<div class="issue-pager">${fraction}${pager(index > 0, target(index - 1), "left", "이전 초대장")}${pager(!atEnd, target(index + 1), "right", "다음 초대장")}</div>`;
    if (atEnd) {
      main.innerHTML = `<section class="discovery" aria-labelledby="home-title">${head(position)}
        <article class="feature end-card"><div><img src="assets/sparrow.png" alt="" width="70" height="51">
          <h2>오늘 초대장을 모두 봤어요</h2>
          <p>이번 호는 ${picks.length}장이 전부예요. 더 둘러보려면 검색을, 다시 보고 싶은 행사는 보관함을 열어 보세요.</p>
          <div class="actions"><a class="primary" href="#search">행사 검색${icon("arrow")}</a><a class="secondary" href="#saved">보관함 보기</a><a class="secondary" href="#brief">${briefCount === null ? "내 관심사로 고르기" : `내 브리핑 ${briefCount}건`}</a>${closedEvents.length ? `<a class="secondary" href="#closed">마감된 행사 ${closedEvents.length}건</a>` : ""}</div>
        </div></article></section>`;
      return "오늘의 초대장 끝";
    }
    const e = picks[index];
    setStage(e);
    const more = sessionCount(e) > 1 ? `<p class="more-sessions">이 행사는 ${sessionCount(e)}회 열려요</p>` : "";
    main.innerHTML = `<section class="discovery" aria-labelledby="home-title">${head(position)}${links}
      <article class="feature invite-card">
        <a class="feature-image${wholeFrame(e)}" href="#invite/${encodeURIComponent(e.id)}" data-event="${esc(e.id)}" aria-label="${esc(e.title)} 초대장 열기">${poster(e)}</a>
        <div class="feature-copy">
          ${reason(e)}${kicker(e)}
          <h2 class="event-title">${esc(titleOf(e))}</h2>
          ${e.note ? `<p class="editor-line">${esc(e.note)}</p>` : ""}
          ${facts(e)}${more}
          <div class="card-meta">${snapshot.editionKind === "rules" ? `<div class="tags"><span class="fee">${esc(C.priceText(e))}</span></div>` : tags(e)}${statusChip(e)}</div>
          <div class="actions"><a class="primary" href="#invite/${encodeURIComponent(e.id)}" data-event="${esc(e.id)}">초대장 열기${icon("arrow")}</a>${saveButton(e)}</div>
        </div>
      </article></section>`;
    return "오늘의 초대장";
  }

  // ---------- detail ----------
  function noticeBoxes(e) {
    const out = [];
    const names = new Map(snapshot.sources.map(s => [s.id, s.name]));
    if (e.changes.length) {
      out.push(`<div class="notice-box"><h2>바뀐 내용</h2><ul>${e.changes.map(c =>
        `<li>${esc(C.changeSummary(c))} <small>${esc(C.stampLabel(c.at))} 확인</small></li>`).join("")}</ul></div>`);
    }
    const priceConflict = e.conflicts.find(c => c.field === "price");
    if (priceConflict) {
      const values = priceConflict.values.map(v => `${esc(names.get(v.sourceId) || v.sourceId)} ${esc(C.priceLabel(v.value))}`).join(" · ");
      out.push(`<div class="notice-box"><h2>출처마다 금액이 달라요</h2><p>${values}</p><p>${e.price.kind === "unknown"
        ? "어느 쪽이 맞는지 확인하지 못해 요금은 출처에서 확인하도록 두었어요." : "주최 측 공지의 금액을 따랐어요."}</p></div>`);
    }
    const statusConflict = e.conflicts.find(c => c.field === "status");
    if (statusConflict) {
      const values = statusConflict.values.map(v => `${esc(names.get(v.sourceId) || v.sourceId)} ‘${esc(v.value || "표기 없음")}’`).join(" · ");
      out.push(`<div class="notice-box warn"><h2>출처마다 상태가 달라요</h2><p>${values}</p><p>어느 쪽이 맞는지 확인하지 못해 신청할 수 있다고 표시하지 않았어요.</p></div>`);
    }
    const startConflict = e.conflicts.find(c => c.field === "start");
    if (startConflict) {
      const values = startConflict.values.map(v => `${esc(names.get(v.sourceId) || v.sourceId)} ${v.value ? esc(C.dayLabel(v.value, false) + " " + v.value.slice(11, 16)) : "시간 표기 없음"}`).join(" · ");
      const chosen = `${esc(names.get(e.anchorSource) || e.anchorSource)} 공지(${esc(C.stampLabel(e.anchorCheckedAt))} 확인)`;
      out.push(`<div class="notice-box${e.startDisputed ? " warn" : ""}"><h2>출처마다 시작 시각이 달라요</h2><p>${values}</p><p>${e.startDisputed
        ? `${chosen}의 시각을 표시했지만 주최 측 확인이 없어 확정하지 않았어요. 신청 전에 출처를 확인해 주세요.`
        : `주최 측인 ${chosen}의 시각을 따랐어요.`}</p></div>`);
    }
    if (e.freshness === "stale" && !e.past) {
      out.push(`<div class="notice-box warn"><h2>확인이 오래됐어요</h2><p>${esc(C.ageLabel(e.lastCheckedAt, snapshot.asOf))}이라 지금 상태와 다를 수 있어요. 신청 전에 출처를 직접 확인해 주세요.</p></div>`);
    }
    return out.join("");
  }
  function applySection(e) {
    const a = C.applicationState(e, snapshot.demo);
    const method = a.method ? `<p class="apply-method" aria-label="신청 경로 예시, 누를 수 없음">${icon("external")}<span>${esc(a.method)}</span></p>` : "";
    const action = a.kind === "official"
      ? `<a class="primary" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">공식 신청 · ${esc(hostOf(a.url))}${icon("external")}</a>` : "";
    // Links stay visible whatever the state, so a reader can always check the source.
    const links = [
      e.sourceUrl && e.sourceUrl !== a.url ? `<a class="secondary" href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer">출처에서 보기 · ${esc(hostOf(e.sourceUrl))}${icon("external")}</a>` : "",
      e.relatedUrl ? `<a class="secondary" href="${esc(e.relatedUrl)}" target="_blank" rel="noopener noreferrer">출처가 연결한 페이지 · ${esc(hostOf(e.relatedUrl))}${icon("external")}</a>` : "",
      ...(e.alsoListed || []).map(x => `<a class="secondary" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.sourceName)}에서 보기 · ${esc(hostOf(x.url))}${icon("external")}</a>`)
    ].filter(Boolean).join("");
    return `<section class="apply apply-${esc(a.kind)}" aria-labelledby="apply-title"><h2 id="apply-title">신청</h2>
      <p class="apply-title">${esc(a.title)}</p><p>${esc(a.detail)}</p>${a.kind === "example" ? method : ""}${action}${links ? `<div class="apply-links">${links}</div>` : ""}</section>`;
  }
  function hostOf(url) {
    try { return new URL(url).hostname.replace(/^www\./, ""); } catch { return ""; }
  }

  // The credit the licences ask for (공공누리 제1유형 data, 제3유형 photos): one line naming this event's sources,
  // each linked to its terms. The record of every source and check (the old "출처와 갱신 기록") is no longer shown
  // (Founder, 2026-12-07); the links to the source and the check time stay on the page.
  function credit(e) {
    const ids = [...new Set([e.anchorSource, ...e.provenance.map(p => p.sourceId)].filter(Boolean))];
    const parts = ids.map(id => sourceById.get(id)).filter(s => s && s.credit)
      .map(s => s.licenseUrl ? `<a href="${esc(s.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(s.credit)}</a>` : esc(s.credit));
    return parts.length ? `<p class="credit">자료 출처 ${parts.join(" · ")}</p>` : "";
  }
  // The place: venue and district, and a map of the spot from the source's coordinates (OpenStreetMap), shown
  // at once. Map-app links are not offered: none could be checked to open the right place every time.
  function whereCard(e) {
    if (e.mode === "online") return "";
    const name = e.venue || C.placeLabel(e);
    const g = e.geo;
    const box = g ? [g.lng - 0.004, g.lat - 0.0025, g.lng + 0.004, g.lat + 0.0025].map(n => n.toFixed(5)).join(",") : "";
    const map = g ? `<div class="map"><iframe src="https://www.openstreetmap.org/export/embed.html?bbox=${box}&amp;layer=mapnik&amp;marker=${g.lat},${g.lng}"
        title="${esc(name)} 위치 지도" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin allow-popups"></iframe></div>` : "";
    return `<section class="where" aria-labelledby="where-title"><h2 id="where-title" class="sr-only">장소</h2>
      <p class="where-name">${icon("pin")}<span><strong>${esc(name)}</strong><small>${esc(C.placeLabel(e))}</small></span></p>
      ${map}</section>`;
  }

  // The programme: the source's own fields (대상, 접수, 문의) and the labelled lines and content list read from the
  // notice (or from the organiser's page). Every value is the source's words; a line that differs from a field is
  // shown under it, never instead of it.
  const plainKey = v => String(v ?? "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  const PROGRAM_ORDER = ["일시", "기간", "장소", "대상", "인원", "요금", "비용", "준비물", "강사", "소요 시간", "코스", "접수", "신청", "문의"];
  function programSection(e) {
    const p = e.program;
    const rows = new Map();
    for (const [label, value] of e.facts || []) if (value) rows.set(label, [value]);
    for (const [label, value] of p ? p.rows : []) {
      // The source's own reception window ("접수") already gives the dates; the notice's "신청" line adds only how.
      if (label === "신청" && rows.has("접수") && /\d/.test(value)) continue;
      const list = rows.get(label) || [];
      if (!list.some(v => plainKey(v).includes(plainKey(value)) || plainKey(value).includes(plainKey(v)))) list.push(value);
      rows.set(label, list.slice(0, 3));
    }
    if (!rows.size && !(p && p.items.length)) return "";
    const order = [...rows.keys()].sort((a, b) => (PROGRAM_ORDER.indexOf(a) + 99) % 99 - (PROGRAM_ORDER.indexOf(b) + 99) % 99);
    const dl = rows.size ? `<dl class="program-rows">${order.map(label => `<div><dt>${esc(label)}</dt>${rows.get(label).map(v => `<dd>${esc(v)}</dd>`).join("")}</div>`).join("")}</dl>` : "";
    const steps = p && p.items.length ? `<h3>${esc(p.itemsTitle || "프로그램 내용")}</h3><ul class="program-steps">${p.items.map(x =>
      `<li>${esc(x.text)}${x.sub.length ? `<ul>${x.sub.map(s => `<li>${esc(s)}</li>`).join("")}</ul>` : ""}</li>`).join("")}</ul>` : "";
    return `<section class="program" aria-labelledby="program-title"><h2 id="program-title">프로그램 안내</h2>${dl}${steps}</section>`;
  }
  // The notice, refined (tools/pipeline.cjs digestOf): its opening sentences, the programme, and a few cautions,
  // each a whole sentence or line in the source's words. The whole notice is never copied in; it stays at the source.
  function noticeDigest(e) {
    const a = e.about || {};
    const intro = a.kind === "source" && Array.isArray(a.intro) ? a.intro : [];
    const notes = a.kind === "source" && Array.isArray(a.notes) ? a.notes : [];
    // A concert that lists its works instead of describing itself: the works as a list, never as an introduction.
    const works = a.kind === "source" && a.works && Array.isArray(a.works.items) && a.works.items.length ? a.works : null;
    // The notice the digest was read from (another list's notice when the anchor had no text).
    const noticeUrl = a.kind === "source" ? a.url || null : null;
    const more = a.kind === "source" && a.more
      ? `<p class="digest-more">신청 전에 확인할 내용이 더 있어요.${noticeUrl ? ` <a href="${esc(noticeUrl)}" target="_blank" rel="noopener noreferrer">전체 공지에서 확인하기</a>` : ` ${esc(a.sourceName || "출처")} 공지에서 확인해 주세요.`}</p>` : "";
    const program = programSection(e);
    const parts = [
      intro.length ? `<section class="digest-intro" aria-labelledby="intro-title"><h2 id="intro-title">행사 소개</h2><p>${intro.map(esc).join(" ")}</p></section>` : "",
      works ? `<section class="digest-works" aria-labelledby="works-title"><h2 id="works-title">${esc(works.label || "공연 곡목")}</h2><ol>${works.items.map(w => `<li>${esc(w)}</li>`).join("")}</ol>${works.more
        ? `<p class="digest-more">곡목이 더 있어요.${noticeUrl ? ` <a href="${esc(noticeUrl)}" target="_blank" rel="noopener noreferrer">전체 공지에서 확인하기</a>` : ` ${esc(a.sourceName || "출처")} 공지에서 확인해 주세요.`}</p>` : ""}</section>` : "",
      program,
      notes.length || more ? `<section class="digest-notes" aria-labelledby="notes-title"><h2 id="notes-title">신청 전에 확인하세요</h2>${notes.length ? `<ul>${notes.map(n => `<li>${esc(n)}</li>`).join("")}</ul>` : ""}${more}</section>` : ""
    ].filter(Boolean);
    if (!parts.length) return "";
    const p = e.program;
    const fromNotice = intro.length || works || notes.length || (p && p.from.kind !== "page");
    const fromPage = p && p.from.kind === "page"
      ? `프로그램 항목은 주최 측 페이지(<a href="${esc(p.from.url)}" target="_blank" rel="noopener noreferrer">${esc(hostOf(p.from.url))}</a>)에서 옮겼어요.` : "";
    const whole = noticeUrl ? ` <a href="${esc(noticeUrl)}" target="_blank" rel="noopener noreferrer">전체 공지 보기</a>` : "";
    // Works are split into one line each and a known typo is fixed: the note says so instead of "as written".
    const said = works ? `${esc(a.sourceName)} 공지에서 골라 옮겼어요. 곡목은 곡마다 나누고 쉼표만 정리했어요.` : `${esc(a.sourceName)} 공지의 문장을 그대로 골라 옮겼어요.`;
    const fine = `<p class="fine">${fromNotice && a.sourceName ? said : ""}${fromPage ? ` ${fromPage}` : ""}${whole}</p>`;
    return `<div class="digest">${parts.join("")}${fine}</div>`;
  }

  // How to take part, from what the build found (real data). The demo keeps the older application panel.
  function joinSection(e) {
    const j = e.join;
    if (!j) return applySection(e);
    const a = C.applicationState(e, snapshot.demo);
    const host = j.url ? hostOf(j.url) : "";
    const go = (label) => j.url ? `<a class="primary" href="${esc(j.url)}" target="_blank" rel="noopener noreferrer">${label} · ${esc(host)}${icon("external")}</a>` : "";
    let title, detail, action = "";
    const reception = (e.facts.find(([label]) => label === "접수") || [])[1];
    if (j.kind === "official") {
      title = `${j.label}에서 신청`;
      detail = a.kind === "official" ? `지금 접수 중이에요${reception ? ` · 접수 ${reception}` : ""}.`
        : a.kind === "closed" ? "접수가 마감됐어요." : a.kind === "cancelled" ? "취소된 행사예요." : a.kind === "past" ? "끝난 행사예요."
        : `접수 기간 ${reception || ""}`.trim() + ".";
      if (a.kind === "official") action = go("신청하러 가기");
    } else if (j.kind === "ticket" && e.price && e.price.kind === "free") {
      // A free event's booking page: what it is for and what is left are on that page, so nothing more is said here.
      title = j.label; detail = "예약 페이지에서 회차와 남은 자리를 확인해요."; action = go("예약 페이지 열기");
    } else if (j.kind === "ticket") { title = `${j.label}에서 예매`; detail = "예매처에서 회차와 남은 자리를 확인해요."; action = go("예매하러 가기"); }
    else if (j.kind === "form") { title = `${j.label}로 신청`; detail = "신청서에 이름과 연락처 같은 기본 정보를 적어요."; action = go("신청서 열기"); }
    else if (j.kind === "apply") { title = "주최 측 사전 신청"; detail = "행사 안내에 사전 신청이 필요하다고 적혀 있어요."; action = go("신청 안내 보기"); }
    else if (j.kind === "on-site") { title = j.label; detail = "행사 안내에 적힌 현장 접수 방법이에요. 조건은 위에 적힌 대로예요."; }
    // An editor's walk-in route is shown in its own words (the source's condition, such as free viewing).
    else if (j.curated) { title = j.label; detail = "행사 안내에 적힌 참여 방법이에요."; }
    else { title = "신청 없이 참여"; detail = "행사 안내에 따로 신청하지 않아도 된다고 적혀 있어요. 시간에 맞춰 가면 돼요."; }
    const login = j.login === true ? `<p class="join-login"><span>${j.kind === "official" ? "서울시 통합회원 로그인이 필요하고, 일부 예약은 휴대폰 본인인증도 해요." : `${esc(j.label)} 로그인이 필요해요.`}</span></p>` : "";
    const links = [
      e.sourceUrl && e.sourceUrl !== j.url ? `<a class="secondary" href="${esc(e.sourceUrl)}" target="_blank" rel="noopener noreferrer">행사 안내 · ${esc(hostOf(e.sourceUrl))}${icon("external")}</a>` : "",
      e.relatedUrl && e.relatedUrl !== j.url ? `<a class="secondary" href="${esc(e.relatedUrl)}" target="_blank" rel="noopener noreferrer">주최 측 페이지 · ${esc(hostOf(e.relatedUrl))}${icon("external")}</a>` : "",
      ...(e.alsoListed || []).map(x => `<a class="secondary" href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.sourceName)}에서 보기 · ${esc(hostOf(x.url))}${icon("external")}</a>`)
    ].filter(Boolean).join("");
    const FIELD = { join: "참여 방법", price: "요금", timeNote: "시간" };
    const curated = e.curated && e.curated.fields && e.curated.fields.length
      ? `<p class="curated-note">${esc(e.curated.fields.map(f => FIELD[f]).join("·"))}은 옆집참새가 출처의 안내문을 확인해 적었어요${e.curated.at ? ` (${esc(C.stampLabel(e.curated.at))})` : ""}.</p>` : "";
    return `<section class="apply join-${esc(j.kind)}" aria-labelledby="apply-title"><h2 id="apply-title">참여 방법</h2>
      <p class="apply-title">${esc(title)}</p><p>${esc(detail)}</p>${login}${action}${links ? `<div class="apply-links">${links}</div>` : ""}${curated}</section>`;
  }

  // Sessions of the same programme (one source), soonest first; past sessions stay listed but dimmed.
  function sessionsPanel(e) {
    if (!e.sessions || e.sessions.length < 2) return "";
    const LABEL = { past: "지난 회차", official: "신청 가능", closed: "마감", "no-application": "신청 없이 참여", cancelled: "취소" };
    const items = e.sessions.map(s => {
      const a = C.sessionApplication(e, s, snapshot.demo);
      const state = LABEL[a.kind] || "";
      const link = a.kind === "official"
        ? `<a class="session-link" href="${esc(a.url)}" target="_blank" rel="noopener noreferrer">신청${icon("external")}</a>` : "";
      return `<li class="${s.past ? "past" : ""}"><span>${esc(C.whenLabel(s))}</span>${state ? `<small>${esc(state)}</small>` : ""}${link}</li>`;
    }).join("");
    return `<section class="sessions" aria-labelledby="sessions-title"><h2 id="sessions-title">일정 <small>${e.sessions.length}회</small></h2><ul>${items}</ul></section>`;
  }
  function renderDetail(id) {
    const e = events.get(C.resolveId(snapshot, id)) || closedById.get(id);
    const archived = !!(e && e.archive);
    if (!e) {
      const gone = snapshot.tombstones.find(t => t.id === C.resolveId(snapshot, id));
      main.innerHTML = `<section class="collection"><a class="back" href="${esc(returnHash())}" data-return>${icon("back")}돌아가기</a>
        <div class="empty"><h1 tabindex="-1">${gone ? "더 이상 보여드릴 수 없는 행사예요" : "초대장을 찾을 수 없어요"}</h1>
        <p>${gone ? `${esc(GONE_REASON[gone.reason] || GONE_REASON.missing)}. 그래서 이 행사의 내용을 보여드리지 않아요.` : "주소가 바뀌었거나 없어진 행사예요."}</p>
        <a class="primary" href="#search">행사 검색${icon("arrow")}</a></div></section>`;
      return "초대장을 찾을 수 없어요";
    }
    setStage(e);
    const about = e.about.kind === "editorial" ? `<p class="about">${esc(e.about.text)}</p>${programSection(e)}`
      : e.about.kind === "withheld" ? `${programSection(e)}<div class="source-text"><h2>${esc(e.about.sourceName)} 공지 내용</h2><p class="muted">이 공지의 설명은 검토가 끝날 때까지 보여드리지 않아요.</p></div>`
      : noticeDigest(e);
    main.innerHTML = `<article class="invitation theme-${esc(coverKey(e))}">
      <a class="back" href="${esc(returnHash())}" data-return>${icon("back")}돌아가기</a>
      <div class="invite-shell">
        <div class="invite-cover${wholeFrame(e)}">${poster(e)}</div>
        <div class="invite-heading">${kicker(e)}
          <h1 tabindex="-1">${esc(titleOf(e))}</h1>${(e.host && e.host !== e.kicker) || snapshot.demo ? `<p class="host">${e.host && e.host !== e.kicker ? `${esc(e.host)} 주최` : ""}${snapshot.demo ? `${e.host && e.host !== e.kicker ? " · " : ""}가상 행사` : ""}</p>` : ""}</div>
        <div class="invite-body">
          <div class="invite-logistics">${e.join ? `<p class="when-line">${icon("calendar")}<span>${when(e)}</span></p>${whereCard(e)}` : facts(e)}<div class="card-meta">${tags(e)}${statusChip(e)}</div></div>
          ${noticeBoxes(e)}
          ${sessionsPanel(e)}
          ${e.note ? `<div class="editor-note"><img src="assets/sparrow.png" width="35" height="28" alt=""><div><h2>참새가 고른 이유</h2><p>${esc(e.note)}</p></div></div>` : ""}
          ${about}
          ${archived ? "" : `<div class="detail-action">${saveButton(e, true)}</div>`}
          ${archived ? closedNotice(e) : joinSection(e)}
          ${credit(e)}
          <p class="reviewed">마지막 확인 <time datetime="${esc(e.lastCheckedAt)}">${esc(C.stampLabel(e.lastCheckedAt))} (한국시간)</time> · ${esc(C.ageLabel(e.lastCheckedAt, snapshot.asOf))}</p>
        </div>
      </div></article>`;
    return e.title;
  }

  // ---------- search with on-demand conditions ----------
  const WHEN_LABEL = { all: "전체", today: "오늘", weekend: "이번 주말", "7d": "7일 안", "30d": "30일 안" };
  const FLAGS = [["free", "무료만"], ["open", "신청 가능한 것만"], ["past", "지난 행사 포함"]];
  const placesInUse = () => ["온라인", ...snapshot.regions];
  const topicsInUse = () => snapshot.topics.filter(t => snapshot.events.some(e => e.topic === t.id));
  let criteria = C.parseCriteria("");
  const chip = (attrs, label, pressed) => `<button class="chip" type="button" ${attrs} aria-pressed="${pressed}">${esc(label)}</button>`;
  function conditionsMarkup() {
    const c = criteria;
    return `<div class="cond-body">
      <div class="cond-group"><h2 id="cond-when">언제</h2><div class="chips" role="group" aria-labelledby="cond-when">
        ${Object.entries(WHEN_LABEL).map(([k, label]) => chip(`data-when="${k}"`, label, !c.date && c.when === k)).join("")}
        <label class="date-pick">날짜 고르기 <input id="date" type="date" min="${esc(today)}" value="${esc(c.date)}"></label></div></div>
      <div class="cond-group"><h2 id="cond-where">어디서</h2><div class="chips" role="group" aria-labelledby="cond-where">
        ${placesInUse().map(p => chip(`data-where="${esc(p)}"`, p, c.where.includes(p))).join("")}</div></div>
      <div class="cond-group"><h2 id="cond-topic">분야</h2><div class="chips" role="group" aria-labelledby="cond-topic">
        ${topicsInUse().map(t => chip(`data-topic="${esc(t.id)}"`, t.label, c.topic.includes(t.id))).join("")}</div></div>
      <div class="cond-group"><h2 id="cond-more">더 좁히기</h2><div class="chips" role="group" aria-labelledby="cond-more">
        ${FLAGS.map(([k, label]) => chip(`data-flag="${k}"`, label, c[k])).join("")}</div></div>
      <button class="text-button" type="button" data-clear-conditions>조건 지우기</button></div>`;
  }
  function activeChips() {
    const c = criteria, out = [];
    if (c.date) out.push(["date", "", `${C.dayLabel(c.date)}`]);
    else if (c.when !== "all") out.push(["when", "", WHEN_LABEL[c.when]]);
    c.where.forEach(p => out.push(["where", p, p]));
    c.topic.forEach(t => out.push(["topic", t, C.topicLabel(snapshot, t)]));
    FLAGS.forEach(([k, label]) => c[k] && out.push(["flag", k, label]));
    return out.map(([kind, value, label]) => `<button type="button" data-remove="${kind}" data-value="${esc(value)}" aria-label="${esc(label)} 조건 빼기">${esc(label)}${icon("close")}</button>`).join("");
  }
  function updateSearch(rewriteUrl = true) {
    const result = C.search(snapshot, criteria);
    criteria = result.criteria;
    if (rewriteUrl) {
      const query = C.serializeCriteria(criteria);
      history.replaceState(history.state, "", query ? `#search?${query}` : "#search");
      lastHash = location.hash;
    }
    const count = C.conditionCount(criteria);
    main.querySelector("#cond-count").textContent = count ? String(count) : "";
    main.querySelector("#cond-count").hidden = !count;
    main.querySelector("#active-chips").innerHTML = activeChips();
    for (const b of main.querySelectorAll(".conditions .chip")) {
      const d = b.dataset;
      const on = d.when ? !criteria.date && criteria.when === d.when : d.where ? criteria.where.includes(d.where)
        : d.topic ? criteria.topic.includes(d.topic) : criteria[d.flag];
      b.setAttribute("aria-pressed", String(!!on));
    }
    main.querySelector("#date").value = criteria.date;
    main.querySelector("#result-count").textContent = `${result.items.length}개 행사`;
    main.querySelector("#excluded").textContent = result.unknownPriceExcluded
      ? `금액을 확인하지 못한 ${result.unknownPriceExcluded}건은 ‘무료만’ 조건에서 뺐어요.` : "";
    const clearButtons = [count ? `<button class="secondary" type="button" data-clear-conditions>조건 지우기</button>` : "",
      criteria.q ? `<button class="secondary" type="button" data-clear-query>검색어 지우기</button>` : ""].join("");
    main.querySelector("#results").innerHTML = result.items.length ? list(result.items)
      : `<div class="empty"><h2>조건에 맞는 행사가 없어요</h2><p>조건을 줄이거나 다른 말로 찾아보세요.</p><div class="actions">${clearButtons}</div></div>`;
  }
  function renderSearch(query) {
    criteria = C.cleanCriteria(C.parseCriteria(query), snapshot);
    main.innerHTML = `<section class="collection"><a class="back" href="#today">${icon("back")}오늘의 초대장</a>
      <h1>행사 검색</h1>
      <label class="search-field">${icon("search")}<span class="sr-only">행사명, 지역 또는 관심사</span>
        <input id="query" type="search" placeholder="행사명, 지역 또는 관심사" value="${esc(criteria.q)}" autocomplete="off" enterkeyhint="search"></label>
      <details class="conditions"><summary>${icon("down")}조건<span class="count" id="cond-count" hidden></span></summary>${conditionsMarkup()}</details>
      <div class="active-chips" id="active-chips"></div>
      <h2 class="list-count" id="result-count" tabindex="-1" aria-live="polite"></h2>
      <p class="excluded" id="excluded"></p>
      ${closedEvents.length ? `<p class="closed-link"><a href="#closed">신청이 마감된 행사 ${closedEvents.length}건은 따로 모아 뒀어요${icon("arrow")}</a></p>` : ""}
      <div id="results"></div></section>`;
    updateSearch(false);
    let typing = null;
    main.querySelector("#query").addEventListener("input", e => {
      criteria = { ...criteria, q: e.target.value };
      updateSearch(false);
      clearTimeout(typing);
      typing = setTimeout(() => updateSearch(true), 300);
    });
    main.querySelector("#date").addEventListener("change", e => {
      criteria = { ...criteria, date: /^\d{4}-\d{2}-\d{2}$/.test(e.target.value) ? e.target.value : "", when: "all" };
      updateSearch();
    });
    return "행사 검색";
  }
  function onSearchClick(target) {
    const d = target.dataset;
    const toggle = (listValue, value) => listValue.includes(value) ? listValue.filter(x => x !== value) : [...listValue, value];
    if (d.when) criteria = { ...criteria, when: d.when, date: "" };
    else if (d.where !== undefined && target.classList.contains("chip")) criteria = { ...criteria, where: toggle(criteria.where, d.where) };
    else if (d.topic) criteria = { ...criteria, topic: toggle(criteria.topic, d.topic) };
    else if (d.flag) criteria = { ...criteria, [d.flag]: !criteria[d.flag] };
    else if ("clearConditions" in d) criteria = { ...C.parseCriteria(""), q: criteria.q };
    else if ("clearQuery" in d) { criteria = { ...criteria, q: "" }; main.querySelector("#query").value = ""; }
    else if (d.remove) {
      const v = d.value;
      if (d.remove === "date" || d.remove === "when") criteria = { ...criteria, date: "", when: "all" };
      if (d.remove === "where") criteria = { ...criteria, where: criteria.where.filter(x => x !== v) };
      if (d.remove === "topic") criteria = { ...criteria, topic: criteria.topic.filter(x => x !== v) };
      if (d.remove === "flag") criteria = { ...criteria, [v]: false };
    } else return false;
    updateSearch();
    // A removed button (condition pill, empty-state action) loses focus; move it to the result count.
    if (!target.isConnected || document.activeElement === document.body) main.querySelector("#result-count").focus({ preventScroll: true });
    announce(`${main.querySelector("#result-count").textContent}${main.querySelector("#excluded").textContent ? ". " + main.querySelector("#excluded").textContent : ""}`);
    return true;
  }

  // ---------- saved ----------
  function renderSaved() {
    const view = C.savedView(snapshot, saved);
    const savedRow = (item, i) => {
      const e = item.event;
      const notes = [];
      if (item.changesAfterSave.length) notes.push(`보관한 뒤 바뀜 · ${item.changesAfterSave.map(c => C.changeSummary(c)).join(" / ")}`);
      if (e.lifecycle === "cancelled") notes.push("취소됐어요. 필요 없으면 보관을 해제하세요.");
      return `<li class="saved-row"><div class="row-main">${row(e)}${notes.length ? `<p class="row-note">${esc(notes.join(" · "))}</p>` : ""}</div>
        <button class="row-remove" type="button" data-unsave="${esc(e.id)}" data-index="${i}" aria-label="${esc(e.title)} 보관 해제">${icon("close")}</button></li>`;
    };
    const warning = !storageOk ? `<p class="notice-box warn">이 브라우저에서는 보관함을 저장할 수 없어 창을 닫으면 사라져요.</p>`
      : unreadable ? `<p class="notice-box warn">저장된 보관함을 읽지 못해 새로 시작했어요. 읽지 못한 기록은 지우지 않고 따로 보관했어요.</p>` : "";
    const total = view.upcoming.length + view.past.length;
    if (!total && !view.gone.length) {
      main.innerHTML = `<section class="collection"><a class="back" href="#today">${icon("back")}오늘의 초대장</a><h1 tabindex="-1">보관함</h1>${warning}
        <div class="empty-saved"><img src="assets/sparrow.png" alt="" width="70"><h2>보관한 초대장이 없어요</h2><p>다시 보고 싶은 초대장의 책갈피를 눌러보세요.</p><a class="primary" href="#today">오늘의 초대장${icon("arrow")}</a></div></section>`;
      return "보관함";
    }
    main.innerHTML = `<section class="collection"><a class="back" href="#today">${icon("back")}오늘의 초대장</a><h1 tabindex="-1">보관함</h1>${warning}
      <p class="list-count">${total}장의 초대장</p>
      ${view.upcoming.length ? `<ul class="results">${view.upcoming.map(savedRow).join("")}</ul>` : ""}
      ${view.past.length ? `<h2 class="section-title">지난 행사</h2><ul class="results">${view.past.map(savedRow).join("")}</ul>` : ""}
      ${view.gone.length ? `<h2 class="section-title">더 이상 보여드릴 수 없는 행사</h2><div class="notice-box"><ul>${view.gone.map(g =>
        `<li>${esc(GONE_REASON[g.reason] || GONE_REASON.missing)}</li>`).join("")}</ul>
        <button class="text-button" type="button" data-clear-gone>목록에서 지우기</button></div>` : ""}</section>`;
    return "보관함";
  }

  // ---------- closed events: a record that only grows ----------
  const closedDay = v => `${C.dayLabel(v)}`;
  function closedNotice(e) {
    return `<section class="apply closed-note" aria-labelledby="apply-title"><h2 id="apply-title">참여 방법</h2>
      <p class="apply-title">신청이 마감된 행사예요</p>
      <p>옆집참새가 ${esc(closedDay(e.archive.firstClosedAt))}에 마감을 확인했어요. 이 화면은 그때 확인한 내용을 기록으로 남긴 거예요.</p>
      <a class="secondary" href="#closed">마감된 행사 모두 보기${icon("arrow")}</a></section>`;
  }
  function renderClosed() {
    const groups = new Map();
    for (const e of closedEvents) {
      const month = e.archive.firstClosedAt.slice(0, 7);
      if (!groups.has(month)) groups.set(month, []);
      groups.get(month).push(e);
    }
    const closedRow = e => `<li>${row(e, `<em class="row-closed">${esc(closedDay(e.archive.firstClosedAt))} 마감 확인${e.past ? " · 지난 행사" : ""}</em>`)}</li>`;
    main.innerHTML = `<section class="collection closed-page"><a class="back" href="#today">${icon("back")}오늘의 초대장</a>
      <h1 tabindex="-1">마감된 행사</h1>
      <p class="lede">신청이 마감돼 오늘의 초대장과 검색에서 빠진 행사를 모아 둬요. 마감을 확인한 날 그대로의 정보예요.</p>
      ${closedEvents.length ? `<p class="list-count">${closedEvents.length}건</p>${[...groups].map(([month, list]) =>
        `<h2 class="section-title">${Number(month.slice(0, 4))}년 ${Number(month.slice(5, 7))}월에 마감 확인</h2><ul class="results">${list.map(closedRow).join("")}</ul>`).join("")}`
        : `<div class="empty"><p>아직 마감된 행사가 없어요.</p></div>`}</section>`;
    return "마감된 행사";
  }

  // ---------- interests and the finite briefing ----------
  let draft = null;
  function prefsForm(setup) {
    const p = draft;
    const topicChips = snapshot.topics.filter(t => t.id !== "other").map(t => chip(`data-pref-topic="${esc(t.id)}"`, t.label, p.topics.includes(t.id))).join("");
    const regionChips = snapshot.regions.map(r => chip(`data-pref-region="${esc(r)}"`, r, p.regions.includes(r))).join("") + chip("data-pref-online", "온라인도 좋아요", p.online);
    const timeChips = [["", "상관없음"], ["weeknight", "평일 저녁"], ["weekend", "주말"]].map(([k, l]) => chip(`data-pref-time="${k}"`, l, p.time === k)).join("");
    return `<section class="collection"><a class="back" href="${setup ? "#today" : "#brief"}">${icon("back")}${setup ? "오늘의 초대장" : "내 브리핑"}</a>
      <h1 tabindex="-1">${setup ? "내 브리핑 만들기" : "관심사 바꾸기"}</h1>
      <p class="lead">고른 조건에 모두 맞는 행사만, 앞으로 2주 안에서 최대 5개까지 골라 드려요. 맞는 행사가 적으면 적은 대로 보여드려요.</p>
      <form id="prefs-form" novalidate>
        <fieldset><legend>분야 <small>최대 3개</small></legend><div class="chips">${topicChips}</div></fieldset>
        <fieldset><legend>지역 <small>최대 2곳</small></legend><div class="chips">${regionChips}</div></fieldset>
        <fieldset><legend>시간</legend><div class="chips">${timeChips}</div></fieldset>
        <fieldset><legend>비용</legend><div class="chips">${chip("data-pref-free", "무료만", p.freeOnly)}</div></fieldset>
        <p class="form-hint" id="prefs-hint" aria-live="polite"></p>
        <div class="actions"><button class="primary" type="submit">브리핑 보기${icon("arrow")}</button>
        ${C.hasPrefs(prefs) ? `<button class="text-button" type="button" data-clear-prefs>관심사 모두 지우기</button>` : ""}</div>
      </form>
      <p class="fineprint">관심사는 이 브라우저에만 저장되고 어디로도 보내지 않아요.</p></section>`;
  }
  function refreshDraft(message) {
    for (const b of main.querySelectorAll("#prefs-form .chip")) {
      const d = b.dataset;
      const on = d.prefTopic ? draft.topics.includes(d.prefTopic) : d.prefRegion ? draft.regions.includes(d.prefRegion)
        : "prefOnline" in d ? draft.online : d.prefTime !== undefined ? draft.time === d.prefTime : draft.freeOnly;
      b.setAttribute("aria-pressed", String(!!on));
    }
    main.querySelector("#prefs-hint").textContent = message || "";
  }
  function onPrefsClick(target) {
    const d = target.dataset;
    const toggle = (listValue, value, max) => listValue.includes(value) ? [listValue.filter(x => x !== value), ""]
      : listValue.length >= max ? [listValue, `최대 ${max}${max === 3 ? "개" : "곳"}까지 고를 수 있어요.`] : [[...listValue, value], ""];
    let message = "";
    if (d.prefTopic) [draft.topics, message] = toggle(draft.topics, d.prefTopic, 3);
    else if (d.prefRegion) [draft.regions, message] = toggle(draft.regions, d.prefRegion, 2);
    else if ("prefOnline" in d) draft.online = !draft.online;
    else if (d.prefTime !== undefined) draft.time = d.prefTime;
    else if ("prefFree" in d) draft.freeOnly = !draft.freeOnly;
    else return false;
    refreshDraft(message);
    return true;
  }
  function renderBrief(arg) {
    if (arg === "settings" || !C.hasPrefs(prefs)) {
      draft = JSON.parse(JSON.stringify(prefs));
      main.innerHTML = prefsForm(!C.hasPrefs(prefs));
      main.querySelector("#prefs-form").addEventListener("submit", e => {
        e.preventDefault();
        const next = C.cleanPrefs(draft, snapshot);
        if (!C.hasPrefs(next)) { refreshDraft("분야, 지역, 온라인 중 하나 이상 골라 주세요."); return; }
        prefs = next;
        writeStore(PREFS_KEY, prefs);
        navigate("#brief", true);
        announce(storageOk ? "관심사를 저장했어요." : "관심사를 저장하지 못해 이 창에서만 유지돼요.");
      });
      return C.hasPrefs(prefs) ? "관심사 바꾸기" : "내 브리핑 만들기";
    }
    const result = C.brief(snapshot, prefs);
    const chosen = [
      ...prefs.topics.map(t => C.topicLabel(snapshot, t)), ...prefs.regions, ...(prefs.online ? ["온라인"] : []),
      ...(prefs.time ? [prefs.time === "weeknight" ? "평일 저녁" : "주말"] : []), ...(prefs.freeOnly ? ["무료만"] : [])
    ];
    const items = result.items.map(({ event: e, reasons }) => `<li>${row(e, `<span class="why">고른 이유 · ${esc(reasons.join(" · "))}</span>`)}</li>`).join("");
    main.innerHTML = `<section class="collection briefing"><a class="back" href="#today">${icon("back")}오늘의 초대장</a>
      <h1 tabindex="-1">내 브리핑</h1>
      <p class="lead">${esc(C.dayLabel(today))}부터 ${esc(C.dayLabel(result.until))}까지 · 최대 ${C.BRIEF_LIMIT}개</p>
      <div class="pref-summary"><span class="sr-only">고른 관심사:</span>${chosen.map(x => `<span class="pill">${esc(x)}</span>`).join("")}<a class="text-link" href="#brief/settings">바꾸기</a></div>
      ${result.items.length
        ? `<ol class="results brief-list">${items}</ol><p class="brief-end">오늘 브리핑은 여기까지예요.</p>`
        : `<div class="empty"><h2>오늘은 조건에 맞는 행사가 없어요</h2><p>빈자리를 다른 행사로 채우지 않았어요. 조건을 넓히거나 검색으로 둘러보세요.</p>
           <div class="actions"><a class="secondary" href="#brief/settings">조건 바꾸기</a><a class="secondary" href="#search">검색으로 둘러보기</a></div></div>`}
      <p class="fineprint">${snapshot.demo ? "정해 둔 규칙으로 고른 시연용 미리보기예요." : "정해 둔 규칙으로 골랐어요. 사람이 고르거나 AI가 고른 것이 아니에요."} 관심사는 이 브라우저에만 있고, 메일이나 알림으로 보내지 않아요.
        <button class="text-button" type="button" data-clear-prefs>관심사 모두 지우기</button></p></section>`;
    return "내 브리핑";
  }

  // ---------- routing, history and focus ----------
  let lastHash = null;
  function route() {
    const hash = location.hash.slice(1) || "today";
    const cut = hash.indexOf("?");
    const path = cut < 0 ? hash : hash.slice(0, cut);
    const query = cut < 0 ? "" : hash.slice(cut + 1);
    const [view, arg = ""] = path.split("/");
    let decoded = arg;
    try { decoded = decodeURIComponent(arg); } catch { decoded = ""; }
    return { view, arg: decoded, query };
  }
  function returnHash() {
    const from = history.state && history.state.from;
    return typeof from === "string" && /^#(today|saved|search|brief|closed)(\/|\?|$)/.test(from) ? from : "#today";
  }
  function render(mode) {
    const { view, arg, query } = route();
    let title;
    setStage(null);
    if (view === "invite") title = renderDetail(arg);
    else if (view === "search") title = renderSearch(query);
    else if (view === "saved") title = renderSaved();
    else if (view === "brief") title = renderBrief(arg);
    else if (view === "closed") title = renderClosed();
    else title = renderToday(arg);
    // A page of photos (today, search, saved, briefing, closed) ends with one line crediting the lists its photos
    // came from, as their licences ask (KOGL type 1 and 3 name the source where the work is used). An event's page
    // has its own credit line. No collection time or list of every source (Founder, 2026-12-07).
    if (view !== "invite") {
      const names = new Set([...main.querySelectorAll("img[data-credit]")].map(img => img.dataset.credit));
      const parts = snapshot.sources.filter(s => names.has(s.name) && s.credit)
        .map(s => s.licenseUrl ? `<a href="${esc(s.licenseUrl)}" target="_blank" rel="noopener noreferrer">${esc(s.credit)}</a>` : esc(s.credit));
      // Inside the page's own section, so the line keeps the list's width and edges.
      if (parts.length) (main.querySelector(":scope > section:last-of-type") || main).insertAdjacentHTML("beforeend", `<p class="credit photo-credit">사진 출처 ${parts.join(" · ")}</p>`);
    }
    document.title = `${title} · 옆집참새`;
    lastHash = location.hash;
    const live = saved.filter(x => events.has(x.id)).length;
    const count = document.querySelector("#save-count");
    count.textContent = String(live);
    count.hidden = !live;
    for (const link of document.querySelectorAll("nav a")) {
      if (link.hash === `#${view}`) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    if (mode === "restore") {
      const state = history.state || {};
      const row = state.focusId && main.querySelector(`[data-event="${CSS.escape(state.focusId)}"]`);
      window.scrollTo(0, row ? state.scrollY || 0 : 0);
      (row || main.querySelector("#result-count") || main.querySelector("h1") || main).focus({ preventScroll: true });
    } else if (mode === "push") {
      window.scrollTo(0, 0);
      (view === "search" ? main.querySelector("#query") : main.querySelector("h1[tabindex]") || main).focus({ preventScroll: true });
    }
  }
  function navigate(hash, replace = false, origin = null) {
    if (replace) history.replaceState({ from: history.state && history.state.from }, "", hash);
    else {
      // Remember which row opened the page (Safari does not focus links on click) and where the list was.
      const opener = origin && origin.closest("[data-event]");
      history.replaceState({ ...(history.state || {}), focusId: opener ? opener.dataset.event : null, scrollY: window.scrollY }, "");
      history.pushState({ from: location.hash || "#today" }, "", hash);
    }
    render("push");
  }

  document.addEventListener("click", e => {
    const target = e.target.closest("button, a");
    if (target && target.classList.contains("skip")) { e.preventDefault(); main.focus(); return; }
    if (!target || !main.contains(target) && !target.closest("header")) return;
    const d = target.dataset;
    if (d.save) {
      const id = d.save;
      if (isSaved(id)) saved = saved.filter(x => x.id !== id);
      else saved = [...saved, { id, savedAt: new Date().toISOString() }];
      writeStore(SAVED_KEY, saved);
      render();
      const again = main.querySelector(`[data-save="${CSS.escape(id)}"]`);
      if (again) again.focus({ preventScroll: true });
      announce((isSaved(id) ? "보관했어요." : "보관을 해제했어요.") + (storageOk ? "" : " 이 창에서만 유지돼요."));
      return;
    }
    if (d.unsave) {
      saved = saved.filter(x => x.id !== d.unsave);
      writeStore(SAVED_KEY, saved);
      render();
      const buttons = main.querySelectorAll("[data-unsave]");
      (buttons[Math.min(Number(d.index), buttons.length - 1)] || main.querySelector("h1")).focus({ preventScroll: true });
      announce("보관을 해제했어요.");
      return;
    }
    if ("clearGone" in d) {
      const live = new Set(snapshot.events.map(ev => ev.id));
      saved = saved.filter(x => live.has(C.resolveId(snapshot, x.id)));
      writeStore(SAVED_KEY, saved);
      render();
      main.querySelector("h1").focus({ preventScroll: true });
      announce("볼 수 없는 행사를 보관함에서 지웠어요.");
      return;
    }
    if ("clearPrefs" in d) {
      prefs = C.cleanPrefs(null, snapshot);
      writeStore(PREFS_KEY, null);
      navigate("#brief", true);
      announce("관심사를 모두 지웠어요.");
      return;
    }
    if (route().view === "search" && target.tagName === "BUTTON" && onSearchClick(target)) return;
    if (route().view === "brief" && target.tagName === "BUTTON" && onPrefsClick(target)) return;
    if (target.tagName !== "A" || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const href = target.getAttribute("href") || "";
    if (!href.startsWith("#")) return;
    e.preventDefault();
    if (target.matches("[data-return]") && history.state && history.state.from) { history.back(); return; }
    navigate(href, false, target);
  });
  // Back and forward restore the list, its conditions, the focused row and the scroll position.
  window.addEventListener("popstate", () => render("restore"));
  window.addEventListener("hashchange", () => { if (location.hash !== lastHash) render("restore"); });
  render();
})();
