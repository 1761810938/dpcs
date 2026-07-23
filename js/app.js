(function () {
  var modules = window.CalculatorModules || {};
  var nav = document.getElementById("moduleNav");
  var app = document.getElementById("app");
  var order = ["critical", "profile"];

  order.forEach(function (key) {
    var module = modules[key];
    if (!module) return;
    var button = document.createElement("button");
    button.type = "button";
    button.className = "module-button";
    button.dataset.module = key;
    button.innerHTML = '<span class="module-icon">' + module.icon + '</span><span class="module-name">' + module.short + '</span>';
    button.addEventListener("click", function () { activate(key); });
    nav.appendChild(button);
  });

  function activate(key) {
    var module = modules[key];
    if (!module) return;
    document.querySelectorAll(".module-button").forEach(function (button) {
      button.classList.toggle("active", button.dataset.module === key);
    });
    module.render(app);
    history.replaceState(null, "", "#" + key);
  }

  var initial = location.hash.slice(1);
  if (initial === "weir") initial = "profile";
  activate(modules[initial] ? initial : order[0]);
})();
