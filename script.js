
const products = [
  {
    id: 1,
    name: "Pomba Gira — Gótico Streetwear",
    category: "Gothic",
    price: 89.90,
    oldPrice: 93.98,
    image: "Camisa-001.jpg",
    tag: "DROP 001",
    featured: true
  },
];

let category = "Todas";
let searchTerm = "";
let cart = [];
let selectedSizes = {};

/* TAMANHOS */

const sizes = ["P", "M", "G", "GG"];

function getProductPrice(product, size) {
  return Number((product.price + (size === "GG" ? 5 : 0)).toFixed(2));
}

/* STRIPE */

const STRIPE_PUBLISHABLE_KEY = "pk_test_51UmzazGoY5M120IFPTo6hwPPtyn8xANFon4JHWBehp8XmPJwaD9d2a83ANAp2YUgygn0zw2ocDNLCZCVAlpff6k100tpbO6g06";

let stripeInstance = null;
let embeddedCheckout = null;
let stripeFormMounted = false;
let stripeLoading = false;

/* FRETE */

let shippingOptions = [];
let selectedShipping = null;
let shippingLoading = false;
let lastQuotedCep = "";

function money(value) {
  return Number(value).toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
}

function escapeHTML(value) {
  return String(value ?? "").replace(/[&<>"']/g, char => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

/* PRODUTOS */

function renderProducts() {
  const grid = document.getElementById("productGrid");
  const sort = document.getElementById("sortSelect").value;

  let filtered = products.filter(product => {
    const matchesCategory =
      category === "Todas" ||
      (category === "Novidades" && product.tag !== "") ||
      (category === "Mais vendidos" && product.featured) ||
      product.category === category;

    const matchesSearch =
      product.name.toLowerCase().includes(searchTerm.toLowerCase());

    return matchesCategory && matchesSearch;
  });

  if (sort === "low") filtered.sort((a,b) => a.price - b.price);
  if (sort === "high") filtered.sort((a,b) => b.price - a.price);
  if (sort === "name") filtered.sort((a,b) => a.name.localeCompare(b.name));

  document.getElementById("resultCount").textContent =
    `Exibindo ${filtered.length} produto(s)`;

  if (!filtered.length) {
    grid.innerHTML = `
      <div style="grid-column:1/-1;text-align:center;padding:50px;color:#999">
        NENHUM PRODUTO ENCONTRADO
      </div>`;
    return;
  }

  grid.innerHTML = filtered.map(product => {
    const selectedSize = selectedSizes[product.id] || "";
    const price = selectedSize
      ? getProductPrice(product, selectedSize)
      : product.price;

    return `
      <article class="product reveal">
        <div class="product-image">
          <img src="${escapeHTML(product.image)}" alt="${escapeHTML(product.name)}">
          ${product.tag ? `<span class="discount">${escapeHTML(product.tag)}</span>` : ""}
        </div>

        <div class="product-info">
          <h3>${escapeHTML(product.name)}</h3>

          <div class="price-old">
            ${money(product.oldPrice)}
          </div>

          <p class="pix" id="product-price-${product.id}">
            ${money(price)} no Pix
          </p>

          <div class="size-selector">
            <span class="size-title">ESCOLHA SEU TAMANHO</span>

            <div class="size-options">
              ${sizes.map(size => `
                <button
                  type="button"
                  class="size-btn ${selectedSize === size ? "active" : ""}"
                  onclick="selectProductSize(${product.id}, '${size}')"
                  aria-pressed="${selectedSize === size}"
                >
                  ${size}
                </button>
              `).join("")}
            </div>

            <small class="size-note">GG possui acréscimo de R$ 5,00</small>
          </div>

          <button class="buy-btn" onclick="addToCart(${product.id})">
            ADICIONAR AO CARRINHO
          </button>
        </div>
      </article>
    `;
  }).join("");

  initReveal();
}

function selectProductSize(id, size) {
  if (!sizes.includes(size)) return;

  selectedSizes[id] = size;
  renderProducts();
}

/* CATEGORIAS */

function setCategory(value) {
  category = value;

  document.querySelectorAll(".category").forEach(button => {
    button.classList.toggle(
      "active",
      button.textContent.trim() ===
      (value === "Todas" ? "TODAS" : value.toUpperCase())
    );
  });

  renderProducts();
}

/* PESQUISA */

document.getElementById("searchForm")
.addEventListener("submit", function(event) {
  event.preventDefault();
  searchTerm = document.getElementById("searchInput").value.trim();
  renderProducts();
  document.getElementById("produtos").scrollIntoView({behavior:"smooth"});
});

document.getElementById("searchInput")
.addEventListener("input", function() {
  searchTerm = this.value.trim();
  renderProducts();
});

/* MENU */

function toggleMenu() {
  document.getElementById("sideMenu").classList.toggle("open");
  document.getElementById("menuOverlay").classList.toggle("open");
}

/* CARRINHO */

function addToCart(id) {
  const product = products.find(p => p.id === id);
  if (!product) return;

  const size = selectedSizes[id];

  if (!size) {
    alert("Escolha um tamanho antes de adicionar ao carrinho.");
    return;
  }

  const price = getProductPrice(product, size);

  const existing = cart.find(
    item => item.id === id && item.size === size
  );

  if (existing) {
    existing.quantity++;
  } else {
    cart.push({
      ...product,
      size,
      price,
      quantity: 1
    });
  }

  renderCart();
  openCart();
}

function removeFromCart(id, size) {
  cart = cart.filter(
    item => !(item.id === id && item.size === size)
  );

  renderCart();
}

function renderCart() {
  const container = document.getElementById("cartItems");

  const count = cart.reduce(
    (sum,item) => sum + item.quantity, 0
  );

  const total = cart.reduce(
    (sum,item) => sum + item.price * item.quantity, 0
  );

  document.getElementById("cartCount").textContent = count;
  document.getElementById("cartTotal").textContent = money(total);

  if (!cart.length) {
    container.innerHTML = `
      <p style="color:#999;padding-top:20px;font-size:13px">
        Seu carrinho está vazio.
      </p>`;
    return;
  }

  container.innerHTML = cart.map(item => `
    <div class="cart-item">
      <div>
        <h4>${escapeHTML(item.name)}</h4>
        <p>Tamanho: ${escapeHTML(item.size)}</p>
        <p>Quantidade: ${item.quantity}</p>
        <p>${money(item.price * item.quantity)}</p>
      </div>
      <button onclick="removeFromCart(${item.id}, '${item.size}')">REMOVER</button>
    </div>
  `).join("");
}

function openCart() {
  document.getElementById("cartPanel").classList.add("open");
  document.getElementById("cartOverlay").classList.add("open");
}

function closeCart() {
  document.getElementById("cartPanel").classList.remove("open");
  document.getElementById("cartOverlay").classList.remove("open");
}

/* CHECKOUT */

function checkout() {
  if (!cart.length) {
    alert("Seu carrinho está vazio.");
    return;
  }

  closeCart();
  renderCheckoutSummary();

  document.getElementById("checkoutOverlay").classList.add("open");
  document.body.classList.add("checkout-open");
}

function closeCheckout() {
  if (embeddedCheckout) {
    embeddedCheckout.destroy();
    embeddedCheckout = null;
  }

  stripeFormMounted = false;

  const paymentContainer = document.getElementById("checkout-form");
  if (paymentContainer) paymentContainer.innerHTML = "";

  const submitButton = document.querySelector(
    '#checkoutForm button[type="submit"]'
  );

  if (submitButton) {
    submitButton.disabled = false;
    submitButton.style.display = "";
    submitButton.textContent = "CONTINUAR PARA PAGAMENTO";
  }

  document.getElementById("checkoutOverlay").classList.remove("open");
  document.body.classList.remove("checkout-open");
}

/* RESUMO DO PEDIDO */

function renderCheckoutSummary() {
  const summary = document.getElementById("checkoutSummary");

  const subtotal = cart.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );

  const shippingHTML = selectedShipping
    ? `
      <div class="checkout-product">
        <span>Frete — ${escapeHTML(selectedShipping.transportadora)} ${escapeHTML(selectedShipping.servico)}</span>
        <strong>${money(Number(selectedShipping.preco))}</strong>
      </div>
    `
    : `
      <div class="checkout-product">
        <span>Frete</span>
        <strong>A calcular</strong>
      </div>
    `;

  const total = subtotal + (
    selectedShipping ? Number(selectedShipping.preco) : 0
  );

  summary.innerHTML = `
    ${cart.map(item => `
      <div class="checkout-product">
        <span>${escapeHTML(item.name)} — Tam. ${escapeHTML(item.size)} × ${item.quantity}</span>
        <strong>${money(item.price * item.quantity)}</strong>
      </div>
    `).join("")}

    <div class="checkout-product">
      <span>Subtotal</span>
      <strong>${money(subtotal)}</strong>
    </div>

    ${shippingHTML}

    <div class="checkout-total">
      <span>Total do pedido</span>
      <strong>${money(total)}</strong>
    </div>
  `;
}

/* CÁLCULO DE FRETE */

/* MANTIDO COMO ESTAVA NO SEU CÓDIGO */

function getCurrentCep() {
  return document.getElementById("buyerCEP").value.replace(/\D/g, "");
}

function clearShipping() {
  shippingOptions = [];
  selectedShipping = null;
  lastQuotedCep = "";

  const options = document.getElementById("shippingOptions");
  const status = document.getElementById("shippingStatus");

  if (options) options.innerHTML = "";
  if (status) {
    status.textContent = "O CEP mudou. Calcule o frete novamente.";
  }

  renderCheckoutSummary();
}

async function calculateShipping() {
  if (shippingLoading) return;

  const cep = getCurrentCep();
  const status = document.getElementById("shippingStatus");
  const optionsContainer = document.getElementById("shippingOptions");
  const button = document.getElementById("calculateShipping");

  if (!/^\d{8}$/.test(cep)) {
    status.textContent = "Digite um CEP válido com 8 números.";
    return;
  }

  shippingLoading = true;
  button.disabled = true;
  button.textContent = "CALCULANDO...";
  status.textContent = "Consultando opções de entrega...";
  optionsContainer.innerHTML = "";

  try {
    const response = await fetch("/api/melhor-envio/cotacao", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ cep })
    });

    const text = await response.text();
    let data;

    try {
      data = JSON.parse(text);
    } catch {
      throw new Error("O servidor retornou uma resposta inválida.");
    }

    if (!response.ok || !data.sucesso || !Array.isArray(data.fretes)) {
      throw new Error(data.error || "Não foi possível calcular o frete.");
    }

    if (!data.fretes.length) {
      throw new Error("Nenhuma opção de entrega encontrada para esse CEP.");
    }

    shippingOptions = data.fretes;
    lastQuotedCep = cep;

    optionsContainer.innerHTML = shippingOptions.map((freight, index) => `
      <label style="
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:12px;
        padding:14px;
        border:1px solid #444;
        border-radius:8px;
        cursor:pointer;
      ">
        <span style="display:flex;align-items:center;gap:10px">
          <input
            type="radio"
            name="shippingChoice"
            value="${escapeHTML(freight.id)}"
            ${index === 0 ? "checked" : ""}
          >
          <span>
            <strong>${escapeHTML(freight.transportadora)} — ${escapeHTML(freight.servico)}</strong>
            <br>
            <small style="color:#999">
              Prazo estimado: ${escapeHTML(freight.prazo)} dias
            </small>
          </span>
        </span>
        <strong>${money(Number(freight.preco))}</strong>
      </label>
    `).join("");

    optionsContainer.querySelectorAll('input[name="shippingChoice"]')
      .forEach(radio => {
        radio.addEventListener("change", () => {
          const chosen = shippingOptions.find(
            item => String(item.id) === radio.value
          );

          selectedShipping = chosen || null;
          renderCheckoutSummary();
        });
      });

    selectedShipping = shippingOptions[0];
    status.textContent = "Escolha a opção de entrega desejada.";
    renderCheckoutSummary();

  } catch (error) {
    console.error("Erro ao calcular frete:", error);
    status.textContent = error.message || "Erro ao calcular o frete.";
    optionsContainer.innerHTML = "";
    shippingOptions = [];
    selectedShipping = null;
    lastQuotedCep = "";
    renderCheckoutSummary();

  } finally {
    shippingLoading = false;
    button.disabled = false;
    button.textContent = "CALCULAR FRETE";
  }
}

