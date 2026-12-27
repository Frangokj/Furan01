
const { createClient } = require("@supabase/supabase-js");

module.exports = async (req, res) => {
  if (req.method !== "POST") {
    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  try {
    const cep = String(req.body?.cep || "").replace(/\D/g, "");

    if (!/^\d{8}$/.test(cep)) {
      return res.status(400).json({
        error: "CEP inválido."
      });
    }

    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    );

    const { data: token, error: dbError } = await supabase
      .from("melhor_envio_tokens")
      .select("access_token, expires_at")
      .limit(1)
      .maybeSingle();

    if (dbError) throw dbError;

    if (!token?.access_token) {
      return res.status(401).json({
        error: "Melhor Envio não está conectado."
      });
    }

    if (
      token.expires_at &&
      new Date(token.expires_at).getTime() <= Date.now()
    ) {
      return res.status(401).json({
        error: "Token expirado. Precisamos renovar a conexão."
      });
    }

    const userAgent = process.env.MELHORENVIO_USER_AGENT;

    if (!userAgent) {
      throw new Error("User-Agent não configurado.");
    }

    let response;

    try {
      response = await fetch(
        "https://sandbox.melhorenvio.com.br/api/v2/me/shipment/calculate",
        {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": `Bearer ${token.access_token}`,
            "User-Agent": userAgent
          },
          body: JSON.stringify({
            from: {
              postal_code: "39705000"
            },
            to: {
              postal_code: cep
            },
            volumes: [
              {
                width: 30,
                height: 8,
                length: 35,
                weight: 0.4,
                insurance: 89.90
              }
            ],
            options: {
              receipt: false,
              own_hand: false
            }
          }),
          signal: AbortSignal.timeout(20000)
        }
      );
    } catch (fetchError) {
      console.error("FALHA NA CONEXÃO COM MELHOR ENVIO:", {
        name: fetchError.name,
        message: fetchError.message,
        cause: fetchError.cause?.message,
        code: fetchError.cause?.code
      });

      return res.status(502).json({
        error: "Falha na conexão com o Melhor Envio.",
        detalhe: fetchError.cause?.code || fetchError.message
      });
    }

    const result = await response.json();

    if (!response.ok) {
      console.error(
        "ERRO RETORNADO PELO MELHOR ENVIO:",
        response.status,
        JSON.stringify(result)
      );

      return res.status(502).json({
        error: "O Melhor Envio não conseguiu calcular o frete.",
        status: response.status
      });
    }

    const fretes = Array.isArray(result)
      ? result
          .filter(item => !item.error)
          .map(item => ({
            id: item.id,
            transportadora: item.company?.name,
            servico: item.name,
            preco: item.custom_price ?? item.price,
            prazo: item.custom_delivery_time ?? item.delivery_time
          }))
      : [];

    return res.status(200).json({
      sucesso: true,
      fretes
    });

  } catch (error) {
    console.error("ERRO COMPLETO NA COTACAO:", {
      name: error.name,
      message: error.message,
      cause: error.cause?.message,
      code: error.cause?.code,
      stack: error.stack
    });

    return res.status(500).json({
      error: "Erro interno ao calcular o frete."
    });
  }
};
