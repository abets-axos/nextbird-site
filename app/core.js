// Shared rules for the browser and the Node tests: labels, search, application state,
// the finite briefing and the saved list. Pure functions over the published snapshot.
// Every choice here is a written rule. Nothing calls a model.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.NextbirdCore = api;
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  const SCHEMA = "nextbird.snapshot/0.10-mock";
  const WEEKDAYS = "일월화수목금토";
  const WHEN = ["all", "today", "weekend", "7d", "30d"];
  const BRIEF_DAYS = 14;
  const BRIEF_LIMIT = 5;
  const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

  // ---------- dates: snapshot times are KST strings, so date math works on the date part ----------
  function ymd(value) {
    const [y, m, d] = String(value).slice(0, 10).split("-").map(Number);
    return { y, m, d };
  }
  function dow(value) {
    const { y, m, d } = ymd(value);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  }
  function addDays(value, days) {
    const { y, m, d } = ymd(value);
    return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
  }
  function dayLabel(value, withWeekday = true) {
    const { m, d } = ymd(value);
    return `${m}월 ${d}일${withWeekday ? ` (${WEEKDAYS[dow(value)]})` : ""}`;
  }
  const clock = value => String(value).slice(11, 16);
  // First and last day an event occupies (periods such as exhibitions span several days).
  const firstDay = event => event.start.slice(0, 10);
  const lastDay = event => event.endDate || (event.end ? event.end.slice(0, 10) : firstDay(event));
  // A date-only period shows its first and last day (the end year when it differs). It never claims the
  // event is running on a given day: a period can hold separate sessions. An operating period says so.
  function whenLabel(event) {
    const day = dayLabel(event.start);
    // A period that crosses a year names both years.
    const years = event.endDate && event.endDate.slice(0, 4) !== firstDay(event).slice(0, 4);
    const startYear = years ? `${firstDay(event).slice(0, 4)}년 ` : "";
    const endYear = years ? `${event.endDate.slice(0, 4)}년 ` : "";
    // Without a time the date stands alone, followed by the source's own wording for times when it gave one.
    const note = event.timeNote ? ` · ${event.timeNote}` : "";
    if (!event.timeKnown && event.endDate && event.endDate !== firstDay(event)) {
      return `${event.periodKind === "operating" ? "운영 기간 " : ""}${startYear}${day} – ${endYear}${dayLabel(event.endDate)}${note}`;
    }
    if (!event.timeKnown) return `${day}${note}`;
    const disputed = event.startDisputed ? " · 시각 확인 필요" : "";
    if (!event.end && event.endDate && event.endDate !== firstDay(event)) {
      return `${startYear}${day} ${clock(event.start)} – ${endYear}${dayLabel(event.endDate)}${disputed}`;
    }
    if (!event.end) return `${day} · ${clock(event.start)}${disputed}`;
    const sameDay = event.end.slice(0, 10) === event.start.slice(0, 10);
    return `${day} · ${clock(event.start)}–${sameDay ? "" : `${dayLabel(event.end, false)} `}${clock(event.end)}${disputed}`;
  }
  // The same facts as whenLabel, split for cards that put the days and the hours on their own lines.
  // A range in one month names the month once ("12월 7일 (월) – 8일 (화)").
  function whenParts(event) {
    const first = firstDay(event);
    const years = event.endDate && event.endDate.slice(0, 4) !== first.slice(0, 4);
    const range = to => {
      const sameMonth = !years && to.slice(0, 7) === first.slice(0, 7);
      const { d } = ymd(to);
      return `${years ? `${first.slice(0, 4)}년 ` : ""}${dayLabel(first)} – ${years ? `${to.slice(0, 4)}년 ` : ""}${sameMonth ? `${d}일 (${WEEKDAYS[dow(to)]})` : dayLabel(to)}`;
    };
    const multi = event.endDate && event.endDate !== first;
    if (!event.timeKnown) return { date: `${multi && event.periodKind === "operating" ? "운영 기간 " : ""}${multi ? range(event.endDate) : dayLabel(first)}`, time: event.timeNote || "" };
    const disputed = event.startDisputed ? " · 시각 확인 필요" : "";
    if (!event.end) return multi ? { date: range(event.endDate), time: `첫날 ${clock(event.start)} 시작${disputed}` } : { date: dayLabel(first), time: `${clock(event.start)}${disputed}` };
    const sameDay = event.end.slice(0, 10) === first;
    return sameDay ? { date: dayLabel(first), time: `${clock(event.start)}–${clock(event.end)}${disputed}` }
      : { date: range(event.end.slice(0, 10)), time: `${clock(event.start)} – ${dayLabel(event.end, false)} ${clock(event.end)}${disputed}` };
  }
  // Why an event is in today's edition, in one short phrase: when it starts, or how long it still runs.
  function pickReason(snapshot, event) {
    const days = (a, b) => Math.round((Date.UTC(ymd(a).y, ymd(a).m - 1, ymd(a).d) - Date.UTC(ymd(b).y, ymd(b).m - 1, ymd(b).d)) / 86400000);
    const today = snapshot.today, first = firstDay(event), last = lastDay(event);
    if (first > today) { const n = days(first, today); return n === 1 ? "내일 시작" : `${n}일 뒤 시작`; }
    if (first === today) return "오늘 시작";
    const left = days(last, today);
    return left <= 0 ? "오늘 마지막 날" : left === 1 ? "내일까지" : `${left}일 남음`;
  }
  const stampLabel = value => `${String(value).slice(0, 10).replaceAll("-", ".")} ${clock(value)}`;
  function ageLabel(checkedAt, asOf) {
    const hours = Math.max(0, Math.floor((Date.parse(asOf) - Date.parse(checkedAt)) / 3600000));
    return hours < 24 ? `${Math.max(1, hours)}시간 전 확인` : `${Math.floor(hours / 24)}일 전 확인`;
  }

  // ---------- labels ----------
  const won = n => `${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}원`;
  function priceLabel(price) {
    if (!price || price.kind === "unknown") return "요금은 출처에서 확인";
    if (price.kind === "free") return "무료";
    if (price.amount == null) return price.see === "facts" ? "유료 · 요금은 상세에" : "유료 · 요금은 출처에서 확인";
    return price.unit ? `${won(price.amount)} · ${price.unit}` : won(price.amount);
  }
  // Price as shown on a row or tag: a disputed organiser price says so.
  const priceText = event => priceLabel(event.price) + (event.priceDisputed ? " · 출처마다 다름" : "");
  // Only a confirmed, undisputed free price counts as free in filters and briefings.
  const isFree = event => event.price.kind === "free" && !event.priceDisputed;
  const placeLabel = event => (event.mode === "online" ? "온라인" : event.region || "장소는 출처에서 확인");
  const startChanged = event => event.changes.some(change => change.field === "start");
  function statusLabel(event) {
    if (event.lifecycle === "cancelled") return "취소";
    if (event.past) return "지난 행사";
    if (event.lifecycle === "ended") return "종료";
    if (event.freshness === "stale") return "확인 필요";
    const state = event.application.state;
    // How to take part, when the build worked it out (real data): the reader sees the route, not a guess.
    const join = event.join;
    // An editor's walk-in route says what the source says (for example free viewing), not "no application at all".
    if (join && join.kind === "walk-in" && join.curated) return event.price && event.price.kind === "free" ? "무료 관람" : "현장 참여";
    if (join && join.kind === "ticket" && event.price && event.price.kind === "free") return "사전 예약";
    if (join && join.kind !== "official") return { ticket: "예매", form: "사전 신청", apply: "사전 신청", "walk-in": "자유 참여", "on-site": "현장 접수" }[join.kind] || "사전 신청";
    if (join && state !== "open" && state !== "closed" && state !== "not_required") return "접수 예정";
    if (state === "closed") return "마감";
    if (state === "open") return startChanged(event) ? "시간 변경" : "접수 중";
    if (state === "not_required") return "신청 없이 참여";
    if (state === "see_source") return "주최 측 확인";
    return "신청 확인 불가";
  }
  const isActive = event => event.lifecycle === "scheduled" && !event.past && event.freshness !== "stale" &&
    (event.application.state === "open" || event.application.state === "not_required");
  // Can be suggested (briefing): active, or listed by a source that leaves applications to the organiser.
  const isSuggestible = event => isActive(event) || (event.lifecycle === "scheduled" && !event.past &&
    event.freshness !== "stale" && event.application.state === "see_source");
  const topicLabel = (snapshot, id) => (snapshot.topics.find(t => t.id === id) || { label: "그 밖의 행사" }).label;

  // Application section. The first matching state wins; saving is always a separate action.
  function applicationState(event, demo) {
    const method = event.application.method;
    if (event.lifecycle === "cancelled") return { kind: "cancelled", title: "취소된 행사예요", detail: "주최 측이 이 회차를 취소했어요. 신청할 수 없어요." };
    if (event.past) return { kind: "past", title: "지난 행사예요", detail: "이미 끝난 행사라 신청할 수 없어요." };
    if (event.lifecycle === "ended") return { kind: "past", title: "종료된 행사예요", detail: "출처에 행사가 끝났다고 나와 있어요. 신청할 수 없어요." };
    if (event.application.state === "closed") return { kind: "closed", title: "신청 마감", detail: "출처에 신청이 마감됐다고 나와 있어요." };
    if (event.freshness === "stale") return { kind: "unknown", title: "신청 확인 불가", detail: "마지막 확인이 오래돼서 지금 신청할 수 있는지 장담할 수 없어요." };
    if (event.application.state === "not_required") return { kind: "no-application", title: "신청 없이 참여", detail: "출처에 따로 신청하지 않아도 된다고 나와 있어요." };
    if (event.application.state === "see_source") return { kind: "see-source", title: "신청·예매는 주최 측에서 확인해요", detail: "이 출처는 신청 가능 여부를 알려주지 않아요. 아래 링크에서 확인해 주세요." };
    if (event.application.state !== "open") return { kind: "unknown", title: "신청 확인 불가", detail: "출처에서 지금 신청할 수 있는지 확인하지 못했어요." };
    if (demo) return { kind: "example", title: "신청 경로 예시", method, detail: "가상 행사라 실제 신청 링크가 없어요." };
    if (event.application.url && event.application.verified) return { kind: "official", title: "공식 신청", method, url: event.application.url, detail: "주최 측 신청 페이지로 이동해요." };
    return { kind: "unknown", title: "신청 확인 불가", detail: "확인된 공식 신청 주소가 없어요." };
  }

  // A session is judged by the same rules as its event (cancellation, staleness, conflicts), with its own dates
  // and its own application.
  function sessionApplication(event, session, demo) {
    return applicationState({ ...event, start: session.start, end: session.end, endDate: session.endDate, past: session.past,
      application: { ...event.application, ...session.application } }, demo);
  }

  const APPLICATION_WORDS = { open: "접수 중", closed: "마감", not_required: "신청 없이 참여", unknown: "표기 없음" };
  function changeSummary(change) {
    const time = v => (v ? `${dayLabel(v, false)} ${clock(v)}` : "표기 없음");
    switch (change.field) {
      case "start": {
        const sameDay = change.from && change.to && change.from.slice(0, 10) === change.to.slice(0, 10);
        return `시작 시각 변경 · ${sameDay ? clock(change.from) : time(change.from)} → ${sameDay ? clock(change.to) : time(change.to)}`;
      }
      case "end": return `끝나는 시각 변경 · ${change.from ? clock(change.from) : "표기 없음"} → ${change.to ? clock(change.to) : "표기 없음"}`;
      case "venue": return `장소 변경 · ${change.from || "표기 없음"} → ${change.to || "표기 없음"}`;
      case "price": return `참가비 변경 · ${priceLabel(change.from)} → ${priceLabel(change.to)}`;
      case "lifecycle": return change.to === "cancelled" ? "행사 취소" : "진행 상태 변경";
      case "application": return `신청 상태 변경 · ${APPLICATION_WORDS[change.from] || "표기 없음"} → ${APPLICATION_WORDS[change.to] || "표기 없음"}`;
      default: return "내용 변경";
    }
  }

  // ---------- search ----------
  function parseCriteria(query) {
    const params = new URLSearchParams(query || "");
    const list = value => [...new Set(String(value || "").split(",").map(s => s.trim()).filter(Boolean))];
    const date = params.get("date") || "";
    return {
      q: (params.get("q") || "").slice(0, 100),
      when: WHEN.includes(params.get("when")) ? params.get("when") : "all",
      date: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : "",
      where: list(params.get("where")),
      topic: list(params.get("topic")),
      free: params.get("fee") === "free",
      open: params.get("open") === "1",
      past: params.get("past") === "1"
    };
  }
  // Fixed key order and defaults left out, so equal conditions always give the same address.
  function serializeCriteria(c) {
    const params = new URLSearchParams();
    if (c.q) params.set("q", c.q);
    if (c.date) params.set("date", c.date);
    else if (c.when && c.when !== "all") params.set("when", c.when);
    if (c.where && c.where.length) params.set("where", c.where.join(","));
    if (c.topic && c.topic.length) params.set("topic", c.topic.join(","));
    if (c.free) params.set("fee", "free");
    if (c.open) params.set("open", "1");
    if (c.past) params.set("past", "1");
    return params.toString();
  }
  function cleanCriteria(c, snapshot) {
    const places = new Set(["온라인", ...snapshot.regions]);
    const topics = new Set(snapshot.topics.map(t => t.id));
    return { ...c, where: c.where.filter(p => places.has(p)), topic: c.topic.filter(t => topics.has(t)) };
  }
  const conditionCount = c => (c.date || c.when !== "all" ? 1 : 0) + c.where.length + c.topic.length + (c.free ? 1 : 0) + (c.open ? 1 : 0) + (c.past ? 1 : 0);
  function dateRange(c, today) {
    if (c.date) return [c.date, c.date];
    switch (c.when) {
      case "today": return [today, today];
      case "weekend": {
        const day = dow(today);
        if (day === 6) return [today, addDays(today, 1)];
        if (day === 0) return [today, today];
        const saturday = addDays(today, 6 - day);
        return [saturday, addDays(saturday, 1)];
      }
      case "7d": return [today, addDays(today, 6)];
      case "30d": return [today, addDays(today, 29)];
      default: return null;
    }
  }
  function search(snapshot, criteria) {
    const c = cleanCriteria(criteria, snapshot);
    const words = c.q.normalize("NFC").toLowerCase().split(/\s+/).filter(Boolean);
    const range = dateRange(c, snapshot.today);
    let unknownPriceExcluded = 0;
    const rank = e => (e.past ? 2 : e.lifecycle !== "scheduled" ? 1 : 0);
    const items = snapshot.events.filter(e => {
      if (e.past && !c.past) return false;
      if (range && (lastDay(e) < range[0] || firstDay(e) > range[1])) return false;
      // An event held both on site and online also matches "온라인".
      if (c.where.length && !c.where.includes(placeLabel(e)) && !(e.alsoOnline && c.where.includes("온라인"))) return false;
      if (c.topic.length && !c.topic.includes(e.topic)) return false;
      if (c.open && !isActive(e)) return false;
      if (words.length) {
        const text = [e.title, topicLabel(snapshot, e.topic), placeLabel(e), e.venue, e.host, priceText(e), statusLabel(e)]
          .join(" ").normalize("NFC").toLowerCase();
        if (!words.every(word => text.includes(word))) return false;
      }
      if (c.free && !isFree(e)) {
        if (e.price.kind === "unknown" || e.price.amount == null || e.priceDisputed) unknownPriceExcluded++;
        return false;
      }
      return true;
    }).sort((a, b) => rank(a) - rank(b) || cmp(a.start, b.start) || cmp(a.id, b.id));
    return { criteria: c, items, unknownPriceExcluded };
  }

  // ---------- interests and the finite briefing ----------
  function cleanPrefs(prefs, snapshot) {
    const p = prefs || {};
    const topics = new Set(snapshot.topics.map(t => t.id));
    const regions = new Set(snapshot.regions);
    const list = (value, valid, max) => [...new Set(Array.isArray(value) ? value : [])].filter(v => valid.has(v)).slice(0, max);
    return {
      topics: list(p.topics, topics, 3),
      regions: list(p.regions, regions, 2),
      online: p.online === true,
      time: p.time === "weeknight" || p.time === "weekend" ? p.time : "",
      freeOnly: p.freeOnly === true
    };
  }
  const hasPrefs = p => p.topics.length > 0 || p.regions.length > 0 || p.online;
  /**
   * Up to five upcoming events that match every chosen setting. Never padded with
   * non-matches. Order: start time, then editorial picks, then id. At most one
   * session per series and two per source.
   */
  function brief(snapshot, prefsIn) {
    const p = cleanPrefs(prefsIn, snapshot);
    const until = addDays(snapshot.today, BRIEF_DAYS - 1);
    if (!hasPrefs(p)) return { prefs: p, ready: false, items: [], matched: 0, until };
    // Same order as the rule-based edition: events starting from today first (nearest start), then events
    // whose period has already begun (nearest end); on the same day a confirmed open application first.
    const started = e => firstDay(e) < snapshot.today;
    const dayKey = e => (started(e) ? lastDay(e) : firstDay(e));
    const picks = new Set(snapshot.edition.picks);
    const editableSources = new Set(snapshot.sources.filter(s => s.editable).map(s => s.id));
    const matches = snapshot.events.filter(e => {
      if (!isSuggestible(e) || e.startDisputed) return false;
      // Rights not yet reviewed for derived use (변경 금지 등): searchable, but not recommended.
      if (!editableSources.has(e.anchorSource)) return false;
      const day = firstDay(e) < snapshot.today ? snapshot.today : firstDay(e);
      if (lastDay(e) < snapshot.today || firstDay(e) > until) return false;
      if (p.topics.length && !p.topics.includes(e.topic)) return false;
      if ((p.regions.length || p.online) && !(((e.mode === "online" || e.alsoOnline) && p.online) || (e.mode === "offline" && p.regions.includes(e.region)))) return false;
      const weekday = dow(day);
      if (p.time === "weeknight" && (!e.timeKnown || weekday === 0 || weekday === 6 || Number(e.start.slice(11, 13)) < 18)) return false;
      if (p.time === "weekend" && !touchesWeekend(day, lastDay(e) < until ? lastDay(e) : until)) return false;
      if (p.freeOnly && !isFree(e)) return false;
      return true;
    }).sort((a, b) => Number(started(a)) - Number(started(b)) || cmp(dayKey(a), dayKey(b)) ||
      Number(b.application.state === "open") - Number(a.application.state === "open") ||
      cmp(a.start, b.start) || Number(picks.has(b.id)) - Number(picks.has(a.id)) || cmp(a.id, b.id));
    const items = [];
    const series = new Set();
    const perSource = new Map();
    for (const e of matches) {
      if (items.length >= BRIEF_LIMIT) break;
      if (series.has(e.series) || (perSource.get(e.anchorSource) || 0) >= 2) continue;
      series.add(e.series);
      perSource.set(e.anchorSource, (perSource.get(e.anchorSource) || 0) + 1);
      const reasons = [];
      if (p.topics.length) reasons.push(`관심사 ‘${topicLabel(snapshot, e.topic)}’`);
      if (p.regions.length || p.online) reasons.push(e.mode === "online" || (e.alsoOnline && !p.regions.includes(e.region)) ? "온라인" : `지역 ‘${e.region}’`);
      if (p.time) reasons.push(p.time === "weeknight" ? "평일 저녁" : "주말");
      if (p.freeOnly) reasons.push("무료");
      if (picks.has(e.id)) reasons.push(snapshot.editionKind === "rules" ? "오늘의 초대장" : "옆집참새 편집");
      items.push({ event: e, reasons });
    }
    return { prefs: p, ready: true, items, matched: matches.length, until };
  }

  // How a rule-based edition was chosen, in one sentence (the landing page). Each card adds its own reason
  // (pickReason); the full order is in tools/pipeline.cjs.
  function editionRuleText(snapshot) {
    const days = snapshot.editionWindowDays;
    return `소개나 프로그램이 있는 ${days === 14 ? "2주" : `${days}일`} 안 행사에서 분야마다 한 장씩, 시작일이 오늘 이후인 것부터 골랐어요.`;
  }
  function touchesWeekend(from, to) {
    for (let d = from, i = 0; d <= to && i < 7; d = addDays(d, 1), i++) if (dow(d) === 0 || dow(d) === 6) return true;
    return false;
  }

  // ---------- saved list ----------
  function resolveId(snapshot, id) {
    let current = id;
    for (let i = 0; i < 8 && snapshot.aliases && snapshot.aliases[current]; i++) current = snapshot.aliases[current];
    return current;
  }
  function savedView(snapshot, entries) {
    const byId = new Map(snapshot.events.map(e => [e.id, e]));
    const tombstones = new Map(snapshot.tombstones.map(t => [t.id, t]));
    const upcoming = [], past = [], gone = [], seen = new Set();
    for (const entry of entries) {
      const id = resolveId(snapshot, entry.id);
      if (seen.has(id)) continue;
      seen.add(id);
      const event = byId.get(id);
      if (!event) {
        gone.push({ id: entry.id, reason: tombstones.has(id) ? tombstones.get(id).reason : "missing" });
        continue;
      }
      const savedMs = Date.parse(entry.savedAt);
      const changesAfterSave = Number.isNaN(savedMs) ? [] : event.changes.filter(change => Date.parse(change.at) > savedMs);
      (event.past ? past : upcoming).push({ event, savedAt: entry.savedAt, changesAfterSave });
    }
    upcoming.sort((a, b) => cmp(a.event.start, b.event.start));
    past.sort((a, b) => cmp(b.event.start, a.event.start));
    return { upcoming, past, gone };
  }

  function validateSnapshot(s) {
    return !!s && s.schema === SCHEMA && typeof s.today === "string" && Array.isArray(s.events) &&
      !!s.edition && Array.isArray(s.edition.picks) && Array.isArray(s.topics) && Array.isArray(s.regions) && Array.isArray(s.tombstones);
  }

  return {
    SCHEMA, BRIEF_DAYS, BRIEF_LIMIT, dow, addDays, dayLabel, whenLabel, whenParts, pickReason, editionRuleText, stampLabel, ageLabel, priceLabel, priceText, isFree, placeLabel,
    statusLabel, isActive, sessionApplication, isSuggestible, firstDay, lastDay, topicLabel, applicationState, changeSummary, parseCriteria, serializeCriteria, cleanCriteria,
    conditionCount, dateRange, search, cleanPrefs, hasPrefs, brief, resolveId, savedView, validateSnapshot
  };
});
