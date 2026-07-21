// ============================================================
//  SERVIDOR NODE BASICO COM IA
//  Objetivo de estudo: entender como um back-end Node funciona.
//  Rode com:  npm start   (ou npm run dev para reiniciar sozinho)
// ============================================================

import "dotenv/config";
import express from "express";

// 1) Criamos a "aplicacao". O `app` e o objeto central do Express:
//    e nele que registramos as rotas e as configuracoes.
const app = express();

// 2) Middleware = uma funcao que roda ANTES das suas rotas, em cada
//    requisicao. Este aqui le o corpo (body) das requisicoes que chegam
//    em formato JSON e transforma numa variavel JavaScript (req.body).
app.use(express.json());

// 3) Servir arquivos estaticos (o front-end de teste em /public), com
//    cache leve para os assets ficarem rapidos em visitas repetidas.
app.use(express.static("public", { maxAge: "1h" }));

// A chave da IA vem de uma variavel de ambiente, NUNCA escrita no codigo.
// Coloque num arquivo .env (veja .env.example) ou exporte no terminal:
//    export OPENROUTER_API_KEY="sua-chave"   (Linux/Mac)
//    set OPENROUTER_API_KEY=sua-chave        (Windows cmd)
const API_KEY = process.env.OPENROUTER_API_KEY;
const MODEL = process.env.MODEL || "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free";
const MAX_MESSAGE_LENGTH = 4000;
const REQUEST_TIMEOUT_MS = 20_000;

// ------------------------------------------------------------
//  O QUE E UM "ENDPOINT"?
//  Um endpoint e um "endereco" do seu servidor que aceita um tipo
//  de requisicao (GET, POST...) e devolve uma resposta. Por exemplo,
//  o endereco POST /chat abaixo e UM endpoint: quem quiser conversar
//  com a IA manda um POST para /chat com uma mensagem, e recebe de
//  volta a resposta da IA. Cada rota que voce cria = um novo endpoint.
// ------------------------------------------------------------

// ENDPOINT 1: um "ping" para testar se o servidor esta vivo.
app.get("/api/health", (req, res) => {
  res.json({ ok: true, message: "Servidor no ar!", configured: Boolean(API_KEY) });
});

// ENDPOINT 2: o chat com IA. Recebe { "message": "..." } e devolve
// { "reply": "..." } com a resposta do modelo.
app.post("/chat", async (req, res) => {
  try {
    const { message } = req.body ?? {};

    // Validacao basica: se nao veio mensagem valida, respondemos com erro 400.
    if (!message || typeof message !== "string" || !message.trim()) {
      return res.status(400).json({ error: "Campo 'message' e obrigatorio." });
    }

    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        error: `Mensagem muito longa (maximo de ${MAX_MESSAGE_LENGTH} caracteres).`,
      });
    }

    if (!API_KEY || API_KEY === "sua-chave-aqui") {
      return res.status(500).json({
        error:
          "OPENROUTER_API_KEY nao configurada. Abra o arquivo .env e troque 'sua-chave-aqui' pela sua chave real da OpenRouter (comeca com 'sk-or-v1-'). Pegue uma em https://openrouter.ai/keys",
      });
    }

    // Chamamos a API da IA com um timeout, para nao deixar a requisicao
    // pendurada para sempre se a API externa nao responder.
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    let resposta;
    try {
      resposta = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
          "HTTP-Referer": "http://localhost:3000",
          "X-Title": "Node AI Basico",
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [{ role: "user", content: message.trim() }],
        }),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeout);
    }

    if (!resposta.ok) {
      const detalhe = await resposta.text();
      console.error(`OpenRouter respondeu ${resposta.status} ${resposta.statusText}:`, detalhe);
      return res.status(502).json({
        error: "Erro na API da IA",
        status: resposta.status,
        detalhe,
      });
    }

    const dados = await resposta.json();
    const reply = dados.choices?.[0]?.message?.content ?? "(sem resposta)";

    res.json({ reply });
  } catch (erro) {
    if (erro.name === "AbortError") {
      return res.status(504).json({ error: "A IA demorou demais para responder. Tente novamente." });
    }
    console.error(erro);
    res.status(500).json({ error: "Algo deu errado no servidor." });
  }
});

// ENDPOINT desconhecido -> 404 em JSON (em vez do HTML padrao do Express).
app.use((req, res) => {
  res.status(404).json({ error: "Rota nao encontrada." });
});

// Handler de erro global: qualquer erro nao tratado cai aqui.
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: "Erro interno do servidor." });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Servidor rodando em http://localhost:${PORT}`);
  if (!API_KEY) {
    console.warn("Aviso: OPENROUTER_API_KEY nao definida. O endpoint /chat vai retornar erro ate voce configurar.");
  }
});
