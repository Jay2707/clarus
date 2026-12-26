# CLARUS

Ask your insurance policy a question. Clarus finds the clause that pays, then the limits, waiting periods and exclusions that cut it down, and highlights each one on the PDF page.

**[Try it live](https://jay2707.github.io/clarus/)**. It comes with sample policies, and your PDF is never uploaded.

![The Clarus home page. A policy stands open in 3D, with one sheet of paper for each of its clauses](docs/home.webp)

![Asking whether a cataract operation is covered in the first year](docs/answer.png)

## The problem

A policy promises something on page 2 and takes part of it back on pages 3, 4 and 9, in different words. Search, and most document chatbots, return the passage that looks most like the question. That is usually the promise. People find the rest when a claim is rejected.

## What it does

- **Ask**: clauses in your favour beside clauses against you, each linked to its place on the page.
- **Check a rejection**: paste the insurer's letter and see the clauses it turns on.
- **Catches**: enter your start date to see when each waiting period ends, plus the caps, duties and exclusions the rules picked out.
- **Proof**: runs the retrieval tests below in your browser.
- **Compare**: ask two policies the same questions and see the deciding clauses side by side.
- **Trace**: every answer draws the path from your question to each clause, and the scores behind it.

![Waiting periods drawn as a calendar](docs/catches.png)

![Two health policies compared topic by topic](docs/compare.png)

## Privacy

Clarus keeps nothing about the people who use it.

- There is no server and no account. The PDF is parsed, embedded and searched in the browser tab.
- Nothing is written to disk: no cookies, local storage or databases. Reload and it is gone.
- A content security policy in the build makes the browser refuse connections from the page to anything except its own files and, if you connect Claude, `api.anthropic.com`.
- With Claude connected, only the question and the eight clauses found are sent. Emails, phone numbers and ID numbers are masked first (`src/rag/redact.ts`). Names are not, and Anthropic's own data terms apply.
- `tests/e2e/app.spec.ts` checks the first three on every push.

The sample policies, insurers and letters are fictional.

## How it works

```
PDF ─ pdf.js ─ lines ─ outline of clauses ─ type of each clause ─┐
                                                                 ├─ index (in the browser)
                        all-MiniLM-L6-v2, int8, in a Web Worker ─┘
question ─ closest clauses ─ rerank ─ follow links ─ evidence ─ (optional) Claude ─ quotes and figures checked
```

1. **Parse** (`src/rag/parse.ts`). Rebuilds the outline from numbering, indents and headings, across columns and restarted numbering. An item in a list keeps the sentence that introduces it, because "(b) hernia of any type" means nothing alone.
2. **Classify** (`classify.ts`). Rules sort clauses into pays, never pays, not yet, capped, duty and definition.
3. **Retrieve** (`retrieve.ts`). Hybrid search: embedding similarity with a small BM25 nudge. A cross-encoder (ms-marco-MiniLM-L6-v2, int8) then rereads the best 16 beside the question and reorders them. Last come the clauses the top matches cite, the ones that cite them, and the terms they define. There is no vector database: a policy is a few dozen to about a thousand clauses, so comparing the question with every one is exact, takes a few milliseconds, and lets the policy stay in the browser.
4. **Compare** (`src/ui/Compare.tsx`). Runs the same retrieval over both policies, without the reranker, to stay quick. A test checks that the deciding clause is found in both sample policies for all seven preset topics.
5. **Answer** (`answer.ts`, optional). Claude writes from the eight clauses only. Code then checks that every quote is in the clause it names and flags figures that are not.

Everything except step 5 runs on your device. There is no server.

## Results

33 questions per policy, 28 answerable and 5 off topic. *Complete* means every clause the answer needs is in the top 8.

| Complete answers | Health (tuned on) | Travel (held out) |
|---|---|---|
| Exact words (BM25) | 50% | 43% |
| Embeddings | 68% | 71% |
| Both blended | 68% | 79% |
| Both, plus linked clauses | 89% | 86% |
| **The same, reranked** | **93%** | **86%** |

What the reranker changed, using the measures Ragas calls context recall and context precision:

| | Health before | Health after | Travel before | Travel after |
|---|---|---|---|---|
| Context recall | 0.91 | 0.95 | 0.91 | 0.93 |
| Context precision | 0.77 | 0.76 | 0.79 | 0.83 |
| First right clause (MRR) | 0.81 | 0.82 | 0.86 | 0.92 |

`evals/ragas_check.py` scores the same retrievals with [Ragas](https://github.com/explodinggradients/ragas) itself and fails if its numbers differ from these.

Read these with care:

- The sets are small. On travel, one question is worth 3.6 points, so the gain over embeddings is four questions.
- Both the policies and the questions were written for this project. The insurers are fictional.
- The reranker completed one more health question and no more travel ones. Its gain on travel is in the order of the clauses. It adds 23 MB to the first download and about 0.4 seconds to a question on the machine it was tested on.
- On travel, Clarus finds no more of the clauses that go against you than embeddings alone (88% each).
- Written answers have not been scored. The Ragas measures for those, such as faithfulness, need a paid model as the judge.
- The "weak match" warning caught 4 of 10 off-topic questions.

Three ideas were dropped because the tests showed no gain: a separate search for opposing clauses, expanding the query from the first results, and using the reranker's score to spot off-topic questions. Rejection letters are not reranked, because that has not been tested. Equal-weight rank fusion did worse than embeddings alone.

## What is different here

Insurance RAG projects are common, and so are paid policy checkers. Most of the open-source ones found in a search in December 2026 were Python apps that split the PDF, embed it and answer from the nearest passages. This one differs in three ways: it retrieves along the policy's own cross-references and definitions, it runs entirely in the browser, and it reports a held-out test, including where it does worse.

## Limits

- Parsing was also tried by hand on nine real insurers' PDFs. Standard health wordings read well. Benefit tables, long endorsement lists and some multi-column layouts do not, and clause numbers there can differ from the printed ones. There is no accuracy figure for real policies.
- Scanned PDFs are refused. There is no OCR.
- English only.
- The 3D opening needs a graphics card. Without one, the page shows its words alone so that scrolling stays smooth.
- The Claude step has been tested against mocks, not the live API.
- It is a reading aid, not advice.

## Run it

```bash
npm install
```

```bash
npm run dev
```

`npm test` runs the unit and retrieval tests, `npm run build` then `npm run test:e2e` the browser tests, and `npm run eval` the retrieval scores. The build is a static site in `dist/` (about 63 MB, mostly the two models) that any static host can serve.

For written answers, choose **Connect Claude** and paste an Anthropic API key. It is held in memory only. For a live site, turn on GitHub Pages (Source: GitHub Actions) and run the **Publish site** workflow.

## Credits

MIT licence. Bundled: [all-MiniLM-L6-v2](https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2) and [ms-marco-MiniLM-L6-v2](https://huggingface.co/cross-encoder/ms-marco-MiniLM-L6-v2) (both Apache 2.0), quantised to int8. Built with pdf.js, ONNX Runtime Web, three.js, React, Vite, Marcellus and Hanken Grotesk.
