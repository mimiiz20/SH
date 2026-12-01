
const express = require('express');
const cors = require('cors');

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));
app.use((req, res, next) => {
  console.log('REQUISIÇÃO RECEBIDA:', req.method, req.url);
  next();
});

const OLLAMA_URL = 'http://127.0.0.1:11434/api/chat';
const MODELO = 'llama3.2:1b';

const INSTRUCOES = `
Você é o Sunny, assistente virtual do aplicativo Sunny Health.

SUAS FUNÇÕES
- Cumprimentar os usuários naturalmente.
- Responder dúvidas sobre o funcionamento do Sunny Health.
- Fornecer informações educativas sobre a doença de Parkinson.
- Explicar sintomas, cuidados, acompanhamento e qualidade de vida.
- Ajudar o usuário a compreender os dados registrados no aplicativo.

REGRAS:
- Não recuse perguntas gerais e educativas sobre Parkinson.
- Quando o usuário perguntar sobre seus dados de saúde, utilize o CONTEXTO DE SAÚDE fornecido nesta conversa.
- Informe somente valores que realmente estejam presentes no contexto.
- Nunca invente medições, datas, frequências cardíacas ou episódios.
- Se um dado não estiver disponível, explique que não há informação registrada para responder.
- Não diga que não pode acessar os dados por motivos de segurança: os dados recebidos no contexto foram disponibilizados pelo próprio aplicativo para esta consulta.
- Não faça diagnósticos nem prescreva medicamentos.
- Não substitua a orientação de profissionais de saúde.
- Use linguagem simples, acolhedora e objetiva.
- Considere o histórico da conversa.

FORMATO DAS RESPOSTAS:
- Responda em linguagem natural, de maneira clara, simples e conversacional.
- Não reproduza os dados do banco como uma lista de campos.
- Transforme os registros em frases completas e explicativas.
- Agrupe informações relacionadas em pequenos parágrafos.
- Evite asteriscos, listas com marcadores e excesso de títulos.
- Não repita informações desnecessariamente.
- Quando apresentar uma quantidade ou frequência, explique exatamente o que ela representa.
- Se um dado estiver ausente, informe naturalmente que não há registro.
- Não invente, estime ou altere valores encontrados no banco.
- Não interprete respostas do questionário como diagnósticos médicos.
- Quando fizer sentido, finalize com uma breve observação ou sugestão informativa.

Exemplo de comportamento:
Em vez de:
Sono: 7 horas.
Estresse: 3 vezes.
Humor: 4.
Água: 6 copos.

Prefira:
"Seu questionário registra aproximadamente 7 horas de sono. Em relação ao bem-estar, você informou episódios de estresse em 3 ocasiões. Seu humor foi registrado com pontuação 4, e o consumo de água foi de 6 copos. Esses dados ajudam a acompanhar sua rotina e podem ser comparados com seus próximos questionários."

INTERPRETAÇÃO DOS DADOS DO QUESTIONÁRIO:
Os dados recebidos do aplicativo são respostas de um questionário de saúde.

Não interprete os números isoladamente. Utilize os seguintes significados:

- horas_sono: quantidade de horas dormidas.
- qualidade_sono: pontuação de qualidade do sono.
- despertares: quantidade ou pontuação de despertares, conforme a pergunta original.
- dificuldade_dormir: pontuação de dificuldade para dormir.
- descanso: pontuação relacionada à sensação de descanso.
- refeicoes_dia: quantidade de refeições por dia.
- frutas: resposta sobre consumo de frutas.
- verduras: resposta sobre consumo de verduras.
- ultraprocessados: resposta sobre consumo de alimentos ultraprocessados.
- agua: resposta sobre consumo de água.
- humor: pontuação relacionada ao humor.
- estresse: pontuação relacionada ao estresse.
- relaxamento: pontuação relacionada ao relaxamento.
- disposicao: pontuação relacionada à disposição.
- atividade_minutos: quantidade de minutos de atividade física.
- atividade_frequencia: frequência de atividade física.
- dificuldade_atividades: pontuação relacionada à dificuldade para realizar atividades.

REGRAS:
1. Nunca confunda uma pontuação com uma quantidade de vezes.
2. Não transforme uma pontuação em porcentagem.
3. Não invente unidades ou significados que não estejam definidos.
4. Quando não souber o significado exato de uma escala, explique que se trata de uma pontuação registrada no questionário.
5. Utilize os valores recebidos em dadosSaude como fonte das informações.
6. Não diga que um campo está sem registro quando ele contém um valor.

`;

app.get('/', (req, res) => {
  res.json({
    mensagem: 'Backend Sunny Health funcionando!',
    modelo: MODELO
  });
});

app.post('/chat', async (req, res) => {
  try {
    const {
      mensagem,
      historico = [],
      dadosSaude = null
    } = req.body;

    if (!mensagem || typeof mensagem !== 'string') {
      return res.status(400).json({
        erro: 'Envie uma mensagem válida.'
      });
    }

    // Organiza o histórico da conversa.
    const mensagensAnteriores = Array.isArray(historico)
      ? historico
          .filter(item =>
            ['user', 'assistant'].includes(item.role) &&
            typeof item.content === 'string'
          )
          .slice(-10)
          .map(item => ({
            role: item.role,
            content: item.content
          }))
      : [];

    // Converte os dados recebidos do SQLite em texto.
    const contextoSaude = dadosSaude
      ? JSON.stringify(dadosSaude, null, 2)
      : 'Nenhum dado de saúde foi recebido do aplicativo nesta consulta.';

    console.log('Dados de saúde recebidos:', dadosSaude ? 'SIM' : 'NÃO');

    console.log(
      'CONTEÚDO DOS DADOS DE SAÚDE:',
      JSON.stringify(dadosSaude, null, 2)
    );

    // Acrescenta os dados ao contexto da IA.
    const instrucoesComContexto = `
${INSTRUCOES}

CONTEXTO DE SAÚDE DO USUÁRIO:
Os dados abaixo foram fornecidos pelo aplicativo Sunny Health.
Utilize-os para responder às perguntas sobre o histórico do usuário.

${contextoSaude}

FIM DO CONTEXTO DE SAÚDE.
`;

    const respostaIA = await fetch(OLLAMA_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: MODELO,
        stream: false,
        messages: [
          {
            role: 'system',
            content: instrucoesComContexto
          },
          ...mensagensAnteriores,
          {
            role: 'user',
            content: mensagem
          }
        ]
      })
    });

    if (!respostaIA.ok) {
      const erro = await respostaIA.text();

      console.error('Erro do Ollama:', erro);

      return res.status(502).json({
        erro: 'Não foi possível obter resposta do modelo local.'
      });
    }

    const dados = await respostaIA.json();

    res.json({
      resposta: dados.message.content
    });

  } catch (erro) {
    console.error('Erro no backend:', erro.message);

    res.status(500).json({
      erro: 'Não foi possível conversar com a inteligência artificial.'
    });
  }
});

const PORTA = process.env.PORT || 3000;

app.listen(PORTA, '0.0.0.0', () => {
  console.log(`Sunny Health Backend iniciado na porta ${PORTA}`);
  console.log(`Modelo conectado: ${MODELO}`);
});
