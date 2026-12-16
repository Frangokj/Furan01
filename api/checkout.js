
// Don't put any keys in code. See https://docs.stripe.com/keys-best-practices.
// Find your keys at https://dashboard.stripe.com/apikeys.

const stripe = require("stripe")(process.env.STRIPE_SECRET_KEY);

const PRODUCTS = {
  1: {
    name: "Pomba Gira — Gótico Streetwear",
    price: 8990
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
      error: "A chave da Stripe não está configurada no servidor."
    });
  }

  try {
    const items = req.body?.items;
    const customer = req.body?.customer;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: "Carrinho vazio."
      });
    }

    const lineItems = items.map(item => {
      const product = PRODUCTS[item.id];
      const quantity = Number(item.quantity);

      if (
        !product ||
        !Number.isInteger(quantity) ||
        quantity < 1 ||
        quantity > 20
      ) {
        throw new Error("Produto ou quantidade inválida.");
      }

      return {
        price_data: {
          currency: "brl",
          product_data: {
            name: product.name
          },
          unit_amount: product.price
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

    const session = await stripe.checkout.sessions.create({
      line_items: lineItems,

      customer_email: email,
      customer_creation: "always",

      billing_address_collection: "auto",

      name_collection: {
        individual: {
          enabled: true,
          optional: true
        }
      },

      saved_payment_method_options: {
        payment_method_save: "enabled"
      },

      mode: "payment",
      ui_mode: "form",

      integration_identifier: "custom_embedded_web_0001"
    });

    return res.status(200).json({
      client_secret: session.client_secret
    });

  } catch (error) {
    console.error("Erro no checkout:", error.message);

    return res.status(500).json({
      error: "Não foi possível iniciar o pagamento."
    });
  }
};
