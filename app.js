const CATEGORY_ORDER = ["Curiosity", "Frustration", "Resolve", "Calm", "Hope", "Resolution", "Pause", "Reflection", "Analysis"];
const COLORS = {
  Curiosity: "#d9b44a", Frustration: "#ef6548", Resolve: "#ad7bd6",
  Calm: "#6b9fc4", Hope: "#74c69d", Resolution: "#f2efe6",
  Pause: "#7b7b78", Reflection: "#d89570", Analysis: "#5bb8b2"
};
const SOURCE_ORDER = ["ICIJ", "Bahamas", "New York", "United Kingdom", "Session boundary", "Scope review", "Quality control", "Future case"];
const SOURCE_COLORS = {
  ICIJ: "#e9d8a6", Bahamas: "#ee9b63", "New York": "#5f9ea0", "United Kingdom": "#78b7c5",
  "Session boundary": "#7b7b78", "Scope review": "#d89570", "Quality control": "#5bb8b2", "Future case": "#d9b44a"
};
const $ = selector => document.querySelector(selector);
const timeline = $("#timeline");
const scatter = $("#effort-scatter");
const replayButton = $("#replay");
const scrubber = $("#scrubber");
const clock = $("#clock");
let events = [], timelineLayout, progressPath, progressLength = 0, animationFrame = null;

function parseCsv(text) {
  const rows = []; let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i], next = text[i + 1];
    if (char === '"' && quoted && next === '"') { field += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === "," && !quoted) { row.push(field); field = ""; }
    else if ((char === "\n" || char === "\r") && !quoted) {
      if (char === "\r" && next === "\n") i += 1;
      row.push(field); if (row.some(Boolean)) rows.push(row); row = []; field = "";
    } else field += char;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [headers, ...records] = rows;
  return records.map(record => Object.fromEntries(headers.map((header, index) => [header, record[index] ?? ""])));
}

function svgElement(tag, attributes = {}) {
  const node = document.createElementNS("http://www.w3.org/2000/svg", tag);
  Object.entries(attributes).forEach(([key, value]) => node.setAttribute(key, value));
  return node;
}

function curvePath(points) {
  return points.reduce((path, point, index) => {
    if (index === 0) return `M ${point.x} ${point.y}`;
    const previous = points[index - 1];
    const middle = (previous.x + point.x) / 2;
    return `${path} C ${middle} ${previous.y}, ${middle} ${point.y}, ${point.x} ${point.y}`;
  }, "");
}

