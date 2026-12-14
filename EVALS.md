# Evals

Every number in this file comes from `npm run eval`. Each result lists the date, commit, model, prompt versions and the command that produced it.

## Suites

| Suite     | Service   | Measures                                             | Status      |
| --------- | --------- | ---------------------------------------------------- | ----------- |
| retrieval | knowledge | recall@k of the expected source page                 | not written |
| answer    | knowledge | grounded, cited, correct; escalates when it should   | not written |
| draft     | inbox     | reply quality against reviewed replies               | not written |
| scope     | scoping   | requirements coverage against hand-written baselines | not written |

Cases live in `evals/<suite>/cases.jsonl`.

## Results

None yet.
