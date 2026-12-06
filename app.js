(() => {
  "use strict";

  const input = document.getElementById("content-input");
  const imageInput = document.getElementById("image-input");
  const analyzeButton = document.getElementById("analyze-button");
  const prePixButton = document.getElementById("pre-pix-button");
  const voiceButton = document.getElementById("voice-button");
  const voiceStatus = document.getElementById("voice-status");
  const loadingStatus = document.getElementById("loading-status");
  const readerStatus = document.getElementById("reader-status");
  const speechRateSelect = document.getElementById("speech-rate");
  const resultSection = document.getElementById("result-section");
  const resultHeading = document.getElementById("result-heading");
  const resultContent = document.getElementById("result-content");
  const fileName = document.getElementById("file-name");
  const externalDialog = document.getElementById("external-dialog");
  const externalConfirm = document.getElementById("external-confirm");
  const speech = window.speechSynthesis;
  let latestSpokenResult = "";
  let recognition = null;
  let busy = false;
  let readerIndex = -1;
  let dedicatedPrePix = false;
  let activeGuideButton = null;
  let speechRate = 1;

  const initialGuidance = "Olá. Sou a ELLA. Você pode colar ou ditar uma mensagem, escolher uma imagem ou compartilhar conteúdo para analisar. Diga analisar, repetir, parar, ajuda ou denúncia; qualquer outra fala será escrita no campo para você revisar. Use os controles de leitura para ouvir e percorrer a tela. Suas mensagens e imagens são analisadas neste aparelho. Em perigo imediato, ligue 190. Para apoio à mulher, ligue 180.";

  try {
    const savedSpeechRate = window.localStorage.getItem("ella-speech-rate");
    if (["0.8", "1", "1.2"].includes(savedSpeechRate)) {
      speechRate = Number(savedSpeechRate);
      speechRateSelect.value = savedSpeechRate;
    } else {
      speechRate = Number(speechRateSelect.value) || 1;
    }
  } catch (error) {
    speechRate = Number(speechRateSelect.value) || 1;
    console.warn("A preferência de velocidade da fala não pôde ser carregada.", error);
  }

  const examples = {
    pix: "Comprovante: Pix Agendado. Agendamento concluído. Será creditado amanhã.",
    bank: "Sua conta será bloqueada hoje. Atualize seu token e informe sua senha: http://nubank-seguranca.example.com/validar",
    threat: "Tenho prints seus. Se você não fizer o que eu pedi, vou vazar suas fotos e mandar para sua família. Sei onde você está. Abra este rastreador: https://grabify.link/abc",
    "pre-pix": "Revisão do Pix. Confira os dados da transferência antes de confirmar.\nPara: Ana Costa\nInstituição: Banco Inter\nValor: R$ 125,90\nChave Pix: ***.***.***-42"
  };

  const bankGuides = {
    pix: "Para fazer um Pix com leitor de tela, abra o aplicativo oficial do seu banco. Use os gestos de varredura do TalkBack ou VoiceOver para ouvir os controles até encontrar Pix. Escolha a opção e informe a chave da pessoa com calma. Digite o valor e confira os números. Na tela final de resumo, pare antes de digitar a senha. Faça uma captura dessa tela e compartilhe com a ELLA, ou escolha a imagem no botão Conferir destinatário e valor antes do Pix. Ouça o nome e o valor identificados. Só continue no aplicativo oficial se os dados estiverem corretos. A ELLA não envia nem confirma o Pix e nunca precisa da sua senha.",
    balance: "Para consultar seu saldo e extrato, abra o aplicativo oficial do banco e use os gestos de varredura do TalkBack ou VoiceOver para ouvir a tela. Procure Saldo ou Extrato e abra a opção com calma. Se encontrar um botão sem rótulo, não adivinhe: volte e procure o atendimento oficial do banco. Um comprovante recebido como imagem pode ser compartilhado com a ELLA para leitura no aparelho. Nunca aceite ajuda de estranhos nem entregue seu celular desbloqueado.",
    protect: "Nunca informe sua senha, código de segurança ou código recebido por mensagem de texto em uma ligação ou em um link de WhatsApp. O banco não precisa desses dados para cancelar uma cobrança. Para conferir um boleto, verifique os dados pelo aplicativo oficial antes de pagar e não confie apenas no nome ou no logotipo. Um comprovante marcado Pix Agendado não garante que o dinheiro entrou: confira o saldo e o extrato da sua própria conta."
  };

  const firstStepsGuides = {
    "screen-reader": "Para ativar o leitor de tela sem precisar enxergar: no Android, segure os dois botões de volume ao mesmo tempo por três segundos para ligar o TalkBack. No iPhone, pressione o botão lateral e peça para a Siri: Ativar VoiceOver. Com ele ligado, deslize o dedo pela tela para ouvir o que está embaixo e dê dois toques rápidos para abrir.",
    "bank-security": "Durante a adaptação, nunca entregue seu celular desbloqueado nem dite sua senha bancária para outras pessoas. Ative o desbloqueio por digital ou reconhecimento facial no aplicativo do seu banco e use a conferência antes do Pix aqui na ELLA para conferir valores e destinatários sozinha.",
    rehabilitation: "Você não precisa passar por essa mudança sozinha. Procure uma Unidade Básica de Saúde para solicitar encaminhamento gratuito aos Centros Especializados em Reabilitação do SUS. Você também pode buscar apoio gratuito na Fundação Dorina Nowill, no Instituto Benjamin Constant e, em qualquer situação de ameaça ou controle, ligar gratuitamente para o 180."
  };

  const officialDomains = {
    nubank: ["nubank.com.br"],
    caixa: ["caixa.gov.br"],
    itau: ["itau.com.br"],
    bradesco: ["bradesco.com.br"],
    santander: ["santander.com.br"],
    "banco do brasil": ["bb.com.br"],
    correios: ["correios.com.br", "correios.gov.br"],
    gov: ["gov.br"]
  };
  const officialPixDomains = [
    "nubank.com.br", "caixa.gov.br", "itau.com.br", "bradesco.com.br",
    "santander.com.br", "bb.com.br", "bcb.gov.br"
  ];
  const brandAliases = {
    "banco do brasil": ["bancodobrasil", "bb"]
  };

  const scamRules = [
    {
      pattern: /\bpix\s+agendad[oa]\b|\bagendamento\s+(?:foi\s+)?conclu[ií]d[oa]\b|\bser[aá]\s+creditad[oa]\b/i,
      title: "O texto indica um Pix agendado",
      explanation: "Um agendamento não confirma que o dinheiro chegou. A outra pessoa pode cancelar ou o pagamento pode não acontecer. Confira o saldo e o extrato no aplicativo oficial do seu banco antes de entregar algo."
    },
    {
      pattern: /\b(?:sua\s+conta\s+ser[aá]\s+bloquead[ao]|atualize\s+seu\s+token|clique\s+para\s+resgatar|informe\s+(?:a\s+)?sua\s+senha|boleto\s+vencido\s+com\s+desconto)\b/i,
      title: "Há um pedido sensível com pressão ou urgência",
      explanation: "Mensagens que ameaçam bloquear a conta, oferecem resgate ou pedem senha e código podem tentar roubar seu acesso ou seu dinheiro. Não responda nem abra o link. Procure o banco pelo aplicativo ou telefone que você já conhece."
    },
    {
      pattern: /\b(?:senha|token|c[oó]digo\s+de\s+seguran[cç]a)\b/i,
      title: "A mensagem menciona dados de acesso",
      explanation: "Senha, token e códigos de segurança são pessoais. Não os envie em mensagem nem os informe em páginas abertas por um link recebido. Confirme qualquer pedido diretamente com a instituição."
    },
  ];

  const violenceRules = [
    {
      pattern: /\b(?:vou\s+vazar\s+(?:suas\s+)?fotos|tenho\s+prints\s+seus|vou\s+mandar\s+(?:isso\s+)?para\s+(?:a\s+)?sua\s+fam[ií]lia|se\s+voc[eê]\s+n[aã]o\s+fizer)\b/i,
      title: "Há sinais de chantagem ou ameaça de exposição",
      explanation: "Ameaçar divulgar imagens ou mensagens para obrigar você a fazer algo é uma forma de violência. Você não precisa negociar sozinha. Se for seguro, guarde provas, evite responder e procure apoio de alguém de confiança ou dos canais abaixo."
    },
    {
      pattern: /\b(?:sei\s+onde\s+voc[eê]\s+est[aá]|instale\s+esse\s+aplicativo\s+para\s+eu\s+ver|estou\s+te\s+seguindo|vou\s+te\s+encontrar)\b/i,
      title: "Há sinais de perseguição ou intimidação",
      explanation: "Essas frases podem indicar tentativa de controlar seus passos ou causar medo. Se você se sentir em perigo, vá para um lugar seguro e peça ajuda a alguém de confiança. Em emergência, ligue 190."
    },
    {
      pattern: /\b(?:vou\s+te\s+machucar|voc[eê]\s+vai\s+se\s+arrepender|vou\s+acabar\s+com\s+voc[eê]|amea[cç]a)\b/i,
      title: "Há sinais de ameaça",
      explanation: "Ameaças devem ser levadas a sério. Se puder fazer isso sem se colocar em risco, guarde a mensagem e procure apoio. Em perigo imediato, ligue para a Polícia Militar pelo 190."
    }
  ];

  function normalize(value) {
    return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  }

  function getLabeledValue(text, pattern) {
    const lines = text.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    const otherLabel = /^(?:valor|institui[cç][aã]o|banco|destinat[aá]rio|recebedor|para|nome|chave|cpf|cnpj|documento|ag[eê]ncia|conta)\b/i;

    for (let index = 0; index < lines.length; index += 1) {
      if (/origem/i.test(lines[index])) continue;
      const match = lines[index].match(pattern);
      if (!match) continue;
      let value = match[1].trim();
      const labelOnly = /^(?:valor|institui[cç][aã]o|banco|destinat[aá]rio|recebedor|para|nome|chave|cpf|cnpj|documento|ag[eê]ncia|conta)\s*[:\-–—]?$/i;
      if (!value || labelOnly.test(value)) {
        const nextLine = lines.slice(index + 1).find((line) =>
          (!otherLabel.test(line) || pattern.test(line)) && !/^R\$\s*/i.test(line)
        );
        value = nextLine || "";
      }
      value = value
        .replace(/\s+(?:valor|institui[cç][aã]o|banco|chave\s+pix|cpf|cnpj)\s*[:\-–—].*$/i, "")
        .trim();
      if (/^(?:n[aã]o identificado|n[aã]o informado|n[aã]o vis[ií]vel|n\/a|[-–—])$/i.test(value)) continue;
      if (value) return value;
    }
    return null;
  }

  function maskPersonalPixKey(value) {
    if (!value || value.includes("*")) return value;
    const compact = value.replace(/\s/g, "");
    const digits = compact.replace(/\D/g, "");
    if (digits.length === 11 && /^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/.test(compact)) {
      return `***.***.***-${digits.slice(-2)}`;
    }
    if (digits.length === 14 && /^\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}$/.test(compact)) {
      return `**.***.***/****-${digits.slice(-2)}`;
    }
    return value;
  }

  function analisarPrePix(textoExtraido) {
    const amountMatch = textoExtraido.match(/R\$\s*([0-9][0-9.,]*)/i);
    const rawKey = getLabeledValue(
      textoExtraido,
      /^(?:chave(?:\s+pix)?|cpf(?:\s*\/\s*cnpj)?|cnpj|documento)\s*(?::|[-–—])?\s*(.*)$/i
    );
    const explicitInstitution = getLabeledValue(
      textoExtraido,
      /^(?:institui[cç][aã]o(?:\s+(?:de\s+)?destino)?|banco(?:\s+(?:de\s+)?destino)?)\s*(?::|[-–—])?\s*(.*)$/i
    );
    const knownNames = [
      /\bBanco\s+do\s+Brasil\b/i,
      /\bCaixa(?:\s+Econ[oô]mica(?:\s+Federal)?)?\b/i,
      /\bNubank\b/i,
      /\bIta[uú]\b/i,
      /\bBradesco\b/i,
      /\bSantander\b/i,
      /\bInter\b/i,
      /\bPicPay\b/i,
      /\bMercado\s+Pago\b/i
    ];
    const knownInstitution = textoExtraido.split(/\r?\n/)
      .filter((line) =>
        !/origem/i.test(line) &&
        !/^(?:para|destinat[aá]rio|recebedor|nome|valor|chave|cpf|cnpj|documento)\b/i.test(line)
      )
      .map((line) => knownNames.map((pattern) => line.match(pattern)).find(Boolean))
      .find(Boolean);
    const recipient = getLabeledValue(
      textoExtraido,
      /^(?:para|destinat[aá]rio|recebedor|nome(?:\s+do\s+destinat[aá]rio)?)\b\s*(?::|[-–—])?\s*(.*)$/i
    );

    return {
      amount: amountMatch ? `R$ ${amountMatch[1].replace(/[.,]+$/, "")}` : null,
      recipient,
      institution: explicitInstitution || (knownInstitution ? knownInstitution[0] : null),
      pixKey: maskPersonalPixKey(rawKey)
    };
  }

  function isPrePixReview(text) {
    const normalized = normalize(text);
    if (!/\bpix\b/.test(normalized)) return false;
    const reviewMarker = /\b(?:revisao|resumo|confira(?:m)? os dados|revise(?:m)? os dados|confirmar transferencia|confirmacao|tela final)\b/.test(normalized);
    const destinationAndAmount = /\b(?:para|destinatario|recebedor)\b/.test(normalized) && (/\bvalor\b/.test(normalized) || /r\$/.test(normalized));
    return reviewMarker || destinationAndAmount;
  }

  function extractUrls(text) {
    const matches = text.match(/(?:https?:\/\/|www\.)[^\s<>"']+|(?<![@\w])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+(?:com|org|net|br|gov|app|info|io)(?:\.[a-z]{2,})?(?:\/[^\s<>"']*)?/gi) || [];
    return [...new Set(matches.map((item) => item.replace(/[),.;!?]+$/, "")))];
  }

  function safeUrl(raw) {
    try {
      return new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    } catch {
      return null;
    }
  }

  function isOfficialDomain(host, domain) {
    return host === domain || host.endsWith(`.${domain}`);
  }

  function analyzeUrl(raw) {
    const parsed = safeUrl(raw);
    if (!parsed) return [];
    const host = parsed.hostname.toLowerCase().replace(/\.$/, "");
    const normalizedHost = normalize(host);
    const findings = [];
    const shorteners = ["bit.ly", "tinyurl.com", "is.gd", "cutt.ly"];

    if (shorteners.some((domain) => isOfficialDomain(host, domain))) {
      findings.push({
        title: "Este endereço usa um encurtador",
        explanation: "O destino real fica escondido. Não abra se você não esperava receber o link. Peça à pessoa que envie o endereço oficial completo."
      });
    }
    if (parsed.protocol === "http:") {
      findings.push({
        title: "Este endereço não protege a conexão",
        explanation: "O endereço começa com http, sem a proteção de https. Isso não prova sozinho que o site é falso, mas é mais seguro não digitar dados pessoais ou bancários nele."
      });
    }
    const hasPixLabel = host.split(".").some((label) => label.includes("pix") && !label.startsWith("pixel"));
    if (hasPixLabel && !officialPixDomains.some((domain) => isOfficialDomain(host, domain))) {
      findings.push({
        title: "Este endereço menciona Pix fora de um domínio institucional conhecido",
        explanation: "O nome Pix em um endereço não prova que ele pertença a um banco. Não informe senha, código ou dados de pagamento nesse site. Confira qualquer cobrança pelo aplicativo oficial."
      });
    }
    if (/^(?:\d{1,3}\.){3}\d{1,3}$/.test(host)) {
      findings.push({
        title: "O endereço usa números no lugar de um nome de site",
        explanation: "Um site de banco ou serviço público normalmente usa seu próprio nome. Não informe dados nesse endereço. Abra o aplicativo oficial ou digite você mesma o endereço conhecido."
      });
    }

    for (const [brand, domains] of Object.entries(officialDomains)) {
      const compactHost = normalizedHost.replace(/[^a-z0-9]/g, "");
      const brandKeys = brandAliases[brand] || [normalize(brand).replace(/\s/g, "")];
      const hasBrandName = brandKeys.some((brandKey) => brandKey === "bb"
        ? normalizedHost.split(".").some((label) => /^bb(?:[-\d]|$)/.test(label))
        : compactHost.includes(brandKey));
      if (!hasBrandName) continue;
      if (!domains.some((domain) => isOfficialDomain(host, domain))) {
        findings.push({
          title: "O endereço parece imitar uma instituição conhecida",
          explanation: "O nome do banco ou serviço aparece em um domínio que não é um dos endereços oficiais conhecidos pela ELLA. Isso pode ser uma cópia para roubar dados. Não entre; confira no aplicativo oficial."
        });
        break;
      }
    }
    return findings;
  }

  function buildAnalysis(text) {
    const findings = [];
    const violence = [];
    const urls = extractUrls(text);

    for (const url of urls) {
      findings.push(...analyzeUrl(url));
    }
    for (const rule of scamRules) {
      if (rule.pattern.test(text)) findings.push({ title: rule.title, explanation: rule.explanation });
    }
    const pixReceipt = /\b(?:comprovante|recibo)\b.{0,50}\bpix\b|\bpix\b.{0,50}\b(?:comprovante|recibo)\b/i.test(text);
    const hasTransferId = /\bE2E\b|\bE[A-Z0-9]{32}\b|\bc[oó]digo\s+de\s+autentica[cç][aã]o\b/i.test(text);
    if (pixReceipt && !hasTransferId) {
      findings.push({
        title: "O comprovante não mostra um identificador claro da transferência",
        explanation: "Um comprovante em imagem ou mensagem pode ser falsificado. A ELLA não encontrou um identificador de transferência ou código de autenticação no texto. Confira se o valor entrou no extrato do seu próprio banco antes de considerar o pagamento concluído."
      });
    }
    for (const rule of violenceRules) {
      if (rule.pattern.test(text)) violence.push({ title: rule.title, explanation: rule.explanation });
    }
    if (urls.some((url) => {
      const parsed = safeUrl(url);
      return parsed && ["grabify", "iplogger"].some((name) => normalize(parsed.hostname).includes(name));
    }) && !violence.some((item) => item.title.includes("perseguição"))) {
      violence.push({
        title: "O link pode ser usado para rastrear sua visita",
        explanation: "Links de rastreamento podem revelar informações sobre sua conexão e localização aproximada. Não abra. Se isso fizer parte de uma situação de controle ou perseguição, peça apoio a alguém de confiança."
      });
    }

    const unique = [...new Map(findings.map((item) => [item.title, item])).values()];
    const uniqueViolence = [...new Map(violence.map((item) => [item.title, item])).values()];
    return { findings: unique, violence: uniqueViolence, urls };
  }

  function speak(text, options = {}) {
    if (!text) return;
    if (!speech || typeof SpeechSynthesisUtterance === "undefined") {
      if (options.guideButton) options.guideButton.setAttribute("aria-pressed", "false");
      readerStatus.textContent = "Este navegador não oferece leitura em voz alta. Use o leitor de tela do aparelho.";
      return;
    }
    speech.cancel();
    if (activeGuideButton) activeGuideButton.setAttribute("aria-pressed", "false");
    activeGuideButton = null;
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "pt-BR";
    utterance.rate = typeof options.rate === "number"
      ? options.rate
      : options.slow ? Math.min(speechRate, 0.9) : speechRate;
    const voices = speech.getVoices();
    const brazilianVoices = voices.filter((voice) => /^pt-br$/i.test(voice.lang));
    const likelyFeminineName = /(^|[\s_-])(?:female|feminina|woman|mulher|luciana|francisca|maria|camila|fernanda|joana|helena|bruna|vitoria|isabela|leticia|ana|sofia|sonia|gabriela|beatriz)(?=$|[\s_-])/i;
    const feminineVoice = brazilianVoices.find((voice) => likelyFeminineName.test(normalize(voice.name)));
    const selectedVoice = feminineVoice || brazilianVoices[0];
    if (selectedVoice) utterance.voice = selectedVoice;
    const guideButton = options.guideButton || null;
    if (guideButton) {
      activeGuideButton = guideButton;
      guideButton.setAttribute("aria-pressed", "true");
      readerStatus.textContent = `Lendo o guia: ${guideButton.innerText}.`;
    }
    const releaseGuide = () => {
      if (guideButton && activeGuideButton === guideButton) {
        guideButton.setAttribute("aria-pressed", "false");
        activeGuideButton = null;
        readerStatus.textContent = "O guia terminou.";
      }
    };
    utterance.onend = releaseGuide;
    utterance.onerror = (event) => {
      releaseGuide();
      if (event.error === "not-allowed") {
        readerStatus.textContent = "O navegador não iniciou a fala. Use o botão de leitura ou o leitor de tela do aparelho.";
      }
    };
    speech.speak(utterance);
  }

  function getReaderItems() {
    const selector = "header .brand, header .tagline, main h1, main h2, main h3, main p, main label, main button, main a, main textarea, main input, footer p";
    return Array.from(document.querySelectorAll(selector)).filter((element) =>
      !element.closest("[hidden]") &&
      element.getClientRects().length > 0
    );
  }

  function getReaderItemText(element) {
    const accessibleName = element.getAttribute("aria-label") ||
      (element.labels ? Array.from(element.labels).map((label) => label.innerText.trim()).join(". ") : "");
    const visibleText = element.matches("textarea") ? "" : (element.innerText || element.textContent || "").trim();
    const value = element.matches("textarea") ? element.value.trim() : "";
    const primaryText = accessibleName || visibleText;
    return value && normalize(primaryText) !== normalize(value)
      ? `${primaryText}. ${value}`
      : primaryText;
  }

  function readPageAloud() {
    const pageSections = ["header", "main", "footer"]
      .map((selector) => document.querySelector(selector)?.innerText.trim() || "")
      .filter(Boolean);
    const enteredText = Array.from(document.querySelectorAll("main textarea"))
      .map((element) => element.value.trim())
      .filter(Boolean);
    const pageText = [...pageSections, ...enteredText].join("\n\n");
    readerStatus.textContent = "Lendo o conteúdo da página em voz alta.";
    speak(pageText);
  }

  function readAdjacentItem(direction) {
    const items = getReaderItems();
    if (!items.length) {
      readerStatus.textContent = "Não há texto visível para ler nesta tela.";
      return;
    }
    readerIndex = readerIndex < 0
      ? (direction > 0 ? 0 : items.length - 1)
      : (readerIndex + direction + items.length) % items.length;
    const text = getReaderItemText(items[readerIndex]);
    readerStatus.textContent = `Lendo item ${readerIndex + 1} de ${items.length}.`;
    speak(text);
  }

  function stopSpeaking() {
    if (speech) speech.cancel();
    if (activeGuideButton) activeGuideButton.setAttribute("aria-pressed", "false");
    activeGuideButton = null;
    readerStatus.textContent = "A leitura em voz alta foi interrompida.";
  }

  function beep() {
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return;
    try {
      const context = new AudioContext();
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.frequency.value = 660;
      gain.gain.value = 0.04;
      oscillator.connect(gain);
      gain.connect(context.destination);
      oscillator.start();
      oscillator.stop(context.currentTime + 0.12);
      oscillator.onended = () => context.close();
    } catch {
      // O som é um reforço opcional; o estado também aparece no texto e na tela.
    }
  }

  function addParagraph(container, text, className) {
    const paragraph = document.createElement("p");
    paragraph.textContent = text;
    if (className) paragraph.className = className;
    container.appendChild(paragraph);
  }

  function renderResult(text) {
    const { findings, violence, urls } = buildAnalysis(text);
    resultContent.replaceChildren();
    resultHeading.textContent = "Resultado da análise";
    const spoken = [];
    let riskClass = "risk-calm";

    if (findings.length || violence.length) {
      riskClass = violence.length ? "risk-high" : "risk-caution";
      addParagraph(resultContent, violence.length ? "Encontrei sinais que merecem cuidado e apoio." : "Encontrei sinais para você conferir com cuidado.", riskClass);
      for (const finding of [...violence, ...findings]) {
        addParagraph(resultContent, `${finding.title}. ${finding.explanation}`);
        spoken.push(`${finding.title}. ${finding.explanation}`);
      }
    } else {
      addParagraph(resultContent, "Não encontrei os sinais específicos que a ELLA procura nesta mensagem.", "risk-calm");
      addParagraph(resultContent, "Isso não garante que o conteúdo seja seguro. Não envie senha, códigos ou dinheiro por causa de uma mensagem. Confirme pelo aplicativo ou contato oficial.");
      spoken.push("Não encontrei os sinais específicos que a ELLA procura. Isso não garante que seja seguro. Confirme pelo aplicativo ou contato oficial antes de enviar dinheiro ou dados.");
      riskClass = "risk-calm";
    }

    if (urls.length) {
      addParagraph(resultContent, `Endereço(s) encontrado(s): ${urls.join(", ")}`);
    }

    if (violence.length) {
      const actions = document.createElement("div");
      actions.className = "button-stack";
      const heading = document.createElement("h3");
      heading.textContent = "Canais de apoio disponíveis";
      actions.appendChild(heading);
      actions.appendChild(makeActionLink("Ligar para a Central de Atendimento à Mulher — 180", "tel:180"));
      actions.appendChild(makeActionLink("Ligar para a Polícia Militar — 190", "tel:190"));
      actions.appendChild(makeExternalButton("Abrir orientações da SaferNet", "https://new.safernet.org.br/denuncie"));
      resultContent.appendChild(actions);
      spoken.push("Você pode ligar para a Central da Mulher pelo 180 ou para a Polícia Militar pelo 190. Há também orientações da SaferNet. Escolha um canal apenas se for seguro para você.");
    }

    const resultText = `${violence.length ? "Atenção. " : ""}${spoken.join(" ")}`;
    latestSpokenResult = resultText;
    readerIndex = -1;
    resultSection.hidden = false;
    resultHeading.className = riskClass;
    resultHeading.focus();
    speak(resultText);
  }

  function renderPrePixResult(text, fromImage) {
    const data = analisarPrePix(text);
    const location = fromImage ? "na imagem" : "no conteúdo enviado";
    const fields = [
      ["Valor da transferência", data.amount || `Não foi possível identificar o valor ${location}.`],
      ["Nome do destinatário", data.recipient || `Não foi possível identificar o nome do destinatário ${location}.`],
      ["Instituição de destino", data.institution || `Não foi possível identificar o nome da instituição ${location}.`],
      ["Chave Pix ou documento mascarado", data.pixKey || `Não foi possível identificar uma chave Pix ou documento mascarado ${location}.`]
    ];
    const card = document.createElement("div");
    card.className = "pre-pix-card";
    const cardHeading = document.createElement("h3");
    cardHeading.textContent = "Dados visíveis para conferência";
    card.appendChild(cardHeading);

    for (const [label, value] of fields) {
      const row = document.createElement("p");
      row.className = "pre-pix-row";
      const name = document.createElement("span");
      name.className = "pre-pix-label";
      name.textContent = label;
      const fieldValue = document.createElement("span");
      fieldValue.className = "pre-pix-value";
      fieldValue.textContent = value;
      row.append(name, fieldValue);
      card.appendChild(row);
    }

    const disclaimer = document.createElement("p");
    disclaimer.className = "pre-pix-disclaimer";
    disclaimer.textContent = "A ELLA apenas lê os dados que estão visíveis. Ela não realiza nem confirma operações bancárias. Confira tudo no aplicativo oficial antes de digitar sua senha.";
    card.appendChild(disclaimer);
    resultContent.replaceChildren(card);

    const readAgainButton = document.createElement("button");
    readAgainButton.className = "button button-secondary";
    readAgainButton.type = "button";
    readAgainButton.textContent = "Ouvir dados do Pix novamente";
    readAgainButton.setAttribute("aria-label", "Ouvir novamente o valor, o destinatário e a instituição identificados para o Pix");

    const stopButton = document.createElement("button");
    stopButton.className = "button button-secondary";
    stopButton.type = "button";
    stopButton.textContent = "Interromper fala";
    stopButton.setAttribute("aria-label", "Interromper imediatamente a leitura dos dados do Pix");

    const actions = document.createElement("div");
    actions.className = "button-stack";
    actions.append(readAgainButton, stopButton);
    resultContent.appendChild(actions);

    const amountForSpeech = data.amount || `não identificado ${location}`;
    const recipientForSpeech = data.recipient || `não identificado ${location}`;
    const institutionForSpeech = data.institution || `não identificada ${location}`;
    const sourceForSpeech = fromImage ? "na imagem enviada" : "no conteúdo enviado";
    const spoken = `Conferência antes do Pix. Valor da transferência: ${amountForSpeech}. Destinatário: ${recipientForSpeech}. Instituição: ${institutionForSpeech}. Atenção: estou apenas lendo os dados visíveis ${sourceForSpeech} e não realizo nem confirmo operações bancárias por você. Confira se as informações estão corretas antes de digitar sua senha no aplicativo oficial do seu banco.`;

    resultHeading.textContent = "Conferência antes do Pix";
    resultHeading.className = "risk-caution";
    latestSpokenResult = spoken;
    readerIndex = -1;
    resultSection.hidden = false;
    resultHeading.focus();
    readAgainButton.addEventListener("click", () => speak(spoken, { slow: true }));
    stopButton.addEventListener("click", stopSpeaking);
    speak(spoken, { slow: true });
  }

  function makeActionLink(label, href) {
    const link = document.createElement("a");
    link.className = "button button-danger";
    link.href = href;
    link.textContent = label;
    link.setAttribute("aria-label", label);
    return link;
  }

  function makeExternalButton(label, url) {
    const button = document.createElement("button");
    button.className = "button button-secondary external-trigger";
    button.type = "button";
    button.textContent = label;
    button.dataset.url = url;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => confirmExternal(url));
    return button;
  }

  async function analyzeCurrentContent(forcePrePix = false) {
    if (busy) return;
    const text = input.value.trim();
    let image = imageInput.files && imageInput.files[0];
    let imageWasRead = false;
    if (!text && !image) {
      loadingStatus.textContent = "Cole um texto ou link, ou escolha uma imagem antes de analisar.";
      input.focus();
      return;
    }
    busy = true;
    analyzeButton.disabled = true;
    loadingStatus.textContent = "";
    try {
      let content = text;
      if (image) {
        content += `${content ? "\n\n" : ""}${await readImageText(image)}`;
        imageWasRead = true;
      }
      if (forcePrePix || isPrePixReview(content)) {
        if (imageWasRead) {
          image = null;
          imageInput.value = "";
          fileName.textContent = "A imagem não foi salva. A referência foi removida após a conferência.";
          loadingStatus.textContent = "Conferência concluída. A imagem não foi salva e foi removida do campo.";
        } else {
          loadingStatus.textContent = "Conferência pré-Pix concluída. Confira os dados no aplicativo oficial do banco.";
        }
        renderPrePixResult(content, imageWasRead);
        if (imageWasRead) content = "";
      } else {
        renderResult(content);
      }
    } catch (error) {
      loadingStatus.textContent = "Não foi possível ler esta imagem. Tente uma imagem mais nítida ou cole o texto manualmente.";
      console.error("Falha ao ler imagem localmente:", error);
    } finally {
      busy = false;
      analyzeButton.disabled = false;
    }
  }

  async function readImageText(image) {
    loadingStatus.textContent = "Lendo o texto da imagem no seu aparelho, por favor aguarde.";
    speak("Lendo o texto da imagem no seu aparelho, por favor aguarde.");
    if (!window.Tesseract) {
      throw new Error("O leitor de imagens não foi carregado. Verifique a conexão e tente novamente.");
    }
    const worker = await window.Tesseract.createWorker("por", 1, {
      logger: (message) => {
        if (message.status === "recognizing text") {
          loadingStatus.textContent = `Lendo a imagem no seu aparelho: ${Math.round((message.progress || 0) * 100)} por cento.`;
        } else if (message.status) {
          loadingStatus.textContent = "Preparando a leitura da imagem no seu aparelho.";
        }
      }
    });
    try {
      const result = await worker.recognize(image);
      const extracted = result.data.text.trim();
      if (!extracted) throw new Error("Não foi encontrado texto legível na imagem.");
      loadingStatus.textContent = "Leitura da imagem concluída no seu aparelho.";
      return extracted;
    } finally {
      await worker.terminate();
    }
  }

  function startListening() {
    const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!Recognition) {
      voiceStatus.textContent = "Este navegador não reconhece comandos de voz. Use os botões para analisar, repetir ou interromper.";
      speak("Este navegador não reconhece comandos de voz. Você pode usar os botões da tela.");
      return;
    }
    if (speech) speech.cancel();
    if (recognition) {
      recognition.stop();
      recognition = null;
      return;
    }
    recognition = new Recognition();
    recognition.lang = "pt-BR";
    recognition.continuous = false;
    recognition.interimResults = false;
    recognition.onstart = () => {
      voiceButton.setAttribute("aria-pressed", "true");
      voiceStatus.dataset.listening = "true";
      voiceStatus.textContent = "Estou ouvindo. Diga um comando ou dite o texto que quer analisar.";
      beep();
    };
    recognition.onresult = (event) => {
      const transcript = event.results[0] && event.results[0][0]
        ? event.results[0][0].transcript
        : "";
      handleVoiceCommand(transcript);
    };
    recognition.onerror = (event) => {
      voiceStatus.textContent = event.error === "not-allowed"
        ? "O microfone não foi autorizado. Você pode usar os botões sem ativá-lo."
        : "Não consegui entender o comando. Tente novamente ou use os botões.";
    };
    recognition.onend = () => {
      voiceButton.setAttribute("aria-pressed", "false");
      voiceStatus.dataset.listening = "false";
      if (voiceStatus.textContent === "Estou ouvindo. Diga um comando ou dite o texto que quer analisar.") {
        voiceStatus.textContent = "O microfone parou. Toque em Falar com a ELLA para falar novamente.";
      }
      recognition = null;
    };
    try {
      recognition.start();
    } catch (error) {
      recognition = null;
      voiceButton.setAttribute("aria-pressed", "false");
      voiceStatus.dataset.listening = "false";
      voiceStatus.textContent = "Não foi possível iniciar o microfone. Use os botões ou tente novamente.";
    }
  }

  function handleVoiceCommand(command) {
    const normalized = normalize(command).trim().replace(/\s+/g, " ");
    if (/^(?:analisar|analise|analisar conteudo)$/.test(normalized)) {
      voiceStatus.textContent = "Analisando o conteúdo.";
      analyzeCurrentContent();
    } else if (/^(?:repetir|repetir explicacao)$/.test(normalized)) {
      voiceStatus.textContent = "Repetindo a última explicação.";
      repeatResult();
    } else if (/^(?:parar|interromper|parar fala|interromper fala)$/.test(normalized)) {
      stopSpeaking();
      voiceStatus.textContent = "A fala foi interrompida.";
    } else if (/^(?:ajuda|preciso de ajuda)$/.test(normalized)) {
      const help = "Você pode colar, ditar ou compartilhar uma mensagem, ou escolher uma imagem. Diga analisar para conferir, repetir para ouvir a resposta, parar para interromper ou denúncia para ouvir os canais de apoio. Qualquer outra fala é escrita no campo.";
      speak(help);
      voiceStatus.textContent = help;
    } else if (/^(?:denuncia|denunciar|preciso denunciar)$/.test(normalized)) {
      const support = "Para orientação sobre violência contra a mulher, ligue 180. Em perigo imediato, ligue 190. Você também pode abrir as orientações da SaferNet na seção de apoio.";
      speak(support);
      document.getElementById("support-section").scrollIntoView({ behavior: "smooth" });
      document.getElementById("support-heading").focus();
    } else if (/^(?:ouvir pagina|ler pagina|ler tela)$/.test(normalized)) {
      readPageAloud();
    } else if (/^(?:proximo item|ler proximo item)$/.test(normalized)) {
      readAdjacentItem(1);
    } else if (/^(?:item anterior|ler item anterior)$/.test(normalized)) {
      readAdjacentItem(-1);
    } else if (/^(?:ditar|escrever)$/.test(normalized)) {
      voiceStatus.textContent = "Toque em Falar com a ELLA e dite o texto. Ele será escrito no campo para você revisar.";
      speak("Toque em Falar com a ELLA e dite o texto. Ele será escrito no campo para você revisar.");
    } else {
      const dictatedText = command.trim().replace(/^\s*(?:ditar|escrever)(?:\s+texto)?\s*[:,;-]?\s*/i, "");
      if (!dictatedText) {
        voiceStatus.textContent = "Não ouvi texto para inserir. Toque no microfone e dite uma mensagem.";
        return;
      }
      input.value = input.value.trim()
        ? `${input.value.trimEnd()}\n${dictatedText}`
        : dictatedText;
      voiceStatus.textContent = "Texto ditado inserido no campo. Revise e diga analisar, ou toque em Analisar conteúdo agora.";
      input.focus();
      speak("Texto inserido. Revise a mensagem e diga analisar, ou use o botão Analisar conteúdo agora.");
    }
  }

  function repeatResult() {
    if (latestSpokenResult) speak(latestSpokenResult);
    else {
      voiceStatus.textContent = "Ainda não há uma explicação para repetir. Analise um conteúdo primeiro.";
    }
  }

  function confirmExternal(url) {
    externalConfirm.href = url;
    if (typeof externalDialog.showModal === "function") externalDialog.showModal();
    else if (window.confirm("Este site externo pode registrar sua visita. Deseja continuar?")) window.open(url, "_blank", "noopener,noreferrer");
  }

  async function consumeSharedImage() {
    return new Promise((resolve, reject) => {
      const openRequest = indexedDB.open("ella-private-share", 1);
      openRequest.onupgradeneeded = () => {
        if (!openRequest.result.objectStoreNames.contains("shared-images")) {
          openRequest.result.createObjectStore("shared-images", { keyPath: "id", autoIncrement: true });
        }
      };
      openRequest.onerror = () => reject(openRequest.error);
      openRequest.onsuccess = () => {
        const database = openRequest.result;
        const transaction = database.transaction("shared-images", "readwrite");
        const store = transaction.objectStore("shared-images");
        const request = store.getAll();
        request.onsuccess = () => {
          const records = request.result;
          if (records.length) {
            imageInput.files = createFileList(records[records.length - 1].image);
            store.clear();
            fileName.textContent = "Imagem recebida pelo compartilhamento. Ela será lida somente neste aparelho.";
          }
        };
        request.onerror = () => reject(request.error);
        transaction.oncomplete = () => { database.close(); resolve(); };
        transaction.onerror = () => { database.close(); reject(transaction.error); };
      };
    });
  }

  function createFileList(blob) {
    const file = new File([blob], "imagem-compartilhada", { type: blob.type || "image/png" });
    const transfer = new DataTransfer();
    transfer.items.add(file);
    return transfer.files;
  }

  analyzeButton.addEventListener("click", () => {
    dedicatedPrePix = false;
    analyzeCurrentContent();
  });
  prePixButton.addEventListener("click", () => {
    dedicatedPrePix = true;
    if (input.value.trim() || imageInput.files.length) {
      dedicatedPrePix = false;
      if (imageInput.files.length) input.value = "";
      analyzeCurrentContent(true);
    } else {
      loadingStatus.textContent = "Escolha uma captura da tela de revisão do Pix. A imagem será lida somente neste aparelho.";
      imageInput.click();
    }
  });
  voiceButton.addEventListener("click", startListening);
  document.getElementById("repeat-button").addEventListener("click", repeatResult);
  document.getElementById("stop-button").addEventListener("click", () => {
    stopSpeaking();
    voiceStatus.textContent = "A fala foi interrompida.";
  });
  document.getElementById("welcome-button").addEventListener("click", () => speak(initialGuidance));
  document.getElementById("read-page-button").addEventListener("click", readPageAloud);
  document.getElementById("read-previous-button").addEventListener("click", () => readAdjacentItem(-1));
  document.getElementById("read-next-button").addEventListener("click", () => readAdjacentItem(1));
  document.getElementById("reader-stop-button").addEventListener("click", stopSpeaking);
  speechRateSelect.addEventListener("change", () => {
    speechRate = Number(speechRateSelect.value) || 1;
    const selectedSpeed = speechRateSelect.options[speechRateSelect.selectedIndex].textContent;
    try {
      window.localStorage.setItem("ella-speech-rate", speechRateSelect.value);
      readerStatus.textContent = `Velocidade da fala alterada para: ${selectedSpeed}.`;
    } catch (error) {
      readerStatus.textContent = `Velocidade alterada para esta sessão: ${selectedSpeed}. O aparelho não conseguiu salvar essa preferência.`;
      console.warn("A preferência de velocidade da fala não pôde ser salva.", error);
    }
  });
  document.querySelectorAll(".bank-guide").forEach((button) => {
    button.addEventListener("click", () => {
      if (activeGuideButton === button && speech && speech.speaking) {
        stopSpeaking();
        return;
      }
      speak(bankGuides[button.dataset.guide], { guideButton: button });
    });
  });
  document.querySelectorAll(".first-steps-guide").forEach((button) => {
    button.addEventListener("click", () => {
      if (activeGuideButton === button && speech && speech.speaking) {
        stopSpeaking();
        return;
      }
      speak(firstStepsGuides[button.dataset.guide], { guideButton: button, rate: 0.85 });
    });
  });
  imageInput.addEventListener("change", () => {
    fileName.textContent = imageInput.files.length ? `Imagem escolhida: ${imageInput.files[0].name}.` : "Você também pode analisar só um texto ou link.";
    if (dedicatedPrePix && imageInput.files.length) {
      dedicatedPrePix = false;
      input.value = "";
      analyzeCurrentContent(true);
    }
  });
  imageInput.addEventListener("cancel", () => {
    dedicatedPrePix = false;
    loadingStatus.textContent = "Seleção cancelada. Nenhuma imagem foi lida.";
  });
  document.getElementById("external-cancel").addEventListener("click", () => externalDialog.close());
  document.querySelectorAll(".external-trigger").forEach((button) => {
    button.addEventListener("click", () => confirmExternal(button.dataset.url));
  });
  document.querySelectorAll(".example-button").forEach((button) => {
    button.addEventListener("click", () => {
      input.value = examples[button.dataset.example];
      analyzeCurrentContent(button.dataset.example === "pre-pix");
    });
  });

  const query = new URLSearchParams(window.location.search);
  if (query.get("shared") === "1") {
    const sharedText = [query.get("title"), query.get("text"), query.get("url")].filter(Boolean).join("\n");
    if (sharedText) input.value = sharedText;
    consumeSharedImage().then(() => {
      loadingStatus.textContent = "Conteúdo recebido pelo compartilhamento e pronto para análise.";
      if (input.value.trim() || imageInput.files.length) analyzeCurrentContent();
    }).catch((error) => {
      loadingStatus.textContent = "Não foi possível receber a imagem compartilhada. Você ainda pode colar o texto ou escolher a imagem.";
      console.error("Falha ao receber imagem compartilhada:", error);
    });
    window.history.replaceState({}, "", window.location.pathname);
  }

  if ("serviceWorker" in navigator && window.isSecureContext) {
    navigator.serviceWorker.register("./sw.js").catch((error) => {
      console.error("Falha ao preparar o uso sem conexão:", error);
    });
  }

  if (query.get("shared") !== "1") {
    window.setTimeout(() => speak(initialGuidance), 600);
  }
})();
