# Auditoria do backend — prompt INDI v3.1 (08/12/2026)

Base: `main` em `3e8836b` (com PNGs de `docs/screenshots` modificados e não commitados, preservados). Comparação com `33ffe0e` (04/12/2026): o commit existe, mas o relatório da auditoria daquele commit **não foi encontrado** no repositório nem no cofre; nada foi presumido sobre o conteúdo dele. O relatório de 26/11 (`docs/auditoria-2026-11-26/`) também não está no repositório.

Escopo desta rodada: fases 1 (estabilização) e 2 (contrato) do §20, com testes de segurança, integridade e dados. Nada foi publicado, migrado em produção, agendado ou ativado.

## 1. Diagnóstico

| # | Problema | Prioridade | Situação | Evidência | Correção / próximo passo |
|---|---|---|---|---|---|
| D1 | Aprovar análise "em revisão" não revalidava a **extração** (números, IC, trechos). Uma análise que chega como `in_review` pela fusão da vitrine ou alterada no banco, com número inventado, era publicável: só a redação era conferida. | Crítica (integridade científica) | **Resolvido nesta rodada** | `modules/editorial.ts` `decide()` antes da mudança; reproduzido em `test/revalidacao.test.ts` (falhava antes) | `revalidateStored()` em `modules/editorial.ts`: barreira na aprovação (409 `extraction_invalid`); bloqueada continua exigindo `overrideBlocked` + justificativa. |
| D2 | A fusão da vitrine (`db/merge.ts`) confiava no `status` vindo do `vitrine.db` (arquivo escrito fora do servidor). | Alta | **Resolvido** | `mergeContent()` | Todo rascunho importado `in_review` é revalidado no destino; reprovado entra `blocked` com "Revalidação na fusão: …" (`revalidatedBlocked` no resultado). |
| D3 | `pipeline revalidate` tinha uma cópia própria da montagem análise+fonte. | Baixa | **Resolvido** | `worker/cli.ts` | Usa a mesma `revalidateStored()` (uma definição só). |
| D4 | Teste instável: `planos.test.ts` escolhia `analyses LIMIT 1` sem ordem; falhava na suíte completa (404 em vez de 403) e passava sozinho. | Média (CI não confiável) | **Resolvido** | `npm run check` antes: 241/242 | Escolhe um artigo visível de forma determinística. |
| D5 | Não havia contrato nem canal para lotes de Dot/ChatGPT agendado: sem recibo, idempotência ou resultado por item. | Alta (§9–10) | **Novo, implementado (proposto)** | — | Contrato `indi.intake.v1` em `@jm/contracts`, migração `042_intake.sql`, `modules/intake.ts`, rotas admin. Ver §2. |
| D6 | A fusão da vitrine escreve no Turso **durante o build** de produção da Vercel (`build:vercel` → `db:merge-vitrine`). Preview não escreve (guarda por `VERCEL_ENV`). §17 pede não ter mutação implícita no build. | Alta | Persistente — **decisão do Matheus** | `package.json` `build:vercel`; `db/merge-cli.ts` | Proposta: mover a entrada para o backend (o canal de lotes desta rodada é o primeiro passo) e tirar a fusão do build. Não alterado: muda o fluxo de deploy. |
| D7 | `sources.status` mistura homologação, operação e saúde num campo só (`active/planned/paused/error`); não há permissão por operação/material. | Média (§6) | Persistente | `001_init.sql` tabela `sources` | Proposta: colunas separadas (`homologation_status`, `operation_status`, permissões por material) em migração aditiva. Hoje o recebimento usa `status='active' AND enabled=1` como "homologada". |
| D8 | Nota A1–C3 ainda é calculada (`grade.ts`) e usada no ranking (`rankBest`), embora tenha saído da interface em 02/12. | Média (§14) | Persistente | `modules/grade.ts`, `modules/content.ts`, `modules/editorial.ts` | Auditar consumidores e trocar o critério do ranking; exige decisão editorial sobre a ordem da capa. |
| D9 | Saída de rede: allowlist fixa, só https, porta 443, sem redirecionamento, timeout. Não resolve DNS, mas os hosts são fixos e públicos. URLs de documentos nunca são buscadas. | — | Verificado, sem achado | `lib/net.ts`; todo `fetch` passa por `safeFetch` (o de `rate-limits.ts` é o `f` injetado) | — |
| D10 | SQL dinâmico: todas as interpolações são de constantes/colunas internas; valores sempre por parâmetro. | — | Verificado, sem achado | `routes-admin.ts:321`, `routes-staff.ts:416`, `merge.ts`, `jobs.ts` | — |
| D11 | Fila: claim atômico, token de posse em toda transição, heartbeat, lease vencido sem tentativas vira `failed`, backoff com Retry-After. | — | Verificado (coberto por `worker.test.ts`) | `modules/jobs.ts` | — |
| D12 | Ciclo diário na nuvem continua desligado (`/cron/tick` = 410). A rotina agendada externa (`trig_01RRCJaCtYukW4u2Cqboxtkj`) precisa ser pausada à parte. | — | Não verificável daqui | cofre, passagem de 24/11 | Pendência do Matheus. |

## 2. Contrato de lotes `indi.intake.v1` (proposto, não homologado)

