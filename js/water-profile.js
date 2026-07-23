(function () {
  var ui = window.CalculatorUI;
  var defaults = {
    startStation: "0",
    flow: "14.08",
    slope: "0.3333333333333333",
    bottomWidth: "2",
    leftSlope: "0",
    rightSlope: "0",
    initialDepth: "1.77",
    roughness: "0.015",
    energyCoefficient: "1.05",
    gravity: "9.8",
    aerationCoefficient: "1.4",
    freeboard: "0.2"
  };
  var defaultLengths = [2, 2, 2, 5, 5, 5, 5, 10, 9];
  var chartObserver = null;

  function field(id, label, symbol, value, step) {
    return '<label class="field"><span class="field-label"><span>' + label + '</span><span class="field-symbol">' + symbol + '</span></span>' +
      '<input id="profile-' + id + '" type="number" value="' + value + '" step="' + (step || "any") + '"></label>';
  }

  function sectionAtDepth(depth, values) {
    var area = (values.bottomWidth * 2 + depth * values.leftSlope + depth * values.rightSlope) * depth / 2;
    var velocity = values.flow / area;
    var wettedPerimeter = values.bottomWidth +
      Math.hypot(depth, depth * values.leftSlope) +
      Math.hypot(depth, depth * values.rightSlope);
    return {
      depth: depth,
      area: area,
      velocity: velocity,
      radius: area / wettedPerimeter
    };
  }

  function evaluateStep(previous, depth, values) {
    var current = sectionAtDepth(depth, values);
    var averageVelocity = (previous.velocity + current.velocity) / 2;
    var averageRadius = (previous.radius + current.radius) / 2;
    var frictionSlope = Math.pow(values.roughness * averageVelocity, 2) / Math.pow(averageRadius, 4 / 3);
    var angle = Math.atan(values.slope);
    var previousEnergy = previous.depth * Math.cos(angle) +
      values.energyCoefficient * previous.velocity * previous.velocity / (2 * values.gravity);
    var currentEnergy = current.depth * Math.cos(angle) +
      values.energyCoefficient * current.velocity * current.velocity / (2 * values.gravity);
    var calculatedLength = (currentEnergy - previousEnergy) / (values.slope - frictionSlope);
    return {
      section: current,
      averageVelocity: averageVelocity,
      averageRadius: averageRadius,
      frictionSlope: frictionSlope,
      calculatedLength: calculatedLength
    };
  }

  function solveDepth(previous, targetLength, values) {
    var upperDepth = previous.depth * (1 - 1e-10);
    var upperResult = evaluateStep(previous, upperDepth, values);
    var previousDepth = upperDepth;
    var previousError = upperResult.calculatedLength - targetLength;
    var lowerDepth = null;
    var lowerError = null;
    var minimumDepth = Math.max(1e-5, previous.depth * 1e-4);

    for (var i = 1; i <= 6000; i += 1) {
      var candidateDepth = upperDepth * Math.pow(0.997, i);
      if (candidateDepth < minimumDepth) candidateDepth = minimumDepth;
      var candidateResult = evaluateStep(previous, candidateDepth, values);
      var candidateError = candidateResult.calculatedLength - targetLength;
      if (Number.isFinite(candidateError) && Number.isFinite(previousError) &&
          previousError <= 0 && candidateError >= 0) {
        upperDepth = previousDepth;
        lowerDepth = candidateDepth;
        lowerError = candidateError;
        break;
      }
      if (Number.isFinite(candidateError)) {
        previousDepth = candidateDepth;
        previousError = candidateError;
      }
      if (candidateDepth === minimumDepth) break;
    }

    if (lowerDepth === null) {
      throw new Error("未找到满足目标长度且低于上一断面的水深。请检查底坡、流量或分段长度。");
    }

    var high = upperDepth;
    var low = lowerDepth;
    for (var j = 0; j < 100; j += 1) {
      var middle = (high + low) / 2;
      var middleResult = evaluateStep(previous, middle, values);
      var middleError = middleResult.calculatedLength - targetLength;
      if (!Number.isFinite(middleError)) {
        low = middle;
      } else if (middleError >= 0) {
        low = middle;
        lowerError = middleError;
      } else {
        high = middle;
      }
    }
    var solvedDepth = (high + low) / 2;
    var solved = evaluateStep(previous, solvedDepth, values);
    if (!(solvedDepth < previous.depth) || !Number.isFinite(solved.calculatedLength) || lowerError === null) {
      throw new Error("水深求解未收敛。");
    }
    return solved;
  }

  function calculateRows(values, lengths) {
    var initial = sectionAtDepth(values.initialDepth, values);
    var initialAeratedDepth = initial.depth * (1 + values.aerationCoefficient * initial.velocity / 100);
    var rows = [{
      index: 0,
      station: values.startStation,
      targetLength: null,
      calculatedLength: null,
      section: initial,
      averageVelocity: null,
      averageRadius: null,
      frictionSlope: null,
      aeratedDepth: initialAeratedDepth,
      wallHeight: initialAeratedDepth + values.freeboard
    }];
    var station = values.startStation;
    var previous = initial;

    lengths.forEach(function (targetLength, index) {
      var solved;
      try {
        solved = solveDepth(previous, targetLength, values);
      } catch (error) {
        throw new Error("第 " + (index + 1) + " 段：" + error.message);
      }
      station += targetLength;
      var aeratedDepth = solved.section.depth * (1 + values.aerationCoefficient * solved.section.velocity / 100);
      rows.push({
        index: index + 1,
        station: station,
        targetLength: targetLength,
        calculatedLength: solved.calculatedLength,
        section: solved.section,
        averageVelocity: solved.averageVelocity,
        averageRadius: solved.averageRadius,
        frictionSlope: solved.frictionSlope,
        aeratedDepth: aeratedDepth,
        wallHeight: aeratedDepth + values.freeboard
      });
      previous = solved.section;
    });
    return rows;
  }

  function render(root) {
    if (chartObserver) chartObserver.disconnect();
    root.innerHTML = `
      <div class="content">
        <header class="page-head">
          <div>
            <p class="eyebrow">模块 02 · 明渠水面线</p>
            <h1>泄水段水面线计算</h1>
            <p class="subhead">能量方程 A.3.1-1。以每段目标长度为目标单元，逐段反算低于上一断面的水深。</p>
          </div>
          <div class="actions">
            <button class="button" type="button" data-action="copy">复制结果</button>
            <button class="button secondary" type="button" data-action="csv">下载 CSV</button>
            <button class="button secondary" type="button" data-action="reset">恢复示例值</button>
          </div>
        </header>

        <section class="panel">
          <div class="panel-title"><h2>基础参数</h2><span class="hint">参数变化后自动重新求解全部断面</span></div>
          <div class="input-grid">
            ${field("startStation", "起始断面桩号 (m)", "x0", defaults.startStation, "0.1")}
            ${field("flow", "设计流量 (m3/s)", "Q", defaults.flow, "0.01")}
            ${field("slope", "底坡（1/3 = 0.333333）", "i", defaults.slope, "0.000001")}
            ${field("bottomWidth", "底宽 (m)", "b", defaults.bottomWidth, "0.01")}
            ${field("leftSlope", "左边坡", "m1", defaults.leftSlope, "0.01")}
            ${field("rightSlope", "右边坡", "m2", defaults.rightSlope, "0.01")}
            ${field("initialDepth", "起始断面水深 (m)", "h0", defaults.initialDepth, "0.001")}
            ${field("roughness", "糙率", "n", defaults.roughness, "0.001")}
            ${field("energyCoefficient", "动能修正系数", "alpha", defaults.energyCoefficient, "0.01")}
            ${field("gravity", "重力加速度", "g", defaults.gravity, "0.01")}
            ${field("aerationCoefficient", "掺气系数", "1.4", defaults.aerationCoefficient, "0.1")}
            ${field("freeboard", "超高 (m)", "delta", defaults.freeboard, "0.05")}
          </div>
          <p class="warning" data-warning></p>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>分段长度</h2><span class="hint">目标值为计算长度 2，变化单元为断面水深</span></div>
          <div class="profile-toolbar">
            <label class="sequence-field">
              <span>批量长度序列 (m)</span>
              <input id="profile-sequence" type="text" value="2, 2, 2, 5, 5, 5, 5, 10, 9">
            </label>
            <button class="button secondary" type="button" data-action="apply-sequence">应用序列</button>
            <button class="button secondary" type="button" data-action="add-segment">+ 添加一段</button>
          </div>
          <p class="warning" data-segment-warning></p>
          <div class="table-wrap segment-table-wrap">
            <table class="segment-table">
              <thead><tr><th>段号</th><th>目标长度 (m)</th><th>断面桩号 (m)</th><th>反算水深 (m)</th><th>状态</th><th>操作</th></tr></thead>
              <tbody data-segment-body></tbody>
            </table>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>计算概览</h2><span class="hint" data-updated>已计算</span></div>
          <div class="result-grid profile-summary">
            <div class="metric"><div class="metric-label">计算总长度</div><div class="metric-value" data-summary="length">-</div></div>
            <div class="metric"><div class="metric-label">末端桩号</div><div class="metric-value" data-summary="station">-</div></div>
            <div class="metric"><div class="metric-label">末端水深</div><div class="metric-value" data-summary="depth">-</div></div>
            <div class="metric"><div class="metric-label">累计水深降幅</div><div class="metric-value" data-summary="drop">-</div></div>
            <div class="metric"><div class="metric-label">末端流速</div><div class="metric-value" data-summary="velocity">-</div></div>
            <div class="metric"><div class="metric-label">底坡角 theta</div><div class="metric-value" data-summary="angle">-</div></div>
          </div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>断面水深变化</h2><span class="hint">横轴为断面桩号，纵轴为断面水深</span></div>
          <div class="chart-wrap"><canvas class="profile-chart" data-chart aria-label="断面水深变化图"></canvas></div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>水面线计算表</h2><span class="hint">与 Excel 列结构对应，可横向查看</span></div>
          <div class="table-wrap"><table class="profile-result-table"><thead><tr>
            <th>断面桩号</th><th>计算长度1</th><th>计算长度2</th><th>设计流量 Q</th><th>底坡 i</th><th>底坡 theta</th><th>底宽 b</th><th>左边坡 m1</th><th>右边坡 m2</th><th>断面水深</th><th>断面流速</th><th>水力半径</th><th>糙率 n</th><th>平均流速 v</th><th>平均水力半径 R</th><th>平均摩阻坡降 J</th><th>掺气水深</th><th>墙高</th><th>超高</th>
          </tr></thead><tbody data-result-body></tbody></table></div>
        </section>

        <section class="panel">
          <div class="panel-title"><h2>公式</h2><span class="hint">按 Excel 公式和能量方程 A.3.1-1 整理</span></div>
          <div class="formula-grid">
            <div class="formula-item"><strong>过水面积与流速</strong><code>A = (2b + h·m1 + h·m2)·h / 2，v = Q / A</code></div>
            <div class="formula-item"><strong>水力半径</strong><code>R = A / [b + √(h² + (h·m1)²) + √(h² + (h·m2)²)]</code></div>
            <div class="formula-item"><strong>平均摩阻坡降</strong><code>J = (n·v平均)² / R平均^(4/3)</code></div>
            <div class="formula-item"><strong>计算长度 2</strong><code>L = [(h2·cosθ + αv2²/2g) - (h1·cosθ + αv1²/2g)] / (i - J)</code></div>
            <div class="formula-item"><strong>单变量求解</strong><code>令计算长度 2 = 用户输入的目标长度，求 h2，并约束 h2 &lt; h1</code></div>
            <div class="formula-item"><strong>掺气水深与墙高</strong><code>h掺气 = h·(1 + 1.4v/100)，墙高 = h掺气 + 超高</code></div>
          </div>
        </section>
      </div>`;

    var lengths = defaultLengths.slice();
    var latestRows = [];
    var latestValues = null;
    var segmentBody = root.querySelector("[data-segment-body]");
    var resultBody = root.querySelector("[data-result-body]");
    var warning = root.querySelector("[data-warning]");
    var segmentWarning = root.querySelector("[data-segment-warning]");

    function getValues() {
      var values = {};
      Object.keys(defaults).forEach(function (key) {
        values[key] = Number(root.querySelector("#profile-" + key).value);
      });
      return values;
    }

    function validate(values) {
      var problems = [];
      Object.keys(defaults).forEach(function (key) {
        if (!Number.isFinite(values[key])) problems.push("基础参数中存在无效数值。");
      });
      if (values.flow <= 0) problems.push("设计流量 Q 必须大于 0。");
      if (values.slope <= 0) problems.push("底坡 i 必须大于 0。");
      if (values.bottomWidth <= 0) problems.push("底宽 b 必须大于 0。");
      if (values.leftSlope < 0 || values.rightSlope < 0) problems.push("左右边坡不能小于 0。");
      if (values.initialDepth <= 0) problems.push("起始断面水深必须大于 0。");
      if (values.roughness <= 0 || values.energyCoefficient <= 0 || values.gravity <= 0) problems.push("糙率、动能修正系数和重力加速度必须大于 0。");
      if (values.aerationCoefficient < 0 || values.freeboard < 0) problems.push("掺气系数和超高不能小于 0。");
      if (!lengths.length || lengths.some(function (length) { return !Number.isFinite(length) || length <= 0; })) problems.push("每段目标长度必须大于 0。");
      return Array.from(new Set(problems));
    }

    function renderSegments() {
      segmentBody.innerHTML = "";
      lengths.forEach(function (length, index) {
        var row = document.createElement("tr");
        row.innerHTML =
          '<td>' + (index + 1) + '</td>' +
          '<td class="input-cell"><input class="segment-length-input" type="number" min="0.0001" step="0.1" value="' + length + '" aria-label="第 ' + (index + 1) + ' 段目标长度"></td>' +
          '<td data-segment-station="' + index + '">-</td>' +
          '<td class="result-cell" data-segment-depth="' + index + '">-</td>' +
          '<td><span class="solve-status" data-segment-status="' + index + '">待求解</span></td>' +
          '<td><button class="icon-button" type="button" title="删除本段" aria-label="删除第 ' + (index + 1) + ' 段">×</button></td>';
        row.querySelector("input").addEventListener("input", function (event) {
          lengths[index] = Number(event.currentTarget.value);
          calculate();
        });
        row.querySelector("button").addEventListener("click", function () {
          if (lengths.length === 1) {
            segmentWarning.textContent = "至少保留一个计算分段。";
            segmentWarning.classList.add("show");
            return;
          }
          lengths.splice(index, 1);
          syncSequence();
          renderSegments();
          calculate();
        });
        segmentBody.appendChild(row);
      });
    }

    function syncSequence() {
      root.querySelector("#profile-sequence").value = lengths.join(", ");
    }

    function updateSegmentResults(rows) {
      lengths.forEach(function (_, index) {
        var row = rows[index + 1];
        ui.text('[data-segment-station="' + index + '"]', row ? ui.format(row.station, 4) : "-", root);
        ui.text('[data-segment-depth="' + index + '"]', row ? ui.format(row.section.depth, 9) : "-", root);
        var status = root.querySelector('[data-segment-status="' + index + '"]');
        status.textContent = row ? "已收敛" : "未求解";
        status.classList.toggle("ok", Boolean(row));
      });
    }

    function cell(value, className) {
      return '<td' + (className ? ' class="' + className + '"' : '') + '>' + value + '</td>';
    }

    function renderResultTable(rows, values) {
      resultBody.innerHTML = rows.map(function (row) {
        var initial = row.index === 0;
        return "<tr>" +
          cell(ui.format(row.station, 4), "formula-cell") +
          cell(initial ? "" : ui.format(row.targetLength, 6), initial ? "" : "input-cell") +
          cell(initial ? "" : ui.format(row.calculatedLength, 9), "formula-cell") +
          cell(ui.format(values.flow, 6), "formula-cell") +
          cell(initial ? "" : ui.format(values.slope, 9), "formula-cell") +
          cell(initial ? "" : ui.format(Math.atan(values.slope), 9), "formula-cell") +
          cell(ui.format(values.bottomWidth, 6), "formula-cell") +
          cell(ui.format(values.leftSlope, 6), "formula-cell") +
          cell(ui.format(values.rightSlope, 6), "formula-cell") +
          cell(ui.format(row.section.depth, 12), "result-cell") +
          cell(ui.format(row.section.velocity, 9), "formula-cell") +
          cell(ui.format(row.section.radius, 9), "formula-cell") +
          cell(initial ? "" : ui.format(values.roughness, 6), "formula-cell") +
          cell(initial ? "" : ui.format(row.averageVelocity, 9), "formula-cell") +
          cell(initial ? "" : ui.format(row.averageRadius, 9), "formula-cell") +
          cell(initial ? "" : ui.format(row.frictionSlope, 12), "formula-cell") +
          cell(ui.format(row.aeratedDepth, 9), "formula-cell") +
          cell(ui.format(row.wallHeight, 9), "formula-cell") +
          cell(ui.format(values.freeboard, 4), "input-cell") +
          "</tr>";
      }).join("");
    }

    function drawChart(rows) {
      var canvas = root.querySelector("[data-chart]");
      if (!canvas || !rows.length) return;
      var rect = canvas.getBoundingClientRect();
      var width = Math.max(320, rect.width || 900);
      var height = 300;
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = width * ratio;
      canvas.height = height * ratio;
      var context = canvas.getContext("2d");
      context.scale(ratio, ratio);
      context.clearRect(0, 0, width, height);
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, width, height);

      var padding = { left: 58, right: 22, top: 22, bottom: 44 };
      var plotWidth = width - padding.left - padding.right;
      var plotHeight = height - padding.top - padding.bottom;
      var stations = rows.map(function (row) { return row.station; });
      var depths = rows.map(function (row) { return row.section.depth; });
      var xMin = Math.min.apply(null, stations);
      var xMax = Math.max.apply(null, stations);
      var yMin = Math.min.apply(null, depths);
      var yMax = Math.max.apply(null, depths);
      var yPadding = Math.max((yMax - yMin) * 0.12, 0.03);
      yMin = Math.max(0, yMin - yPadding);
      yMax += yPadding;
      if (xMax === xMin) xMax = xMin + 1;

      function x(value) { return padding.left + (value - xMin) / (xMax - xMin) * plotWidth; }
      function y(value) { return padding.top + (yMax - value) / (yMax - yMin) * plotHeight; }

      context.font = "12px Microsoft YaHei, sans-serif";
      context.lineWidth = 1;
      for (var i = 0; i <= 5; i += 1) {
        var yValue = yMin + (yMax - yMin) * i / 5;
        var py = y(yValue);
        context.strokeStyle = "#e2e9ed";
        context.beginPath();
        context.moveTo(padding.left, py);
        context.lineTo(width - padding.right, py);
        context.stroke();
        context.fillStyle = "#657586";
        context.textAlign = "right";
        context.fillText(ui.format(yValue, 2), padding.left - 9, py + 4);
      }
      for (var j = 0; j <= 5; j += 1) {
        var xValue = xMin + (xMax - xMin) * j / 5;
        var px = x(xValue);
        context.strokeStyle = "#edf1f3";
        context.beginPath();
        context.moveTo(px, padding.top);
        context.lineTo(px, height - padding.bottom);
        context.stroke();
        context.fillStyle = "#657586";
        context.textAlign = "center";
        context.fillText(ui.format(xValue, 1), px, height - padding.bottom + 20);
      }

      context.strokeStyle = "#14796d";
      context.lineWidth = 3;
      context.beginPath();
      rows.forEach(function (row, index) {
        var px = x(row.station);
        var py = y(row.section.depth);
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      });
      context.stroke();

      rows.forEach(function (row) {
        context.beginPath();
        context.fillStyle = "#b33aa3";
        context.arc(x(row.station), y(row.section.depth), 4, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = "#ffffff";
        context.lineWidth = 2;
        context.stroke();
      });

      context.fillStyle = "#405662";
      context.textAlign = "center";
      context.fillText("断面桩号 (m)", padding.left + plotWidth / 2, height - 8);
      context.save();
      context.translate(14, padding.top + plotHeight / 2);
      context.rotate(-Math.PI / 2);
      context.fillText("断面水深 (m)", 0, 0);
      context.restore();
    }

    function clearResults() {
      latestRows = [];
      resultBody.innerHTML = "";
      ["length", "station", "depth", "drop", "velocity", "angle"].forEach(function (key) {
        ui.text('[data-summary="' + key + '"]', "-", root);
      });
      updateSegmentResults([]);
      var canvas = root.querySelector("[data-chart]");
      if (canvas) {
        var context = canvas.getContext("2d");
        context.clearRect(0, 0, canvas.width, canvas.height);
      }
    }

    function calculate() {
      var values = getValues();
      var problems = validate(values);
      if (problems.length) {
        warning.textContent = problems.join(" ");
        warning.classList.add("show");
        clearResults();
        return;
      }
      try {
        var rows = calculateRows(values, lengths);
        latestRows = rows;
        latestValues = values;
        warning.classList.remove("show");
        segmentWarning.classList.remove("show");
        renderResultTable(rows, values);
        updateSegmentResults(rows);
        drawChart(rows);
        var last = rows[rows.length - 1];
        var totalLength = lengths.reduce(function (sum, length) { return sum + length; }, 0);
        ui.text('[data-summary="length"]', ui.format(totalLength, 4) + " m", root);
        ui.text('[data-summary="station"]', ui.format(last.station, 4) + " m", root);
        ui.text('[data-summary="depth"]', ui.format(last.section.depth, 9) + " m", root);
        ui.text('[data-summary="drop"]', ui.format(values.initialDepth - last.section.depth, 9) + " m", root);
        ui.text('[data-summary="velocity"]', ui.format(last.section.velocity, 6) + " m/s", root);
        ui.text('[data-summary="angle"]', ui.format(Math.atan(values.slope), 9) + " rad", root);
        ui.text("[data-updated]", new Date().toLocaleTimeString("zh-CN", { hour12: false }), root);
      } catch (error) {
        warning.textContent = error.message;
        warning.classList.add("show");
        clearResults();
      }
    }

    function rowsAsMatrix() {
      var values = latestValues;
      var headers = ["断面桩号", "计算长度1", "计算长度2", "设计流量Q", "底坡i", "底坡theta", "底宽b", "左边坡m1", "右边坡m2", "断面水深", "断面流速", "水力半径", "糙率n", "平均流速v", "平均水力半径R", "平均摩阻坡降J", "掺气水深", "墙高", "超高"];
      var matrix = [headers];
      latestRows.forEach(function (row) {
        var initial = row.index === 0;
        matrix.push([
          row.station,
          initial ? "" : row.targetLength,
          initial ? "" : row.calculatedLength,
          values.flow,
          initial ? "" : values.slope,
          initial ? "" : Math.atan(values.slope),
          values.bottomWidth,
          values.leftSlope,
          values.rightSlope,
          row.section.depth,
          row.section.velocity,
          row.section.radius,
          initial ? "" : values.roughness,
          initial ? "" : row.averageVelocity,
          initial ? "" : row.averageRadius,
          initial ? "" : row.frictionSlope,
          row.aeratedDepth,
          row.wallHeight,
          values.freeboard
        ]);
      });
      return matrix;
    }

    function downloadCsv() {
      if (!latestRows.length) return;
      var csv = rowsAsMatrix().map(function (row) {
        return row.map(function (value) {
          return '"' + String(value).replace(/"/g, '""') + '"';
        }).join(",");
      }).join("\r\n");
      var blob = new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = document.createElement("a");
      link.href = url;
      link.download = "泄水段水面线计算.csv";
      link.click();
      URL.revokeObjectURL(url);
    }

    root.querySelectorAll("[id^='profile-']").forEach(function (input) {
      if (input.id !== "profile-sequence") input.addEventListener("input", calculate);
    });
    root.querySelector('[data-action="apply-sequence"]').addEventListener("click", function () {
      var raw = root.querySelector("#profile-sequence").value.trim();
      var parsed = raw.split(/[\s,，;；]+/).filter(Boolean).map(Number);
      if (!parsed.length || parsed.some(function (value) { return !Number.isFinite(value) || value <= 0; })) {
        segmentWarning.textContent = "长度序列只能包含大于 0 的数字。";
        segmentWarning.classList.add("show");
        return;
      }
      lengths = parsed;
      segmentWarning.classList.remove("show");
      renderSegments();
      calculate();
    });
    root.querySelector("#profile-sequence").addEventListener("keydown", function (event) {
      if (event.key === "Enter") root.querySelector('[data-action="apply-sequence"]').click();
    });
    root.querySelector('[data-action="add-segment"]').addEventListener("click", function () {
      lengths.push(lengths[lengths.length - 1] || 2);
      syncSequence();
      renderSegments();
      calculate();
    });
    root.querySelector('[data-action="reset"]').addEventListener("click", function () {
      Object.keys(defaults).forEach(function (key) {
        root.querySelector("#profile-" + key).value = defaults[key];
      });
      lengths = defaultLengths.slice();
      syncSequence();
      renderSegments();
      calculate();
    });
    root.querySelector('[data-action="copy"]').addEventListener("click", function (event) {
      if (!latestRows.length) return;
      var text = rowsAsMatrix().map(function (row) { return row.join("\t"); }).join("\n");
      ui.copy(text, event.currentTarget);
    });
    root.querySelector('[data-action="csv"]').addEventListener("click", downloadCsv);

    renderSegments();
    calculate();
    if ("ResizeObserver" in window) {
      chartObserver = new ResizeObserver(function () {
        if (latestRows.length) drawChart(latestRows);
      });
      chartObserver.observe(root.querySelector(".chart-wrap"));
    }
  }

  window.CalculatorModules = window.CalculatorModules || {};
  window.CalculatorModules.profile = {
    title: "泄水段水面线计算（能量方程 A.3.1-1）",
    short: "泄水段水面线",
    icon: "02",
    render: render
  };
})();
