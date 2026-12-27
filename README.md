<div align="center">
  <img src="docs/images/logo.svg" alt="Mora AI logo" width="96" height="96">
  <h1>Mora AI</h1>
  <p><strong>Find where your build broke.</strong><br>Mora AI reads a failed CI/CD log, names the stage and the likely cause, and waits for your approval before a fix runs.</p>
  <p>
    <img alt="Node.js 20" src="https://img.shields.io/badge/Node.js-20-17100c">
    <img alt="React 18" src="https://img.shields.io/badge/React-18-17100c">
    <img alt="Three.js" src="https://img.shields.io/badge/Three.js-0.180-17100c">
    <img alt="Terraform and Kubernetes" src="https://img.shields.io/badge/AWS-Terraform%20%2B%20EKS-ecc06a">
    <a href="https://github.com/Vineetsahoo/Mora-AI/actions/workflows/ci.yml"><img alt="CI status" src="https://github.com/Vineetsahoo/Mora-AI/actions/workflows/ci.yml/badge.svg?branch=main"></a>
  </p>
  <p>
    <a href="https://mora-ai-ten.vercel.app">Live 3D site</a> |
    <a href="https://mora-ai-rwxr.onrender.com">Live dashboard</a> |
    <a href="#features">Features</a> |
    <a href="#run-it-on-your-computer">Run it</a> |
    <a href="#put-it-online">Put it online</a> |
    <a href="#guides">Guides</a>
  </p>
</div>