- **Definição única:** `packages/contracts/src/index.ts` (`intakeEnvelopeSchema`, `intakeItemSchema`, `IntakeReceipt`). Objetos estritos: `status`, `approved`, `metadata`, `granted` etc. fazem o lote (envelope) ou o item ser recusado.
- **Canal:** intercâmbio por arquivo. `POST /api/v1/admin/intake/batches` (admin autenticado, CSRF `x-requested-with`, até 2 MB) e `GET /api/v1/admin/intake/batches/:batchId`. O remetente é o usuário da sessão; `agent` no corpo é só proveniência. **Nenhuma credencial de agente foi criada** (exige autorização).
- **Política:** envelope inválido ou versão desconhecida → 400, sem efeito. Envelope válido → um resultado por item, gravado numa transação antes da resposta.
- **Estados por item:** `rejected` (com motivo), `received`, `duplicate` (mesmo item do remetente, ou já no acervo por DOI/PMID/PMCID; aponta `canonicalArticleId`), `conflict` (mesmo `itemId` com outro conteúdo; nada sobrescrito), `pending_homologation` (fonte não ativa).
- **Idempotência:** chave `remetente + batchId`; mesmo conteúdo (hash SHA-256 da serialização canônica) → recibo original com `replayed: true`; outro conteúdo → 409 `batch_conflict`.
- **Recebido ≠ processado ≠ publicado.** O recebimento não cria artigo, análise, nem ativa fonte; checkpoint fica como `proposed` e nunca avança a rotina. Texto com instruções embutidas fica como dado e é sinalizado (`possible_prompt_injection`). Nenhuma URL do lote é acessada.
- **Falta (fase 3):** promover itens `received` a artigos pelo pipeline existente (triagem + validação), painel para ver lotes, catálogo exposto aos agentes, credencial própria por agente.

Exemplo sintético (fictício):

```json
{
  "schemaVersion": "indi.intake.v1", "batchId": "dot-2026-12-08-001", "runId": "run-2026-12-08",
  "generatedAt": "2026-12-08T09:05:00Z", "catalogVersion": "catalogo.v1", "operation": "item_collection", "agent": "dot",
  "assignment": { "sourceSlug": "pubmed", "channel": "eutils", "queryVersion": "hipertensao.v3", "category": "article",
                  "window": { "from": "2026-11-08", "to": "2026-12-08" } },
  "items": [{
    "itemId": "dot:pubmed:1", "sourceSlug": "pubmed", "channel": "eutils", "category": "article",
    "identifiers": { "doi": "10.99999/intake.1", "pmid": "99999801" },
    "canonicalUrl": "https://pubmed.ncbi.nlm.nih.gov/99999801/", "title": "Estudo fictício 1",
    "publishedAt": "2026-12-01", "retrievedAt": "2026-12-08T09:00:00Z", "queryVersion": "hipertensao.v3",
    "evidence": [], "license": null, "content": { "abstract": "Resumo fictício." }
  }],
  "checkpoint": { "cursor": "retstart=200", "windowEnd": "2026-12-08" }
}
```

Recibo:

```json
{ "schemaVersion": "indi.intake.v1", "batchId": "dot-2026-12-08-001", "receiptId": "…", "receivedAt": "…",
  "replayed": false, "checkpoint": "proposed",
  "counts": { "rejected": 0, "received": 1, "duplicate": 0, "conflict": 0, "pending_homologation": 0 },
  "items": [{ "itemId": "dot:pubmed:1", "status": "received", "reasons": [] }] }
```

## 3. Testes de segurança, integridade e dados

- `test/revalidacao.test.ts` (3): análise forjada não é aprovada; íntegra continua aprovável; pela fusão entra bloqueada.
- `test/intake.test.ts` (13): reenvio idempotente; conflito de lote; duplicata × conflito de item; dedupe com o acervo; versão/envelope inválidos sem efeito; lote parcialmente inválido sem descarte silencioso; fonte não homologada; campos de escalada; 401/403/CSRF; isolamento entre admins (IDOR); prompt injection e URLs internas sem rede; corpo acima do limite (413); **varredura de todas as rotas `/admin`** (anônimo e leitor nunca recebem 2xx).
- Resultados de `npm run check`, e2e e `npm audit`: ver a nota da sessão no cofre e a seção 5.

## 4. Deploy e rollback

- Migração `042_intake.sql` é aditiva (duas tabelas novas); roda no boot. Rollback de aplicação: reverter o commit; as tabelas vazias podem ficar.
- Frontend: nenhuma mudança de contrato existente. Efeito visível: o editor recebe 409 `extraction_invalid` ao aprovar análise cuja extração não confere com a fonte (antes passava).
- Nada disso foi enviado ao GitHub nem à Vercel.

## 5. Resultados da execução

Ambiente: Windows 11, Node 24.18, SQLite em memória (testes) e local (e2e). Nada tocou o Turso nem a Vercel.

| Verificação | Antes | Depois |
|---|---|---|
| `npm run lint` / `typecheck` | ok | ok |
| Testes do servidor (vitest) | 241/242 (falha instável em `planos.test.ts`) | **258/258** (39 arquivos) |
| Python (`services/recommender`) | não chegou a rodar | **10/10** com `C:\Users\matsu\AppData\Local\Python\bin\python3.exe`. O `python` do `npm run check` cai no atalho da Microsoft Store nesta máquina |
| `npm run build` | — | ok |
| e2e (Playwright) | — | **19/19** |
| `npm audit --omit=dev` | — | 1 baixa: `minimatch` 11.0.8 via `@fastify/static` → `glob` (GHSA-3924-r96c-gp9w). Correção: `npm audit fix` (muda o lockfile; não aplicado) |

As imagens de `docs/screenshots` que já estavam modificadas antes da sessão foram guardadas e restauradas depois do e2e.