document.getElementById("calculateShipping")
  ?.addEventListener("click", calculateShipping);

document.getElementById("buyerCEP")
  ?.addEventListener("input", () => {
    if (getCurrentCep() !== lastQuotedCep) {
      clearShipping();
    }
  });

/* DADOS DO CLIENTE */

function getFieldValue(selector) {
  const field = document.querySelector(selector);
  return field ? field.value.trim() : "";
}

function getCustomerData() {
  return {
    name: getFieldValue("#buyerName"),
    email: getFieldValue("#buyerEmail"),
    cpf: getFieldValue("#buyerCPF"),
    phone: getFieldValue("#buyerPhone"),
    cep: getFieldValue("#buyerCEP"),
    number: getFieldValue("#buyerNumber"),
    address: getFieldValue("#buyerAddress"),
    complement: getFieldValue("#buyerComplement"),
    neighborhood: getFieldValue("#buyerNeighborhood"),
    city: getFieldValue("#buyerCity"),
    state: getFieldValue("#buyerState")
  };
}

/* MENSAGEM DE ERRO */

function showCheckoutNotice(message) {
  const notice = document.getElementById("checkoutNotice");
  notice.textContent = message;
  notice.classList.add("visible");
}

/* STRIPE EMBEDDED CHECKOUT */

