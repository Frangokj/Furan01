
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

    if (missing.length > 0) {
      throw new Error("Variáveis ausentes: " + missing.join(", "));
    }

    const { code, state, error } = req.query;

    if (error) {
      return res.status(400).send(
        "A autorização do Melhor Envio não foi concluída."
      );
    }

    if (!code || !state || typeof state !== "string") {
      return res.status(400).send(
        "Código ou estado de autorização ausente."
      );
    }

    const [payload, receivedSignature] = state.split(".");

    if (!payload || !receivedSignature) {
      return res.status(400).send("Estado inválido.");
    }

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
      return res.status(400).send("Assinatura inválida.");
    }

    const stateData = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );

    const age = Date.now() - stateData.timestamp;

    if (
      !stateData.timestamp ||
      age < -60000 ||
      age > 10 * 60 * 1000
    ) {
      return res.status(400).send(
        "A autorização expirou. Tente novamente."
      );
    }

    const tokenResponse = await fetch(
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
          code: String(code)
        })
      }
    );

    const tokenData = await tokenResponse.json();

    if (!tokenResponse.ok || !tokenData.access_token) {
      console.error(
        "Erro ao obter token:",
        tokenData.error || tokenResponse.status
      );

      return res.status(502).send(
        "Não foi possível obter o token do Melhor Envio."
      );
    }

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
      throw searchError;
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
      throw saveResult.error;
    }

    return res.redirect(
      302,
      "/?melhor_envio=conectado"
    );

  } catch (err) {
    console.error("Erro no callback:", err.message);

    return res.status(500).send(
      "Erro ao concluir a conexão com o Melhor Envio."
    );
  }
};