![The front page: "Find where your build broke" over a developer's room at night, with a marble machine on the workbench](docs/images/hero.webp)

## Why Mora AI

A deploy fails at 03:12. The log has thousands of lines, and one of them matters. Mora AI does the first part of the work:

- It reads the log and says what kind of failure it is, how serious, and at which stage.
- It suggests three steps to fix it.
- It stops there. The server refuses to run a fix until someone approves it.

If the cloud model can't be reached, a model on your own machine takes over. If that fails too, built-in rules still give an answer.

> **This is a working demo.** The log analysis is real. The three pipelines are sample data, and running a fix updates the demo's own state. It doesn't change your real systems.

## Two parts

| Part | What it is | Folder |
|---|---|---|
| **3D site** | One night at 03:12, told by scrolling. It runs on its own and checks logs in your browser. | `site/` |
| **Dashboard and API** | Trigger a failure, read the analysis, approve it and run the fix. | `frontend/`, `server.js` |

## Screenshots

| Inside the log | Down the pipeline |
|---|---|
| ![A tunnel made of log lines, with one red line at the end and the words "One matters."](docs/images/log.webp) | ![The marble machine at its fourth station, Containerize](docs/images/ride.webp) |
| **The readers** | **Your approval** |
| ![Bedrock Nova, drawn as a small sun inside a gear ring](docs/images/readers.webp) | ![The inside of a clock, with a lever and a "Hold to approve" button](docs/images/approve.webp) |
| **If nobody approves** | **If you do** |
| ![A wet city street at night with every car stopped, and the words "Even the rain stopped."](docs/images/night.webp) | ![Sunrise over the city with green signs on the towers, and the words "Good morning."](docs/images/morning.webp) |

The dashboard, after a failure on a sample pipeline:

![The dashboard, showing which AI providers are available and a new incident with Approve and Execute buttons](docs/images/dashboard.webp)

<p align="center">
  <img src="docs/images/phone-hero.webp" alt="The front page on a phone" width="30%">
  <img src="docs/images/phone-approve.webp" alt="The approval scene on a phone" width="30%">
  <img src="docs/images/phone-night.webp" alt="The stopped city on a phone" width="30%">
</p>

## Features

| Area | What you get |
|---|---|
| **Analysis** | Category, severity, failed stage, a short explanation and three steps to fix it |
| **Three readers** | Amazon Bedrock Nova first, then Ollama, then local rules |
| **Approval** | A fix can't run until the incident is approved, and the server enforces it |
| **Your own log** | Paste one on the 3D site, or send one to the API |
| **Monitoring** | Prometheus metrics, 6 alert rules, a ready-made Grafana dashboard, and logs in Loki |
| **Pipelines** | GitHub Actions for checks and for a manual deploy to EKS, plus a Jenkinsfile |
| **Infrastructure** | Terraform for AWS, Ansible for a server, Kubernetes files with autoscaling |

### What it looks for

| Category | Words such as | Stage | Severity |
|---|---|---|---|
| Build | module not found, build failed | Build | High |
| Test | assertion, test failed, coverage | Test | Medium |
| Config | invalid yaml, manifest, env var | Deploy | High |
| Dependency | version conflict, lockfile | Build | Medium |
| Infrastructure | OOMKilled, resource quota | Deploy | Critical |

These are the local rules. Bedrock and Ollama read the whole log instead of matching words.

## How it works

```mermaid
flowchart TD
  L[Failed log] --> S[Express API]
  S -->|first| B[Bedrock Nova<br>through AWS Lambda]
  B -.->|not available| O[Ollama<br>on your machine]
  O -.->|not available| R[Local rules]
  B --> I[Incident]
  O --> I
  R --> I
  I --> A{Approved?}
  A -->|no| W[Nothing runs]
  A -->|yes| F[Fix runs]
```

## Built with

| Part | Tools |
|---|---|
| 3D site | Three.js, GSAP, Lenis, Vite |
| Dashboard | React 18, TypeScript, Tailwind CSS, React Router, Vite |
| Server | Node.js, Express 5 |
| AI | Amazon Bedrock (Nova Lite), Ollama (Llama 3.2) |
| Monitoring | Prometheus, Grafana, Loki, Promtail |
| Delivery | Docker, GitHub Actions, Jenkins, Terraform, Ansible, Amazon EKS |

## Run it on your computer

You need [Node.js](https://nodejs.org) 20.19 or later.

### The dashboard and API

```sh
npm install
npm --prefix frontend install
npm run frontend:build
npm start                    # open http://localhost:3000
```

It works without any AI set up, because the local rules are always there.

While you change the dashboard, run `npm run dev` in one terminal and `npm run frontend:dev` in another, then open http://localhost:5173.

### The 3D site

```sh
cd site
npm install
npm run dev                  # open http://localhost:5174
```

### Everything, with monitoring

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/), open.

```sh
npm run docker:up            # app, Prometheus, Grafana, Loki
npm run docker:up:ollama     # the same, plus Ollama and its model
npm run docker:down          # stop
```

| Open | Address |
|---|---|
| Dashboard | http://localhost:3000 |
| Prometheus | http://localhost:9090 |
| Grafana | http://localhost:3001 (user `admin`, password `admin123`) |

Change the Grafana password in `docker-compose.yml` before anyone else can reach it.

### Try it

1. On the dashboard, trigger one of the pipelines.
2. Read the new incident: which provider answered, how serious it is and why.
3. Approve it, then execute it. The pipeline goes back to healthy.

Or send your own log:

```sh
curl -X POST http://localhost:3000/api/rca/analyze \
  -H "Content-Type: application/json" \
  -d '{"logText":"Pod terminated with OOMKilled due to memory limits."}'
```

## Settings

All of them are optional environment variables.

| Setting | Default | What it is |
|---|---|---|
| `PORT` | `3000` | The port the server uses |
| `RCA_API_URL` | none | Address of the Bedrock Lambda. Without it, Bedrock is skipped. |
| `BEDROCK_MODEL_ID` | `amazon.nova-lite-v1:0` | The Bedrock model name shown on the dashboard |
| `OLLAMA_ENABLED` | `true` | Set to `false` to skip Ollama |
| `OLLAMA_URL` | `http://127.0.0.1:11434` | Where Ollama runs |
| `OLLAMA_MODEL` | `llama3.2` | The Ollama model |
| `OLLAMA_AUTO_PULL` | `true` | Download the model at start if it is missing |
| `PROVIDER_STATUS_CACHE_TTL_MS` | `30000` | How long provider status is kept, in milliseconds |

## API

| Request | What it does |
|---|---|
| `POST /api/rca/analyze` | Analyses the `logText` you send |
| `GET /api/saas/dashboard` | Everything the dashboard shows |
| `POST /api/saas/trigger` | Fails a sample pipeline and opens an incident |
| `POST /api/saas/incidents/:id/approve` | Approves an incident |
| `POST /api/saas/incidents/:id/execute` | Runs the fix. Answers 400 if it isn't approved. |
| `GET /api/rca/providers` | Which providers are available |
| `GET /metrics` | Metrics for Prometheus |
| `GET /health` | Health check |

## Put it online

### Free: Vercel and Render

1. **Vercel**, for the 3D site: import this repository and set the root directory to `site`.
2. **Render**, for the dashboard and API: create a web service from this repository with Docker, and set `OLLAMA_ENABLED=false`. The health check is `/health`.

Render's free plan sleeps when nobody visits, so the first visit after that is slow.

### AWS

```sh
cd infra/terraform/aws
cp terraform.tfvars.example terraform.tfvars   # then edit it
terraform init
terraform plan
terraform apply
```

In `terraform.tfvars`:

- Set `key_name`, and set `allowed_ssh_cidr` to your own address.
- Set `lambda_zip_path = "../../lambda/rca/cppe-bedrock-rca.zip"`, or `enable_lambda = false` if you don't want Bedrock.
- `enable_eks` is off. Turning it on adds a Kubernetes cluster, which costs money while it runs.

After that:

- **A single server:** use the Ansible files in `infra/ansible`.
- **Kubernetes:** use the files in `infra/k8s`, or run the **CD to EKS** workflow on GitHub.
- **Ansible, image and Kubernetes together:** run `npm run cicd:deploy:eks` from Linux or WSL.

The [deployment guide](docs/deployment-commands-guide.md) has each step in order.

**Before other people rely on it:** there is no sign-in, so anyone who can open the dashboard can approve an incident. Incidents are kept in memory and are lost when the server restarts.

## Checks

GitHub Actions runs these on every push:

- the server's syntax, and a full build of the dashboard
- a start of the real server, with its health and provider addresses
- a build of the Docker image
- a SonarQube scan, if you have set one up

There are no unit tests yet.

## Where things are

| Path | What's in it |
|---|---|
| `server.js` | The API, the three readers and the metrics |
| `frontend/` | The dashboard |
| `site/` | The 3D site, with its own [README](site/README.md) |
| `infra/` | Terraform, Ansible, Kubernetes and the Bedrock Lambda |
| `monitoring/` | Prometheus, Grafana, Loki and Promtail settings |
| `.github/workflows/`, `Jenkinsfile` | The pipelines |
| `docs/` | The guides, and the images on this page |

## Guides

- [How it works from start to finish](docs/project-flow.md)
- [Deployment commands](docs/deployment-commands-guide.md)
- [Bedrock and Lambda](docs/bedrock-lambda-integration-guide.md)
- [GitHub Actions](docs/github-actions-cicd-guide.md)
- [Infrastructure plan](docs/infrastructure-rollout-plan.md)
