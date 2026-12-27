
const Stripe = require("stripe");

const PRODUCTS = {
  1: {
    name: "Pomba Gira — Gótico Streetwear",
    prices: {
      P: 8990,
      M: 8990,
      G: 8990,
      GG: 9490
    }
  }
};

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  if (!process.env.STRIPE_SECRET_KEY) {
    return res.status(500).json({
      error: "A chave da Stripe não está configurada."
    });
  }

  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    const items = req.body?.items;
    const customer = req.body?.customer;
    const shipping = req.body?.shipping;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: "Carrinho vazio."
      });
    }

    const lineItems = items.map(item => {
      const product = PRODUCTS[item.id];
      const quantity = Number(item.quantity);
      const size = String(item.size || "").toUpperCase();

      if (
        !product ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 20
      ) {
        throw new Error("Produto ou quantidade inválida.");
      }

      if (!Object.prototype.hasOwnProperty.call(product.prices, size)) {
        throw new Error("Selecione um tamanho válido para o produto.");
      }

      const price = product.prices[size];

      return {
        price_data: {
          currency: "brl",
          product_data: {
            name: `${product.name} — Tam. ${size}`
          },
          unit_amount: price
        },
        quantity
      };
    });

    const email = customer?.email;

    if (
      typeof email !== "string" ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      return res.status(400).json({
        error: "E-mail inválido."
      });
    }

    // Validar CEP
    const cep = String(customer?.cep || "").replace(/\D/g, "");

    if (!/^\d{8}$/.test(cep)) {
      return res.status(400).json({
        error: "CEP inválido."
      });
    }

    // Validar escolha do frete
    if (
      !shipping ||
      shipping.id === undefined ||
      shipping.id === null
    ) {
      return res.status(400).json({
        error: "Escolha uma opção de frete."
      });
    }

    // Consultar novamente o Melhor Envio pelo endpoint da loja
    const quoteResponse = await fetch(
      "https://furanstreet.vercel.app/api/melhor-envio/cotacao",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ cep })
      }
    );

    const quoteText = await quoteResponse.text();

    let quoteData;

    try {
      quoteData = JSON.parse(quoteText);
    } catch {
      throw new Error("Não foi possível validar o frete.");
    }

    if (
      !quoteResponse.ok ||
      !quoteData.sucesso ||
      !Array.isArray(quoteData.fretes)
    ) {
      throw new Error(
        "Não foi possível atualizar as opções de frete. Tente novamente."
      );
    }

    // Encontrar o serviço escolhido na cotação atualizada
    const selectedFreight = quoteData.fretes.find(
      freight => String(freight.id) === String(shipping.id)
    );

    if (!selectedFreight) {
      return res.status(400).json({
        error: "Essa opção de frete não está mais disponível. Calcule novamente."
      });
    }

    const freightPrice = Number(selectedFreight.preco);
    const freightCents = Math.round(freightPrice * 100);

    if (
      !Number.isFinite(freightPrice) ||
      freightPrice <= 0 ||
      !Number.isSafeInteger(freightCents)
    ) {
      throw new Error("O valor do frete retornou inválido.");
    }

    const freightName = [
      "Frete",
      selectedFreight.transportadora,
      selectedFreight.servico
    ].filter(Boolean).join(" — ");

    lineItems.push({
      price_data: {
        currency: "brl",
        product_data: {
          name: freightName
        },
        unit_amount: freightCents
      },
      quantity: 1
    });

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ui_mode: "embedded",
      return_url: "https://furanstreet.vercel.app/?pagamento=concluido",

      line_items: lineItems,

      customer_email: email,
      customer_creation: "always",

      billing_address_collection: "auto"
    });

    return res.status(200).json({
      client_secret: session.client_secret
    });

  } catch (error) {
    console.error("Erro no checkout:", error.message);

    return res.status(500).json({
      error: error.message || "Não foi possível iniciar o pagamento."
    });
  }
};
