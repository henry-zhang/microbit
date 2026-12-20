function bindChecks(root) {
  (root || document).querySelectorAll("input[data-key]").forEach((el) => {
    if (el.dataset.bound) return;
    el.dataset.bound = "1";
    const key = "kit-check:" + el.dataset.key;
    el.checked = localStorage.getItem(key) === "1";
    const row = el.closest(".check");
    const paint = () => row && row.classList.toggle("on", el.checked);
    paint();
    el.addEventListener("change", () => {
      localStorage.setItem(key, el.checked ? "1" : "0");
      paint();
    });
  });
}
document.addEventListener("DOMContentLoaded", () => bindChecks());
