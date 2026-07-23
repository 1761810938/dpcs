(function () {
  var ui = window.CalculatorUI;
  var defaults = {
    number: "1",
    frontDepth: "2.12",
    flow: "21.4",
    gravity: "9.81",
    width: "5",
    alpha: "1",
    roughness: "0.014"
  };

  function field(id, label, symbol, type, value, step) {
    return '<label class="field"><span class="field-label"><span>' + label + '</span><span class="field-symbol">' + symbol + '</span></span>' +
      '<input id="critical-' + id + '" type="' + type + '" value="' + value + '" step="' + (step || "any") + '"></label>';
  }

  function render(root) {
    root.innerHTML = `
      <div class="content">
        <header class="page-head">
          <div>
            <p class="eyebrow">模块 01 · 水力计算</p>
            <h1>临界水力计算</h1>
            <p class="subhead">输入基础参数后自动计算单宽流量、临界水深、临界水力半径、谢才系数、临界底坡和坡比。</p>
          </div>
          <div class="actions">
            <button class="button" type="button" data-action="copy">复制结果</button>
            <button class="button secondary" type="button" data-action="reset">恢复示例值</button>
          </div>
        </header>

        <section class="panel">
          <div class="panel-title"><h2>输入参数</h2><span class="hint">修改后立即计算</span></div>
          <div class="input-grid">
            ${field("number", "编号", "No.", "text", defaults.number)}
            ${field("frontDepth", "洞前水深 (m)", "H", "number", defaults.frontDepth, "0.01")}
            ${field("flow", "流量 (m3/s)", "Q", "number", defaults.flow, "0.01")}
            ${field("gravity", "重力加速度", "g", "number", defaults.gravity, "0.01")}
            ${field("width", "宽度 (m)", "b", "number", defaults.width, "0.01")}
            ${field("alpha", "动能修正系数", "alpha", "number", defaults.alpha, "0.01")}
            ${field("roughness", "糙率", "n", "number", defaults.roughness, "0.001")}
          </div>
          <p class="warning" data-warning></p>
          <div class="legend">
            <span class="legend-item"><i class="legend-swatch input"></i>输入项</span>
            <span class="legend-item"><i class="legend-swatch result"></i>计算结果</span>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>计算结果</h2><span class="hint" data-updated>已计算</span></div>
          <div class="result-grid">
            <div class="metric"><div class="metric-label">单宽流量 q</div><div class="metric-value" data-result="q">-</div></div>
            <div class="metric"><div class="metric-label">临界水深 hk</div><div class="metric-value" data-result="hk">-</div></div>
            <div class="metric"><div class="metric-label">临界水力半径 Rk</div><div class="metric-value" data-result="rk">-</div></div>
            <div class="metric"><div class="metric-label">临界谢才系数 Ck</div><div class="metric-value" data-result="ck">-</div></div>
            <div class="metric"><div class="metric-label">临界底坡 ik</div><div class="metric-value" data-result="ik">-</div></div>
            <div class="metric"><div class="metric-label">坡比</div><div class="metric-value" data-result="slope">-</div></div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>表格结果</h2><span class="hint">与 Excel 列结构对应，可横向查看</span></div>
          <div class="table-wrap"><table><thead><tr>
            <th>编号</th><th>洞前水深 H (m)</th><th>流量 Q (m3/s)</th><th>重力加速度 g</th><th>宽度 b (m)</th><th>动能修正系数 alpha</th><th>单宽流量 q</th><th>临界水深 hk (m)</th><th>糙率 n</th><th>临界水力半径 Rk</th><th>临界谢才系数 Ck</th><th>临界底坡 ik</th><th>坡比</th>
          </tr></thead><tbody><tr>
            <td data-cell="number"></td><td data-cell="frontDepth"></td><td data-cell="flow"></td><td data-cell="gravity"></td><td data-cell="width"></td><td data-cell="alpha"></td><td class="result-cell" data-cell="q"></td><td class="result-cell" data-cell="hk"></td><td data-cell="roughness"></td><td class="result-cell" data-cell="rk"></td><td class="result-cell" data-cell="ck"></td><td class="result-cell" data-cell="ik"></td><td class="result-cell" data-cell="slope"></td>
          </tr></tbody></table></div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>公式</h2><span class="hint">按截图公式含义整理</span></div>
          <div class="formula-grid">
            <div class="formula-item"><strong>单宽流量</strong><code>q = Q / b</code></div>
            <div class="formula-item"><strong>临界水深</strong><code>hk = (alpha × q² / g)^(1/3)</code></div>
            <div class="formula-item"><strong>临界水力半径</strong><code>Rk = b × hk / (2 × hk + b)</code></div>
            <div class="formula-item"><strong>临界谢才系数</strong><code>Ck = (1 / n) × Rk^(1/6)</code></div>
            <div class="formula-item"><strong>临界底坡</strong><code>ik = q² / (hk² × Ck² × Rk)</code></div>
            <div class="formula-item"><strong>坡比</strong><code>坡比 = 1 / ik，显示为 1 : 坡比值</code></div>
          </div>
        </section>
      </div>`;

    var inputs = root.querySelectorAll("[id^='critical-']");
    var latest = null;

    function calculate() {
      var values = {};
      Object.keys(defaults).forEach(function (key) {
        values[key] = root.querySelector("#critical-" + key).value;
      });
      var frontDepth = Number(values.frontDepth);
      var flow = Number(values.flow);
      var gravity = Number(values.gravity);
      var width = Number(values.width);
      var alpha = Number(values.alpha);
      var roughness = Number(values.roughness);
      var problems = [];
      if (!Number.isFinite(flow)) problems.push("流量 Q 需要填写有效数字。");
      if (!Number.isFinite(gravity) || gravity <= 0) problems.push("重力加速度 g 必须大于 0。");
      if (!Number.isFinite(width) || width <= 0) problems.push("宽度 b 必须大于 0。");
      if (!Number.isFinite(alpha) || alpha <= 0) problems.push("动能修正系数 alpha 必须大于 0。");
      if (!Number.isFinite(roughness) || roughness <= 0) problems.push("糙率 n 必须大于 0。");
      var warning = root.querySelector("[data-warning]");
      if (problems.length) {
        warning.textContent = problems.join(" ");
        warning.classList.add("show");
        latest = null;
        return;
      }
      warning.classList.remove("show");
      var q = flow / width;
      var hk = Math.pow(alpha * q * q / gravity, 1 / 3);
      var rk = width * hk / (2 * hk + width);
      var ck = (1 / roughness) * Math.pow(rk, 1 / 6);
      var ik = q * q / (hk * hk * ck * ck * rk);
      var slope = 1 / ik;
      latest = { number: values.number || "-", frontDepth: frontDepth, flow: flow, gravity: gravity, width: width, alpha: alpha, roughness: roughness, q: q, hk: hk, rk: rk, ck: ck, ik: ik, slope: slope };

      var results = { q: ui.format(q, 6) + " m3/(s·m)", hk: ui.format(hk, 6) + " m", rk: ui.format(rk, 6), ck: ui.format(ck, 6), ik: ui.format(ik, 8), slope: "1 : " + ui.format(slope, 2) };
      Object.keys(results).forEach(function (key) { ui.text('[data-result="' + key + '"]', results[key], root); });
      var cells = { number: values.number || "-", frontDepth: ui.format(frontDepth, 4), flow: ui.format(flow, 4), gravity: ui.format(gravity, 4), width: ui.format(width, 4), alpha: ui.format(alpha, 4), roughness: ui.format(roughness, 4), q: ui.format(q, 6), hk: ui.format(hk, 6), rk: ui.format(rk, 6), ck: ui.format(ck, 6), ik: ui.format(ik, 8), slope: "1:" + ui.format(slope, 2) };
      Object.keys(cells).forEach(function (key) { ui.text('[data-cell="' + key + '"]', cells[key], root); });
      ui.text("[data-updated]", new Date().toLocaleTimeString("zh-CN", { hour12: false }), root);
    }

    inputs.forEach(function (input) { input.addEventListener("input", calculate); });
    root.querySelector('[data-action="reset"]').addEventListener("click", function () {
      Object.keys(defaults).forEach(function (key) { root.querySelector("#critical-" + key).value = defaults[key]; });
      calculate();
    });
    root.querySelector('[data-action="copy"]').addEventListener("click", function (event) {
      if (!latest) calculate();
      if (!latest) return;
      var lines = ["编号\t" + latest.number, "洞前水深 H(m)\t" + ui.format(latest.frontDepth, 6), "流量 Q(m3/s)\t" + ui.format(latest.flow, 6), "重力加速度 g\t" + ui.format(latest.gravity, 6), "宽度 b(m)\t" + ui.format(latest.width, 6), "动能修正系数 alpha\t" + ui.format(latest.alpha, 6), "糙率 n\t" + ui.format(latest.roughness, 6), "单宽流量 q\t" + ui.format(latest.q, 6), "临界水深 hk(m)\t" + ui.format(latest.hk, 6), "临界水力半径 Rk\t" + ui.format(latest.rk, 6), "临界谢才系数 Ck\t" + ui.format(latest.ck, 6), "临界底坡 ik\t" + ui.format(latest.ik, 8), "坡比\t1:" + ui.format(latest.slope, 2)];
      ui.copy(lines.join("\n"), event.currentTarget);
    });
    calculate();
  }

  window.CalculatorModules = window.CalculatorModules || {};
  window.CalculatorModules.critical = { title: "临界水力计算", short: "临界水力", icon: "01", render: render };
})();