async function initializeStripeCheckout() {
  const paymentContainer = document.getElementById("checkout-form");

  if (stripeLoading || stripeFormMounted) return;

  if (!cart.length) {
    showCheckoutNotice("Seu carrinho está vazio.");
    return;
  }

  if (!paymentContainer) {
    showCheckoutNotice("Área de pagamento não encontrada.");
    return;
  }

  if (typeof Stripe === "undefined") {
    showCheckoutNotice("A biblioteca da Stripe não carregou.");
    return;
  }

  const cep = getCurrentCep();

  if (
    !selectedShipping ||
    lastQuotedCep !== cep ||
    !/^\d{8}$/.test(cep)
  ) {
    showCheckoutNotice("Calcule o frete e escolha uma opção antes de continuar.");
    return;
  }

  stripeLoading = true;

  const submitButton = document.querySelector(
    '#checkoutForm button[type="submit"]'
  );

  if (submitButton) {
    submitButton.disabled = true;
    submitButton.textContent = "CARREGANDO PAGAMENTO...";
  }

  try {
    const customer = getCustomerData();

    if (!customer.email) {
      throw new Error("Informe seu e-mail.");
    }

    stripeInstance = stripeInstance || Stripe(STRIPE_PUBLISHABLE_KEY);

    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        items: cart.map(item => ({
          id: item.id,
          quantity: item.quantity,
          size: item.size
        })),
        customer,
        shipping: {
          id: selectedShipping.id
        }
      })
    });

    const responseText = await response.text();
    let data;

    try {
      data = JSON.parse(responseText);
    } catch {
      throw new Error(
        "O servidor não retornou JSON: " +
        responseText.slice(0, 180)
      );
    }

    if (!response.ok) {
      throw new Error(data.error || "Erro no servidor.");
    }

    if (!data.client_secret) {
      throw new Error("A Stripe não retornou o código da sessão.");
    }

    embeddedCheckout = await stripeInstance.initEmbeddedCheckout({
      fetchClientSecret: async () => data.client_secret
    });

    embeddedCheckout.mount("#checkout-form");
    stripeFormMounted = true;

    if (submitButton) {
      submitButton.style.display = "none";
    }

    showCheckoutNotice("Pagamento carregado com sucesso.");

  } catch (error) {
    console.error("Erro no checkout:", error);

    showCheckoutNotice(
      error.message || "Não foi possível iniciar o pagamento."
    );

    if (submitButton) {
      submitButton.disabled = false;
      submitButton.textContent = "CONTINUAR PARA PAGAMENTO";
    }

  } finally {
    stripeLoading = false;
  }
}

