(function () {
  window.CalculatorUI = {
    format: function (value, decimals) {
      if (!Number.isFinite(value)) return "-";
      return value.toLocaleString("zh-CN", {
        maximumFractionDigits: decimals === undefined ? 4 : decimals,
        minimumFractionDigits: 0
      });
    },
    text: function (selector, value, root) {
      var target = (root || document).querySelector(selector);
      if (target) target.textContent = value;
    },
    copy: async function (text, button) {
      try {
        await navigator.clipboard.writeText(text);
        var old = button.textContent;
        button.textContent = "已复制";
        setTimeout(function () { button.textContent = old; }, 1200);
      } catch (error) {
        window.prompt("请复制下面的计算结果：", text);
      }
    }
  };
})();
