/* Yukon Wrapped — story engine, recap page and share-card renderer. */
(() => {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString();
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const DOW_LONG = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const dayKey = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const fromKey = (k) => { const [y, m, d] = k.split("-").map(Number); return new Date(y, m - 1, d); };
  const shortDate = (d) => `${MONTHS[d.getMonth()]} ${d.getDate()}`;
  const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;
  const challengeName = (c) => (c ? (c.sub ? `${c.title} · ${c.sub}` : c.title) : "");

  let D = null; // server data
  let X = null; // derived (local-time) stats

  // ---------------------------------------------------------------- routing
  const params = new URLSearchParams(location.search);
  // Static (GitHub Pages) mode: data is pre-baked into data/<user>.json and there is no API.
  const STATIC = document.querySelector('meta[name="wrapped-static-user"]')?.content || "";
  const user = (params.get("u") || STATIC).replace(/^@/, "").trim();
  const show = (id) => ["landing", "loading", "story", "recap"].forEach((k) => ($("#" + k).hidden = k !== id));
  const go = (u) => { location.search = "?u=" + encodeURIComponent(u.replace(/^@/, "").trim()); };
  $("#form").addEventListener("submit", (e) => { e.preventDefault(); go($("#u").value); });
  $("#form2").addEventListener("submit", (e) => { e.preventDefault(); go($("#u2").value); });
  if (STATIC) document.querySelectorAll("form.unwrap").forEach((f) => f.remove());

  if (!user) { show("landing"); } else { load(user); }

  async function load(u) {
    show("loading");
    try {
      const r = await fetch(STATIC ? `data/${encodeURIComponent(u)}.json` : `/api/wrapped?u=${encodeURIComponent(u)}`);
      if (STATIC && !r.ok) throw new Error(`No Wrapped published for @${u} here.`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Something went wrong");
      if (!j.totals.submissions) throw new Error(`@${u} has no Yukon submissions in ${j.year} yet.`);
      D = j; X = derive(j);
      document.title = `@${D.solver.username}'s Yukon Wrapped ${D.year}`;
      buildRecap();
      if (params.get("view") === "recap") { show("recap"); } else { startStory(); }
    } catch (err) {
      show("landing"); $("#u").value = u; $("#err").textContent = err.message;
    }
  }

  // ---------------------------------------------------------------- derive
  function derive(d) {
    const ev = d.events.map(([t, v]) => ({ t: new Date(t), v }));
    const hours = Array(24).fill(0), dows = Array(7).fill(0), months = Array(12).fill(0);
    const perDay = new Map();
    for (const e of ev) {
      hours[e.t.getHours()]++; dows[e.t.getDay()]++; months[e.t.getMonth()]++;
      const k = dayKey(e.t); perDay.set(k, (perDay.get(k) || 0) + 1);
    }
    const days = [...perDay.keys()].sort();
    let best = { n: 0, from: null, to: null }, run = 0, start = null, prev = null;
    for (const k of days) {
      const dt = fromKey(k);
      if (prev && Math.round((dt - prev) / 864e5) === 1) run++; else { run = 1; start = k; }
      if (run > best.n) best = { n: run, from: start, to: k };
      prev = dt;
    }
    const peakDay = [...perDay.entries()].sort((a, b) => b[1] - a[1])[0];
    const argmax = (a) => a.indexOf(Math.max(...a));
    const total = ev.length || 1;
    const night = [22, 23, 0, 1, 2, 3, 4].reduce((s, h) => s + hours[h], 0) / total;
    const morning = [5, 6, 7, 8, 9, 10].reduce((s, h) => s + hours[h], 0) / total;
    const weekend = (dows[0] + dows[6]) / total;
    const powerHour = argmax(hours);
    const peakMonth = argmax(months);
    const topDow = argmax(dows);

    // persona
    const t = d.totals;
    let base;
    if (t.hitRate >= 20 && t.landed >= 5) base = { n: "Sniper", e: "🎯", why: "You don't spray — you aim. A huge share of your submissions moved the baseline." };
    else if (t.submissions >= 400) base = { n: "Grinder", e: "⚙️", why: `${fmt(t.submissions)} attempts. The verifier said no ${fmt(t.notBetter)} times and you kept hitting submit.` };
    else if (t.tracks >= 8) base = { n: "Explorer", e: "🧭", why: `${t.tracks} tracks. You go wherever the frontier is.` };
    else base = { n: "Tinkerer", e: "🔧", why: "Careful, deliberate, curious. Every submission a small experiment." };
    let mod;
    if (night >= 0.35) mod = { n: "Night-Shift", trait: `${Math.round(night * 100)}% after 10 PM` };
    else if (morning >= 0.35) mod = { n: "Sunrise", trait: `${Math.round(morning * 100)}% before 11 AM` };
    else if (weekend >= 0.45) mod = { n: "Weekend", trait: `${Math.round(weekend * 100)}% on weekends` };
    else mod = { n: "Round-the-Clock", trait: `Peak at ${hourLabel(powerHour)}` };
    const persona = { name: `The ${mod.n} ${base.n}`, emoji: base.e, why: base.why, traits: [mod.trait] };
    if (best.n >= 5) persona.traits.push(`${best.n}-day streak`);
    if (d.models[0]) persona.traits.push(`${d.models[0][0]} main`);
    if (d.categories[0]) persona.traits.push(`${d.categories[0][0]} specialist`);
    if (d.bestFinish && d.bestFinish.rank <= 3) persona.traits.push(`Podium finisher`);

    return { ev, hours, dows, months, perDay, days, streak: best, peakDay, night, weekend, powerHour, peakMonth, topDow, persona };
  }

  // ---------------------------------------------------------------- slides
  function slides() {
    const d = D, x = X, t = d.totals, S = [];
    const add = (theme, html, opt = {}) => S.push({ theme, html, ...opt });
    const first = d.firstSubmission;

    add("t-indigo", `
      <img class="rise" src="${d.solver.avatar}" alt="" style="width:120px;height:120px;border-radius:50%;border:3px solid var(--mint);margin-bottom:22px">
      <div class="kicker rise">Yukon Wrapped ${d.year}</div>
      <h2 class="rise">@${esc(d.solver.username)},<br>your year of <span class="accent">frontier research</span>, unwrapped.</h2>
      <p class="note rise">Tap to continue →</p>`);

    if (first) {
      const fd = new Date(first.date);
      add("t-night", `
        <div class="kicker rise">Where it began</div>
        <h2 class="rise">It started on <span class="accent">${MONTHS_LONG[fd.getMonth()]} ${fd.getDate()}</span>.</h2>
        <p class="rise">Your first submission of ${d.year} went to <b>${esc(challengeName(first))}</b>.</p>
        <p class="rise">Then you didn't really stop.</p>`);
    }

    add("t-green", `
      <div class="kicker rise">Total submissions</div>
      <div class="big rise" data-count="${t.submissions}">0</div>
      <h2 class="rise">times you hit submit.</h2>
      <p class="rise">That's <b>${t.perActiveDay}</b> per active day across <b>${t.activeDays}</b> days of research.</p>`);

    const cells = x.ev.slice(0, 800).map((e, i) => `<i class="${e.v === "L" ? "ok" : e.v === "F" ? "fail" : ""}" style="animation-delay:${(i * 2.2).toFixed(0)}ms"></i>`).join("");
    add("t-amber", `
      <div class="kicker rise">The verifier is brutal</div>
      <h2 class="rise"><span data-count="${t.landed}">0</span> times you <span class="accent">moved the baseline.</span></h2>
      <div class="verdicts rise" style="--cols:${Math.max(20, Math.ceil(Math.sqrt(Math.min(x.ev.length, 800) * 2)))}">${cells}</div>
      <div class="legend rise"><span style="--c:var(--green)">landed</span><span style="--c:rgba(0,0,0,.16)">not better</span><span style="--c:rgba(0,0,0,.4)">failed / cancelled</span></div>
      <p class="rise" style="margin-top:14px">${t.attemptsPerLanded ? `About <b>1 in ${t.attemptsPerLanded}</b> attempts got merged.` : ""} The other <b>${fmt(t.notBetter)}</b> times, the gate said <i>"score did not improve current best."</i></p>`, { dur: 8000 });

    const maxCat = Math.max(...d.categories.map((c) => c[1]), 1);
    const uniq = [...new Set(d.challenges.map((c) => c.title))];
    add("t-indigo", `
      <div class="kicker rise">Your arenas</div>
      <h2 class="rise"><span class="accent">${t.tracks}</span> tracks across <span class="accent">${t.challenges}</span> challenges.</h2>
      <div class="rise">${uniq.map((u) => `<span class="pill">${esc(u)}</span>`).join("")}</div>
      <div class="hbars rise">${d.categories.map(([k, v], i) => `
        <div class="hbar ${i === 0 ? "top" : ""}"><span>${esc(k)}</span><span>${fmt(v)}</span><div class="track"><div class="fill" data-w="${(100 * v) / maxCat}"></div></div></div>`).join("")}</div>
      <p class="note rise">Submissions per category</p>`);

    if (d.grind) {
      const g = d.grind;
      add("t-violet", `
        <div class="kicker rise">Your obsession</div>
        <div class="mid rise accent">${esc(g.title)}</div>
        <p class="rise" style="font-family:var(--mono)">${esc(g.sub)}</p>
        <h2 class="rise" style="margin-top:22px"><span data-count="${g.attempts}">0</span> attempts.</h2>
        <p class="rise"><b>${g.landed}</b> merged improvements${g.gainPct ? `, <b>+${pct1(g.gainPct)}%</b> cumulative gain` : ""}. Finished <b>#${g.rank}</b> of ${g.solvers}.</p>
        <p class="note rise">${Math.round((100 * g.attempts) / t.submissions)}% of everything you submitted all year.</p>`);
    }

    if (d.bestFinish) {
      const b = d.bestFinish, pct = Math.max(1, Math.ceil((100 * b.rank) / b.solvers));
      add("t-mint", `
        <div class="kicker rise">Your best finish</div>
        <div class="big rise">${b.champion ? "👑" : "#" + b.rank}</div>
        <h2 class="rise">${b.champion ? "Champion" : `of ${b.solvers} solvers`} on <span class="accent">${esc(challengeName(b))}</span>.</h2>
        <p class="rise">That's the <b>top ${pct}%</b> of everyone who tried it.</p>`);
    }

    if (d.leap) {
      const l = d.leap;
      add("t-green", `
        <div class="kicker rise">Biggest leap</div>
        <div class="big rise">+<span data-count="${l.gainPct}" data-dec="1">0</span>%</div>
        <h2 class="rise">on <span class="accent">${esc(challengeName(l))}</span>.</h2>
        <p class="rise">Your merged changes pushed the shared baseline that far — verified, deterministic, on the record.</p>`);
    }

    const maxM = Math.max(...x.months, 1);
    add("t-night", `
      <div class="kicker rise">Your year, month by month</div>
      <h2 class="rise"><span class="accent">${MONTHS_LONG[x.peakMonth]}</span> was unhinged.</h2>
      <div class="vbars rise">${x.months.map((v, i) => `<div class="${i === x.peakMonth ? "peak" : ""}"><span>${v ? fmt(v) : ""}</span><span class="b" data-h="${(100 * v) / maxM}"></span><em>${MONTHS[i][0]}</em></div>`).join("")}</div>
      <p class="rise"><b>${fmt(x.months[x.peakMonth])}</b> submissions in ${MONTHS[x.peakMonth]} alone — ${Math.round((100 * x.months[x.peakMonth]) / t.submissions)}% of your year.</p>`);

    if (x.streak.n > 1) {
      const from = fromKey(x.streak.from), to = fromKey(x.streak.to);
      const m0 = new Date(from.getFullYear(), from.getMonth(), 1);
      const mEnd = new Date(to.getFullYear(), to.getMonth() + 1, 0);
      let cal = "";
      for (let i = 0; i < m0.getDay(); i++) cal += `<i style="visibility:hidden"></i>`;
      for (let dt = new Date(m0); dt <= mEnd; dt.setDate(dt.getDate() + 1)) {
        const k = dayKey(dt), n = x.perDay.get(k) || 0;
        const lvl = n === 0 ? "" : n >= 50 ? "l4" : n >= 20 ? "l3" : n >= 8 ? "l2" : "l1";
        cal += `<i class="${lvl} ${k >= x.streak.from && k <= x.streak.to ? "in-streak" : ""}" title="${shortDate(dt)}: ${n}"></i>`;
      }
      const pk = x.peakDay ? fromKey(x.peakDay[0]) : null;
      add("t-indigo", `
        <div class="kicker rise">Longest streak</div>
        <div class="big rise"><span data-count="${x.streak.n}">0</span><span style="font-size:.4em;letter-spacing:0"> days</span></div>
        <h2 class="rise">${shortDate(from)} → ${shortDate(to)}, without missing a day.</h2>
        <div class="rise"><div class="cal-head">${DOW.map((d) => `<span>${d[0]}</span>`).join("")}</div><div class="cal">${cal}</div></div>
        ${pk ? `<p class="note rise">Peak day: ${DOW_LONG[pk.getDay()]}, ${shortDate(pk)} — ${x.peakDay[1]} submissions in 24 hours.</p>` : ""}`);
    }

    add("t-night", `
      <div class="kicker rise">When you ship</div>
      <h2 class="rise">Your power hour is <span class="accent">${hourLabel(x.powerHour)}</span>.</h2>
      <div class="rise">${clockSVG(x.hours, x.powerHour)}</div>
      <p class="rise"><b>${Math.round(x.night * 100)}%</b> of your submissions landed after 10 PM. Favorite day: <b>${DOW_LONG[x.topDow]}</b>.</p>`);

    const maxMod = Math.max(...d.models.map((m) => m[1]), 1);
    const harness = d.harness.filter(([h]) => !["Unknown", "Other"].includes(h)).slice(0, 3);
    add("t-violet", `
      <div class="kicker rise">Your AI lab partners</div>
      <h2 class="rise"><span class="accent">${esc(d.models[0]?.[0] || "—")}</span> was your ride-or-die.</h2>
      <div class="hbars rise">${d.models.filter(([m]) => !["Unknown", "Other", "Claude"].includes(m)).slice(0, 6).map(([k, v], i) => `
        <div class="hbar ${i === 0 ? "top" : ""}"><span>${esc(k)}</span><span>${fmt(v)}</span><div class="track"><div class="fill" data-w="${(100 * v) / maxMod}"></div></div></div>`).join("")}</div>
      ${harness.length ? `<p class="note rise">Harnesses: ${harness.map(([h, n]) => `${esc(h)} ${fmt(n)}`).join(" · ")}</p>` : ""}`);

    const used = d.models[0], clutch = d.landedModels[0];
    if (used && clutch && used[0] !== clutch[0]) {
      const usedLanded = (d.landedModels.find((m) => m[0] === used[0]) || [0, 0])[1];
      const clutchUsed = (d.models.find((m) => m[0] === clutch[0]) || [0, 0])[1];
      add("t-mint", `
        <div class="kicker rise">Plot twist</div>
        <h2 class="rise">Your most-used model wasn't your <span class="accent">most clutch</span>.</h2>
        <div class="vs rise">
          <div><div class="lab">Most used</div><div class="m">${esc(used[0])}</div><div class="n">${fmt(used[1])} attempts<br>${usedLanded} landed</div></div>
          <div style="background:var(--ink);color:var(--mint)"><div class="lab">Most landed</div><div class="m">${esc(clutch[0])}</div><div class="n">${fmt(clutchUsed)} attempts<br><b style="color:var(--amber)">${clutch[1]} landed</b></div></div>
        </div>
        <p class="rise" style="margin-top:16px">${esc(clutch[0])} hit at <b>${Math.round((100 * clutch[1]) / Math.max(clutchUsed, 1))}%</b> vs <b>${((100 * usedLanded) / used[1]).toFixed(1)}%</b>.</p>`);
    }

    const p = x.persona;
    add("t-indigo center", `
      <div class="kicker rise">Your Yukon personality</div>
      <div class="persona-badge rise">${p.emoji}</div>
      <h2 class="rise">${esc(p.name)}</h2>
      <p class="rise" style="max-width:340px">${esc(p.why)}</p>
      <div class="traits rise">${p.traits.map((tr) => `<span class="pill">${esc(tr)}</span>`).join("")}</div>`, { dur: 8000 });

    add("t-night", `
      <div class="kicker rise">@${esc(d.solver.username)} · ${d.year} on Yukon</div>
      <h2 class="rise">${esc(p.name)} ${p.emoji}</h2>
      <div class="sumgrid rise">${summaryTiles().map(([v, l]) => `<div><b>${esc(v)}</b><small>${esc(l)}</small></div>`).join("")}</div>
      <div class="cta rise"><button id="toRecap">Get your cards</button><button class="alt" id="again">↺ Replay</button></div>`, { dur: 0 });
    return S;
  }

  function summaryTiles() {
    const d = D, x = X, t = d.totals, out = [];
    out.push([fmt(t.submissions), "submissions"]);
    out.push([fmt(t.landed), "merged improvements"]);
    if (d.bestFinish) out.push([d.bestFinish.champion ? "👑 #1" : `#${d.bestFinish.rank}/${d.bestFinish.solvers}`, `best finish · ${d.bestFinish.title}`]);
    out.push([`${x.streak.n}d`, "longest streak"]);
    out.push([MONTHS[x.peakMonth], "peak month"]);
    if (d.leap) out.push([`+${pct1(d.leap.gainPct)}%`, `biggest leap · ${d.leap.title}`]);
    else out.push([`${t.tracks}`, "tracks entered"]);
    return out;
  }

  function cardTiles() {
    const d = D, x = X, t = d.totals, out = [];
    if (d.bestFinish) out.push([d.bestFinish.champion ? "👑 #1" : `#${d.bestFinish.rank}/${d.bestFinish.solvers}`, `best finish · ${d.bestFinish.title}`]);
    out.push([`${x.streak.n} days`, "longest streak"]);
    if (d.leap) out.push([`+${pct1(d.leap.gainPct)}%`, `biggest leap · ${d.leap.title}`]);
    out.push([MONTHS[x.peakMonth], `peak month · ${fmt(x.months[x.peakMonth])} subs`]);
    if (d.landedModels[0]) out.push([d.landedModels[0][0], `most clutch model · ${d.landedModels[0][1]} landed`]);
    out.push([`${t.tracks}`, `tracks · ${t.challenges} challenges`]);
    return out.slice(0, 6);
  }
  const pct1 = (v) => (Math.round(v * 10) / 10).toString();

  function clockSVG(hours, peak) {
    const max = Math.max(...hours, 1), cx = 150, cy = 150, r0 = 52, r1 = 140;
    let bars = "";
    hours.forEach((v, h) => {
      const a = ((h / 24) * 360 - 90) * (Math.PI / 180), a2 = (((h + 0.82) / 24) * 360 - 90) * (Math.PI / 180);
      const r = r0 + ((r1 - r0) * v) / max;
      const p = (rr, aa) => `${(cx + rr * Math.cos(aa)).toFixed(1)},${(cy + rr * Math.sin(aa)).toFixed(1)}`;
      bars += `<path d="M${p(r0, a)} L${p(r, a)} A${r},${r} 0 0 1 ${p(r, a2)} L${p(r0, a2)} A${r0},${r0} 0 0 0 ${p(r0, a)} Z" fill="${h === peak ? "#ffd236" : "rgba(210,234,208," + (0.25 + (0.6 * v) / max) + ")"}"/>`;
    });
    const lab = [[0, "12a"], [6, "6a"], [12, "12p"], [18, "6p"]].map(([h, l]) => {
      const a = ((h / 24) * 360 - 90) * (Math.PI / 180);
      return `<text x="${cx + 36 * Math.cos(a)}" y="${cy + 36 * Math.sin(a) + 4}" text-anchor="middle" font-size="10" fill="rgba(255,255,255,.55)" font-family="Space Mono">${l}</text>`;
    }).join("");
    return `<svg class="clock" viewBox="0 0 300 300">${bars}${lab}<text x="150" y="155" text-anchor="middle" font-size="12" fill="#d2ead0" font-family="Space Mono">24h</text></svg>`;
  }

  // ---------------------------------------------------------------- story engine
  let S = [], idx = 0, elapsed = 0, paused = false, raf = null;
  const DUR = 6500;

  function startStory() {
    show("story");
    S = slides();
    $("#avatarSmall").src = D.solver.avatar;
    $("#whoName").textContent = "@" + D.solver.username;
    $("#bars").innerHTML = S.map(() => "<i><b></b></i>").join("");
    $("#slides").innerHTML = S.map((s, i) => `<div class="slide ${s.theme}" data-i="${i}">${s.html}</div>`).join("");
    idx = 0; paused = false; $("#pauseBtn").textContent = "❚❚";
    goTo(0);
  }

  function goTo(i) {
    if (i < 0) i = 0;
    if (i >= S.length) return;
    idx = i;
    const els = [...$("#slides").children];
    els.forEach((el) => el.classList.remove("on"));
    [...$("#bars").children].forEach((b, k) => (b.firstChild.style.width = k < i ? "100%" : "0%"));
    const el = els[i];
    void el.offsetWidth; // one reflow so re-adding .on restarts every entrance animation
    el.classList.add("on");
    animateIn(el);
    $("#tapR").style.display = S[i].dur === 0 ? "none" : "";
    if (S[i].dur === 0) {
      $("#bars").children[i].firstChild.style.width = "100%";
      $("#toRecap").onclick = () => { stop(); show("recap"); window.scrollTo(0, 0); };
      $("#again").onclick = () => goTo(0);
    }
    elapsed = 0;
    tick();
  }

  function animateIn(el) {
    el.querySelectorAll(".fill").forEach((f) => { f.style.width = "0"; setTimeout(() => (f.style.width = f.dataset.w + "%"), 350); });
    el.querySelectorAll(".vbars .b").forEach((b, k) => { b.style.height = "0"; setTimeout(() => (b.style.height = b.dataset.h + "%"), 300 + k * 45); });
    el.querySelectorAll("[data-count]").forEach((n) => {
      const target = parseFloat(n.dataset.count), dec = +(n.dataset.dec || 0), t0 = performance.now(), dur = 1300;
      const step = (now) => {
        const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        n.textContent = dec ? (target * e).toFixed(dec) : fmt(Math.round(target * e));
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function tick() {
    cancelAnimationFrame(raf);
    const dur = S[idx].dur ?? DUR;
    if (!dur) return;
    let last = null;
    const loop = (now) => {
      // advance by per-frame deltas, capped, so a slow first paint or a backgrounded tab never skips a slide
      if (last !== null && !paused) elapsed += Math.min(64, Math.max(0, now - last));
      last = now;
      const p = Math.min(1, elapsed / dur);
      $("#bars").children[idx].firstChild.style.width = p * 100 + "%";
      if (p >= 1) return goTo(idx + 1);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function stop() { cancelAnimationFrame(raf); }
  function setPaused(v) {
    if (v === paused) return;
    paused = v; $("#pauseBtn").textContent = v ? "▶" : "❚❚";
  }

  let suppressTap = false;
  $("#tapR").addEventListener("click", () => { if (!suppressTap) goTo(idx + 1); suppressTap = false; });
  $("#tapL").addEventListener("click", () => { if (!suppressTap) goTo(idx - 1); suppressTap = false; });
  $("#pauseBtn").addEventListener("click", () => setPaused(!paused));
  $("#closeBtn").addEventListener("click", () => { stop(); show("recap"); });
  $("#replay").addEventListener("click", () => startStory());
  document.addEventListener("keydown", (e) => {
    if ($("#story").hidden) return;
    if (e.key === "ArrowRight") goTo(idx + 1);
    else if (e.key === "ArrowLeft") goTo(idx - 1);
    else if (e.key === " ") { e.preventDefault(); setPaused(!paused); }
    else if (e.key === "Escape") { stop(); show("recap"); }
  });
  // hold to pause (mobile-story style); releasing resumes and doesn't count as a tap
  let holdT = null, heldPause = false;
  $("#frame").addEventListener("pointerdown", (e) => {
    if (e.target.closest("button")) return;
    holdT = setTimeout(() => { if (!paused) { setPaused(true); heldPause = true; } }, 250);
  });
  const release = () => {
    clearTimeout(holdT);
    if (heldPause) { setPaused(false); heldPause = false; suppressTap = true; setTimeout(() => (suppressTap = false), 50); }
  };
  $("#frame").addEventListener("pointerup", release);
  $("#frame").addEventListener("pointercancel", release);

  // ---------------------------------------------------------------- recap page
  function buildRecap() {
    const d = D, x = X, t = d.totals;
    $("#avatarBig").src = d.solver.avatar;
    $("#yukonLink").href = d.solver.yukon;
    $("#heroTitle").innerHTML = `@${esc(d.solver.username)}'s ${d.year}<br>on <em>Yukon</em>.`;
    $("#heroTag").textContent = `${x.persona.emoji} ${x.persona.name} · ${x.persona.traits.join(" · ")}`;
    $("#heroStats").innerHTML = [
      [fmt(t.submissions), "submissions"], [fmt(t.landed), "merged improvements"],
      [`${x.streak.n}d`, "longest streak"], [MONTHS[x.peakMonth], "best month"],
    ].map(([v, l]) => `<div><b>${v}</b><small>${l}</small></div>`).join("");

    const rows = [
      ["Submissions", `${fmt(t.submissions)} (~${t.perActiveDay} per active day)`],
      ["Merged improvements", `${fmt(t.landed)} (1 in ${t.attemptsPerLanded ?? "—"})`],
      ["Verifier said \"not better\"", fmt(t.notBetter)],
      ["Challenges / tracks", `${t.challenges} / ${t.tracks}`],
      ["Active days", t.activeDays],
      ["Longest streak", x.streak.n ? `${x.streak.n} days (${shortDate(fromKey(x.streak.from))} – ${shortDate(fromKey(x.streak.to))})` : "—"],
      ["Best month", `${MONTHS_LONG[x.peakMonth]} (${fmt(x.months[x.peakMonth])})`],
      ["Peak day", x.peakDay ? `${shortDate(fromKey(x.peakDay[0]))} (${x.peakDay[1]})` : "—"],
      ["Power hour", `${hourLabel(x.powerHour)} · favorite day ${DOW_LONG[x.topDow]}`],
      ["Best finish", d.bestFinish ? `#${d.bestFinish.rank} of ${d.bestFinish.solvers} · ${challengeName(d.bestFinish)}` : "—"],
      ["Biggest leap", d.leap ? `+${pct1(d.leap.gainPct)}% · ${challengeName(d.leap)}` : "—"],
      ["Most attempts", d.grind ? `${fmt(d.grind.attempts)} · ${challengeName(d.grind)}` : "—"],
      ["Top model", d.models[0] ? `${d.models[0][0]} (${fmt(d.models[0][1])})` : "—"],
      ["Most landed model", d.landedModels[0] ? `${d.landedModels[0][0]} (${d.landedModels[0][1]})` : "—"],
      ["Rewards board (all-time)", d.rewards.rank ? `#${d.rewards.rank} of ${d.rewards.of} · ${fmt(d.rewards.entries)} entries` : "—"],
    ];
    $("#recapList").innerHTML = rows.map(([k, v]) => `<div><span>${esc(k)}</span><b>${esc(v)}</b></div>`).join("");

    $("#chTable").innerHTML = `<tr><th>Challenge</th><th>Track</th><th class="num">Attempts</th><th class="num">Landed</th><th class="num">Rank</th><th>Status</th></tr>` +
      d.challenges.map((c) => `<tr class="${d.bestFinish && c.slug === d.bestFinish.slug ? "hl" : ""}"><td>${esc(c.title)}</td><td>${esc(c.sub || "—")}</td><td class="num">${fmt(c.attempts)}</td><td class="num">${c.landed}</td><td class="num">${c.rank ? `#${c.rank}/${c.solvers}` : "—"}</td><td>${esc(c.status)}</td></tr>`).join("");
    $("#gen").textContent = "data as of " + new Date(d.generatedAt).toLocaleString();

    $("#fmt").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      [...$("#fmt").children].forEach((c) => c.classList.toggle("on", c === b));
      renderCards(b.dataset.f);
    });
    document.fonts.ready.then(() => renderCards("story"));
  }

  // ---------------------------------------------------------------- share cards (canvas)
  const SIZES = { story: [1080, 1920], square: [1080, 1080], wide: [1200, 900] };
  const THEMES = [
    { id: "aurora", name: "Aurora", bg: ["#3a2a8a", "#140955", "#0b0720"], fg: "#f7f7fb", accent: "#d2ead0", hi: "#ffd236", tile: "rgba(255,255,255,0.08)" },
    { id: "mint", name: "Mint", bg: ["#e4f3e2", "#d2ead0", "#b9dcb5"], fg: "#0b0720", accent: "#2f7a2a", hi: "#140955", tile: "rgba(11,7,32,0.07)" },
    { id: "verifier", name: "Verifier green", bg: ["#4ea545", "#2f7a2a", "#123b10"], fg: "#f7f7fb", accent: "#d2ead0", hi: "#ffd236", tile: "rgba(0,0,0,0.18)" },
    { id: "signal", name: "Signal amber", bg: ["#ffe27a", "#ffd236", "#f2b800"], fg: "#0b0720", accent: "#140955", hi: "#2f7a2a", tile: "rgba(11,7,32,0.08)" },
  ];
  let avatarImg = null;
  function loadAvatar() {
    if (avatarImg) return Promise.resolve(avatarImg);
    return new Promise((res) => { const im = new Image(); im.onload = () => res((avatarImg = im)); im.onerror = () => res(null); im.src = D.solver.avatar; });
  }

  async function renderCards(format) {
    const av = await loadAvatar();
    const wrap = $("#cards"); wrap.innerHTML = "";
    for (const th of THEMES) {
      const [W, H] = SIZES[format];
      const c = document.createElement("canvas"); c.width = W; c.height = H;
      drawCard(c.getContext("2d"), W, H, format, th, av);
      const fig = document.createElement("figure");
      fig.innerHTML = `<figcaption><span>${th.name}</span><button>Download PNG</button></figcaption>`;
      fig.prepend(c);
      fig.querySelector("button").onclick = () => c.toBlob((b) => {
        const a = document.createElement("a"); a.href = URL.createObjectURL(b);
        a.download = `yukon-wrapped-${D.year}-${D.solver.username}-${th.id}-${format}.png`; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      }, "image/png");
      wrap.appendChild(fig);
    }
  }

  function fit(ctx, text, maxW, size, weight = 700, family = "Space Grotesk") {
    let s = size;
    do { ctx.font = `${weight} ${s}px "${family}"`; s -= 2; } while (ctx.measureText(text).width > maxW && s > 10);
    return s + 2;
  }
  function rrect(ctx, x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

  function drawCard(ctx, W, H, format, th, av) {
    const d = D, x = X, t = d.totals;
    // background
    const g = ctx.createRadialGradient(W * 0.85, 0, 0, W * 0.6, H * 0.4, Math.max(W, H));
    g.addColorStop(0, th.bg[0]); g.addColorStop(0.45, th.bg[1]); g.addColorStop(1, th.bg[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = th.fg === "#0b0720" ? "rgba(0,0,0,0.05)" : "rgba(255,255,255,0.05)"; ctx.lineWidth = 1;
    const gs = Math.round(W / 30);
    for (let i = 0; i < W; i += gs) { ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, H); ctx.stroke(); }
    for (let j = 0; j < H; j += gs) { ctx.beginPath(); ctx.moveTo(0, j); ctx.lineTo(W, j); ctx.stroke(); }
    // glow orb
    const orb = ctx.createRadialGradient(W * 0.15, H * 0.92, 0, W * 0.15, H * 0.92, W * 0.6);
    orb.addColorStop(0, th.accent + "55"); orb.addColorStop(1, th.accent + "00");
    ctx.fillStyle = orb; ctx.fillRect(0, 0, W, H);

    const P = format === "story" ? 84 : 64;
    const tiles = cardTiles();
    ctx.textBaseline = "alphabetic";

    // brand row
    const brandY = format === "story" ? 130 : 96;
    ctx.fillStyle = th.accent; ctx.beginPath(); ctx.arc(P + 12, brandY - 10, 12, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = th.fg; ctx.font = `700 ${format === "story" ? 30 : 26}px "Space Mono"`;
    ctx.fillText(`YUKON WRAPPED ${d.year}`, P + 38, brandY);

    const leftW = format === "wide" ? W * 0.44 - P : W - 2 * P;
    // avatar + name
    const avS = format === "story" ? 190 : format === "square" ? 128 : 120;
    const avY = format === "story" ? 210 : 140;
    if (av) {
      ctx.save(); ctx.beginPath(); ctx.arc(P + avS / 2, avY + avS / 2, avS / 2, 0, Math.PI * 2); ctx.clip();
      ctx.drawImage(av, P, avY, avS, avS); ctx.restore();
    }
    ctx.strokeStyle = th.accent; ctx.lineWidth = 5; ctx.beginPath(); ctx.arc(P + avS / 2, avY + avS / 2, avS / 2, 0, Math.PI * 2); ctx.stroke();

    let nameX, nameY, textW;
    if (format === "story") { nameX = P; nameY = avY + avS + 90; textW = leftW; }
    else { nameX = P + avS + 32; nameY = avY + avS / 2 - 6; textW = leftW - avS - 32; }
    ctx.fillStyle = th.fg; fit(ctx, "@" + d.solver.username, textW, format === "story" ? 76 : 52);
    ctx.fillText("@" + d.solver.username, nameX, nameY);
    ctx.fillStyle = th.accent; fit(ctx, `${x.persona.emoji} ${x.persona.name}`, textW, format === "story" ? 40 : 30, 500);
    ctx.fillText(`${x.persona.emoji} ${x.persona.name}`, nameX, nameY + (format === "story" ? 60 : 46));

    // headline number
    let hy, hs;
    if (format === "story") { hy = 830; hs = 250; }
    else if (format === "square") { hy = 470; hs = 170; }
    else { hy = 560; hs = 190; }
    ctx.fillStyle = th.fg; const hsz = fit(ctx, fmt(t.submissions), leftW, hs);
    ctx.fillText(fmt(t.submissions), P - hsz * 0.03, hy);
    const sub = `submissions · ${fmt(t.landed)} merged into the baseline`;
    ctx.fillStyle = th.accent; fit(ctx, sub, leftW, format === "story" ? 40 : 30);
    ctx.fillText(sub, P, hy + (format === "story" ? 66 : 50));

    // tiles
    let cols, tx, ty, tw, tH, gap = format === "story" ? 26 : 20, list = tiles;
    if (format === "story") { cols = 2; tx = P; ty = 990; tw = W - 2 * P; tH = 230; }
    else if (format === "square") { cols = 3; tx = P; ty = 580; tw = W - 2 * P; tH = 190; }
    else { cols = 2; tx = W * 0.47; ty = 150; tw = W - tx - P; tH = 205; }
    const cw = (tw - gap * (cols - 1)) / cols;
    list.slice(0, format === "square" ? 6 : 6).forEach(([v, l], i) => {
      const cx = tx + (i % cols) * (cw + gap), cy = ty + Math.floor(i / cols) * (tH + gap);
      ctx.fillStyle = th.tile; rrect(ctx, cx, cy, cw, tH, 26); ctx.fill();
      ctx.fillStyle = i === 0 ? th.hi : th.fg;
      const vs = fit(ctx, v, cw - 48, format === "story" ? 92 : 64);
      ctx.fillText(v, cx + 24, cy + 24 + vs * 0.95);
      ctx.fillStyle = th.fg; ctx.globalAlpha = 0.72; fit(ctx, l, cw - 48, format === "story" ? 28 : 21, 400, "Space Mono");
      ctx.fillText(l, cx + 24, cy + tH - 28); ctx.globalAlpha = 1;
    });

    // footer
    ctx.fillStyle = th.fg; ctx.globalAlpha = 0.65; ctx.font = `400 ${format === "story" ? 28 : 22}px "Space Mono"`;
    const foot = `yukon.org/solver/${d.solver.username}`;
    ctx.fillText(foot, P, H - (format === "story" ? 90 : 48));
    ctx.textAlign = "right"; ctx.fillText(`top model · ${d.models[0]?.[0] || "—"}`, W - P, H - (format === "story" ? 90 : 48));
    ctx.textAlign = "left"; ctx.globalAlpha = 1;
  }
})();
