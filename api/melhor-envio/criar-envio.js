const { createClient } = require("@supabase/supabase-js");
const { verifySession } = require("../admin/_auth");

module.exports = async (req, res) => {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  if (!verifySession(req)) {
    return res.status(401).json({
      error: "Acesso não autorizado."
    });
  }

  try {
    const pedidoId = Number(req.body?.pedido_id);

    if (!Number.isSafeInteger(pedidoId) || pedidoId <= 0) {
      return res.status(400).json({
        error: "ID do pedido inválido."
      });
    }

    const requiredEnv = [
      "SUPABASE_URL",
      "SUPABASE_SECRET_KEY",
      "MELHORENVIO_USER_AGENT",
      "ME_FROM_NAME",
      "ME_FROM_DOCUMENT",
      "ME_FROM_EMAIL",
      "ME_FROM_PHONE",
      "ME_FROM_POSTAL_CODE",
      "ME_FROM_ADDRESS",
      "ME_FROM_NUMBER",
      "ME_FROM_DISTRICT",
      "ME_FROM_CITY"
    ];

    const missing = requiredEnv.filter(
      key => !process.env[key]
    );

    if (missing.length) {
      return res.status(500).json({
        error: "Variáveis de ambiente ausentes.",
        missing
      });
    }

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    );

    const { data: pedido, error: pedidoError } = await supabase
      .from("pedidos")
      .select("*")
      .eq("id", pedidoId)
      .maybeSingle();

    if (pedidoError) throw pedidoError;

    if (!pedido) {
      return res.status(404).json({
        error: "Pedido não encontrado."
      });
    }

    if (
      pedido.pagamento_status !== "pago" ||
      pedido.status !== "pago"
    ) {
      return res.status(400).json({
        error: "O pedido ainda não está pago."
      });
    }

    if (pedido.melhor_envio_cart_id) {
      return res.status(409).json({
        error: "Este pedido já foi enviado ao carrinho.",
        id: pedido.melhor_envio_cart_id
      });
    }

    const freteId = Number(pedido.frete_id);

    if (!Number.isInteger(freteId) || freteId <= 0) {
      return res.status(400).json({
        error: "Serviço de frete inválido."
      });
    }

    const itens = Array.isArray(pedido.itens)
      ? pedido.itens
      : [];

    if (!itens.length) {
      return res.status(400).json({
        error: "Pedido sem produtos."
      });
    }

    const products = itens.map(item => {
      const quantidade = Number(item.quantidade);
      const unitario = Number(item.preco_unitario);

      if (
        !item.nome ||
        !Number.isInteger(quantidade) ||
        quantidade <= 0 ||
        !Number.isFinite(unitario) ||
        unitario <= 0
      ) {
        throw new Error("Dados de produto inválidos.");
      }

      return {
        name: `${item.nome} - Tam. ${item.tamanho || "Único"}`,
        quantity: String(quantidade),
        unitary_value: (unitario / 100).toFixed(2)
      };
    });

    const totalProdutos = itens.reduce(
      (soma, item) => soma + Number(item.total || 0),
      0
    );

    const tokenResult = await supabase
      .from("melhor_envio_tokens")
      .select("access_token, expires_at")
      .limit(1)
      .maybeSingle();

    if (tokenResult.error) throw tokenResult.error;

    const token = tokenResult.data;

    if (!token?.access_token) {
      return res.status(401).json({
        error: "Melhor Envio não conectado."
      });
    }

    if (
      token.expires_at &&
      new Date(token.expires_at).getTime() <= Date.now()
    ) {
      return res.status(401).json({
        error: "Token expirado. Reconecte o Melhor Envio."
      });
    }

    const document = value =>
      String(value || "").replace(/\D/g, "");

    const payload = {
      service: freteId,

      from: {
        name: process.env.ME_FROM_NAME,
        email: process.env.ME_FROM_EMAIL,
        phone: document(process.env.ME_FROM_PHONE),
        document: document(process.env.ME_FROM_DOCUMENT),
        address: process.env.ME_FROM_ADDRESS,
        number: process.env.ME_FROM_NUMBER,
        district: process.env.ME_FROM_DISTRICT,
        city: process.env.ME_FROM_CITY,
        postal_code: document(process.env.ME_FROM_POSTAL_CODE),
        state_abbr: "MG"
      },

      to: {
        name: pedido.cliente_nome,
        email: pedido.cliente_email,
        phone: document(pedido.cliente_telefone),
        document: document(pedido.cliente_cpf),
        address: pedido.cliente_endereco,
        number: pedido.cliente_numero,
        complement: pedido.cliente_complemento || "",
        district: pedido.cliente_bairro,
        city: pedido.cliente_cidade,
        postal_code: document(pedido.cliente_cep),
        country_id: "BR",
        state_abbr: pedido.cliente_estado
      },

      products,

      volumes: [
        {
          width: 30,
          height: 8,
          length: 35,
          weight: 0.4
        }
      ],

      options: {
        platform: "FURAN",
        insurance_value: Number((totalProdutos / 100).toFixed(2)),
        receipt: false,
        own_hand: false,
        reverse: false,
        tags: [
          {
            tag: pedido.codigo,
            url: null
          }
        ]
      }
    };

    const response = await fetch(
      "https://sandbox.melhorenvio.com.br/api/v2/me/cart",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token.access_token}`,
          "User-Agent": process.env.MELHORENVIO_USER_AGENT
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(30000)
      }
    );

    const result = await response.json().catch(() => ({}));

    if (!response.ok) {
      console.error("ERRO MELHOR ENVIO:", response.status, result);

      return res.status(502).json({
        error: "Melhor Envio recusou a criação do envio.",
        status: response.status,
        detalhe: result
      });
    }

    const cartId = result.id;

    if (!cartId) {
      console.error("RESPOSTA SEM ID:", result);

      return res.status(502).json({
        error: "O Melhor Envio não retornou o ID do envio."
      });
    }

    const { error: updateError } = await supabase
      .from("pedidos")
      .update({
        melhor_envio_cart_id: String(cartId),
        melhor_envio_status: "no_carrinho"
      })
      .eq("id", pedidoId);

    if (updateError) {
      console.error("ERRO AO SALVAR ID:", updateError);

      return res.status(500).json({
        error: "Envio criado, mas não foi possível salvar no pedido.",
        id: String(cartId)
      });
    }

    return res.status(200).json({
      sucesso: true,
      mensagem: "Envio adicionado ao carrinho do Melhor Envio.",
      id: String(cartId)
    });

  } catch (error) {
    console.error("ERRO CRIAR ENVIO:", error);

    return res.status(500).json({
      error: error.message || "Erro interno ao criar envio."
    });
  }
};
