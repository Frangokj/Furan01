
const crypto = require("crypto");
const { createClient } = require("@supabase/supabase-js");

const CALLBACK =
  "https://furanstreet.vercel.app/api/melhor-envio/callback";

module.exports = async (req, res) => {
  if (req.method !== "GET") {
    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  try {
    const clientId = process.env.MELHORENVIO_SANDBOX_CLIENT_ID;
    const clientSecret = process.env.MELHORENVIO_SANDBOX_CLIENT_SECRET;
    const userAgent = process.env.MELHORENVIO_USER_AGENT;

    const missing = [];

    if (!clientId) missing.push("MELHORENVIO_SANDBOX_CLIENT_ID");
    if (!clientSecret) missing.push("MELHORENVIO_SANDBOX_CLIENT_SECRET");
    if (!userAgent) missing.push("MELHORENVIO_USER_AGENT");
    if (!process.env.SUPABASE_URL) missing.push("SUPABASE_URL");
    if (!process.env.SUPABASE_SECRET_KEY) missing.push("SUPABASE_SECRET_KEY");

    if (missing.length) {
      throw new Error("Variáveis ausentes: " + missing.join(", "));
    }

    const { code, state, error } = req.query;

    if (error) {
      console.error("AUTORIZAÇÃO RECUSADA:", error);

      return res.status(400).send(
        "O Melhor Envio recusou a autorização. Verifique as permissões."
      );
    }

    if (
      typeof code !== "string" ||
      typeof state !== "string"
    ) {
      return res.status(400).send(
        "Código ou estado de autorização ausente."
      );
    }

    // Validar assinatura do state
    const parts = state.split(".");

    if (parts.length !== 2) {
      return res.status(400).send("Estado inválido.");
    }

    const [payload, receivedSignature] = parts;

    const expectedSignature = crypto
      .createHmac("sha256", clientSecret)
      .update(payload)
      .digest("base64url");

    const received = Buffer.from(receivedSignature);
    const expected = Buffer.from(expectedSignature);

    if (
      received.length !== expected.length ||
      !crypto.timingSafeEqual(received, expected)
    ) {
      console.error("CALLBACK: assinatura do state inválida.");

      return res.status(400).send(
        "Assinatura inválida. Confira a configuração da autorização."
      );
    }

    // Validar conteúdo do state
    let stateData;

    try {
      stateData = JSON.parse(
        Buffer.from(payload, "base64url").toString("utf8")
      );
    } catch {
      return res.status(400).send("Conteúdo do state inválido.");
    }

    const age = Date.now() - Number(stateData.timestamp);

    if (
      !stateData.timestamp ||
      !Number.isFinite(age) ||
      age < -60000 ||
      age > 10 * 60 * 1000
    ) {
      return res.status(400).send(
        "A autorização expirou. Inicie a conexão novamente."
      );
    }

    // Trocar código de autorização por token
    let tokenResponse;
    let tokenText;

    try {
      tokenResponse = await fetch(
        "https://sandbox.melhorenvio.com.br/oauth/token",
        {
          method: "POST",
          headers: {
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": userAgent
          },
          body: new URLSearchParams({
            grant_type: "authorization_code",
            client_id: clientId,
            client_secret: clientSecret,
            redirect_uri: CALLBACK,
            code
          }),
          signal: AbortSignal.timeout(20000)
        }
      );

      tokenText = await tokenResponse.text();

    } catch (fetchError) {
      console.error("FALHA NA CONEXÃO DO TOKEN:", {
        message: fetchError.message,
        cause: fetchError.cause?.message,
        code: fetchError.cause?.code
      });

      throw new Error("Falha de conexão ao solicitar token.");
    }

    let tokenData;

    try {
      tokenData = JSON.parse(tokenText);
    } catch {
      console.error(
        "RESPOSTA INVÁLIDA DO TOKEN:",
        tokenResponse.status
      );

      throw new Error("O Melhor Envio retornou uma resposta inválida.");
    }

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error("ERRO NA TROCA DO TOKEN:", {
        status: tokenResponse.status,
        error: tokenData.error,
        description: tokenData.error_description
      });

      throw new Error(
        "Falha ao obter token. HTTP " + tokenResponse.status +
        ". " + (tokenData.error_description || tokenData.error || "Confira Client ID, Secret e Callback.")
      );
    }

    // Conectar ao Supabase
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    );

    const expiresAt = new Date(
      Date.now() + Number(tokenData.expires_in || 2592000) * 1000
    ).toISOString();

    const tokens = {
      access_token: tokenData.access_token,
      refresh_token: tokenData.refresh_token,
      expires_at: expiresAt,
      updated_at: new Date().toISOString()
    };

    const { data: existing, error: searchError } = await supabase
      .from("melhor_envio_tokens")
      .select("id")
      .limit(1)
      .maybeSingle();

    if (searchError) {
      console.error("ERRO AO CONSULTAR SUPABASE:", searchError.message);
      throw new Error("Não foi possível consultar os tokens no banco.");
    }

    const saveResult = existing
      ? await supabase
          .from("melhor_envio_tokens")
          .update(tokens)
          .eq("id", existing.id)
      : await supabase
          .from("melhor_envio_tokens")
          .insert(tokens);

    if (saveResult.error) {
      console.error("ERRO AO SALVAR TOKEN:", saveResult.error.message);
      throw new Error("Não foi possível salvar o token no banco.");
    }

    console.log("MELHOR ENVIO CONECTADO COM SUCESSO.");

    return res.redirect(302, "/?melhor_envio=conectado");

  } catch (err) {
    console.error("ERRO NO CALLBACK:", err.message);

    return res.status(500).send(
      "Erro ao concluir a conexão: " + err.message
    );
  }
};