function formatDateTime(date, includeDate = false) {
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  if (!includeDate) return time;
  const day = date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${day} · ${time}`;
}

function selectEvent(event) {
  $("#detail-index").textContent = String(event.id).padStart(2, "0");
  $("#detail-time").textContent = event.time;
  $("#detail-category").textContent = event.emotion_category;
  $("#detail-intensity").textContent = event.intensity;
  $("#detail-event").textContent = event.research_event;
  $("#detail-evidence").textContent = event.evidence_outcome;
  $("#detail-decision").textContent = event.decision;
  $("#detail-emotion").textContent = event.emotion;
  $("#detail-note").textContent = event.emotional_annotation;
  document.querySelectorAll(".node-shape").forEach(dot => dot.classList.toggle("is-active", Number(dot.dataset.id) === event.id));
}

function renderLegend() {
  const used = CATEGORY_ORDER.filter(category => events.some(event => event.emotion_category === category));
  $("#legend").innerHTML = used.map(category => `<span class="legend-item"><i class="legend-swatch" style="background:${COLORS[category]}"></i>${category}</span>`).join("");
}

function renderTimeline() {
  const width = 1320, height = 720;
  const margin = { top: 74, right: 44, bottom: 82, left: 120 };
  const total = events.at(-1).elapsedMinutes;
  const x = minute => margin.left + (minute / total) * (width - margin.left - margin.right);
  const gap = (height - margin.top - margin.bottom) / (CATEGORY_ORDER.length - 1);
  const y = category => margin.top + CATEGORY_ORDER.indexOf(category) * gap;
  const points = events.map(event => ({ x: x(event.elapsedMinutes), y: y(event.emotion_category) }));
  timelineLayout = { width, height, margin, total, x, y, points };
  timeline.setAttribute("viewBox", `0 0 ${width} ${height}`);
  timeline.replaceChildren();

  const ticks = [0, 360, 720, 1080, 1440, 1800, total];
  let previousDay = "";
  ticks.forEach((minute, index) => {
    const date = new Date(events[0].date.getTime() + minute * 60000);
    const day = date.toDateString();
    const includeDate = index === 0 || day !== previousDay;
    previousDay = day;
    timeline.append(svgElement("line", { x1: x(minute), y1: margin.top - 22, x2: x(minute), y2: height - margin.bottom + 18, class: "grid-line" }));
    const label = svgElement("text", { x: x(minute), y: height - 34, class: "axis-label", "text-anchor": index === 0 ? "start" : index === ticks.length - 1 ? "end" : "middle" });
    label.textContent = formatDateTime(date, includeDate); timeline.append(label);
  });

  CATEGORY_ORDER.forEach(category => {
    timeline.append(svgElement("line", { x1: margin.left, y1: y(category), x2: width - margin.right, y2: y(category), class: "grid-line" }));
    const label = svgElement("text", { x: margin.left - 18, y: y(category) + 4, class: "category-label", "text-anchor": "end" });
    label.textContent = category; timeline.append(label);
  });

  timeline.append(svgElement("path", { d: curvePath(points), class: "event-line" }));
  progressPath = svgElement("path", { d: curvePath(points), class: "progress-line" });
  timeline.append(progressPath);
  progressLength = progressPath.getTotalLength();
  progressPath.style.strokeDasharray = progressLength;
  progressPath.style.strokeDashoffset = progressLength;

  events.forEach((event, index) => {
    const point = points[index];
    if (event.decision !== "Continue") {
      const mark = svgElement("text", { x: point.x, y: point.y - (12 + event.intensity * 3), class: "decision-mark" });
      mark.textContent = event.decision === "Complete" ? "✓" : event.decision === "Suspend" ? "Ⅱ" : event.decision === "Defer" ? "○" : "↗";
      timeline.append(mark);
    }
    const circle = svgElement("circle", { cx: point.x, cy: point.y, r: 6 + event.intensity * 3, fill: COLORS[event.emotion_category], class: "event-dot", "data-id": event.id });
    circle.addEventListener("click", () => { stopAnimation(); updateTimeline(event.elapsedMinutes, event); });
    const number = svgElement("text", { x: point.x, y: point.y + .5, class: "event-number" }); number.textContent = event.id;
    timeline.append(circle, number);
  });

  const playhead = svgElement("g", { id: "playhead" });
  playhead.append(svgElement("line", { y1: margin.top - 30, y2: height - margin.bottom + 22, class: "playhead" }), svgElement("circle", { r: 4, class: "playhead-dot" }));
  timeline.append(playhead);
}

function pointAtTime(minute) {
  let index = -1;
  events.forEach((event, current) => { if (event.elapsedMinutes <= minute) index = current; });
  if (index < 0) return timelineLayout.points[0];
  if (index >= events.length - 1 || events[index].elapsedMinutes === minute) return timelineLayout.points[index];
  const a = events[index], b = events[index + 1];
  const ratio = (minute - a.elapsedMinutes) / (b.elapsedMinutes - a.elapsedMinutes);
  return {
    x: timelineLayout.points[index].x + ratio * (timelineLayout.points[index + 1].x - timelineLayout.points[index].x),
    y: timelineLayout.points[index].y + ratio * (timelineLayout.points[index + 1].y - timelineLayout.points[index].y)
  };
}

function updateTimeline(minute, forcedEvent = null) {
  const value = Math.max(0, Math.min(timelineLayout.total, Number(minute)));
  scrubber.value = value;
  clock.value = formatDateTime(new Date(events[0].date.getTime() + value * 60000), true);
  selectEvent(forcedEvent || [...events].reverse().find(event => event.elapsedMinutes <= value) || events[0]);
  const point = pointAtTime(value), playhead = $("#playhead"), line = playhead.querySelector("line"), dot = playhead.querySelector("circle");
  line.setAttribute("x1", point.x); line.setAttribute("x2", point.x); dot.setAttribute("cx", point.x); dot.setAttribute("cy", point.y);
  progressPath.style.strokeDashoffset = progressLength * (1 - value / timelineLayout.total);
}

function stopAnimation() {
  if (animationFrame) cancelAnimationFrame(animationFrame);
  animationFrame = null; replayButton.textContent = "Replay continuously";
}

function playTimeline() {
  stopAnimation(); const duration = 18000, start = performance.now(); replayButton.textContent = "Playing…";
  function tick(now) {
    const fraction = Math.min(1, (now - start) / duration); updateTimeline(fraction * timelineLayout.total);
    if (fraction < 1) animationFrame = requestAnimationFrame(tick); else stopAnimation();
  }
  animationFrame = requestAnimationFrame(tick);
}

function treeNode(root, x, y, title, subtitle, type = "source") {
  const group = svgElement("g");
  const shape = type === "decision"
    ? svgElement("path", { d: `M ${x} ${y-48} L ${x+84} ${y} L ${x} ${y+48} L ${x-84} ${y} Z`, class: "tree-node decision" })
    : svgElement("rect", { x: x-94, y: y-42, width: 188, height: 84, rx: 2, class: `tree-node ${type}` });
  const heading = svgElement("text", { x, y: y-5, class: "tree-title" }); heading.textContent = title;
  const sub = svgElement("text", { x, y: y+17, class: "tree-sub" }); sub.textContent = subtitle;
  group.append(shape, heading, sub); root.append(group);
}

function treeEdge(root, x1, y1, x2, y2, label = "", labelY = null) {
  root.append(svgElement("path", { d: `M ${x1} ${y1} L ${x2} ${y2}`, class: "tree-edge" }));
  if (label) { const text = svgElement("text", { x: (x1+x2)/2, y: labelY ?? (y1+y2)/2-8, class: "tree-edge-label", "text-anchor": "middle" }); text.textContent = label; root.append(text); }
}

function renderTree() {
  const tree = $("#decision-tree"); tree.setAttribute("viewBox", "0 0 1320 700"); tree.replaceChildren();
  treeEdge(tree, 204, 120, 246, 120);
  treeEdge(tree, 434, 120, 506, 120, "insufficient");
  treeEdge(tree, 674, 120, 746, 120, "redirect");
  treeEdge(tree, 934, 120, 1006, 120, "test");
  treeEdge(tree, 1100, 162, 1100, 228, "results");
  treeEdge(tree, 1006, 270, 984, 390);
  treeEdge(tree, 816, 390, 744, 390, "yes", 330);
  treeEdge(tree, 556, 390, 504, 390, "suspend", 330);
  treeEdge(tree, 316, 390, 264, 390, "next day", 330);
  treeEdge(tree, 170, 432, 300, 518, "plan audit");
  tree.append(svgElement("path", { d: "M 394 560 L 526 560", class: "tree-edge future" }));
  const futureLabel = svgElement("text", { x: 460, y: 540, class: "tree-edge-label", "text-anchor": "middle" }); futureLabel.textContent = "future"; tree.append(futureLabel);

  treeNode(tree, 110, 120, "ICIJ hypothesis", "Identity test");
  treeNode(tree, 340, 120, "Bahamas registry", "Name only");
  treeNode(tree, 590, 120, "Enough metadata?", "No", "decision");
  treeNode(tree, 840, 120, "New York sources", "Located, not tested");
  treeNode(tree, 1100, 120, "Companies House", "Three candidates");
  treeNode(tree, 1100, 270, "Match evidence", "2 supported · 1 unresolved");
  treeNode(tree, 900, 390, "Source suitable?", "Yes", "decision");
  treeNode(tree, 650, 390, "Feasibility test complete", "UK viable");
  treeNode(tree, 410, 390, "Research session", "Suspended", "unresolved");
  treeNode(tree, 170, 390, "Scope reassessed", "Broad search retired");
  treeNode(tree, 300, 560, "Notebook audit planned", "Not yet performed");
  treeNode(tree, 620, 560, "Future: Rotenberg", "Reconstruction deferred", "unresolved");
}

function renderScatter() {
  const episodes = [
    { episode: "Bahamas identity search", source: "Bahamas", evaluated: 1, resolved: 0, unresolved: 1, active_minutes: 40, evidence: "Bahamas Registrar General exact-name result; confirming identifiers unavailable." },
    { episode: "Companies House feasibility test", source: "United Kingdom", evaluated: 3, resolved: 2, unresolved: 1, active_minutes: 137, evidence: "Companies House comparison recorded two supported matches and one unresolved candidate." }
  ];
  const width = 1200, height = 570, margin = { top: 54, right: 46, bottom: 92, left: 100 };
  const maxMinutes = 150;
  const x = value => margin.left+(value/maxMinutes)*(width-margin.left-margin.right);
  const y = value => height-margin.bottom-(value/3)*(height-margin.top-margin.bottom);
  scatter.setAttribute("viewBox", `0 0 ${width} ${height}`); scatter.replaceChildren();
  for (let value = 0; value <= 3; value += 1) {
    scatter.append(svgElement("line", { x1: margin.left, y1: y(value), x2: width-margin.right, y2: y(value), class: "scatter-grid" }));
    const label = svgElement("text", { x: margin.left-16, y: y(value)+4, class: "scatter-label", "text-anchor": "end" }); label.textContent = value; scatter.append(label);
  }
  for (let minute = 0; minute <= maxMinutes; minute += 30) {
    scatter.append(svgElement("line", { x1: x(minute), y1: margin.top, x2: x(minute), y2: height-margin.bottom, class: "scatter-grid" }));
    const label = svgElement("text", { x: x(minute), y: height-54, class: "scatter-label", "text-anchor": "middle" }); label.textContent = minute; scatter.append(label);
  }
  scatter.append(svgElement("line", { x1: margin.left, y1: height-margin.bottom, x2: width-margin.right, y2: height-margin.bottom, class: "scatter-axis" }));
  scatter.append(svgElement("line", { x1: margin.left, y1: margin.top, x2: margin.left, y2: height-margin.bottom, class: "scatter-axis" }));
  const xTitle = svgElement("text", { x: (margin.left+width-margin.right)/2, y: height-28, class: "scatter-axis-title", "text-anchor": "middle" }); xTitle.textContent = "Active research duration (minutes)";
  const yTitle = svgElement("text", { x: 24, y: (margin.top+height-margin.bottom)/2, class: "scatter-axis-title", transform: `rotate(-90 24 ${(margin.top+height-margin.bottom)/2})`, "text-anchor": "middle" }); yTitle.textContent = "Corporate-identity claims resolved";
  scatter.append(xTitle, yTitle);

  const plottable = episodes.filter(episode => Number.isFinite(episode.active_minutes));
  if (!plottable.length) {
    const title = svgElement("text", { x: (margin.left+width-margin.right)/2, y: 238, class: "incomplete-title" }); title.textContent = "No episode can be positioned on the x-axis";
    const note = svgElement("text", { x: (margin.left+width-margin.right)/2, y: 270, class: "incomplete-note" }); note.textContent = "Active research duration was not recorded for the Bahamas or United Kingdom verification tasks.";
    const note2 = svgElement("text", { x: (margin.left+width-margin.right)/2, y: 294, class: "incomplete-note" }); note2.textContent = "No approximate coordinates have been assigned.";
    scatter.append(title, note, note2);
  }
  plottable.forEach(episode => {
    const point = svgElement("circle", { cx: x(episode.active_minutes), cy: y(episode.resolved), r: 15, fill: SOURCE_COLORS[episode.source], class: "scatter-dot" });
    const label = svgElement("text", { x: x(episode.active_minutes), y: y(episode.resolved)-25, class: "scatter-label", "text-anchor": "middle" }); label.textContent = episode.source;
    const value = svgElement("text", { x: x(episode.active_minutes), y: y(episode.resolved)+4, class: "scatter-number" }); value.textContent = episode.resolved;
    const show = pointer => {
      const tooltip = $("#scatter-tooltip"), wrap = tooltip.parentElement, bounds = wrap.getBoundingClientRect();
      tooltip.innerHTML = `<strong>${episode.episode}</strong><dl><dt>Source</dt><dd>${episode.source}</dd><dt>Evaluated</dt><dd>${episode.evaluated}</dd><dt>Resolved</dt><dd>${episode.resolved}</dd><dt>Unresolved</dt><dd>${episode.unresolved}</dd><dt>Active minutes</dt><dd>${episode.active_minutes}</dd><dt>Evidence</dt><dd>${episode.evidence}</dd></dl>`;
      tooltip.hidden = false; tooltip.style.left = `${Math.max(10, pointer.clientX-bounds.left+18)}px`; tooltip.style.top = `${Math.max(10, pointer.clientY-bounds.top-50)}px`;
    };
    point.addEventListener("mouseenter", show); point.addEventListener("mousemove", show); point.addEventListener("mouseleave", () => $("#scatter-tooltip").hidden = true);
    scatter.append(point, value, label);
  });

  $("#episode-records").innerHTML = `
    <div class="episode-row header"><span>Episode</span><span>Source</span><span>Evaluated</span><span>Resolved</span><span>Unresolved</span><span>Active minutes</span><span>Evidence reference</span></div>
    ${episodes.map(episode => `<div class="episode-row"><span data-label="Episode">${episode.episode}</span><span data-label="Source">${episode.source}</span><span data-label="Evaluated">${episode.evaluated}</span><span data-label="Resolved">${episode.resolved}</span><span data-label="Unresolved">${episode.unresolved}</span><span data-label="Active minutes">${episode.active_minutes}</span><span data-label="Evidence reference">${episode.evidence}</span></div>`).join("")}
    <p class="exclusion-note">New York is excluded because sources were identified but no verification test was conducted.</p>`;
}

function calculateResearchEventCount() {
  let cumulativeProgress = 0;
  events.forEach(event => {
    cumulativeProgress += event.event_count_increment;
    event.eventCount = cumulativeProgress;
  });
}

function renderLegend() {
  const sources = SOURCE_ORDER.filter(source => events.some(event => event.research_context === source));
  const sourceItems = sources.map(source => `<span class="legend-item"><i class="legend-swatch" style="background:${SOURCE_COLORS[source]}"></i>${source}</span>`).join("");
  const decisions = `<span class="legend-item">● Continue</span><span class="legend-item">◆ Redirect</span><span class="legend-item">■ Complete</span><span class="legend-item">▲ Suspend</span><span class="legend-item">○ Defer</span>`;
  $("#legend").innerHTML = sourceItems + decisions;
}

function stepPath(points) {
  return points.reduce((path, point, index) => index === 0 ? `M ${point.x} ${point.y}` : `${path} H ${point.x} V ${point.y}`, "");
}

function eventShape(event, point) {
  const radius = 6 + event.intensity * 3;
  const common = { class: `node-shape ${event.decision.toLowerCase()}`, "data-id": event.id, fill: SOURCE_COLORS[event.research_context], style: `color:${SOURCE_COLORS[event.research_context]}` };
  if (event.decision === "Redirect") return svgElement("path", { ...common, d: `M ${point.x} ${point.y-radius} L ${point.x+radius} ${point.y} L ${point.x} ${point.y+radius} L ${point.x-radius} ${point.y} Z` });
  if (event.decision === "Complete") return svgElement("rect", { ...common, x: point.x-radius, y: point.y-radius, width: radius*2, height: radius*2 });
  if (event.decision === "Suspend") return svgElement("path", { ...common, d: `M ${point.x} ${point.y-radius} L ${point.x+radius} ${point.y+radius} L ${point.x-radius} ${point.y+radius} Z` });
  return svgElement("circle", { ...common, cx: point.x, cy: point.y, r: radius });
}

function showTooltip(event, pointerEvent) {
  const tooltip = $("#chart-tooltip"), wrap = tooltip.parentElement, bounds = wrap.getBoundingClientRect();
  tooltip.innerHTML = `<strong>${event.research_event}</strong><dl><dt>Time</dt><dd>${event.time}</dd><dt>Source</dt><dd>${event.research_context}</dd><dt>Evidence</dt><dd>${event.evidence_outcome}</dd><dt>Decision</dt><dd>${event.decision}</dd><dt>Emotion</dt><dd>${event.emotion}</dd><dt>Intensity</dt><dd>${event.intensity}/5</dd><dt>Outcome</dt><dd>${event.outcome_note}</dd></dl>`;
  tooltip.hidden = false;
  const left = Math.min(pointerEvent.clientX - bounds.left + wrap.scrollLeft + 16, wrap.scrollWidth - 380);
  const top = Math.max(10, pointerEvent.clientY - bounds.top + wrap.scrollTop - 40);
  tooltip.style.left = `${Math.max(10, left)}px`; tooltip.style.top = `${top}px`;
}

function renderTimeline() {
  const width = 1360, height = 860;
  const margin = { top: 64, right: 44, bottom: 50, left: 132 };
  const mainBottom = 500, evidenceTop = 570, evidenceBottom = 680, emotionTop = 730, emotionBottom = 774;
  const total = events.at(-1).elapsedMinutes;
  const x = minute => margin.left + (minute / total) * (width - margin.left - margin.right);
  const laneGap = (mainBottom - margin.top) / (SOURCE_ORDER.length - 1);
  const y = source => margin.top + SOURCE_ORDER.indexOf(source) * laneGap;
  const points = events.map(event => ({ x: x(event.elapsedMinutes), y: y(event.research_context) }));
  timelineLayout = { width, height, margin, total, x, y, points };
  timeline.setAttribute("viewBox", `0 0 ${width} ${height}`); timeline.replaceChildren();

  const ticks = [0, 360, 720, 1080, 1440, 1800, total]; let previousDay = "";
  ticks.forEach((minute, index) => {
    const date = new Date(events[0].date.getTime() + minute * 60000), day = date.toDateString(), includeDate = index === 0 || day !== previousDay; previousDay = day;
    timeline.append(svgElement("line", { x1: x(minute), y1: margin.top-24, x2: x(minute), y2: emotionBottom, class: "grid-line" }));
    const label = svgElement("text", { x: x(minute), y: 828, class: "axis-label", "text-anchor": index === 0 ? "start" : index === ticks.length-1 ? "end" : "middle" });
    label.textContent = formatDateTime(date, includeDate); timeline.append(label);
  });

  SOURCE_ORDER.forEach(source => {
    timeline.append(svgElement("line", { x1: margin.left, y1: y(source), x2: width-margin.right, y2: y(source), class: "grid-line" }));
    const label = svgElement("text", { x: margin.left-18, y: y(source)+4, class: "category-label", "text-anchor": "end" }); label.textContent = source; timeline.append(label);
  });

  timeline.append(svgElement("path", { d: curvePath(points), class: "event-line" }));
  progressPath = svgElement("path", { d: curvePath(points), class: "progress-line" }); timeline.append(progressPath);
  progressLength = progressPath.getTotalLength(); progressPath.style.strokeDasharray = progressLength; progressPath.style.strokeDashoffset = progressLength;

  const maxProgress = Math.max(...events.map(event => event.eventCount));
  const progressY = value => evidenceBottom - (value/maxProgress) * (evidenceBottom-evidenceTop);
  const progressPoints = events.map(event => ({ x: x(event.elapsedMinutes), y: progressY(event.eventCount) }));
  const progressLabel = svgElement("text", { x: margin.left-18, y: evidenceTop+4, class: "band-label", "text-anchor": "end" }); progressLabel.textContent = "Evidence"; timeline.append(progressLabel);
  timeline.append(svgElement("line", { x1: margin.left, y1: evidenceBottom, x2: width-margin.right, y2: evidenceBottom, class: "grid-line" }));
  timeline.append(svgElement("path", { d: stepPath(progressPoints), class: "progress-mini" }));

  const emotionLabel = svgElement("text", { x: margin.left-18, y: emotionTop+16, class: "band-label", "text-anchor": "end" }); emotionLabel.textContent = "Emotion"; timeline.append(emotionLabel);
  events.forEach((event, index) => {
    const start = index === 0 ? margin.left : (points[index-1].x + points[index].x)/2;
    const end = index === events.length-1 ? width-margin.right : (points[index].x + points[index+1].x)/2;
    const band = svgElement("rect", { x: start, y: emotionTop, width: Math.max(2, end-start), height: emotionBottom-emotionTop, fill: COLORS[event.emotion_category], opacity: .35 + event.intensity*.12, class: "emotion-band" });
    band.addEventListener("mouseenter", pointer => showTooltip(event, pointer)); band.addEventListener("mousemove", pointer => showTooltip(event, pointer)); band.addEventListener("mouseleave", () => $("#chart-tooltip").hidden = true); timeline.append(band);
  });

  events.forEach((event, index) => {
    const point = points[index], group = svgElement("g", { class: "event-node" }), shape = eventShape(event, point);
    const title = svgElement("title"); title.textContent = `${event.time}. ${event.research_event}. ${event.evidence_outcome}.`;
    const number = svgElement("text", { x: point.x, y: point.y+.5, class: "event-number", style: event.decision === "Defer" ? `fill:${SOURCE_COLORS[event.research_context]}` : "" }); number.textContent = event.id;
    group.append(shape, title, number);
    group.addEventListener("mouseenter", pointer => showTooltip(event, pointer)); group.addEventListener("mousemove", pointer => showTooltip(event, pointer)); group.addEventListener("mouseleave", () => $("#chart-tooltip").hidden = true);
    group.addEventListener("click", () => { stopAnimation(); updateTimeline(event.elapsedMinutes, event); }); timeline.append(group);
  });

  const playhead = svgElement("g", { id: "playhead" });
  playhead.append(svgElement("line", { y1: margin.top-30, y2: emotionBottom+8, class: "playhead" }), svgElement("circle", { r: 4, class: "playhead-dot" })); timeline.append(playhead);
}

async function init() {
  try {
    let csvText = window.__INVESTIGATION_CSV__ || "";
    if (!csvText) {
      const response = await fetch("data.csv", { cache: "no-store" });
      if (!response.ok) throw new Error(`Data request failed: ${response.status}`);
      csvText = await response.text();
    }
    events = parseCsv(csvText).map(record => ({ ...record, id: Number(record.id), intensity: Number(record.intensity), event_count_increment: Number(record.event_count_increment), date: new Date(record.datetime) }));
    const start = events[0].date; events.forEach(event => { event.elapsedMinutes = (event.date - start) / 60000; });
    calculateResearchEventCount(); renderLegend(); renderTimeline(); renderTree(); renderScatter();
    scrubber.max = timelineLayout.total; updateTimeline(0);
    replayButton.addEventListener("click", playTimeline);
    scrubber.addEventListener("input", event => { stopAnimation(); updateTimeline(event.target.value); });
  } catch (error) {
    $(".chart-wrap").innerHTML = `<p class="load-error">The visualization data could not be loaded. ${error.message}</p>`;
    console.error(error);
  }
}

init();
