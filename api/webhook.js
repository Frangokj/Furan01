const Stripe = require("stripe");
const { createClient } = require("@supabase/supabase-js");

const stripe = Stripe(process.env.STRIPE_SECRET_KEY);

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY
);

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).send("Método não permitido.");
  }

  if (
    !process.env.STRIPE_WEBHOOK_SECRET ||
    !process.env.STRIPE_SECRET_KEY ||
    !process.env.SUPABASE_URL ||
    !process.env.SUPABASE_SECRET_KEY
  ) {
    return res.status(500).send("Configuração incompleta.");
  }

  let rawBody = Buffer.alloc(0);

  try {
    // Receber o corpo original para validar a assinatura
    for await (const chunk of req) {
      rawBody = Buffer.concat([rawBody, chunk]);

      if (rawBody.length > 1024 * 1024) {
        return res.status(413).send("Requisição muito grande.");
      }
    }

    const signature = req.headers["stripe-signature"];

    if (!signature) {
      return res.status(400).send("Assinatura ausente.");
    }

    // Validar se o evento realmente veio da Stripe
    const event = stripe.webhooks.constructEvent(
      rawBody,
      signature,
      process.env.STRIPE_WEBHOOK_SECRET
    );

    const session = event.data.object;

    // Eventos de checkout
    const supportedEvents = [
      "checkout.session.completed",
      "checkout.session.async_payment_succeeded",
      "checkout.session.async_payment_failed",
      "checkout.session.expired"
    ];

    if (!supportedEvents.includes(event.type)) {
      return res.status(200).json({
        recebido: true,
        ignorado: true
      });
    }

    const orderId = session.metadata?.order_id;

    if (!orderId || !/^\d+$/.test(String(orderId))) {
      console.error("Pedido não identificado:", session.id);

      return res.status(400).send("Pedido não identificado.");
    }

    let updateData;

    if (
      event.type === "checkout.session.completed" ||
      event.type === "checkout.session.async_payment_succeeded"
    ) {
      // Só marcar como pago se a Stripe confirmar
      if (session.payment_status !== "paid") {
        return res.status(200).json({
          recebido: true,
          aguardando_pagamento: true
        });
      }

      updateData = {
        status: "pago",
        pagamento_status: "pago"
      };

    } else if (
      event.type === "checkout.session.async_payment_failed"
    ) {
      updateData = {
        pagamento_status: "falhou"
      };

    } else if (
      event.type === "checkout.session.expired"
    ) {
      updateData = {
        status: "cancelado",
        pagamento_status: "expirado"
      };
    }

    // Atualizar somente o pedido relacionado à sessão Stripe
    const { data, error } = await supabase
      .from("pedidos")
      .update(updateData)
      .eq("id", Number(orderId))
      .eq("stripe_session_id", session.id)
      .select("id");

    if (error) {
      console.error("ERRO AO ATUALIZAR PEDIDO:", error);
      return res.status(500).send("Erro ao atualizar pedido.");
    }

    if (!data || data.length === 0) {
      console.error("Pedido não encontrado:", orderId, session.id);
      return res.status(404).send("Pedido não encontrado.");
    }

    console.log("PEDIDO ATUALIZADO:", {
      pedido: orderId,
      evento: event.type,
      status: updateData.status || updateData.pagamento_status
    });

    return res.status(200).json({
      recebido: true,
      atualizado: true
    });

  } catch (error) {
    console.error("ERRO NO WEBHOOK:", error.message);

    return res.status(400).send(
      "Não foi possível validar ou processar o webhook."
    );
  }
};

// A Stripe precisa do corpo original da requisição
module.exports.config = {
  api: {
    bodyParser: false
  }
};
