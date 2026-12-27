const { createClient } = require("@supabase/supabase-js");

module.exports = async (req, res) => {
  try {
    const supabase = createClient(
      process.env.SUPABASE_URL,
      process.env.SUPABASE_SECRET_KEY
    );

    const { data, error } = await supabase
      .from("melhor_envio_tokens")
      .select("id")
      .limit(1);

    if (error) throw error;

    return res.status(200).json({
      sucesso: true,
      mensagem: "Supabase conectado!",
      registros: data.length
    });

  } catch (error) {
    console.error("TESTE SUPABASE:", error);

    return res.status(500).json({
      sucesso: false,
      erro: error.message
    });
  }
};
