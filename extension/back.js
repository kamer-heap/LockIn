(() => {
  const button = document.getElementById("back");
  if (!button) return;
  // Close this tab; Chrome returns to the tab you came from.
  button.addEventListener("click", () => {
    chrome.tabs.getCurrent((tab) => {
      if (tab) chrome.tabs.remove(tab.id);
      else window.close();
    });
  });
})();