
const crypto = require("crypto");

module.exports = (req, res) => {
  if (req.method !== "GET") {
    return res.status(405).json({
      error: "Método não permitido."
    });
  }

  const clientId = process.env.MELHORENVIO_SANDBOX_CLIENT_ID;
  const clientSecret = process.env.MELHORENVIO_SANDBOX_CLIENT_SECRET;

  const callback =
    "https://furanstreet.vercel.app/api/melhor-envio/callback";

  if (!clientId || !clientSecret) {
    return res.status(500).json({
      error: "Credenciais do Sandbox não configuradas."
    });
  }

  try {
    const payload = Buffer.from(
      JSON.stringify({
        timestamp: Date.now(),
        nonce: crypto.randomBytes(16).toString("hex")
      })
    ).toString("base64url");

    const signature = crypto
      .createHmac("sha256", clientSecret)
      .update(payload)
      .digest("base64url");

    const state = `${payload}.${signature}`;

    const authorizationURL = new URL(
      "https://sandbox.melhorenvio.com.br/oauth/authorize"
    );

    authorizationURL.searchParams.set("client_id", clientId);
    authorizationURL.searchParams.set("redirect_uri", callback);
    authorizationURL.searchParams.set("response_type", "code");
    authorizationURL.searchParams.set("state", state);

    // Permissões necessárias para etiquetas oficiais
    const scopes = [
      "ecommerce-shipping",
      "shipping-calculate",
      "cart-read",
      "cart-write",
      "shipping-checkout",
      "shipping-generate",
      "shipping-print",
      "orders-read"
    ];

    authorizationURL.searchParams.set(
      "scope",
      scopes.join(" ")
    );

    return res.redirect(authorizationURL.toString());

  } catch (error) {
    console.error("Erro na autorização:", error.message);

    return res.status(500).json({
      error: "Não foi possível iniciar a autorização."
    });
  }
};
