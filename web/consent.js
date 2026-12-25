const all = document.querySelector("#all");
const options = [...document.querySelectorAll("input[name=scope]:enabled")];
function sync() {
  const checked = options.every((option) => option.checked);
  all.textContent = checked ? "Read only" : "Select all";
}
all.addEventListener("click", () => {
  const checked = !options.every((option) => option.checked);
  for (const option of options) option.checked = checked;
  sync();
});
document.addEventListener("change", sync);
all.hidden = false;
sync();
