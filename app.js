(function () {
  "use strict";

  const sampleSpec = {
    name: "potion_bottle",
    width: 16,
    height: 16,
    palette: {
      "0": "#00000000",
      "1": "#202124ff",
      "2": "#6ad7c3ff",
      "3": "#d9fff7ff",
      "4": "#a96f3cff",
      "5": "#d63f67ff",
      "6": "#8f2447ff"
    },
    rows: [
      "0000001111000000",
      "0000014444100000",
      "0000014444100000",
      "0000001221000000",
      "0000012222100000",
      "0000123333210000",
      "0001232222310000",
      "0012325555231000",
      "0012255555521000",
      "0012555555552100",
      "0012555555552100",
      "0012265556221000",
      "0001222222210000",
      "0000122222100000",
      "0000011111000000",
      "0000000000000000"
    ]
  };

  const MAX_DIMENSION = 1024;
  const MAX_SOURCE_PIXELS = 1024 * 1024;
  const MAX_EXPORT_PIXELS = 4096 * 4096;
  const MAX_PREVIEW_SCALE = 32;
  const MIN_PREVIEW_SCALE = 1;

  const elements = {
    jsonInput: document.getElementById("jsonInput"),
    sampleBtn: document.getElementById("sampleBtn"),
    formatBtn: document.getElementById("formatBtn"),
    validateBtn: document.getElementById("validateBtn"),
    downloadBtn: document.getElementById("downloadBtn"),
    scaleSelect: document.getElementById("scaleSelect"),
    zoomSelect: document.getElementById("zoomSelect"),
    gridToggle: document.getElementById("gridToggle"),
    checkerToggle: document.getElementById("checkerToggle"),
    previewCanvas: document.getElementById("previewCanvas"),
    emptyState: document.getElementById("emptyState"),
    statusPill: document.getElementById("statusPill"),
    dimensionLabel: document.getElementById("dimensionLabel"),
    canvasStat: document.getElementById("canvasStat"),
    paletteStat: document.getElementById("paletteStat"),
    downloadStat: document.getElementById("downloadStat"),
    paletteList: document.getElementById("paletteList"),
    messages: document.getElementById("messages")
  };

  let currentSpec = null;

  function boot() {
    elements.jsonInput.value = stringify(sampleSpec);
    bindEvents();
    validateAndRender();
  }

  function bindEvents() {
    elements.sampleBtn.addEventListener("click", () => {
      elements.jsonInput.value = stringify(sampleSpec);
      validateAndRender();
    });

    elements.formatBtn.addEventListener("click", () => {
      try {
        elements.jsonInput.value = stringify(JSON.parse(elements.jsonInput.value));
        validateAndRender();
      } catch (error) {
        showInvalid([`JSON parse error: ${error.message}`]);
      }
    });

    elements.validateBtn.addEventListener("click", validateAndRender);
    elements.jsonInput.addEventListener("input", debounce(validateAndRender, 240));
    elements.scaleSelect.addEventListener("change", () => {
      updateStats();
    });
    elements.zoomSelect.addEventListener("change", () => {
      renderPreview();
      updateStats();
    });
    window.addEventListener(
      "resize",
      debounce(() => {
        if (currentSpec && elements.zoomSelect.value === "fit") {
          renderPreview();
          updateStats();
        }
      }, 120)
    );
    elements.gridToggle.addEventListener("change", renderPreview);
    elements.checkerToggle.addEventListener("change", renderPreview);
    elements.downloadBtn.addEventListener("click", downloadPng);
  }

  function validateAndRender() {
    const result = parsePixelSpec(elements.jsonInput.value);

    if (!result.ok) {
      currentSpec = null;
      showInvalid(result.errors);
      return;
    }

    currentSpec = result.spec;
    showValid(result.warnings);
    renderPreview();
    renderPalette();
    updateStats();
  }

  function parsePixelSpec(rawJson) {
    const errors = [];
    const warnings = [];
    let data;

    try {
      data = JSON.parse(rawJson);
    } catch (error) {
      return { ok: false, errors: [`JSON parse error: ${error.message}`] };
    }

    if (!isPlainObject(data)) {
      return { ok: false, errors: ["Root value must be a JSON object."] };
    }

    const width = validateDimension(data.width, "width", errors);
    const height = validateDimension(data.height, "height", errors);
    const palette = normalizePalette(data.palette, errors);
    const rows = normalizeRows(data.rows, errors);

    if (width && height && rows.length > 0) {
      if (width * height > MAX_SOURCE_PIXELS) {
        errors.push(
          `width x height must be ${formatNumber(MAX_SOURCE_PIXELS)} pixels or fewer.`
        );
      }

      if (rows.length !== height) {
        errors.push(`rows must contain exactly ${height} row strings; found ${rows.length}.`);
      }

      rows.forEach((row, index) => {
        if (row.length !== width) {
          errors.push(`rows[${index}] must be ${width} characters; found ${row.length}.`);
        }
      });
    }

    if (palette.size > 0 && rows.length > 0) {
      const symbols = new Set(palette.keys());
      const used = new Set();

      rows.forEach((row, y) => {
        for (let x = 0; x < row.length; x += 1) {
          const symbol = row[x];
          used.add(symbol);
          if (!symbols.has(symbol)) {
            errors.push(`rows[${y}][${x}] uses "${symbol}", which is not in the palette.`);
          }
        }
      });

      palette.forEach((_, symbol) => {
        if (!used.has(symbol)) {
          warnings.push(`Palette symbol "${symbol}" is defined but not used.`);
        }
      });
    }

    if (errors.length > 0) {
      return { ok: false, errors: unique(errors) };
    }

    return {
      ok: true,
      spec: {
        name: safeName(data.name),
        width,
        height,
        palette,
        rows
      },
      warnings: unique(warnings)
    };
  }

  function validateDimension(value, name, errors) {
    if (!Number.isInteger(value)) {
      errors.push(`${name} must be an integer.`);
      return null;
    }

    if (value < 1 || value > MAX_DIMENSION) {
      errors.push(`${name} must be between 1 and ${MAX_DIMENSION}.`);
      return null;
    }

    return value;
  }

  function normalizePalette(value, errors) {
    const palette = new Map();
    const entries = [];

    if (Array.isArray(value)) {
      value.forEach((entry, index) => {
        if (!isPlainObject(entry)) {
          errors.push(`palette[${index}] must be an object with symbol and hex.`);
          return;
        }
        entries.push([entry.symbol, entry.hex, `palette[${index}]`]);
      });
    } else if (isPlainObject(value)) {
      Object.entries(value).forEach(([symbol, hex]) => {
        entries.push([symbol, hex, `palette.${symbol}`]);
      });
    } else {
      errors.push("palette must be an object or an array.");
      return palette;
    }

    if (entries.length < 1 || entries.length > 64) {
      errors.push(`palette must define between 1 and 64 colors; found ${entries.length}.`);
    }

    entries.forEach(([rawSymbol, rawHex, label]) => {
      const symbol = String(rawSymbol);
      const color = parseHexColor(rawHex);

      if (symbol.length !== 1 || /\s/.test(symbol)) {
        errors.push(`${label} symbol must be exactly one non-space character.`);
      }

      if (!color) {
        errors.push(`${label} hex must be #RGB, #RGBA, #RRGGBB, or #RRGGBBAA.`);
      }

      if (palette.has(symbol)) {
        errors.push(`palette symbol "${symbol}" is duplicated.`);
      }

      if (symbol.length === 1 && !/\s/.test(symbol) && color) {
        palette.set(symbol, color);
      }
    });

    return palette;
  }

  function normalizeRows(value, errors) {
    if (!Array.isArray(value)) {
      errors.push("rows must be an array of strings.");
      return [];
    }

    return value.map((row, index) => {
      if (typeof row !== "string") {
        errors.push(`rows[${index}] must be a string.`);
        return "";
      }
      return row.trim();
    });
  }

  function parseHexColor(value) {
    if (typeof value !== "string") {
      return null;
    }

    const trimmed = value.trim();
    const match = /^#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(trimmed);
    if (!match) {
      return null;
    }

    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) {
      hex = hex
        .split("")
        .map((character) => character + character)
        .join("");
    }

    if (hex.length === 6) {
      hex += "ff";
    }

    const r = Number.parseInt(hex.slice(0, 2), 16);
    const g = Number.parseInt(hex.slice(2, 4), 16);
    const b = Number.parseInt(hex.slice(4, 6), 16);
    const a = Number.parseInt(hex.slice(6, 8), 16);

    return {
      hex: `#${hex.toLowerCase()}`,
      css: `rgba(${r}, ${g}, ${b}, ${roundAlpha(a / 255)})`,
      rgba: [r, g, b, a]
    };
  }

  function renderPreview() {
    if (!currentSpec) {
      return;
    }

    const zoom = getPreviewScale(currentSpec);
    const canvas = elements.previewCanvas;
    const context = canvas.getContext("2d");
    const displayWidth = currentSpec.width * zoom;
    const displayHeight = currentSpec.height * zoom;
    const ratio = window.devicePixelRatio || 1;

    canvas.width = Math.max(1, Math.floor(displayWidth * ratio));
    canvas.height = Math.max(1, Math.floor(displayHeight * ratio));
    canvas.style.width = `${displayWidth}px`;
    canvas.style.height = `${displayHeight}px`;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, displayWidth, displayHeight);

    if (elements.checkerToggle.checked) {
      drawChecker(context, displayWidth, displayHeight, Math.max(4, Math.floor(zoom / 2)));
    }

    drawPixels(context, currentSpec, zoom);

    if (elements.gridToggle.checked && zoom >= 8) {
      drawGrid(context, currentSpec.width, currentSpec.height, zoom);
    }
  }

  function getPreviewScale(spec) {
    const selected = elements.zoomSelect.value;
    if (selected !== "fit") {
      return Number(selected);
    }

    const shell = elements.previewCanvas.parentElement;
    const availableWidth = Math.max(1, shell.clientWidth - 48);
    const availableHeight = Math.max(1, shell.clientHeight - 48);
    const scale = Math.floor(Math.min(availableWidth / spec.width, availableHeight / spec.height));

    return clamp(scale, MIN_PREVIEW_SCALE, MAX_PREVIEW_SCALE);
  }

  function drawChecker(context, width, height, size) {
    context.fillStyle = "#ffffff";
    context.fillRect(0, 0, width, height);
    context.fillStyle = "#dfe4ea";

    for (let y = 0; y < height; y += size) {
      for (let x = 0; x < width; x += size) {
        if ((x / size + y / size) % 2 === 0) {
          context.fillRect(x, y, size, size);
        }
      }
    }
  }

  function drawPixels(context, spec, scale) {
    for (let y = 0; y < spec.height; y += 1) {
      const row = spec.rows[y];
      for (let x = 0; x < spec.width; x += 1) {
        const color = spec.palette.get(row[x]);
        if (!color || color.rgba[3] === 0) {
          continue;
        }
        context.fillStyle = color.css;
        context.fillRect(x * scale, y * scale, scale, scale);
      }
    }
  }

  function drawGrid(context, width, height, scale) {
    context.save();
    context.beginPath();
    context.strokeStyle = "rgba(32, 33, 36, 0.18)";
    context.lineWidth = 1;

    for (let x = 0; x <= width; x += 1) {
      const pos = x * scale + 0.5;
      context.moveTo(pos, 0);
      context.lineTo(pos, height * scale);
    }

    for (let y = 0; y <= height; y += 1) {
      const pos = y * scale + 0.5;
      context.moveTo(0, pos);
      context.lineTo(width * scale, pos);
    }

    context.stroke();
    context.restore();
  }

  function renderPalette() {
    elements.paletteList.innerHTML = "";

    if (!currentSpec) {
      return;
    }

    currentSpec.palette.forEach((color, symbol) => {
      const item = document.createElement("div");
      const chip = document.createElement("span");
      const label = document.createElement("span");

      item.className = "swatch";
      chip.className = "swatch-chip";
      chip.style.setProperty("--swatch", color.css);
      label.textContent = `${symbol} ${color.hex}`;

      item.append(chip, label);
      elements.paletteList.append(item);
    });
  }

  function renderExportCanvas(spec, scale) {
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    canvas.width = spec.width * scale;
    canvas.height = spec.height * scale;
    context.imageSmoothingEnabled = false;
    context.clearRect(0, 0, canvas.width, canvas.height);
    drawPixels(context, spec, scale);
    return canvas;
  }

  function downloadPng() {
    if (!currentSpec) {
      return;
    }

    const scale = Number(elements.scaleSelect.value);
    const exportSize = getExportSize(currentSpec, scale);

    if (exportSize.pixels > MAX_EXPORT_PIXELS) {
      setMessage(
        `Export is ${formatNumber(exportSize.pixels)} pixels, above the ${formatNumber(
          MAX_EXPORT_PIXELS
        )} pixel browser limit set by this app.`,
        "error"
      );
      return;
    }

    const canvas = renderExportCanvas(currentSpec, scale);
    const filename = `${currentSpec.name}-${currentSpec.width}x${currentSpec.height}@${scale}x.png`;

    elements.downloadBtn.disabled = true;
    canvas.toBlob((blob) => {
      elements.downloadBtn.disabled = false;

      if (!blob) {
        setMessage("Could not create PNG blob.", "error");
        return;
      }

      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  }

  function showValid(warnings) {
    elements.downloadBtn.disabled = false;
    elements.previewCanvas.style.display = "block";
    elements.emptyState.style.display = "none";
    setStatus("Valid", "ok");

    if (warnings.length > 0) {
      setMessageList(warnings, "warn");
    } else {
      setMessage("Valid pixel spec.", "ok");
    }
  }

  function showInvalid(errors) {
    elements.downloadBtn.disabled = true;
    elements.previewCanvas.style.display = "none";
    elements.emptyState.style.display = "block";
    elements.paletteList.innerHTML = "";
    elements.dimensionLabel.textContent = "No image loaded";
    elements.canvasStat.textContent = "-";
    elements.paletteStat.textContent = "-";
    elements.downloadStat.textContent = "-";
    setStatus("Invalid", "error");
    setMessageList(errors, "error");
  }

  function updateStats() {
    if (!currentSpec) {
      return;
    }

    const scale = Number(elements.scaleSelect.value);
    const exportSize = getExportSize(currentSpec, scale);
    const previewScale = getPreviewScale(currentSpec);

    elements.dimensionLabel.textContent = `${currentSpec.width} x ${currentSpec.height} pixels · preview ${previewScale}x`;
    elements.canvasStat.textContent = `${currentSpec.width} x ${currentSpec.height}`;
    elements.paletteStat.textContent = `${currentSpec.palette.size} colors`;
    elements.downloadStat.textContent =
      exportSize.pixels > MAX_EXPORT_PIXELS
        ? `${exportSize.width} x ${exportSize.height} too large`
        : `${exportSize.width} x ${exportSize.height}`;
    elements.downloadBtn.disabled = exportSize.pixels > MAX_EXPORT_PIXELS;
  }

  function getExportSize(spec, scale) {
    const width = spec.width * scale;
    const height = spec.height * scale;
    return {
      width,
      height,
      pixels: width * height
    };
  }

  function setStatus(text, type) {
    elements.statusPill.textContent = text;
    elements.statusPill.className = `status-pill ${type || ""}`.trim();
  }

  function setMessage(text, type) {
    elements.messages.className = `messages ${type || ""}`.trim();
    elements.messages.textContent = text;
  }

  function setMessageList(items, type) {
    const list = document.createElement("ul");
    elements.messages.className = `messages ${type || ""}`.trim();
    elements.messages.textContent = "";

    items.slice(0, 12).forEach((item) => {
      const listItem = document.createElement("li");
      listItem.textContent = item;
      list.append(listItem);
    });

    if (items.length > 12) {
      const listItem = document.createElement("li");
      listItem.textContent = `${items.length - 12} more errors.`;
      list.append(listItem);
    }

    elements.messages.append(list);
  }

  function safeName(value) {
    const raw = typeof value === "string" && value.trim() ? value.trim() : "pixel-art";
    return raw
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 48) || "pixel-art";
  }

  function stringify(value) {
    return JSON.stringify(value, null, 2);
  }

  function unique(items) {
    return Array.from(new Set(items));
  }

  function clamp(value, min, max) {
    return Math.min(Math.max(value, min), max);
  }

  function formatNumber(value) {
    return new Intl.NumberFormat("en-US").format(value);
  }

  function roundAlpha(value) {
    return Math.round(value * 1000) / 1000;
  }

  function isPlainObject(value) {
    return Boolean(value) && typeof value === "object" && !Array.isArray(value);
  }

  function debounce(callback, delay) {
    let timer = 0;
    return function debounced() {
      window.clearTimeout(timer);
      timer = window.setTimeout(callback, delay);
    };
  }

  boot();
})();