/* FORMULÁRIO DO CHECKOUT */

const checkoutForm = document.getElementById("checkoutForm");

if (checkoutForm) {
  checkoutForm.addEventListener("submit", function(event) {
    event.preventDefault();

    if (!this.reportValidity()) return;

    initializeStripeCheckout();
  });
}

/* FORMATAÇÃO DE CPF */

function formatCPF(input) {
  let value = input.value.replace(/\D/g, "").slice(0, 11);

  value = value.replace(/(\d{3})(\d)/, "$1.$2");
  value = value.replace(/(\d{3})(\d)/, "$1.$2");
  value = value.replace(/(\d{3})(\d{1,2})$/, "$1-$2");

  input.value = value;
}

/* FORMATAÇÃO DE CEP */

function formatCEP(input) {
  let value = input.value.replace(/\D/g, "").slice(0, 8);

  if (value.length > 5) {
    value = value.replace(/^(\d{5})(\d+)/, "$1-$2");
  }

  input.value = value;
}

/* ANIMAÇÃO DE ENTRADA */

function initReveal() {
  const elements = document.querySelectorAll(".reveal:not(.visible)");

  if (!("IntersectionObserver" in window)) {
    elements.forEach(element => element.classList.add("visible"));
    return;
  }

  const observer = new IntersectionObserver((entries, obs) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        obs.unobserve(entry.target);
      }
    });
  }, {
    threshold: 0.12
  });

  elements.forEach(element => observer.observe(element));
}

/* INICIALIZAÇÃO */

renderProducts();
renderCart();
initReveal();
