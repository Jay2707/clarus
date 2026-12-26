"""Scores the same retrievals with Ragas and checks that evals/results.json agrees.

npm run eval, then: pip install ragas rapidfuzz && python evals/ragas_check.py
Only the Ragas metrics that need no language model, so no API key and nothing leaves the machine.
"""
import asyncio
import json
import os
from pathlib import Path

os.environ["RAGAS_DO_NOT_TRACK"] = "true"  # it reports usage otherwise, and reads this when imported

from ragas.dataset_schema import SingleTurnSample
from ragas.metrics import IDBasedContextRecall, NonLLMContextPrecisionWithReference

here = Path(__file__).parent
results = json.loads((here / "results.json").read_text())
retrieved = json.loads((here / "retrieved.json").read_text())
# Clause numbers must match exactly: 5.2 is not half of 5.3.
METRICS = {"recall": IDBasedContextRecall(), "precision": NonLLMContextPrecisionWithReference(threshold=1)}


async def mean(metric, rows):
    samples = [
        SingleTurnSample(retrieved_contexts=r["got"], reference_contexts=r["need"], retrieved_context_ids=r["got"], reference_context_ids=r["need"])
        for r in rows
    ]
    return sum([await metric.single_turn_ascore(s) for s in samples]) / len(samples)


for policy, modes in retrieved.items():
    for ours in results[policy]["scores"]:
        for name, metric in METRICS.items():
            theirs = asyncio.run(mean(metric, modes[ours["mode"]]))
            assert abs(theirs - ours[name]) < 1e-6, (policy, ours["mode"], name, theirs, ours[name])
            print(f"{policy:7} {ours['mode']:9} context {name:10} {theirs:.3f}")
print("Ragas agrees with results.json.")
