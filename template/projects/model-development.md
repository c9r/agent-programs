# Model development

## What it's for

Training, fine-tuning or adapting a model until it does something measurably better than what exists: a classifier, a ranking model, a fine-tuned language model, a vision pipeline. Its central question is usually whether the model can beat the baseline at all, and that is the question to measure first.

## What it delivers, and where

The model and the means to reproduce it: training code, data versions, configuration, and the evaluation that judges it, versioned in their own repository and referred to by SHA, with weights wherever the program stores artifacts. The program repository holds the plan, the experiment log with every run's settings and results, the baselines, and the reasoning behind each change of direction.

## How it's staffed

A project lead who owns the evaluation and the decisions it drives, a worker for data, and one or two for training runs. Sometimes a separate worker builds and guards the evaluation set. Spending on compute is usually reserved, or bounded by a budget the owner sets.

## What tends to work

- **Build the evaluation first,** on held-out data that looks like the real task, and measure the simplest baseline on it before training anything.
- **Treat the evaluation set as a shared deliverable** with one owner. A change to it changes every number before it, so it's versioned and changed deliberately, and training data never leaks into it.
- **Log every run** with its data version, code SHA, settings and results, including the failures. An unlogged run is a rumor.
- **Change one thing at a time** where the cost allows, and repeat what surprises you.
- **Look at the outputs,** not just the metric: a sample of predictions, especially the failures, read as the model's user would.

## How done is judged

By the evaluation on held-out data that resembles the real use, against the baseline, with the spread across runs, and by what a user sees when they look at its actual outputs.

## How it tends to go wrong

- A metric improves because the evaluation leaked into training, or drifted to fit the model.
- The hard question waits behind infrastructure, and weeks of training run before anyone knows whether the approach can beat the baseline.
- Compute is spent on runs nobody can reproduce or compare.
