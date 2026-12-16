(() => {
  const $ = (id) => document.getElementById(id);
  const STORE_KEY = "restaurant-template-editor-v2";
  const defaultConfig = structuredClone(window.RESTAURANT_CONFIG || {});
  const defaultProducts = structuredClone(window.MENU_PRODUCTS || []);
  const defaultCategories = structuredClone(window.MENU_CATEGORIES || ["Todos"]);
  let draft = { config: defaultConfig, products: defaultProducts, categories: defaultCategories };
  const money = (n) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(n) || 0);

  try {
    const saved = localStorage.getItem(STORE_KEY);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed && parsed.config && Array.isArray(parsed.products) && Array.isArray(parsed.categories)) draft = parsed;
    }
  } catch (_) { /* El editor sigue funcionando sin almacenamiento local. */ }
  draft.products = draft.products.map(p => ({ ...p, options: Array.isArray(p.options) ? p.options : [], allowNotes: p.allowNotes === true }));

  const input = (name, label, value, type = "text", wide = false, hint = "") => {
    const wrap = document.createElement("label"); wrap.className = `product-field${wide ? " wide" : ""}`;
    const lab = document.createElement("span"); lab.textContent = label;
    let el;
    if (type === "textarea") { el = document.createElement("textarea"); el.rows = 2; el.value = value ?? ""; }
    else { el = document.createElement("input"); el.type = type; el.value = value ?? ""; if (type === "number") { el.min = "0"; el.step = "1"; } }
    el.dataset.field = name;
    wrap.append(lab, el);
    if (hint) { const small = document.createElement("small"); small.textContent = hint; wrap.append(small); }
    return wrap;
  };

  const checkbox = (field, label, checked) => {
    const wrap = document.createElement("label");
    const cb = document.createElement("input"); cb.type = "checkbox"; cb.dataset.field = field; cb.checked = Boolean(checked);
    wrap.append(cb, document.createTextNode(label));
    return wrap;
  };

  const populateSettings = () => {
    const f = $("settingsForm");
    const fieldNames = ["name", "subtitle", "heroKicker", "heroTitle", "heroDescription", "heroImage", "heroImageAlt", "heroImageCaption", "accentColor", "whatsapp", "phoneDisplay", "address", "mapUrl", "businessDescription", "footerText"];
    fieldNames.forEach(name => { const el = f.elements.namedItem(name); if (el) el.value = draft.config[name] ?? ""; });
    f.elements.namedItem("showDemoNotice").checked = draft.config.showDemoNotice !== false;
    f.elements.namedItem("categories").value = draft.categories.join(", ");
    f.elements.namedItem("hours").value = (draft.config.hours || []).map(h => `${h.day} | ${h.time}`).join("\n");
  };

  const readSettings = () => {
    const f = $("settingsForm"); const data = new FormData(f); const next = { ...draft.config };
    ["name", "subtitle", "heroKicker", "heroTitle", "heroDescription", "heroImage", "heroImageAlt", "heroImageCaption", "accentColor", "whatsapp", "phoneDisplay", "address", "mapUrl", "businessDescription", "footerText"].forEach(name => next[name] = String(data.get(name) || "").trim());
    next.showDemoNotice = f.elements.namedItem("showDemoNotice").checked;
    const categories = String(data.get("categories") || "").split(",").map(x => x.trim()).filter(Boolean);
    const hours = String(data.get("hours") || "").split("\n").map(line => line.trim()).filter(Boolean).map(line => { const [day, ...time] = line.split("|"); return { day: day.trim(), time: time.join("|").trim() || "Consultar" }; });
    next.hours = hours;
    return { config: next, categories: categories.length ? categories : ["Todos"] };
  };

  const renderOptionEditor = (product, productCard, productIndex) => {
    const host = document.createElement("section"); host.className = "product-option-editor product-field wide";
    const head = document.createElement("div"); head.className = "option-editor-heading";
    const title = document.createElement("strong"); title.textContent = "Opciones y personalizaciones";
    const add = document.createElement("button"); add.type = "button"; add.className = "button button-secondary option-add-group"; add.textContent = "+ Añadir grupo";
    add.addEventListener("click", () => {
      try {
        const current = collectProductsFromDOM();
        current[productIndex].options.push({ label: "Preparación", required: false, multiple: false, choices: [{ name: "Empanizado", extra: 0 }, { name: "Sin empanizar", extra: 0 }] });
        draft.products = current; renderProducts();
      } catch (error) { showToast(error.message); }
    });
    head.append(title, add); host.append(head);
    const intro = document.createElement("p"); intro.className = "option-editor-help"; intro.textContent = "Configura solo lo que aplique a este producto: empanizado, extras, ingredientes que se pueden quitar, tamaño, proteína, hielo, salsas, etc."; host.append(intro);

    const groupHost = document.createElement("div"); groupHost.className = "product-option-groups";
    (Array.isArray(product.options) ? product.options : []).forEach((group, groupIndex) => {
      const groupCard = document.createElement("article"); groupCard.className = "product-option-group-edit";
      const groupHead = document.createElement("div"); groupHead.className = "option-group-edit-head";
      const groupTitle = document.createElement("strong"); groupTitle.textContent = `Grupo ${groupIndex + 1}`;
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "remove-option-group"; remove.textContent = "Quitar grupo";
      remove.addEventListener("click", () => {
        groupCard.remove();
        try { draft.products = collectProductsFromDOM(); persistDraft(false); }
        catch (error) { showToast(error.message); }
      });
      groupHead.append(groupTitle, remove);

      const groupFields = document.createElement("div"); groupFields.className = "option-group-edit-fields";
      const labelWrap = document.createElement("label"); labelWrap.className = "product-field";
      const labelText = document.createElement("span"); labelText.textContent = "Pregunta o título";
      const labelInput = document.createElement("input"); labelInput.type = "text"; labelInput.dataset.optionField = "label"; labelInput.value = group.label || ""; labelInput.placeholder = "Ej. Preparación, Extras, Tamaño";
      labelWrap.append(labelText, labelInput);

      const modeWrap = document.createElement("label"); modeWrap.className = "product-field";
      const modeText = document.createElement("span"); modeText.textContent = "Tipo de selección";
      const mode = document.createElement("select"); mode.dataset.optionField = "mode";
      [["single", "Elegir una opción"], ["multiple", "Elegir varias opciones"]].forEach(([value, text]) => { const opt = document.createElement("option"); opt.value = value; opt.textContent = text; mode.append(opt); });
      mode.value = group.multiple ? "multiple" : "single"; modeWrap.append(modeText, mode);

      const reqWrap = document.createElement("label"); reqWrap.className = "option-required-check";
      const required = document.createElement("input"); required.type = "checkbox"; required.dataset.optionField = "required"; required.checked = Boolean(group.required);
      reqWrap.append(required, document.createTextNode("El cliente debe elegir una opción"));

      const choicesWrap = document.createElement("label"); choicesWrap.className = "product-field option-choices-field";
      const choicesLabel = document.createElement("span"); choicesLabel.textContent = "Opciones disponibles (una por línea)";
      const choices = document.createElement("textarea"); choices.rows = 4; choices.dataset.optionField = "choices";
      choices.placeholder = "Empanizado | 0\nSin empanizar | 0\nQueso crema extra | 15";
      choices.value = (group.choices || []).map(choice => `${choice.name} | ${Number(choice.extra ?? choice.priceDelta ?? 0)}`).join("\n");
      const choicesHint = document.createElement("small"); choicesHint.textContent = "Formato: nombre | costo adicional. Usa 0 si no cambia el precio; no escribas el signo $. Se permiten importes negativos para descuentos.";
      choicesWrap.append(choicesLabel, choices, choicesHint);
      groupFields.append(labelWrap, modeWrap, reqWrap, choicesWrap);
      groupCard.append(groupHead, groupFields); groupHost.append(groupCard);
    });
    if (!product.options?.length) { const empty = document.createElement("p"); empty.className = "option-groups-empty"; empty.textContent = "Este producto no tiene opciones. Añade un grupo solo si necesita personalizaciones."; groupHost.append(empty); }
    host.append(groupHost);
    return host;
  };

  const renderProducts = () => {
    const host = $("editorProducts"); host.replaceChildren();
    draft.products.forEach((p, index) => {
      const card = document.createElement("article"); card.className = "product-edit-card"; card.dataset.index = String(index);
      const head = document.createElement("div"); head.className = "product-edit-head";
      const nameHead = document.createElement("div"); nameHead.className = "product-name-head";
      const img = document.createElement("img"); img.className = "product-image-preview"; img.alt = ""; img.src = p.image || ""; img.onerror = () => { img.style.visibility = "hidden"; };
      const title = document.createElement("strong"); title.textContent = p.name || `Producto ${index + 1}`; nameHead.append(img, title);
      const remove = document.createElement("button"); remove.type = "button"; remove.className = "remove-product"; remove.textContent = "Eliminar producto"; remove.addEventListener("click", () => { if (confirm(`¿Eliminar ${p.name || "este producto"}?`)) { try { draft.products = collectProductsFromDOM(); draft.products.splice(index, 1); renderProducts(); persistDraft(false); } catch (error) { showToast(error.message); } } });
      head.append(nameHead, remove);
      const fields = document.createElement("div"); fields.className = "product-edit-fields";
      fields.append(
        input("name", "Nombre del producto", p.name),
        input("category", "Categoría", p.category, "text", false, `Categorías configuradas: ${draft.categories.join(", ")}`),
        input("price", "Precio base (MXN)", p.price, "number"),
        input("badge", "Etiqueta (opcional)", p.badge || ""),
        input("description", "Descripción", p.description, "textarea", true),
        input("image", "URL de la fotografía", p.image, "url", true),
        input("imageAlt", "Descripción de la imagen", p.imageAlt || "", "text", true)
      );
      fields.append(renderOptionEditor(p, card, index));
      const checks = document.createElement("div"); checks.className = "product-checks";
      checks.append(checkbox("featured", "Mostrar en Favoritos", p.featured), checkbox("available", "Disponible en el menú", p.available), checkbox("allowNotes", "Permitir instrucciones especiales (ej. salsa aparte)", p.allowNotes));
      fields.append(checks); card.append(head, fields); host.append(card);
    });
  };

  const collectProductsFromDOM = () => {
    const next = [];
    document.querySelectorAll(".product-edit-card").forEach((card, index) => {
      const get = (name) => card.querySelector(`[data-field="${name}"]`);
      const name = get("name").value.trim();
      const category = get("category").value.trim() || "Otros";
      const id = (draft.products[index]?.id || name).toLocaleLowerCase("es-MX").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || `producto-${index + 1}`;
      const price = Number(get("price").value);
      if (!name) throw new Error(`Falta el nombre del producto ${index + 1}.`);
      if (!Number.isFinite(price) || price < 0) throw new Error(`Revisa el precio de “${name}”.`);

      const options = [];
      card.querySelectorAll(".product-option-group-edit").forEach((groupCard, groupIndex) => {
        const field = (fieldName) => groupCard.querySelector(`[data-option-field="${fieldName}"]`);
        const label = field("label").value.trim();
        const rawChoices = field("choices").value.split("\n").map(line => line.trim()).filter(Boolean);
        if (!label && rawChoices.length === 0) return;
        if (!label) throw new Error(`Escribe el título del grupo ${groupIndex + 1} de “${name}”.`);
        if (rawChoices.length === 0) throw new Error(`Agrega al menos una opción para “${label}” en “${name}”.`);
        const choices = rawChoices.map((line, choiceIndex) => {
          const parts = line.split("|");
          const choiceName = (parts.shift() || "").trim();
          const extraText = parts.join("|").trim();
          const extra = extraText === "" ? 0 : Number(extraText);
          if (!choiceName) throw new Error(`Falta el nombre de la opción ${choiceIndex + 1} de “${label}”.`);
          if (!Number.isFinite(extra)) throw new Error(`Revisa el costo de “${choiceName}” en “${label}”. Usa solo un número, por ejemplo 15 o 0.`);
          return { name: choiceName, extra };
        });
        const choiceNames = choices.map(choice => choice.name.toLocaleLowerCase("es-MX"));
        if (new Set(choiceNames).size !== choiceNames.length) throw new Error(`Hay opciones repetidas en el grupo “${label}” de “${name}”.`);
        options.push({ label, required: field("required").checked, multiple: field("mode").value === "multiple", choices });
      });

      next.push({
        id, name, category, price, description: get("description").value.trim(), image: get("image").value.trim(), imageAlt: get("imageAlt").value.trim() || name,
        featured: get("featured").checked, badge: get("badge").value.trim(), available: get("available").checked, allowNotes: get("allowNotes").checked, options
      });
    });
    const ids = new Set(); for (const p of next) { if (ids.has(p.id)) throw new Error(`El identificador “${p.id}” está repetido. Cambia uno de los nombres.`); ids.add(p.id); }
    return next;
  };

  const persistDraft = (showStatus = true) => {
    const settings = readSettings();
    draft.config = settings.config; draft.categories = settings.categories;
    draft.products = collectProductsFromDOM();
    try { localStorage.setItem(STORE_KEY, JSON.stringify(draft)); } catch (_) { /* El usuario aún puede exportar los archivos. */ }
    if (showStatus) { $("settingsStatus").textContent = "Datos guardados en este navegador."; $("productStatus").textContent = "Menú guardado en este navegador."; showToast("Cambios guardados."); }
  };

  const exportFile = (name, content) => {
    const blob = new Blob([content], { type: "text/javascript;charset=utf-8" }); const url = URL.createObjectURL(blob);
    const a = document.createElement("a"); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
  const exportConfig = () => {
    persistDraft(false);
    const source = `/* Archivo generado por editor.html. Personaliza con cuidado. */\nwindow.RESTAURANT_CONFIG = ${JSON.stringify(draft.config, null, 2)};\n`;
    exportFile("config.js", source); showToast("config.js descargado.");
  };
  const exportMenu = () => {
    persistDraft(false);
    const source = `/* Archivo generado por editor.html. Precios en MXN. */\nwindow.MENU_CATEGORIES = ${JSON.stringify(draft.categories, null, 2)};\n\nwindow.MENU_PRODUCTS = ${JSON.stringify(draft.products, null, 2)};\n`;
    exportFile("menu.js", source); showToast("menu.js descargado.");
  };

  let toastTimer;
  const showToast = (message) => { const toast = $("editorToast"); toast.textContent = message; toast.classList.add("is-visible"); clearTimeout(toastTimer); toastTimer = setTimeout(() => toast.classList.remove("is-visible"), 2600); };

  $("settingsForm").addEventListener("submit", event => { event.preventDefault(); try { persistDraft(); } catch (error) { showToast(error.message); } });
  $("saveAll").addEventListener("click", () => { try { persistDraft(); } catch (error) { $("productStatus").textContent = error.message; showToast(error.message); } });
  $("addProduct").addEventListener("click", () => {
    try { draft.products = collectProductsFromDOM(); }
    catch (error) { showToast(error.message); return; }
    draft.products.push({ id: `producto-${Date.now()}`, name: "Nuevo producto", category: draft.categories.find(c => !["Todos", "Favoritos"].includes(c)) || "Rollos", price: 0, description: "", image: "", imageAlt: "", featured: false, badge: "", available: true, allowNotes: false, options: [] });
    renderProducts(); const cards = document.querySelectorAll(".product-edit-card"); cards[cards.length - 1]?.scrollIntoView({ behavior: "smooth", block: "center" });
  });
  $("exportConfig").addEventListener("click", () => { try { exportConfig(); } catch (error) { showToast(error.message); } });
  $("exportMenu").addEventListener("click", () => { try { exportMenu(); } catch (error) { showToast(error.message); } });

  populateSettings(); renderProducts();
})();
