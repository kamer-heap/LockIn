(() => {
  function send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function addText(parent, tag, text) {
    parent.appendChild(el(tag, "", text));
  }

  function stat(parent, label, value) {
    const card = el("div", "card stat");
    card.append(el("span", "label", label), el("strong", "value", String(value)));
    parent.appendChild(card);
  }

  function bar(parent, label, value, top, kind) {
    const row = el("div", "compare-row");
    const track = el("div", "bar-track");
    const fill = el("div", "bar-fill " + kind);
    fill.style.width = Math.max(2, (value / top) * 100) + "%";
    track.appendChild(fill);
    row.append(el("span", "", label), track, el("strong", "", value + " min/day"));
    parent.appendChild(row);
  }

  function drawDaily(parent, days) {
    parent.appendChild(el("h2", "", "YouTube minutes per day"));
    if (!days.length) {
      addText(parent, "p", "Not enough data");
      return;
    }
    const recent = days.slice(-14);
    const top = Math.max(1, ...recent.map((d) => d.measure + d.session + d.break));
    const chart = el("div", "chart");
    recent.forEach((d) => {
      const col = el("div", "col");
      col.title = d.day + ": Measure " + d.measure + ", Study session " + d.session + ", Break " + d.break + " min";
      const stack = el("div", "stack");
      [["measure", d.measure], ["session", d.session], ["break", d.break]].forEach(([kind, value]) => {
        if (!value) return;
        const seg = el("div", "seg " + kind);
        seg.style.height = (value / top) * 100 + "%";
        stack.appendChild(seg);
      });
      col.append(stack, el("small", "", d.day.slice(5)));
      chart.appendChild(col);
    });
    parent.appendChild(chart);
    const legend = el("p", "legend");
    legend.append(el("span", "dot measure"), document.createTextNode(" Measure (before)  "),
      el("span", "dot session"), document.createTextNode(" Study session (after)  "),
      el("span", "dot break"), document.createTextNode(" Break"));
    parent.appendChild(legend);
  }

  Promise.all([
    send({type: "lockin_report"}),
    send({type: "lockin_review"}),
  ]).then(([reportResponse, reviewResponse]) => {
    const numbers = document.getElementById("numbers");
    const beforeAfter = document.getElementById("before-after");
    const sessions = document.getElementById("sessions");
    const review = document.getElementById("review");
    if (!reportResponse || !reportResponse.ok) {
      addText(numbers, "p", "Start the LockIn server");
      return;
    }
    const report = reportResponse.result;
    if (report.not_enough_data) {
      addText(numbers, "p", "Not enough data");
    } else {
      stat(numbers, "YouTube measure minutes", report.measure_minutes);
      stat(numbers, "Study minutes", report.study_minutes);
      stat(numbers, "Off-study minutes", report.off_study_minutes);
      stat(numbers, "Videos played", report.videos_played);
      stat(numbers, "Videos blocked", report.videos_blocked);
      stat(numbers, "Searches blocked", report.searches_blocked);
      if (report.most_tempting_hour !== null) {
        stat(numbers, "Most tempting hour", report.most_tempting_hour + ":00");
      }
    }
    addText(beforeAfter, "h2", "Before / After");
    const ba = report.before_after;
    if (ba.before_minutes_per_day === null || ba.after_minutes_per_day === null) {
      addText(beforeAfter, "p", "Not enough data yet. Turn on Measure mode for a few days (Before), then start study sessions (After).");
    } else {
      const top = Math.max(ba.before_minutes_per_day, ba.after_minutes_per_day, 1);
      bar(beforeAfter, "Before (Measure mode, " + ba.before_days + " days)", ba.before_minutes_per_day, top, "before");
      bar(beforeAfter, "After (study sessions, " + ba.after_days + " days)", ba.after_minutes_per_day, top, "after");
      if (ba.before_off_study_per_day !== null) {
        addText(beforeAfter, "p", "Before: about " + ba.before_off_study_per_day + " min/day of that was off-study. After: blocked videos and searches stay out of your sessions.");
      }
    }
    drawDaily(document.getElementById("daily"), report.daily || []);

    addText(sessions, "h2", "Sessions");
    if (!report.sessions.length) {
      addText(sessions, "p", "Not enough data");
    }
    report.sessions.forEach((session) => {
      addText(sessions, "p", session.goal + " - " + session.mode +
        (session.end_reason ? " - " + session.end_reason : ""));
    });

    addText(review, "h2", "Mistake review");
    if (!reviewResponse || !reviewResponse.ok) {
      addText(review, "p", "Start the LockIn server");
      return;
    }
    const items = reviewResponse.result.items || [];
    if (!items.length) addText(review, "p", "No blocked items");
    items.forEach((item) => {
      const row = el("div", "review-row");
      const button = el("button", "", "This was wrong");
      button.type = "button";
      button.addEventListener("click", async () => {
        await send({type: "lockin_override", kind: item.kind, key: item.key});
        button.disabled = true;
      });
      row.append(el("span", "", item.title), button);
      review.appendChild(row);
    });
  });
})();