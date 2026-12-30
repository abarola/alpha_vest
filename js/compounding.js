/* Interactive dark compounding calculator for #compounding-insight.
   Zero external dependencies; mirrors #break-even progressive enhancement. */
(() => {
  "use strict";

  const section = document.getElementById("compounding-insight");
  if (!section) return;

  const interactive = section.querySelector(".compounding-interactive");
  const fallback = section.querySelector(".compounding-fallback");
  const principalInput = section.querySelector("#comp-principal");
  const rateInput = section.querySelector("#comp-rate");
  const yearsInput = section.querySelector("#comp-years");
  const principalOut = section.querySelector("[data-comp-principal]");
  const rateOut = section.querySelector("[data-comp-rate]");
  const yearsOut = section.querySelector("[data-comp-years]");
  const finalOut = section.querySelector("[data-comp-final]");
  const multipleOut = section.querySelector("[data-comp-multiple]");
  const gainOut = section.querySelector("[data-comp-gain]");
  const takeawayOut = section.querySelector("[data-comp-takeaway]");
  const plot = section.querySelector(".compounding-plot");
  if (!interactive || !principalInput || !rateInput || !yearsInput || !plot) return;

  const NS = "http://www.w3.org/2000/svg";
  const euroFmt = new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });

  function compactEuro(value) {
    if (!Number.isFinite(value)) return "€0";
    if (value >= 1e6) return `€${(value / 1e6).toFixed(value >= 1e7 ? 1 : 2)}M`;
    if (value >= 1e3) return `€${Math.round(value / 1e3)}k`;
    return `€${Math.round(value)}`;
  }

  function futureValue(principal, ratePct, years) {
    return principal * Math.pow(1 + ratePct / 100, years);
  }

  function niceCeiling(maxVal) {
    if (maxVal <= 0) return 10000;
    const mag = Math.pow(10, Math.floor(Math.log10(maxVal)));
    const norm = maxVal / mag;
    let step = 10;
    if (norm <= 1.2) step = 1.2;
    else if (norm <= 1.5) step = 1.5;
    else if (norm <= 2) step = 2;
    else if (norm <= 2.5) step = 2.5;
    else if (norm <= 3) step = 3;
    else if (norm <= 4) step = 4;
    else if (norm <= 5) step = 5;
    else if (norm <= 6) step = 6;
    else if (norm <= 8) step = 8;
    return step * mag;
  }

  function svgEl(tag, attrs, text) {
    const node = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function draw() {
    const principal = principalInput.valueAsNumber;
    const rate = rateInput.valueAsNumber;
    const years = yearsInput.valueAsNumber;

    const width = plot.clientWidth || 600;
    const height = plot.clientHeight || 280;
    if (!width || !height) return;

    const narrow = width < 440;
    const left = narrow ? 50 : 62;
    const right = width - (narrow ? 76 : 112);
    const top = 18;
    const bottom = height - 34;

    const selectedEnd = futureValue(principal, rate, years);
    const refs = [
      { rate: 10, label: "10%/yr", cls: "comp-curve-ref10" },
      { rate: 7, label: "7%/yr", cls: "comp-curve-ref7" },
    ].filter((r) => r.rate !== rate);

    const maxCurveVal = Math.max(
      selectedEnd,
      ...refs.map((r) => futureValue(principal, r.rate, years))
    );
    const yMax = niceCeiling(maxCurveVal * 1.06);

    const x = (yr) => left + ((right - left) * yr) / years;
    const y = (val) => bottom - ((bottom - top) * val) / yMax;

    plot.setAttribute("viewBox", `0 0 ${width} ${height}`);
    plot.replaceChildren();

    const defs = svgEl("defs");
    const grad = svgEl("linearGradient", { id: "comp-area-grad", x1: "0", y1: "0", x2: "0", y2: "1" });
    grad.append(
      svgEl("stop", { offset: "0%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0.24" }),
      svgEl("stop", { offset: "100%", "stop-color": "var(--accent, #6cd6c4)", "stop-opacity": "0" })
    );
    defs.append(grad);
    plot.append(defs);

    const gridGroup = svgEl("g", { "aria-hidden": "true" });

    // Horizontal Y grid + labels
    const yTicks = 4;
    for (let i = 0; i <= yTicks; i++) {
      const val = (yMax * i) / yTicks;
      const py = y(val);
      gridGroup.append(
        svgEl("line", {
          x1: left,
          y1: py.toFixed(1),
          x2: right,
          y2: py.toFixed(1),
          class: i === 0 ? "chart-axis-spine" : "vm-grid",
        }),
        svgEl(
          "text",
          { x: left - 8, y: (py + 4).toFixed(1), "text-anchor": "end", class: "vm-axis-label" },
          compactEuro(val)
        )
      );
    }

    // Left vertical axis spine
    gridGroup.append(svgEl("line", { x1: left, y1: top, x2: left, y2: bottom, class: "chart-axis-spine" }));

    // X year ticks
    const stepYr = years <= 10 ? 2 : years <= 25 ? 5 : 10;
    const xTicks = [0];
    for (let yr = stepYr; yr < years; yr += stepYr) {
      if (years - yr >= Math.max(2, stepYr * 0.45)) xTicks.push(yr);
    }
    xTicks.push(years);

    xTicks.forEach((yr) => {
      const px = x(yr);
      gridGroup.append(
        svgEl("line", { x1: px.toFixed(1), y1: bottom, x2: px.toFixed(1), y2: bottom + 5, class: "chart-axis-spine" }),
        svgEl(
          "text",
          { x: px.toFixed(1), y: bottom + 19, "text-anchor": "middle", class: "vm-axis-label" },
          yr === 0 ? "0" : `${yr}y`
        )
      );
    });

    // Principal flat reference line
    const pyPrincipal = y(principal);
    if (bottom - pyPrincipal > 8) {
      gridGroup.append(
        svgEl("line", {
          x1: left,
          y1: pyPrincipal.toFixed(1),
          x2: right,
          y2: pyPrincipal.toFixed(1),
          class: "comp-principal-line",
        })
      );
    }

    const buildPoints = (r) => {
      const pts = [];
      const steps = Math.max(40, years * 4);
      for (let i = 0; i <= steps; i++) {
        const yr = (years * i) / steps;
        pts.push(`${x(yr).toFixed(2)} ${y(futureValue(principal, r, yr)).toFixed(2)}`);
      }
      return pts;
    };

    // Draw reference curves first
    const labelItems = [];
    refs.forEach((ref) => {
      const pts = buildPoints(ref.rate);
      gridGroup.append(svgEl("path", { d: "M" + pts.join(" L"), class: ref.cls, fill: "none" }));
      const endVal = futureValue(principal, ref.rate, years);
      const endY = y(endVal);
      gridGroup.append(
        svgEl("circle", { cx: right.toFixed(1), cy: endY.toFixed(1), r: 3, class: `${ref.cls}-dot` })
      );
      labelItems.push({
        idealY: endY,
        text: narrow ? `${ref.rate}% ${compactEuro(endVal)}` : `${ref.label} · ${compactEuro(endVal)}`,
        cls: `${ref.cls}-label`,
      });
    });

    // Draw selected curve + subtle area fill
    const selPts = buildPoints(rate);
    const selPath = "M" + selPts.join(" L");
    const selEndY = y(selectedEnd);
    gridGroup.append(
      svgEl("path", { d: `${selPath} L${right.toFixed(2)} ${bottom} L${left} ${bottom} Z`, fill: "url(#comp-area-grad)" }),
      svgEl("path", { d: selPath, class: "comp-curve-main", fill: "none" }),
      svgEl("line", {
        x1: right.toFixed(1),
        y1: selEndY.toFixed(1),
        x2: right.toFixed(1),
        y2: bottom,
        class: "comp-guide-line",
      }),
      svgEl("circle", { cx: right.toFixed(1), cy: selEndY.toFixed(1), r: 5, class: "comp-main-dot" })
    );

    labelItems.push({
      idealY: selEndY,
      text: narrow ? `${rate}% ${compactEuro(selectedEnd)}` : `${rate}%/yr · ${compactEuro(selectedEnd)}`,
      cls: "comp-main-label",
    });

    // De-overlap right-edge labels vertically
    labelItems.sort((a, b) => a.idealY - b.idealY);
    const minGap = 15;
    for (let i = 0; i < labelItems.length; i++) {
      let ly = Math.max(top + 6, Math.min(bottom - 4, labelItems[i].idealY + 4));
      if (i > 0 && ly - labelItems[i - 1].y < minGap) {
        ly = labelItems[i - 1].y + minGap;
      }
      labelItems[i].y = ly;
    }
    for (let i = labelItems.length - 1; i >= 0; i--) {
      if (labelItems[i].y > bottom - 2) labelItems[i].y = bottom - 2;
      if (i < labelItems.length - 1 && labelItems[i + 1].y - labelItems[i].y < minGap) {
        labelItems[i].y = labelItems[i + 1].y - minGap;
      }
    }

    labelItems.forEach((item) => {
      gridGroup.append(
        svgEl("text", { x: (right + 8).toFixed(1), y: item.y.toFixed(1), class: item.cls }, item.text)
      );
    });

    plot.append(gridGroup);
  }

  function update() {
    const principal = principalInput.valueAsNumber;
    const rate = rateInput.valueAsNumber;
    const years = yearsInput.valueAsNumber;

    const finalVal = futureValue(principal, rate, years);
    const gain = finalVal - principal;
    const multiple = finalVal / principal;
    const compoundShare = Math.round((gain / finalVal) * 100);

    principalOut.textContent = euroFmt.format(principal);
    rateOut.textContent = `${rate}% / yr`;
    yearsOut.textContent = `${years} years`;
    finalOut.textContent = euroFmt.format(finalVal);
    multipleOut.textContent = `${multiple.toFixed(1)}×`;
    gainOut.textContent = `+${euroFmt.format(gain)} (${compoundShare}% from compounding)`;

    if (takeawayOut) {
      const benchRate = rate > 7 ? 7 : 10;
      const benchVal = futureValue(principal, benchRate, years);
      const ratio = finalVal / benchVal;
      const compareText =
        rate > benchRate
          ? `${ratio.toFixed(1)}× more than ${benchRate}%/yr (${euroFmt.format(benchVal)})`
          : `${(benchVal / finalVal).toFixed(1)}× less than ${benchRate}%/yr (${euroFmt.format(benchVal)})`;

      const horizonDelta = years <= 35
        ? `Holding just 5 years longer (to ${years + 5} years) adds +${euroFmt.format(futureValue(principal, rate, years + 5) - finalVal)}.`
        : `Stopping 5 years earlier (at ${years - 5} years) would leave ${euroFmt.format(finalVal - futureValue(principal, rate, years - 5))} on the table.`;

      takeawayOut.textContent = `At ${rate}%/yr over ${years} years, ${euroFmt.format(principal)} grows to ${euroFmt.format(finalVal)} — ${compareText}. ${horizonDelta}`;
    }

    draw();
  }

  [principalInput, rateInput, yearsInput].forEach((input) => input.addEventListener("input", update));

  interactive.hidden = false;
  if (fallback) fallback.hidden = true;
  update();

  section.addEventListener("sectionopen", () => requestAnimationFrame(draw));
  if (typeof ResizeObserver === "function") new ResizeObserver(draw).observe(plot);
  else window.addEventListener("resize", draw);
})();
