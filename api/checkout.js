const Stripe = require("stripe");
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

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

  if (
    !process.env.STRIPE_SECRET_KEY ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY
  ) {
    return res.status(500).json({
      error: "Configuração do servidor incompleta."
    });
  }

  try {
    const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    );

    const items = req.body?.items;
    const customer = req.body?.customer;
    const shipping = req.body?.shipping;

    if (!Array.isArray(items) || items.length === 0) {
      return res.status(400).json({
        error: "Carrinho vazio."
      });
    }

    // Dados do cliente
    const name = String(customer?.name || "").trim();
    const email = String(customer?.email || "").trim();
    const cpf = String(customer?.cpf || "").replace(/\D/g, "");
    const phone = String(customer?.phone || "").trim();
    const cep = String(customer?.cep || "").replace(/\D/g, "");
    const address = String(customer?.address || "").trim();
    const number = String(customer?.number || "").trim();
    const complement = String(customer?.complement || "").trim();
    const neighborhood = String(customer?.neighborhood || "").trim();
    const city = String(customer?.city || "").trim();
    const state = String(customer?.state || "").trim().toUpperCase();

    if (!name || !phone || !address || !number ||
        !neighborhood || !city || !state) {
      return res.status(400).json({
        error: "Preencha todos os dados de entrega."
      });
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({
        error: "E-mail inválido."
      });
    }

    if (!/^\d{11}$/.test(cpf)) {
      return res.status(400).json({
        error: "Informe um CPF válido com 11 números."
      });
    }

    if (!/^\d{8}$/.test(cep)) {
      return res.status(400).json({
        error: "CEP inválido."
      });
    }

    if (!shipping || shipping.id == null) {
      return res.status(400).json({
        error: "Escolha uma opção de frete."
      });
    }

    // Validar produtos e calcular valores no servidor
    let subtotalCents = 0;

    const orderItems = items.map(item => {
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
        throw new Error("Selecione um tamanho válido.");
      }

      const price = product.prices[size];
      subtotalCents += price * quantity;

      return {
        id: Number(item.id),
        nome: product.name,
        tamanho: size,
        quantidade: quantity,
        preco_unitario: price,
        total: price * quantity
      };
    });

    const lineItems = orderItems.map(item => ({
      price_data: {
        currency: "brl",
        product_data: {
          name: `${item.nome} — Tam. ${item.tamanho}`
        },
        unit_amount: item.preco_unitario
      },
      quantity: item.quantidade
    }));

    // Atualizar cotação do Melhor Envio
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
      throw new Error("Não foi possível atualizar o frete.");
    }

    const selectedFreight = quoteData.fretes.find(
      freight => String(freight.id) === String(shipping.id)
    );

    if (!selectedFreight) {
      return res.status(400).json({
        error: "Frete indisponível. Calcule novamente."
      });
    }

    const freightPrice = Number(selectedFreight.preco);
    const freightCents = Math.round(freightPrice * 100);

    if (
      !Number.isFinite(freightPrice) ||
      freightPrice <= 0 ||
      !Number.isSafeInteger(freightCents)
    ) {
      throw new Error("Valor do frete inválido.");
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

    const totalCents = subtotalCents + freightCents;

    // Criar pedido no Supabase
    const codigo = "FR-" +
      crypto.randomBytes(4).toString("hex").toUpperCase();

    const { data: order, error: orderError } = await supabase
      .from("pedidos")
      .insert({
        codigo,
        status: "pendente",
        pagamento_status: "aguardando",

        cliente_nome: name,
        cliente_email: email,
        cliente_cpf: cpf,
        cliente_telefone: phone,

        cliente_cep: cep,
        cliente_endereco: address,
        cliente_numero: number,
        cliente_complemento: complement,
        cliente_bairro: neighborhood,
        cliente_cidade: city,
        cliente_estado: state,

        itens: orderItems,

        subtotal: subtotalCents,
        frete: freightCents,
        total: totalCents,

        frete_transportadora: selectedFreight.transportadora || null,
        frete_servico: selectedFreight.servico || null,
        frete_id: String(selectedFreight.id)
      })
      .select("id, codigo")
      .single();

    if (orderError) {
      throw orderError;
    }

    // Criar pagamento na Stripe
    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      ui_mode: "embedded",

      return_url: "https://furanstreet.vercel.app/?pagamento=concluido",

      line_items: lineItems,

      customer_email: email,
      customer_creation: "always",
      billing_address_collection: "auto",

      metadata: {
        order_id: String(order.id),
        order_codigo: order.codigo
      },

      payment_intent_data: {
        metadata: {
          order_id: String(order.id),
          order_codigo: order.codigo
        }
      }
    });

    // Associar sessão Stripe ao pedido
    const { error: updateError } = await supabase
      .from("pedidos")
      .update({
        stripe_session_id: session.id
      })
      .eq("id", order.id);

    if (updateError) {
      throw updateError;
    }

    return res.status(200).json({
      client_secret: session.client_secret
    });

  } catch (error) {
    console.error("ERRO NO CHECKOUT:", error);

    return res.status(500).json({
      error: "Não foi possível iniciar o pagamento."
    });
  }
};
