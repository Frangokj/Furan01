
const products = [
  {
    id: 1,
    name: "Pomba Gira — Gótico Streetwear",
    category: "Gothic",
    price: 89.90,
    oldPrice: 93.98,
    image: "Camisas/Camisa-001.jpg",
    tag: "DROP 001",
    featured: true
  },
];

let category = "Todas";
let searchTerm = "";
let cart = [];

/* STRIPE */

const STRIPE_PUBLISHABLE_KEY = 'pk_test_51UmzazGoY5M120IFPTo6hwPPtyn8xANFon4JHWBehp8XmPJwaD9d2a83ANAp2YUgygn0zw2ocDNLCZCVAlpff6k100tpbO6g06';

let stripeInstance = null;
let stripeCheckout = null;
let stripeFormMounted = false;
let stripeLoading = false;
let stripeActions = null;

const stripeAppearance = {
  theme: "night",
  inputs: "spaced",
  labels: "floating",
  variables: {
    borderRadius: "4px",
    colorBackground: "#ffffff",
    colorDanger: "#df1b41",
    colorPrimary: "#0570de",
    colorSuccess: "#00c853",
    colorText: "#30313d",
    fontFamily: "default",
    fontSizeBase: "16px",
    spacingUnit: "4px"
  }
};

function money(value) {
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL"
  });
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

  grid.innerHTML = filtered.map(product => `
    <article class="product reveal">
      <div class="product-image">
        <img src="${product.image}" alt="${product.name}">
        ${product.tag ? `<span class="discount">${product.tag}</span>` : ""}
      </div>

      <div class="product-info">
        <h3>${product.name}</h3>

        <div class="price-old">
          ${money(product.oldPrice)}
        </div>

        <p class="pix">
          ${money(product.price)} no Pix
        </p>

        <button class="buy-btn" onclick="addToCart(${product.id})">
          ADICIONAR AO CARRINHO
        </button>
      </div>
    </article>
  `).join("");

  initReveal();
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

  const existing = cart.find(item => item.id === id);

  if (existing) {
    existing.quantity++;
  } else {
    cart.push({...product, quantity:1});
  }

  renderCart();
  openCart();
}

function removeFromCart(id) {
  cart = cart.filter(item => item.id !== id);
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
        <h4>${item.name}</h4>
        <p>Quantidade: ${item.quantity}</p>
        <p>${money(item.price * item.quantity)}</p>
      </div>
      <button onclick="removeFromCart(${item.id})">REMOVER</button>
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
  document.getElementById("checkoutOverlay").classList.remove("open");
  document.body.classList.remove("checkout-open");
}

function renderCheckoutSummary() {
  const summary = document.getElementById("checkoutSummary");

  const total = cart.reduce(
    (sum, item) => sum + item.price * item.quantity, 0
  );

  summary.innerHTML = `
    ${cart.map(item => `
      <div class="checkout-product">
        <span>${item.name} × ${item.quantity}</span>
        <strong>${money(item.price * item.quantity)}</strong>
      </div>
    `).join("")}

    <div class="checkout-total">
      <span>Total do pedido</span>
      <strong>${money(total)}</strong>
    </div>
  `;
}

/* DADOS DO CLIENTE */

function getFieldValue(...selectors) {
  for (const selector of selectors) {
    const field = document.querySelector(selector);
    if (field) return field.value.trim();
  }

  return "";
}

function getCustomerData() {
  return {
    name: getFieldValue(
      '[name="name"]', "#name", "#customerName"
    ),
    email: getFieldValue(
      '[name="email"]', "#email", "#customerEmail"
    ),
    cpf: getFieldValue(
      '[name="cpf"]', "#cpf", "#customerCPF"
    ),
    phone: getFieldValue(
      '[name="phone"]', "#phone", "#customerPhone"
    ),
    cep: getFieldValue(
      '[name="cep"]', "#cep"
    ),
    number: getFieldValue(
      '[name="number"]', "#number"
    ),
    address: getFieldValue(
      '[name="address"]', "#address"
    ),
    complement: getFieldValue(
      '[name="complement"]', "#complement"
    ),
    neighborhood: getFieldValue(
      '[name="neighborhood"]', "#neighborhood"
    ),
    city: getFieldValue(
      '[name="city"]', "#city"
    ),
    state: getFieldValue(
      '[name="state"]', "#state"
    )
  };
}

/* INTEGRAÇÃO STRIPE */

async function initializeStripeCheckout() {
  const notice = document.getElementById("checkoutNotice");
  const paymentContainer = document.getElementById("checkout-form");

  if (stripeLoading || stripeFormMounted) return;

  if (!cart.length) {
    alert("Seu carrinho está vazio.");
    return;
  }

  if (!paymentContainer) {
    notice.textContent = "Não encontramos o espaço do formulário de pagamento.";
    notice.classList.add("visible");
    return;
  }

  if (
    STRIPE_PUBLISHABLE_KEY.includes("COLOQUE_SUA") ||
    typeof Stripe === "undefined"
  ) {
    notice.textContent = "Configure a chave pública da Stripe antes de continuar.";
    notice.classList.add("visible");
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
    stripeInstance = stripeInstance || Stripe(STRIPE_PUBLISHABLE_KEY);

    const customer = getCustomerData();

    const response = await fetch("/api/checkout", {
      method: "POST",
      headers: {
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        items: cart.map(item => ({
          id: item.id,
          quantity: item.quantity
        })),
        customer
      })
    });

    const data = await response.json();

    if (!response.ok || !data.client_secret) {
      throw new Error(
        data.error || "Não foi possível iniciar o pagamento."
      );
    }

    stripeCheckout = stripeInstance.initCheckoutFormSdk({
      clientSecret: data.client_secret,
      appearance: stripeAppearance
    });

    const checkoutFormStripe = stripeCheckout.createForm({
      layout: "expanded"
    });

    checkoutFormStripe.mount("#checkout-form");

    const loadActionsResult = await stripeCheckout.loadActions();

    if (loadActionsResult.type !== "success") {
      throw new Error(
        loadActionsResult.error?.message ||
        "Não foi possível carregar o formulário de pagamento."
      );
    }

    stripeActions = loadActionsResult.actions;

    checkoutFormStripe.on("confirm", async (event) => {
      try {
        const result = await stripeActions.confirm({
          formConfirmEvent: event
        });

        if (result.type === "error") {
          notice.textContent =
            result.error?.message || "Não foi possível confirmar o pagamento.";
          notice.classList.add("visible");
        }
      } catch (error) {
        notice.textContent =
          error.message || "Erro ao confirmar o pagamento.";
        notice.classList.add("visible");
      }
    });

    stripeFormMounted = true;

    notice.textContent = "Formulário de pagamento carregado.";
    notice.classList.add("visible");

    if (submitButton) {
      submitButton.style.display = "none";
    }

  } catch (error) {
    console.error("Erro na Stripe:", error);

    notice.textContent =
      error.message || "Ocorreu um erro ao iniciar o pagamento.";

    notice.classList.add("visible");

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
