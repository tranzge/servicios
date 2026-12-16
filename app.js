(() => {
  const config = window.RESTAURANT_CONFIG || {};
  const products = Array.isArray(window.MENU_PRODUCTS) ? window.MENU_PRODUCTS : [];
  const categories = Array.isArray(window.MENU_CATEGORIES) ? window.MENU_CATEGORIES : ["Todos"];
  const $ = (id) => document.getElementById(id);
  const money = (value) => new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 0 }).format(value);
  const state = { category: "Todos", search: "", cart: [], modalProduct: null, modalQty: 1, optionValues: {} };
  const ORDER_COUNTER_KEY = `babySushiSentOrders:${config.name || "restaurant"}`;

  const safeText = (value) => String(value ?? "");
  const setText = (id, value) => { const el = $(id); if (el && value !== undefined && value !== null) el.textContent = value; };
  const getHoursStatus = () => {
    const entries = Array.isArray(config.hours) ? config.hours : [];
    if (!entries.length) return { label: "Horario por confirmar", open: null };
    const now = new Date(), day = now.getDay(), mins = now.getHours() * 60 + now.getMinutes();
    const entry = entries.find(x => Number(x.day) === day);
    if (!entry || !entry.open || !entry.close) return { label: "Cerrado hoy", open: false };
    const toMinutes = v => { const [h,m] = String(v).split(":").map(Number); return h*60+m; };
    const start = toMinutes(entry.open), end = toMinutes(entry.close);
    const open = end >= start ? mins >= start && mins < end : mins >= start || mins < end;
    return { label: open ? `Abierto · cierra ${entry.close}` : `Cerrado · horario ${entry.open}–${entry.close}`, open };
  };
  const refreshHoursStatus = () => {
    const status = getHoursStatus();
    const el = $("hoursStatus"); if (el) { el.textContent = status.label; el.className = `hours-status${status.open === false ? " is-closed" : status.open === true ? " is-open" : " is-unknown"}`; }
    return status;
  };
  const updateSentCounter = () => { let n=0; try { n=Number(localStorage.getItem(ORDER_COUNTER_KEY)||0); } catch {} setText("sentOrderCount", n); };
  const applyConfig = () => {
    document.documentElement.style.setProperty("--accent", config.accentColor || "#e85d3f");
    document.title = `${config.name || "Restaurante"} | Menú`;
    setText("brandName", config.name); setText("footerBrandName", config.name); setText("footerCopyrightName", config.name);
    setText("brandSubtitle", config.subtitle); setText("footerBrandSubtitle", config.subtitle);
    setText("heroKicker", config.heroKicker); setText("heroTitle", "");
    const title = $("heroTitle");
    if (title) { const parts = safeText(config.heroTitle || "Tu próximo|rollo favorito.").split("|"); title.append(document.createTextNode(parts[0] || "")); if (parts[1]) { title.append(document.createElement("br")); const em = document.createElement("em"); em.textContent = parts[1]; title.append(em); } }
    setText("heroDescription", config.heroDescription); setText("heroImageCaption", config.heroImageCaption);
    const heroVisual = $("heroImage").parentElement;
    if (config.heroImage) { $("heroImage").src = config.heroImage; heroVisual.classList.remove("hero-visual--placeholder"); }
    else { $("heroImage").removeAttribute("src"); heroVisual.classList.add("hero-visual--placeholder"); }
    if (config.heroImageAlt) $("heroImage").alt = config.heroImageAlt;
    setText("businessDescription", config.businessDescription); setText("businessAddress", config.address); setText("businessPhone", config.phoneDisplay); setText("footerText", config.footerText);
    $("mapLink").href = config.mapUrl || "#";
    $("contactLink").href = config.whatsapp ? `https://wa.me/${String(config.whatsapp).replace(/\D/g, "")}` : "#";
    $("businessHours").replaceChildren();
    (config.hours || []).forEach(({ day, time }) => { const row = document.createElement("div"); row.className = "hours-row"; const d = document.createElement("span"); d.textContent = day; const t = document.createElement("strong"); t.textContent = time; row.append(d, t); $("businessHours").append(row); });
    $("demoNote").hidden = config.showDemoNotice === false;
    setText("currentYear", new Date().getFullYear());
    const payment = $("paymentMethod"); if (payment) { payment.replaceChildren(); (config.paymentMethods || ["Efectivo"]).forEach(name => { const option=document.createElement("option"); option.value=name; option.textContent=name; payment.append(option); }); }
    refreshHoursStatus(); updateSentCounter();
  };

  const renderCategories = () => {
    const list = $("categoryList"); list.replaceChildren();
    const listItems = categories.includes("Todos") ? categories : ["Todos", ...categories];
    listItems.forEach((name) => {
      const btn = document.createElement("button"); btn.type = "button"; btn.className = `category-chip${state.category === name ? " is-active" : ""}`; btn.textContent = name;
      btn.setAttribute("aria-pressed", String(state.category === name));
      btn.addEventListener("click", () => { state.category = name; renderCategories(); renderProducts(); }); list.append(btn);
    });
  };

  const productMatches = (p) => {
    const q = state.search.trim().toLocaleLowerCase("es-MX");
    const matchSearch = !q || `${p.name} ${p.description} ${p.category}`.toLocaleLowerCase("es-MX").includes(q);
    const matchCategory = state.category === "Todos" || (state.category === "Favoritos" ? p.featured : p.category === state.category);
    return matchSearch && matchCategory && p.available !== false;
  };

  const makeProductCard = (p) => {
    const card = document.createElement("article"); card.className = "product-card";
    const imageWrap = document.createElement("button"); imageWrap.type = "button"; imageWrap.className = "product-image-wrap"; imageWrap.setAttribute("aria-label", `Ver ${p.name}`);
    const img = document.createElement("img"); img.alt = p.imageAlt || p.name; img.loading = "lazy"; img.decoding = "async";
    if (p.image) { img.src = p.image; img.onerror = () => { img.style.visibility = "hidden"; imageWrap.classList.add("image-missing"); }; }
    else imageWrap.classList.add("image-missing");
    imageWrap.append(img);
    if (p.badge) { const badge = document.createElement("span"); badge.className = "product-badge"; badge.textContent = p.badge; imageWrap.append(badge); }
    imageWrap.addEventListener("click", () => openProduct(p));
    const body = document.createElement("div"); body.className = "product-card-body";
    const category = document.createElement("span"); category.className = "product-category"; category.textContent = p.category;
    const name = document.createElement("h4"); name.textContent = p.name;
    const desc = document.createElement("p"); desc.textContent = p.description;
    const footer = document.createElement("div"); footer.className = "product-card-footer";
    const price = document.createElement("strong");
    const hasPriceVariants = (Array.isArray(p.options) ? p.options : []).some(group => (group.choices || []).some(choice => Number(choice.extra ?? choice.priceDelta ?? 0) !== 0));
    price.textContent = `${hasPriceVariants ? "Desde " : ""}${money(p.price)}`;
    const add = document.createElement("button"); add.className = "add-product"; add.type = "button"; add.innerHTML = '<span aria-hidden="true">+</span><span class="sr-only">Agregar</span>'; add.setAttribute("aria-label", `Agregar ${p.name}`); add.addEventListener("click", () => openProduct(p));
    footer.append(price, add); body.append(category, name, desc, footer); card.append(imageWrap, body); return card;
  };

  const renderProducts = () => {
    const grid = $("productGrid"); grid.replaceChildren();
    let list = products.filter(productMatches);
    if (state.category === "Todos" && !state.search) list = [...list].sort((a, b) => Number(Boolean(b.featured)) - Number(Boolean(a.featured)));
    list.forEach((p) => grid.append(makeProductCard(p)));
    $("emptyState").hidden = list.length > 0;
    grid.hidden = list.length === 0;
    setText("productSectionTitle", state.search ? "Resultados" : state.category === "Todos" ? "Los favoritos" : state.category);
    setText("productCountLabel", `${list.length} ${list.length === 1 ? "producto" : "productos"}`);
  };

  const optionGroups = (p) => Array.isArray(p.options) ? p.options : [];
  const choiceExtra = (choice) => Number(choice.extra ?? choice.priceDelta ?? 0) || 0;
  const openProduct = (p) => {
    if (p.available === false) return;
    state.modalProduct = p; state.modalQty = 1; state.optionValues = {};
    setText("modalProductCategory", p.category); setText("modalProductName", p.name); setText("modalProductDescription", p.description); setText("modalProductPrice", money(p.price));
    if (p.image) { $("modalProductImage").src = p.image; $("modalProductImage").hidden = false; } else { $("modalProductImage").removeAttribute("src"); $("modalProductImage").hidden = true; }
    $("modalProductImage").alt = p.imageAlt || p.name;
    const optionsEl = $("modalOptions"); optionsEl.replaceChildren();
    optionGroups(p).forEach((group, groupIndex) => {
      const wrap = document.createElement("fieldset"); wrap.className = "option-group";
      const legend = document.createElement("legend");
      legend.textContent = `${group.label || "Opciones"}${group.required ? " · Obligatorio" : " · Opcional"}${group.multiple ? " · Puedes elegir varios" : ""}`;
      wrap.append(legend);
      (group.choices || []).forEach((choice) => {
        const label = document.createElement("label"); label.className = "option-choice";
        const input = document.createElement("input"); input.type = group.multiple ? "checkbox" : "radio"; input.name = `option-${groupIndex}`; input.value = choice.name;
        const extraValue = choiceExtra(choice); input.dataset.extra = String(extraValue);
        input.checked = Boolean(choice.default);
        const key = `${groupIndex}:${choice.name}`;
        if (input.checked) state.optionValues[key] = extraValue;
        input.addEventListener("change", () => {
          if (!group.multiple) Object.keys(state.optionValues).filter(k => k.startsWith(`${groupIndex}:`)).forEach(k => delete state.optionValues[k]);
          if (input.checked) state.optionValues[key] = extraValue; else delete state.optionValues[key];
          updateModalPrice();
        });
        const text = document.createElement("span"); text.textContent = choice.name;
        const extra = document.createElement("small");
        extra.textContent = extraValue > 0 ? `+${money(extraValue)}` : extraValue < 0 ? `−${money(Math.abs(extraValue))}` : "";
        label.append(input, text, extra); wrap.append(label);
      });
      optionsEl.append(wrap);
    });
    const noteWrap = $("modalNoteWrap");
    noteWrap.hidden = p.allowNotes !== true;
    $("modalProductNote").value = "";
    setText("modalNoteLabel", p.noteLabel || "Instrucciones especiales (opcional)");
    setText("modalQty", state.modalQty); updateModalPrice(); $("productModal").hidden = false; document.body.classList.add("modal-open"); $("addToCart").focus();
  };

  const selectedExtras = () => Object.values(state.optionValues).reduce((sum, value) => sum + value, 0);
  const selectedOptionNames = () => optionGroups(state.modalProduct).flatMap((group, groupIndex) =>
    (group.choices || []).filter(choice => Object.prototype.hasOwnProperty.call(state.optionValues, `${groupIndex}:${choice.name}`))
      .map(choice => group.label ? `${group.label}: ${choice.name}` : choice.name)
  );
  const currentUnitPrice = () => Math.max(0, Number(state.modalProduct?.price || 0) + selectedExtras());
  const updateModalPrice = () => {
    if (!state.modalProduct) return;
    const total = currentUnitPrice(); setText("modalProductPrice", money(total)); setText("modalAddPrice", money(total * state.modalQty)); setText("modalQty", state.modalQty);
  };

  const addCurrentProduct = () => {
    const p = state.modalProduct; if (!p) return;
    for (const [i, group] of optionGroups(p).entries()) {
      if (group.required && !Object.keys(state.optionValues).some(k => k.startsWith(`${i}:`))) { showToast(`Selecciona: ${group.label}`); return; }
    }
    const choices = selectedOptionNames();
    const note = p.allowNotes === true ? $("modalProductNote").value.trim() : "";
    const unitPrice = currentUnitPrice();
    const key = JSON.stringify([p.id, choices, note]);
    const existing = state.cart.find(item => item.key === key);
    if (existing) existing.qty += state.modalQty;
    else state.cart.push({ key, id: p.id, name: p.name, price: unitPrice, basePrice: p.price, options: choices, note, qty: state.modalQty });
    closeModal("productModal"); renderCart(); showToast(`${p.name} agregado al pedido`);
  };

  const cartCount = () => state.cart.reduce((sum, item) => sum + item.qty, 0);
  const cartTotal = () => state.cart.reduce((sum, item) => sum + item.price * item.qty, 0);
  const renderCart = () => {
    const count = cartCount(), total = cartTotal(); setText("headerCartCount", count); setText("mobileCartCount", `${count} ${count === 1 ? "producto" : "productos"}`); setText("mobileCartTotal", money(total));
    $("mobileBottomBar").hidden = count === 0;
    $("cartItems").replaceChildren(); $("cartEmpty").hidden = count > 0; $("cartSummary").hidden = count === 0;
    setText("cartSubtotal", money(total));
    state.cart.forEach(item => {
      const row = document.createElement("article"); row.className = "cart-item";
      const info = document.createElement("div"); info.className = "cart-item-info";
      const name = document.createElement("strong"); name.textContent = item.name;
      const opts = document.createElement("small"); opts.textContent = [...item.options, item.note ? `Nota: ${item.note}` : ""].filter(Boolean).join(" · "); opts.hidden = !opts.textContent;
      const linePrice = document.createElement("span"); linePrice.textContent = money(item.price * item.qty);
      info.append(name, opts, linePrice);
      const qty = document.createElement("div"); qty.className = "cart-qty";
      const minus = document.createElement("button"); minus.type = "button"; minus.textContent = "−"; minus.setAttribute("aria-label", `Restar ${item.name}`); minus.addEventListener("click", () => changeCartQty(item.key, -1));
      const n = document.createElement("span"); n.textContent = item.qty;
      const plus = document.createElement("button"); plus.type = "button"; plus.textContent = "+"; plus.setAttribute("aria-label", `Agregar ${item.name}`); plus.addEventListener("click", () => changeCartQty(item.key, 1));
      qty.append(minus, n, plus); row.append(info, qty); $("cartItems").append(row);
    });
  };
  const changeCartQty = (key, delta) => { const item = state.cart.find(i => i.key === key); if (!item) return; item.qty += delta; if (item.qty <= 0) state.cart = state.cart.filter(i => i.key !== key); renderCart(); };

  const openCart = () => { renderCart(); $("cartModal").hidden = false; document.body.classList.add("modal-open"); $("cartTitle").focus(); };
  const closeModal = (id) => { $(id).hidden = true; if ($("productModal").hidden && $("cartModal").hidden) document.body.classList.remove("modal-open"); };
  let toastTimer;
  const showToast = (message) => { const el = $("toast"); el.textContent = message; el.classList.add("is-visible"); clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2400); };

  const sendWhatsApp = () => {
    const phone = String(config.whatsapp || "").replace(/\D/g, "");
    if (!phone || phone === "526441234567") { showToast("Configura el WhatsApp real en config.js antes de publicar."); return; }
    if (!state.cart.length) return;
    const customer = $("customerName").value.trim(); if (!customer) { showToast("Escribe el nombre para el pedido."); $("customerName").focus(); return; }
    const orderType = document.querySelector('input[name="orderType"]:checked')?.value || "Recoger";
    const address = $("deliveryAddress").value.trim(); if (orderType === "Domicilio" && !address) { showToast("Agrega la dirección de entrega."); $("deliveryAddress").focus(); return; }
    const payment = $("paymentMethod").value || "Por confirmar";
    const instruction = $("orderInstructions").value.trim();
    const lines = [`Hola, quiero hacer este pedido en ${config.name || "el restaurante"}.`, `Nombre: ${customer}`, `Entrega: ${orderType}${orderType === "Domicilio" ? `\nDirección: ${address}` : ""}`, `Pago: ${payment}`, "", "PEDIDO:"];
    state.cart.forEach(item => { const details = [...item.options, item.note ? `Nota: ${item.note}` : ""].filter(Boolean); lines.push(`${item.qty} x ${item.name}${details.length ? ` (${details.join("; ")})` : ""} — ${money(item.price * item.qty)}`); });
    lines.push("", `Subtotal estimado: ${money(cartTotal())}`); if (instruction) lines.push(`Indicaciones: ${instruction}`); lines.push("Por favor, confirmen disponibilidad y total final.");
    const status = refreshHoursStatus(); if (status.open === false) lines.push("Nota: estoy enviando el pedido fuera del horario indicado.");
    const url = `https://wa.me/${phone}?text=${encodeURIComponent(lines.join("\n"))}`;
    window.open(url, "_blank", "noopener,noreferrer");
    try { localStorage.setItem(ORDER_COUNTER_KEY, String(Number(localStorage.getItem(ORDER_COUNTER_KEY)||0)+1)); } catch {} updateSentCounter();
  };

  document.querySelectorAll('input[name="orderType"]').forEach(input => input.addEventListener("change", () => { $("deliveryAddressWrap").hidden = input.value !== "Domicilio" || !input.checked; }));
  $("menuSearch").addEventListener("input", (event) => { state.search = event.target.value; renderProducts(); });
  $("menuSearch").addEventListener("keydown", (event) => { if (event.key === "Escape") { event.target.value = ""; state.search = ""; renderProducts(); } });
  $("clearSearch").addEventListener("click", () => { state.search = ""; state.category = "Todos"; $("menuSearch").value = ""; renderCategories(); renderProducts(); });
  $("openCart").addEventListener("click", openCart); $("mobileOpenCart").addEventListener("click", openCart);
  $("continueShopping").addEventListener("click", () => { closeModal("cartModal"); $("menu").scrollIntoView({ behavior: "smooth" }); });
  $("addToCart").addEventListener("click", addCurrentProduct); $("sendWhatsApp").addEventListener("click", sendWhatsApp);
  $("clearCart").addEventListener("click", () => { state.cart = []; renderCart(); });
  $("modalQtyMinus").addEventListener("click", () => { state.modalQty = Math.max(1, state.modalQty - 1); updateModalPrice(); });
  $("modalQtyPlus").addEventListener("click", () => { state.modalQty = Math.min(99, state.modalQty + 1); updateModalPrice(); });
  document.querySelectorAll("[data-close]").forEach(btn => btn.addEventListener("click", () => closeModal(btn.dataset.close)));
  document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", event => { if (event.target === backdrop) closeModal(backdrop.id); }));
  document.addEventListener("keydown", event => { if (event.key === "Escape") { closeModal("productModal"); closeModal("cartModal"); } if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName) && !event.ctrlKey && !event.metaKey) { event.preventDefault(); $("menuSearch").focus(); } });

  applyConfig(); renderCategories(); renderProducts(); renderCart();
})();
