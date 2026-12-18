(() => {
  "use strict";

  const config = window.RESTAURANT_CONFIG || {};
  const products = Array.isArray(window.MENU_PRODUCTS) ? window.MENU_PRODUCTS : [];
  const categories = Array.isArray(window.MENU_CATEGORIES) ? window.MENU_CATEGORIES : ["Todos"];
  const $ = (id) => document.getElementById(id);
  const money = (value) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(Number(value) || 0);
  const tenantKey = String(config.name || "restaurant").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  const CART_STORE_KEY = `restaurantCart:v3:${tenantKey}`;
  const PENDING_ORDER_KEY = `restaurantPendingOrder:v2:${tenantKey}`;
  const state = {
    category: "Todos", search: "", quickFilter: "", cart: [], modalProduct: null, modalQty: 1,
    optionValues: {}, editingCartKey: null, pendingOrder: null, cartRestoreNotice: false
  };

  const safeText = (value) => String(value ?? "");
  const setText = (id, value) => { const el = $(id); if (el && value !== undefined && value !== null) el.textContent = value; };
  const normalize = (value) => safeText(value).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("es-MX").trim();
  const getChoiceExtra = (choice) => Number(choice.extra ?? choice.priceDelta ?? 0) || 0;

  const safeImageUrl = (value) => {
    const source = safeText(value).trim();
    if (!source) return "";
    if (/^(\/|\.\.?\/)/.test(source)) return source;
    try { const parsed = new URL(source, window.location.href); return ["http:", "https:"].includes(parsed.protocol) ? source : ""; }
    catch (_) { return ""; }
  };

  const dayNumber = (value) => {
    if (Number.isInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 6) return Number(value);
    const normalized = normalize(value);
    const aliases = { domingo: 0, lunes: 1, martes: 2, miercoles: 3, jueves: 4, viernes: 5, sabado: 6 };
    return Object.prototype.hasOwnProperty.call(aliases, normalized) ? aliases[normalized] : null;
  };

  const normalizeHourEntry = (entry) => {
    if (!entry || typeof entry !== "object") return null;
    const day = dayNumber(entry.day);
    if (day === null) return null;
    if (entry.closed === true) return { day, closed: true };
    if (entry.open && entry.close) return { day, open: String(entry.open), close: String(entry.close), closed: false };
    // Compatibilidad de lectura con el formato anterior: { day: "Lunes", time: "12:00–22:00" }.
    const time = safeText(entry.time);
    const match = time.match(/(\d{1,2}:\d{2})\s*(?:-|–|a)\s*(\d{1,2}:\d{2})/i);
    if (match) return { day, open: match[1], close: match[2], closed: false };
    if (normalize(time) === "cerrado") return { day, closed: true };
    return { day, label: time || "Horario por confirmar" };
  };

  const formatHours = (entry) => {
    if (entry.closed) return "Cerrado";
    if (entry.open && entry.close) return `${entry.open}–${entry.close}`;
    return entry.label || "Horario por confirmar";
  };

  const getHoursStatus = () => {
    const entries = (Array.isArray(config.hours) ? config.hours : []).map(normalizeHourEntry).filter(Boolean);
    if (!entries.length) return { label: config.hoursText ? `Horario: ${config.hoursText}` : "Horario por confirmar", open: null };
    const now = new Date();
    const day = now.getDay();
    const mins = now.getHours() * 60 + now.getMinutes();
    const today = entries.find(entry => entry.day === day);
    const previous = entries.find(entry => entry.day === (day + 6) % 7);
    const toMinutes = (value) => {
      const [h, m] = String(value).split(":").map(Number);
      return Number.isFinite(h) && Number.isFinite(m) ? h * 60 + m : NaN;
    };
    if (previous?.open && previous?.close) {
      const previousStart = toMinutes(previous.open), previousEnd = toMinutes(previous.close);
      if (previousEnd < previousStart && mins < previousEnd) return { label: `Abierto · cierra ${previous.close}`, open: true };
    }
    if (!today) return { label: "Horario no configurado para hoy", open: null };
    if (today.closed) return { label: "Cerrado hoy", open: false };
    if (!today.open || !today.close) return { label: today.label || "Horario por confirmar", open: null };
    const start = toMinutes(today.open), end = toMinutes(today.close);
    if (!Number.isFinite(start) || !Number.isFinite(end)) return { label: "Horario por confirmar", open: null };
    const open = end >= start ? mins >= start && mins < end : mins >= start || mins < end;
    return { label: open ? `Abierto · cierra ${today.close}` : `Cerrado · horario ${today.open}–${today.close}`, open };
  };

  const refreshHoursStatus = () => {
    const status = getHoursStatus();
    const el = $("hoursStatus");
    if (el) {
      el.textContent = status.label;
      el.className = `hours-status${status.open === false ? " is-closed" : status.open === true ? " is-open" : " is-unknown"}`;
    }
    const storeStatus = $("storeStatusLabel");
    if (storeStatus) storeStatus.textContent = status.label;
    const openDot = $("openDot");
    if (openDot) openDot.className = `open-dot${status.open === false ? " is-closed" : status.open === true ? " is-open" : " is-unknown"}`;
    return status;
  };


  const saveSession = () => {
    // El carrito puede persistir entre visitas. No guardar nombre, teléfono ni domicilio en localStorage.
    try {
      const durableCart = state.cart.map(({ note, ...item }) => ({ ...item, note: "" }));
      localStorage.setItem(CART_STORE_KEY, JSON.stringify(durableCart));
    } catch (_) {}
    // El pedido preparado contiene datos personales y permanece limitado a la pestaña/sesión actual.
    try {
      if (state.pendingOrder) sessionStorage.setItem(PENDING_ORDER_KEY, JSON.stringify(state.pendingOrder));
      else sessionStorage.removeItem(PENDING_ORDER_KEY);
    } catch (_) {}
  };

  const restoreSession = () => {
    try {
      const savedCart = JSON.parse(localStorage.getItem(CART_STORE_KEY) || "[]");
      if (Array.isArray(savedCart)) {
        const restored = [];
        for (const saved of savedCart) {
          const product = products.find(item => item.id === saved?.id && item.available !== false);
          if (!product) { state.cartRestoreNotice = true; continue; }
          const selectedValues = {};
          const oldValues = saved.selectedValues && typeof saved.selectedValues === "object" ? saved.selectedValues : {};
          for (const [key] of Object.entries(oldValues)) {
            const split = key.indexOf(":");
            const groupIndex = Number(key.slice(0, split));
            const choiceName = key.slice(split + 1);
            const group = optionGroups(product)[groupIndex];
            const choice = group && choicesForGroup(product, group).find(item => item.name === choiceName);
            if (choice) selectedValues[key] = getChoiceExtra(choice);
            else state.cartRestoreNotice = true;
          }
          const missingRequired = optionGroups(product).some((group, index) => group.required && choicesForGroup(product, group).length && !Object.keys(selectedValues).some(key => key.startsWith(`${index}:`)));
          if (missingRequired) { state.cartRestoreNotice = true; continue; }
          const optionNames = optionGroups(product).flatMap((group, index) => choicesForGroup(product, group)
            .filter(choice => Object.prototype.hasOwnProperty.call(selectedValues, `${index}:${choice.name}`))
            .map(choice => group.label ? `${group.label}: ${choice.name}` : choice.name));
          const note = product.allowNotes === true ? safeText(saved.note).slice(0, 300) : "";
          const basePrice = Number(product.price) || 0;
          const price = Math.max(0, basePrice + Object.values(selectedValues).reduce((sum, value) => sum + (Number(value) || 0), 0));
          const qty = Math.max(1, Math.min(99, Math.floor(Number(saved.qty) || 1)));
          const key = JSON.stringify([product.id, optionNames, note]);
          if (Number(saved.price) !== price || safeText(saved.name) !== product.name) state.cartRestoreNotice = true;
          restored.push({ key, id: product.id, name: product.name, price, basePrice, options: optionNames, selectedValues, note, qty });
        }
        state.cart = restored;
      }
    } catch (_) { state.cart = []; state.cartRestoreNotice = true; }
    try {
      const savedOrder = JSON.parse(sessionStorage.getItem(PENDING_ORDER_KEY) || "null");
      if (savedOrder && typeof savedOrder === "object" && savedOrder.folio && savedOrder.customer && Array.isArray(savedOrder.items)) state.pendingOrder = savedOrder;
    } catch (_) { state.pendingOrder = null; }
  };

  const applyConfig = () => {
    document.documentElement.style.setProperty("--accent", config.accentColor || "#d9272e");
    document.title = `${config.name || "Restaurante"} | Menú`;
    setText("brandName", config.name);
    setText("footerCopyrightName", config.name);
    setText("brandSubtitle", config.subtitle);
    setText("heroKicker", config.heroKicker);
    const title = $("heroTitle");
    if (title) {
      title.replaceChildren();
      const parts = safeText(config.heroTitle || "¿Qué se te|antoja hoy?").split("|");
      title.append(document.createTextNode(parts[0] || ""));
      if (parts[1]) { title.append(document.createElement("br")); const em = document.createElement("em"); em.textContent = parts[1]; title.append(em); }
    }
    setText("heroDescription", config.heroDescription);
    const heroImage = $("heroImage");
    const heroIllustration = $("heroIllustration");
    const heroVisual = $("heroVisual");
    if (heroImage) {
      heroImage.onload = () => {
        heroImage.hidden = false;
        if (heroIllustration) heroIllustration.hidden = true;
        heroVisual?.classList.add("has-image");
      };
      heroImage.onerror = () => {
        heroImage.hidden = true;
        heroImage.removeAttribute("src");
        if (heroIllustration) heroIllustration.hidden = false;
        heroVisual?.classList.remove("has-image");
      };
      const validHeroImage = safeImageUrl(config.heroImage);
      if (validHeroImage) {
        heroImage.alt = config.heroImageAlt || `Imagen de portada de ${config.name || "el restaurante"}`;
        heroImage.hidden = true;
        if (heroIllustration) heroIllustration.hidden = false;
        heroVisual?.classList.remove("has-image");
        heroImage.src = validHeroImage;
        if (heroImage.complete && heroImage.naturalWidth > 0) heroImage.onload();
      } else {
        heroImage.removeAttribute("src");
        heroImage.hidden = true;
        if (heroIllustration) heroIllustration.hidden = false;
        heroVisual?.classList.remove("has-image");
      }
    }
    setText("businessDescription", config.businessDescription);
    setText("businessAddress", config.address);
    setText("businessPhone", config.phoneDisplay);
    setText("footerText", config.footerText);
    const mapLink = $("mapLink");
    if (mapLink) {
      const mapUrl = safeText(config.mapUrl).trim();
      const validMapUrl = /^https?:\/\//i.test(mapUrl) && !/^https?:\/\/(?:www\.)?maps\.google\.com\/?$/i.test(mapUrl);
      mapLink.hidden = !validMapUrl;
      if (validMapUrl) mapLink.href = mapUrl;
      else { mapLink.removeAttribute("href"); mapLink.setAttribute("aria-disabled", "true"); }
    }
    const contactLink = $("contactLink");
    if (contactLink) {
      const contactDigits = String(config.whatsapp || "").replace(/\D/g, "");
      const validContact = contactDigits.length >= 10 && contactDigits.length <= 15 && contactDigits !== "526441234567";
      contactLink.hidden = !validContact;
      if (validContact) { contactLink.href = `https://wa.me/${contactDigits}`; contactLink.removeAttribute("aria-disabled"); }
      else { contactLink.removeAttribute("href"); contactLink.setAttribute("aria-disabled", "true"); }
    }
    const hoursList = $("businessHours");
    if (hoursList) {
      hoursList.replaceChildren();
      const entries = (Array.isArray(config.hours) ? config.hours : []).map(normalizeHourEntry).filter(Boolean).sort((a, b) => a.day - b.day);
      if (!entries.length) { const p = document.createElement("p"); p.textContent = config.hoursText || "Horarios por confirmar."; hoursList.append(p); }
      entries.forEach(entry => {
        const row = document.createElement("div"); row.className = "hours-row";
        const day = document.createElement("span"); day.textContent = DAYS[entry.day];
        const time = document.createElement("strong"); time.textContent = formatHours(entry);
        row.append(day, time); hoursList.append(row);
      });
    }
    const demoNote = $("demoNote"); if (demoNote) demoNote.hidden = config.showDemoNotice === false;
    setText("currentYear", new Date().getFullYear());
    const payment = $("paymentMethod");
    if (payment) {
      payment.replaceChildren();
      (config.paymentMethods || ["Efectivo"]).forEach(name => { const option = document.createElement("option"); option.value = name; option.textContent = name; payment.append(option); });
    }
    const phone = String(config.whatsapp || "").replace(/\D/g, "");
    const sendButton = $("sendWhatsApp");
    if (sendButton) {
      sendButton.disabled = !phone || phone === "526441234567" || Boolean(state.pendingOrder?.markedSent);
      sendButton.textContent = state.pendingOrder && !state.pendingOrder.markedSent ? "Volver a abrir WhatsApp ↗" : "Enviar pedido por WhatsApp ↗";
    }
    const configNotice = $("whatsappConfigNotice");
    if (configNotice) configNotice.hidden = Boolean(phone && phone !== "526441234567");
    refreshHoursStatus();
  };

  const renderCategories = () => {
    const list = $("categoryList");
    list.replaceChildren();
    const listItems = categories.includes("Todos") ? categories : ["Todos", ...categories];
    listItems.forEach(name => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `category-chip${state.category === name ? " is-active" : ""}`;
      button.textContent = name;
      button.setAttribute("aria-pressed", String(state.category === name));
      button.addEventListener("click", () => { state.category = name; renderCategories(); renderProducts(); });
      list.append(button);
    });
  };

  const quickFilterDefinitions = [
    { id: "picante", label: "Picante", test: product => /\b(spicy|sriracha|serrano|habanero|picante|togarachi)\b/i.test(normalize(`${product.name} ${product.description}`)) },
    { id: "natural", label: "Naturales", test: product => /\(natural\)/i.test(normalize(product.name)) },
    { id: "combos", label: "Combos", test: product => normalize(product.category) === normalize("Promos y Combos") },
    { id: "compartir", label: "Para compartir", test: product => normalize(product.category) === normalize("Para compartir") }
  ];

  const renderQuickFilters = () => {
    const host = $("quickFilterList");
    if (!host) return;
    host.replaceChildren();
    quickFilterDefinitions.forEach(filter => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = `quick-filter${state.quickFilter === filter.id ? " is-active" : ""}`;
      button.textContent = filter.label;
      button.setAttribute("aria-pressed", String(state.quickFilter === filter.id));
      button.addEventListener("click", () => {
        state.quickFilter = state.quickFilter === filter.id ? "" : filter.id;
        renderQuickFilters();
        renderProducts();
      });
      host.append(button);
    });
  };

  const productSearchText = (product) => {
    const optionText = (Array.isArray(product.options) ? product.options : []).flatMap(group => [group.label, ...(group.choices || []).map(choice => choice.name)]).join(" ");
    return normalize(`${product.name} ${product.description} ${product.category} ${optionText}`);
  };

  const productMatches = (product) => {
    const query = normalize(state.search);
    const matchSearch = !query || productSearchText(product).includes(query);
    // Cuando se busca, se consulta todo el menú, independientemente de la categoría seleccionada.
    const matchCategory = Boolean(query) || state.category === "Todos" || (state.category === "Favoritos" ? product.featured : product.category === state.category);
    const activeFilter = quickFilterDefinitions.find(filter => filter.id === state.quickFilter);
    const matchQuickFilter = !activeFilter || activeFilter.test(product);
    return matchSearch && matchCategory && matchQuickFilter && product.available !== false;
  };

  const makeProductCard = (product) => {
    const card = document.createElement("article"); card.className = "product-card";
    const imageWrap = document.createElement("button"); imageWrap.type = "button"; imageWrap.className = "product-image-wrap"; imageWrap.setAttribute("aria-label", `Ver ${product.name}`);
    const image = document.createElement("img"); image.alt = `${product.imageAlt || `Imagen de referencia de ${product.category || "comida"}`}. Fotografía temporal ilustrativa; no necesariamente corresponde a la preparación exacta.`; image.loading = "lazy"; image.decoding = "async";
    imageWrap.dataset.placeholder = product.imagePlaceholder || product.category || "Baby Sushi";
    const productImageUrl = safeImageUrl(product.image);
    if (productImageUrl) {
      imageWrap.classList.add("image-missing");
      image.onload = () => imageWrap.classList.remove("image-missing");
      image.onerror = () => { image.hidden = true; imageWrap.classList.add("image-missing"); };
      image.src = productImageUrl;
    } else { image.hidden = true; imageWrap.classList.add("image-missing"); }
    imageWrap.append(image);
    if (product.badge) { const badge = document.createElement("span"); badge.className = "product-badge"; badge.textContent = product.badge; imageWrap.append(badge); }
    imageWrap.addEventListener("click", () => openProduct(product));
    const body = document.createElement("div"); body.className = "product-card-body";
    const category = document.createElement("span"); category.className = "product-category"; category.textContent = product.category;
    const name = document.createElement("h4"); name.textContent = product.name;
    const description = document.createElement("p"); description.textContent = product.description;
    const footer = document.createElement("div"); footer.className = "product-card-footer";
    const price = document.createElement("strong"); price.textContent = money(product.price);
    const canAddDirectly = optionGroups(product).length === 0;
    const addControl = document.createElement("div"); addControl.className = "product-add-control";
    if (canAddDirectly) {
      const key = JSON.stringify([product.id, [], ""]);
      const currentQty = state.cart.find(item => item.key === key)?.qty || 0;
      if (currentQty > 0) {
        addControl.classList.add("has-quantity");
        const minus = document.createElement("button"); minus.type = "button"; minus.className = "add-product-step"; minus.textContent = "−"; minus.setAttribute("aria-label", `Quitar una unidad de ${product.name}`);
        minus.addEventListener("click", () => changeCartQty(key, -1));
        const qty = document.createElement("span"); qty.className = "add-product-count"; qty.textContent = String(currentQty); qty.setAttribute("aria-label", `${currentQty} en el carrito`);
        const plus = document.createElement("button"); plus.type = "button"; plus.className = "add-product-step"; plus.textContent = "+"; plus.setAttribute("aria-label", `Agregar otra unidad de ${product.name}`);
        plus.addEventListener("click", () => addSimpleProduct(product));
        addControl.append(minus, qty, plus);
      } else {
        const add = document.createElement("button"); add.className = "add-product"; add.type = "button"; add.innerHTML = '<span aria-hidden="true">+</span><span class="sr-only">Agregar</span>';
        add.setAttribute("aria-label", `Agregar ${product.name}`); add.title = "Agregar directamente";
        add.addEventListener("click", () => addSimpleProduct(product));
        addControl.append(add);
      }
    } else {
      const add = document.createElement("button"); add.className = "add-product"; add.type = "button"; add.innerHTML = '<span aria-hidden="true">+</span><span class="sr-only">Personalizar</span>';
      add.setAttribute("aria-label", `Personalizar ${product.name}`); add.title = "Personalizar producto";
      add.addEventListener("click", () => openProduct(product));
      addControl.append(add);
    }
    footer.append(price, addControl); body.append(category, name, description, footer); card.append(imageWrap, body);
    return card;
  };

  const renderProducts = () => {
    const grid = $("productGrid"); grid.replaceChildren();
    let list = products.filter(productMatches);
    if (state.category === "Todos" && !state.search) list = [...list].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    const compactCategory = !state.search && ["Bebidas", "Salsas"].includes(state.category);
    grid.classList.toggle("is-compact", compactCategory);
    grid.classList.toggle("is-list", !compactCategory);
    list.forEach(product => grid.append(makeProductCard(product)));
    $("emptyState").hidden = list.length > 0;
    grid.hidden = list.length === 0;
    setText("productSectionTitle", state.search ? "Resultados de búsqueda" : state.category === "Todos" ? "Todo el menú" : state.category);
    setText("productCountLabel", `${list.length} ${list.length === 1 ? "producto" : "productos"}`);
  };

  const optionGroups = (product) => Array.isArray(product?.options) ? product.options : [];
  const choicesForGroup = (product, group) => {
    // Evita ofrecer "quitar" ingredientes que no aparecen en la descripción del producto.
    if (group.label === "¿Deseas quitar algo?") {
      const description = normalize(product.description);
      return (group.choices || []).filter(choice => description.includes(normalize(choice.name.replace(/^Sin\s+/i, ""))));
    }
    return group.choices || [];
  };

  const openProduct = (product, cartItem = null) => {
    if (product.available === false) return;
    state.modalProduct = product;
    state.modalQty = cartItem ? Math.max(1, Number(cartItem.qty) || 1) : 1;
    state.editingCartKey = cartItem?.key || null;
    state.optionValues = cartItem?.selectedValues && typeof cartItem.selectedValues === "object" ? { ...cartItem.selectedValues } : {};
    setText("modalProductCategory", product.category);
    setText("modalProductName", product.name);
    setText("modalProductDescription", product.description);
    const modalImageUrl = safeImageUrl(product.image);
    if (modalImageUrl) { $("modalProductImage").src = modalImageUrl; $("modalProductImage").hidden = false; }
    else { $("modalProductImage").removeAttribute("src"); $("modalProductImage").hidden = true; }
    $("modalProductImage").alt = `${product.imageAlt || product.name}. Fotografía temporal ilustrativa; no necesariamente corresponde a la preparación exacta.`;
    const options = $("modalOptions"); options.replaceChildren();
    optionGroups(product).forEach((group, groupIndex) => {
      const visibleChoices = choicesForGroup(product, group);
      if (!visibleChoices.length) return;
      const fieldset = document.createElement("fieldset"); fieldset.className = "option-group";
      fieldset.dataset.groupIndex = String(groupIndex);
      fieldset.dataset.required = String(Boolean(group.required));
      const legend = document.createElement("legend");
      const legendText = document.createElement("span");
      legendText.textContent = `${group.label || "Opciones"}${group.multiple ? " · Puedes elegir varios" : ""}`;
      const status = document.createElement("span"); status.className = "option-group-status";
      status.textContent = group.required ? "Obligatorio · Pendiente" : "Opcional";
      legend.append(legendText, status);
      fieldset.append(legend);
      visibleChoices.forEach(choice => {
        const label = document.createElement("label"); label.className = "option-choice";
        const input = document.createElement("input"); input.type = group.multiple ? "checkbox" : "radio"; input.name = `option-${groupIndex}`; input.value = choice.name;
        const extraValue = getChoiceExtra(choice); input.dataset.extra = String(extraValue);
        const key = `${groupIndex}:${choice.name}`;
        input.checked = Object.prototype.hasOwnProperty.call(state.optionValues, key) || (!cartItem && Boolean(choice.default));
        if (input.checked && !Object.prototype.hasOwnProperty.call(state.optionValues, key)) state.optionValues[key] = extraValue;
        input.addEventListener("change", () => {
          if (!group.multiple) Object.keys(state.optionValues).filter(k => k.startsWith(`${groupIndex}:`)).forEach(k => delete state.optionValues[k]);
          if (input.checked) state.optionValues[key] = extraValue; else delete state.optionValues[key];
          updateModalPrice();
        });
        const text = document.createElement("span"); text.textContent = choice.name;
        const extra = document.createElement("small");
        extra.textContent = extraValue > 0 ? `+${money(extraValue)}` : extraValue < 0 ? `−${money(Math.abs(extraValue))}` : "";
        label.append(input, text, extra); fieldset.append(label);
      });
      options.append(fieldset);
    });
    $("modalNoteWrap").hidden = product.allowNotes !== true;
    $("modalProductNote").value = cartItem?.note || "";
    setText("modalNoteLabel", product.noteLabel || "Instrucciones especiales (opcional)");
    setText("modalQty", state.modalQty);
    updateModalPrice();
    openModal("productModal", $("modalProductName"));
  };

  const selectedExtras = () => Object.values(state.optionValues).reduce((sum, value) => sum + (Number(value) || 0), 0);
  const selectedOptionNames = () => optionGroups(state.modalProduct).flatMap((group, groupIndex) =>
    choicesForGroup(state.modalProduct, group)
      .filter(choice => Object.prototype.hasOwnProperty.call(state.optionValues, `${groupIndex}:${choice.name}`))
      .map(choice => group.label ? `${group.label}: ${choice.name}` : choice.name)
  );
  const currentUnitPrice = () => Math.max(0, Number(state.modalProduct?.price || 0) + selectedExtras());
  const updateRequiredGroupStates = () => {
    if (!state.modalProduct) return;
    $("modalOptions").querySelectorAll(".option-group").forEach(fieldset => {
      const index = Number(fieldset.dataset.groupIndex);
      const group = optionGroups(state.modalProduct)[index];
      const selected = Object.keys(state.optionValues).some(key => key.startsWith(`${index}:`));
      const complete = !group?.required || selected;
      fieldset.classList.toggle("is-incomplete", !complete);
      const status = fieldset.querySelector(".option-group-status");
      if (status) status.textContent = group?.required ? (complete ? "Obligatorio · Listo ✓" : "Obligatorio · Pendiente") : "Opcional";
      fieldset.setAttribute("aria-invalid", String(!complete));
    });
  };

  const updateModalPrice = () => {
    if (!state.modalProduct) return;
    const unitPrice = currentUnitPrice();
    setText("modalProductPrice", money(unitPrice));
    setText("modalAddPrice", money(unitPrice * state.modalQty));
    setText("modalQty", state.modalQty);
    updateRequiredGroupStates();
  };

  const invalidatePendingOrder = () => { state.pendingOrder = null; saveSession(); renderPreparedOrderNotice(); };
  const addSimpleProduct = (product) => {
    invalidatePendingOrder();
    const key = JSON.stringify([product.id, [], ""]);
    const existing = state.cart.find(item => item.key === key);
    if (existing) existing.qty += 1;
    else state.cart.push({ key, id: product.id, name: product.name, price: Number(product.price), basePrice: Number(product.price), options: [], selectedValues: {}, note: "", qty: 1 });
    saveSession(); renderCart(); renderProducts(); showToast(`${product.name} agregado al pedido`);
  };

  const addCurrentProduct = () => {
    const product = state.modalProduct;
    if (!product) return;
    for (const [index, group] of optionGroups(product).entries()) {
      if (group.required && choicesForGroup(product, group).length && !Object.keys(state.optionValues).some(key => key.startsWith(`${index}:`))) {
        updateRequiredGroupStates();
        const missingFieldset = $("modalOptions").querySelector(`[data-group-index="${index}"]`);
        missingFieldset?.scrollIntoView({ behavior: "smooth", block: "center" });
        missingFieldset?.querySelector("input")?.focus({ preventScroll: true });
        showToast(`Completa el grupo obligatorio: ${group.label}`); return;
      }
    }
    const wasEditing = Boolean(state.editingCartKey);
    const choices = selectedOptionNames();
    const note = product.allowNotes === true ? $("modalProductNote").value.trim() : "";
    const unitPrice = currentUnitPrice();
    const key = JSON.stringify([product.id, choices, note]);
    const item = { key, id: product.id, name: product.name, price: unitPrice, basePrice: Number(product.price), options: choices, selectedValues: { ...state.optionValues }, note, qty: state.modalQty };
    invalidatePendingOrder();
    if (state.editingCartKey) {
      const index = state.cart.findIndex(existing => existing.key === state.editingCartKey);
      if (index >= 0) {
        const duplicate = state.cart.findIndex((existing, i) => i !== index && existing.key === key);
        if (duplicate >= 0) { state.cart[duplicate].qty += item.qty; state.cart.splice(index, 1); }
        else state.cart[index] = item;
      } else state.cart.push(item);
    } else {
      const existing = state.cart.find(entry => entry.key === key);
      if (existing) existing.qty += item.qty;
      else state.cart.push(item);
    }
    state.editingCartKey = null;
    closeModal("productModal");
    saveSession(); renderCart(); renderProducts();
    if (wasEditing) openCart();
    showToast(`${product.name} actualizado en el pedido`);
  };

  const formatItemDetails = (item) => {
    const groups = new Map();
    const standalone = [];
    (item.options || []).forEach(option => {
      const splitAt = option.indexOf(":");
      if (splitAt > 0) {
        const label = option.slice(0, splitAt).trim();
        const value = option.slice(splitAt + 1).trim();
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(value);
      } else standalone.push(option);
    });
    const details = [...[...groups.entries()].map(([label, values]) => `${label}: ${values.join(", ")}`), ...standalone];
    if (item.note) details.push(`Nota: ${item.note}`);
    return details;
  };

  const cartCount = () => state.cart.reduce((sum, item) => sum + Number(item.qty || 0), 0);
  const cartTotal = () => state.cart.reduce((sum, item) => sum + Number(item.price || 0) * Number(item.qty || 0), 0);

  const renderPreparedOrderNotice = () => {
    const notice = $("preparedOrderNotice");
    if (!notice) return;
    notice.hidden = !state.pendingOrder;
    const configuredPhone = String(config.whatsapp || "").replace(/\D/g, "");
    const sendButton = $("sendWhatsApp");
    if (sendButton) {
      sendButton.disabled = !configuredPhone || configuredPhone === "526441234567" || Boolean(state.pendingOrder?.markedSent);
      sendButton.textContent = state.pendingOrder && !state.pendingOrder.markedSent ? "Volver a abrir WhatsApp ↗" : "Enviar pedido por WhatsApp ↗";
    }
    if (!state.pendingOrder) return;
    setText("preparedOrderFolio", state.pendingOrder.folio);
    setText("preparedOrderStatus", state.pendingOrder.markedSent
      ? "Marcaste este pedido como enviado. El restaurante todavía debe confirmar su recepción y, si es a domicilio, cotizar el envío."
      : "Se preparó el mensaje. WhatsApp no confirma automáticamente que lo hayas enviado: abre la conversación y pulsa Enviar.");
    $("markMessageSent").hidden = Boolean(state.pendingOrder.markedSent);
    $("openWhatsAppAgain").hidden = Boolean(state.pendingOrder.markedSent);
    $("startNewOrder").hidden = !state.pendingOrder.markedSent;
  };

  const renderCart = () => {
    const count = cartCount(), total = cartTotal();
    setText("headerCartCount", count);
    setText("mobileCartCount", `${count} ${count === 1 ? "producto" : "productos"}`);
    setText("mobileCartTotal", money(total));
    $("mobileBottomBar").hidden = count === 0;
    document.body.classList.toggle("has-cart", count > 0);
    $("cartItems").replaceChildren();
    $("cartEmpty").hidden = count > 0;
    $("cartSummary").hidden = count === 0;
    setText("cartSubtotal", money(total));
    const orderType = document.querySelector('input[name="orderType"]:checked')?.value || "Recoger";
    $("shippingLine").hidden = orderType !== "Domicilio";
    setText("cartDisclaimer", orderType === "Domicilio"
      ? "El subtotal de productos es estimado. El costo de envío se cotiza por separado según tu dirección y disponibilidad de repartidores. El restaurante te confirmará el total; deberás aceptarlo antes de que se prepare el pedido."
      : "El subtotal es estimado. El restaurante confirmará disponibilidad y el total final por WhatsApp antes de preparar el pedido.");

    state.cart.forEach(item => {
      const row = document.createElement("article"); row.className = "cart-item";
      const info = document.createElement("div"); info.className = "cart-item-info";
      const name = document.createElement("strong"); name.textContent = item.name;
      const details = formatItemDetails(item);
      const options = document.createElement("small"); options.textContent = details.join(" · "); options.hidden = !options.textContent;
      const linePrice = document.createElement("span"); linePrice.textContent = money(item.price * item.qty);
      const actions = document.createElement("div"); actions.className = "cart-item-actions";
      const edit = document.createElement("button"); edit.type = "button"; edit.className = "cart-edit"; edit.textContent = "Editar";
      edit.addEventListener("click", () => { const product = products.find(p => p.id === item.id); if (product) { closeModal("cartModal"); openProduct(product, item); } });
      actions.append(edit);
      info.append(name, options, linePrice, actions);
      const quantity = document.createElement("div"); quantity.className = "cart-qty";
      const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", `Restar ${item.name}`); minus.addEventListener("click", () => changeCartQty(item.key, -1));
      const number = document.createElement("span"); number.textContent = item.qty;
      const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", `Agregar ${item.name}`); plus.addEventListener("click", () => changeCartQty(item.key, 1));
      quantity.append(minus, number, plus); row.append(info, quantity); $("cartItems").append(row);
    });
    renderPreparedOrderNotice();
    saveSession();
  };

  const changeCartQty = (key, delta) => {
    const item = state.cart.find(entry => entry.key === key);
    if (!item) return;
    item.qty += delta;
    if (item.qty <= 0) state.cart = state.cart.filter(entry => entry.key !== key);
    invalidatePendingOrder(); saveSession(); renderCart(); renderProducts();
  };

  let activeModalId = null;
  let modalReturnFocus = null;
  const getFocusable = (dialog) => dialog ? [...dialog.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])')].filter(element => !element.hidden && element.getAttribute("aria-hidden") !== "true" && element.getClientRects().length > 0) : [];
  const openModal = (id, preferredFocus) => {
    const modal = $(id);
    if (!modal) return;
    if (!activeModalId) modalReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (activeModalId && activeModalId !== id) $(activeModalId).hidden = true;
    activeModalId = id;
    modal.hidden = false;
    document.body.classList.add("modal-open");
    const dialog = modal.querySelector('[role="dialog"]');
    (preferredFocus || getFocusable(dialog)[0] || dialog)?.focus();
  };
  const closeModal = (id) => {
    const modal = $(id);
    if (!modal) return;
    modal.hidden = true;
    if (activeModalId === id) {
      const otherId = ["productModal", "cartModal"].find(candidate => candidate !== id && !$(candidate).hidden);
      activeModalId = otherId || null;
      if (activeModalId) {
        const dialog = $(activeModalId).querySelector('[role="dialog"]');
        (getFocusable(dialog)[0] || dialog)?.focus();
      } else {
        document.body.classList.remove("modal-open");
        const returnTarget = modalReturnFocus;
        modalReturnFocus = null;
        if (returnTarget?.isConnected && typeof returnTarget.focus === "function") returnTarget.focus({ preventScroll: true });
      }
    } else if ($("productModal").hidden && $("cartModal").hidden) {
      document.body.classList.remove("modal-open");
    }
  };
  const openCart = () => { renderCart(); openModal("cartModal", $("cartTitle")); };
  let toastTimer;
  const showToast = (message) => { const el = $("toast"); if (!el) return; el.textContent = message; el.classList.add("is-visible"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600); };

  const generateOrderFolio = () => {
    const stamp = new Date();
    const date = `${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, "0")}${String(stamp.getDate()).padStart(2, "0")}`;
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    return `BS-${date}-${suffix}`;
  };

  const getItemExtraBreakdown = (item) => {
    const product = products.find(entry => entry.id === item.id);
    if (!product || !item.selectedValues) return [];
    return Object.entries(item.selectedValues).flatMap(([key, savedExtra]) => {
      const split = key.indexOf(":");
      const groupIndex = Number(key.slice(0, split));
      const choiceName = key.slice(split + 1);
      const group = optionGroups(product)[groupIndex];
      const choice = group && choicesForGroup(product, group).find(entry => entry.name === choiceName);
      const extra = choice ? getChoiceExtra(choice) : Number(savedExtra) || 0;
      return extra > 0 ? [{ group: group?.label || "Extra", name: choiceName, extra }] : [];
    });
  };

  const buildWhatsAppMessage = (order) => {
    const lines = [
      `Hola, quiero hacer este pedido en ${config.name || "el restaurante"}.`,
      `Folio: ${order.folio}`,
      `Nombre: ${order.customer.name}`,
      `Teléfono: ${order.customer.phone}`,
      `Entrega: ${order.customer.orderType}`
    ];
    if (order.customer.orderType === "Domicilio") {
      lines.push(`Dirección: ${order.customer.address}`);
      if (order.customer.references) lines.push(`Referencias: ${order.customer.references}`);
      lines.push("Costo de envío: POR COTIZAR (según distancia y disponibilidad de repartidor).");
    }
    lines.push(`Pago: ${order.customer.payment}`, "", "PEDIDO:");
    order.items.forEach(item => {
      lines.push(`${item.qty} x ${item.name}`);
      const basePrice = Number(item.basePrice ?? item.price) || 0;
      const extras = getItemExtraBreakdown(item);
      if (extras.length) {
        const extrasByGroup = new Map();
        extras.forEach(extra => { if (!extrasByGroup.has(extra.group)) extrasByGroup.set(extra.group, []); extrasByGroup.get(extra.group).push(`${extra.name} (+${money(extra.extra)})`); });
        lines.push(`  Base unitario: ${money(basePrice)}`);
        for (const [groupName, choices] of extrasByGroup) lines.push(`  ${groupName}: ${choices.join(", ")}`);
      } else {
        const details = formatItemDetails(item);
        if (details.length) lines.push(`  Opciones: ${details.join("; ")}`);
      }
      if (item.note) lines.push(`  Indicaciones: ${item.note}`);
      lines.push(`  Unitario: ${money(item.price)} · Importe: ${money(item.price * item.qty)}`);
    });
    lines.push("");
    if (order.customer.orderType === "Domicilio") {
      lines.push(`Subtotal estimado de productos (sin envío): ${money(order.subtotal)}`, "Envío: PENDIENTE DE COTIZACIÓN.", "Total final: PENDIENTE DE COTIZAR ENVÍO.", "Por favor, confirmen el costo de envío. Aceptaré el total antes de confirmar la preparación.");
    } else {
      lines.push(`Subtotal estimado de productos: ${money(order.subtotal)}`, "Total final: POR CONFIRMAR CON EL RESTAURANTE.", "Por favor, confirmen disponibilidad y total final antes de preparar el pedido.");
    }
    if (order.customer.instructions) lines.push(`Indicaciones generales: ${order.customer.instructions}`);
    const hours = refreshHoursStatus();
    if (hours.open === false) lines.push("Nota: estoy enviando el pedido fuera del horario indicado.");
    return lines.join("\n");
  };

  const buildWhatsAppUrl = (order) => {
    const phone = String(config.whatsapp || "").replace(/\D/g, "");
    return `https://wa.me/${phone}?text=${encodeURIComponent(order.message || buildWhatsAppMessage(order))}`;
  };

  const readCustomer = () => {
    const name = $("customerName").value.trim();
    const phone = $("customerPhone").value.trim();
    const phoneDigits = phone.replace(/\D/g, "");
    const orderType = document.querySelector('input[name="orderType"]:checked')?.value || "Recoger";
    const address = $("deliveryAddress").value.trim();
    const references = $("deliveryReferences").value.trim();
    const payment = $("paymentMethod").value || "Por confirmar";
    const instructions = $("orderInstructions").value.trim();
    if (!name) { showToast("Escribe el nombre para el pedido."); $("customerName").focus(); return null; }
    if (phoneDigits.length < 10 || phoneDigits.length > 15) { showToast("Revisa el teléfono. Debe incluir entre 10 y 15 dígitos."); $("customerPhone").focus(); return null; }
    if (orderType === "Domicilio" && !address) { showToast("Agrega la dirección de entrega."); $("deliveryAddress").focus(); return null; }
    return { name, phone, orderType, address, references, payment, instructions };
  };

  const prepareWhatsAppOrder = () => {
    const phone = String(config.whatsapp || "").replace(/\D/g, "");
    if (!phone || phone === "526441234567") { showToast("WhatsApp del restaurante aún no está configurado."); return; }
    if (!state.cart.length) return;
    if (state.pendingOrder) {
      window.open(state.pendingOrder.url, "_blank", "noopener,noreferrer");
      showToast("Se solicitó abrir WhatsApp con el mismo pedido. Verifica que se abra y pulsa Enviar.");
      return;
    }
    const customer = readCustomer();
    if (!customer) return;
    state.pendingOrder = {
      folio: generateOrderFolio(),
      createdAt: new Date().toISOString(),
      customer,
      items: state.cart.map(item => ({ ...item, options: [...(item.options || [])], selectedValues: { ...(item.selectedValues || {}) } })),
      subtotal: cartTotal(),
      markedSent: false
    };
    state.pendingOrder.message = buildWhatsAppMessage(state.pendingOrder);
    state.pendingOrder.url = buildWhatsAppUrl(state.pendingOrder);
    saveSession();
    const preparedNotice = $("preparedOrderNotice");
    if (preparedNotice) preparedNotice.hidden = false;
    renderPreparedOrderNotice();
    window.open(state.pendingOrder.url, "_blank", "noopener,noreferrer");
    showToast("Pedido preparado. Revisa si WhatsApp se abrió y pulsa Enviar.");
  };

  const markMessageSent = () => {
    if (!state.pendingOrder || state.pendingOrder.markedSent) return;
    state.pendingOrder.markedSent = true;
    saveSession(); renderPreparedOrderNotice();
  };

  const copyPreparedOrder = async () => {
    if (!state.pendingOrder?.message) { showToast("Primero prepara tu pedido."); return; }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(state.pendingOrder.message);
      } else {
        const area = document.createElement("textarea");
        area.value = state.pendingOrder.message; area.setAttribute("readonly", "");
        area.style.position = "fixed"; area.style.opacity = "0";
        document.body.append(area); area.select();
        const copied = document.execCommand("copy"); area.remove();
        if (!copied) throw new Error("No se pudo copiar automáticamente.");
      }
      showToast("Pedido copiado. Puedes pegarlo en WhatsApp.");
    } catch (_) { showToast("No se pudo copiar automáticamente. Selecciona y copia el pedido desde la vista previa."); }
  };

  const startNewOrder = () => {
    state.cart = []; state.pendingOrder = null;
    saveSession(); renderCart(); renderProducts();
    $("customerName").value = ""; $("customerPhone").value = ""; $("deliveryAddress").value = ""; $("deliveryReferences").value = ""; $("orderInstructions").value = "";
    const pickup = document.querySelector('input[name="orderType"][value="Recoger"]'); if (pickup) pickup.checked = true; updateDeliveryFields();
    showToast("Puedes comenzar un pedido nuevo.");
  };

  const updateDeliveryFields = () => {
    const isDelivery = document.querySelector('input[name="orderType"]:checked')?.value === "Domicilio";
    $("deliveryAddressWrap").hidden = !isDelivery;
    $("deliveryReferencesWrap").hidden = !isDelivery;
    $("deliveryAddress").required = isDelivery;
    $("shippingLine").hidden = !isDelivery;
    setText("cartDisclaimer", isDelivery
      ? "El subtotal de productos es estimado. El costo de envío se cotiza por separado según tu dirección y disponibilidad de repartidores. El restaurante te confirmará el total; deberás aceptarlo antes de que se prepare el pedido."
      : "El subtotal es estimado. El restaurante confirmará disponibilidad y el total final por WhatsApp antes de preparar el pedido.");
  };

  document.querySelectorAll('input[name="orderType"]').forEach(input => input.addEventListener("change", () => { if (state.pendingOrder) invalidatePendingOrder(); updateDeliveryFields(); }));
  ["customerName", "customerPhone", "deliveryAddress", "deliveryReferences", "paymentMethod", "orderInstructions"].forEach(id => { const field = $(id); field?.addEventListener("input", () => { if (state.pendingOrder) invalidatePendingOrder(); }); field?.addEventListener("change", () => { if (state.pendingOrder) invalidatePendingOrder(); }); });
  $("menuSearch").addEventListener("input", event => {
    state.search = event.target.value;
    if (state.search.trim()) state.category = "Todos";
    renderCategories(); renderProducts();
  });
  $("menuSearch").addEventListener("keydown", event => {
    if (event.key === "Escape") { event.target.value = ""; state.search = ""; state.category = "Todos"; state.quickFilter = ""; renderCategories(); renderQuickFilters(); renderProducts(); }
  });
  $("clearSearch").addEventListener("click", () => { state.search = ""; state.category = "Todos"; state.quickFilter = ""; $("menuSearch").value = ""; renderCategories(); renderQuickFilters(); renderProducts(); });
  $("openCart").addEventListener("click", openCart);
  $("mobileOpenCart").addEventListener("click", openCart);
  $("continueShopping").addEventListener("click", () => { closeModal("cartModal"); $("menu").scrollIntoView({ behavior: "smooth" }); });
  $("addToCart").addEventListener("click", addCurrentProduct);
  $("sendWhatsApp").addEventListener("click", prepareWhatsAppOrder);
  $("clearCart").addEventListener("click", () => { state.cart = []; invalidatePendingOrder(); renderCart(); renderProducts(); });
  $("modalQtyMinus").addEventListener("click", () => { state.modalQty = Math.max(1, state.modalQty - 1); updateModalPrice(); });
  $("modalQtyPlus").addEventListener("click", () => { state.modalQty = Math.min(99, state.modalQty + 1); updateModalPrice(); });
  $("markMessageSent").addEventListener("click", markMessageSent);
  $("copyPreparedOrder").addEventListener("click", copyPreparedOrder);
  $("openWhatsAppAgain").addEventListener("click", () => { if (state.pendingOrder?.url) window.open(state.pendingOrder.url, "_blank", "noopener,noreferrer"); });
  $("startNewOrder").addEventListener("click", startNewOrder);
  document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeModal(button.dataset.close)));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", event => { if (event.target === backdrop) closeModal(backdrop.id); }));
  document.addEventListener("keydown", event => {
    if (activeModalId && event.key === "Escape") {
      event.preventDefault();
      closeModal(activeModalId);
      return;
    }
    if (activeModalId && event.key === "Tab") {
      const dialog = $(activeModalId).querySelector('[role="dialog"]');
      const focusable = getFocusable(dialog);
      if (!focusable.length) { event.preventDefault(); dialog?.focus(); return; }
      const first = focusable[0], last = focusable[focusable.length - 1];
      if (event.shiftKey && (document.activeElement === first || !dialog.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !dialog.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
      return;
    }
    if (event.key === "/" && !activeModalId && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) && !event.ctrlKey && !event.metaKey) {
      event.preventDefault(); $("menuSearch").focus();
    }
  });

  restoreSession();
  applyConfig();
  renderCategories();
  renderQuickFilters();
  renderProducts();
  updateDeliveryFields();
  renderCart();
  if (state.cartRestoreNotice) showToast("Actualizamos tu carrito con el menú vigente; revisa los productos antes de continuar.");
})();
