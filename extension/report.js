(() => {
  function send(message) {
    return new Promise((resolve) => chrome.runtime.sendMessage(message, resolve));
  }

  function addText(parent, tag, text) {
    const element = document.createElement(tag);
    element.textContent = text;
    parent.appendChild(element);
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
      addText(numbers, "p", "YouTube: " + report.measure_minutes + " measure minutes");
      addText(numbers, "p", "Study: " + report.study_minutes + " minutes");
      addText(numbers, "p", "Off-study: " + report.off_study_minutes + " minutes");
      addText(numbers, "p", "Videos played: " + report.videos_played);
      addText(numbers, "p", "Videos blocked: " + report.videos_blocked);
      addText(numbers, "p", "Searches blocked: " + report.searches_blocked);
      if (report.most_tempting_hour !== null) {
        addText(numbers, "p", "Most tempting hour: " + report.most_tempting_hour + ":00");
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
      const item = document.createElement("p");
      item.textContent = session.goal + " - " + session.mode +
        (session.end_reason ? " - " + session.end_reason : "");
      sessions.appendChild(item);
    });

    addText(review, "h2", "Mistake review");
    if (!reviewResponse || !reviewResponse.ok) {
      addText(review, "p", "Start the LockIn server");
      return;
    }
    const items = reviewResponse.result.items || [];
    if (!items.length) addText(review, "p", "No blocked items");
    items.forEach((item) => {
      const row = document.createElement("p");
      const label = document.createElement("span");
      label.textContent = item.title + " ";
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "This was wrong";
      button.addEventListener("click", async () => {
        await send({type: "lockin_override", kind: item.kind, key: item.key});
        button.disabled = true;
      });
      row.append(label, button);
      review.appendChild(row);
    });
  });
})();
