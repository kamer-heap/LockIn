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
    addText(beforeAfter, "p", "Before days: " + report.before_after.before_days);
    addText(beforeAfter, "p", "After days: " + report.before_after.after_days);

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
