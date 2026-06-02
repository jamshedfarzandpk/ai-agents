# 7. Infrastructure Architecture

## 7.1 Overall Infrastructure Diagram

```mermaid
graph TB
    subgraph INTERNET["Internet"]
        USR[Users / Clients]
    end

    subgraph AWS_EU["AWS eu-west-1 (Ireland) — Primary"]
        subgraph EDGE["Edge Layer"]
            R53[Route 53 DNS]
            CF[CloudFront CDN]
            WAF[AWS WAF]
            ALB[Application Load Balancer]
        end

        subgraph EKS["EKS Cluster"]
            subgraph NS_APP["Namespace: app"]
                LV_DEP[Laravel Deployment<br/>HPA: 3-20 pods]
                LV_WKR[Laravel Horizon Workers<br/>HPA: 2-10 pods]
            end
            subgraph NS_AI["Namespace: ai"]
                ORCH[AI Orchestrator<br/>HPA: 2-15 pods]
                EMB_SVC[Embedding Service<br/>HPA: 1-5 pods]
                SRCH_SVC[Search Service<br/>HPA: 1-5 pods]
                DOC_SVC[Document Service<br/>HPA: 1-3 pods]
                KEDA[KEDA Autoscaler]
            end
            subgraph NS_INFRA["Namespace: infra"]
                NGINX_ING[NGINX Ingress Controller]
                CERT_MGR[Cert Manager]
                EXT_SEC[External Secrets Operator]
            end
            subgraph NS_OBS["Namespace: observability"]
                PROM[Prometheus]
                GRAF[Grafana]
                JAEGER[Jaeger]
                LOKI[Loki]
            end
        end

        subgraph RDS["RDS Aurora PostgreSQL"]
            PG_W[Writer Instance]
            PG_R1[Reader Instance 1]
            PG_R2[Reader Instance 2]
        end

        subgraph CACHE["ElastiCache"]
            REDIS_P[Redis Primary]
            REDIS_R[Redis Replica]
        end

        subgraph SEARCH["Elasticsearch (MSK/Self-hosted)"]
            ES1[Data Node 1]
            ES2[Data Node 2]
            ES3[Data Node 3]
            ES_M[Master Node]
        end

        subgraph MSG["Amazon MQ / Self-hosted RabbitMQ"]
            MQ1[RabbitMQ Node 1]
            MQ2[RabbitMQ Node 2]
            MQ3[RabbitMQ Node 3]
        end

        S3_STORE[S3 Bucket<br/>CV Files / Documents]
        KMS[AWS KMS<br/>Encryption Keys]
        SM[AWS Secrets Manager]
    end

    subgraph AWS_EU2["AWS eu-central-1 (Frankfurt) — DR"]
        RDS_DR[Aurora Global DB<br/>Read Replica]
        S3_DR[S3 Replication Bucket]
        EKS_DR[EKS Standby Cluster]
    end

    USR --> R53
    R53 --> CF
    CF --> WAF
    WAF --> ALB
    ALB --> NGINX_ING
    NGINX_ING --> LV_DEP
    NGINX_ING --> ORCH
    LV_DEP --> PG_W
    LV_DEP --> REDIS_P
    LV_DEP --> MQ1
    ORCH --> PG_W
    ORCH --> REDIS_P
    ORCH --> ES1
    ORCH --> S3_STORE
    MQ1 --> ORCH
    PG_W --> RDS_DR
    S3_STORE --> S3_DR
```

---

## 7.2 Kubernetes Deployment Architecture

### EKS Cluster Configuration

```yaml
# eksctl cluster config
apiVersion: eksctl.io/v1alpha5
kind: ClusterConfig

metadata:
  name: recruitment-platform
  region: eu-west-1
  version: "1.30"
  tags:
    Environment: production
    Project: recruitment-platform
    DataClassification: confidential

managedNodeGroups:
  - name: app-nodes
    instanceType: m6i.xlarge    # 4 vCPU, 16GB RAM
    minSize: 3
    maxSize: 20
    desiredCapacity: 5
    availabilityZones: ["eu-west-1a", "eu-west-1b", "eu-west-1c"]
    labels:
      role: app
    taints: []
    iam:
      attachPolicyARNs:
        - arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy
        - arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy
        - arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryReadOnly
        - arn:aws:iam::aws:policy/AmazonS3ReadOnlyAccess

  - name: ai-nodes
    instanceType: c6i.2xlarge   # 8 vCPU, 16GB RAM — CPU-optimised for inference
    minSize: 2
    maxSize: 30
    desiredCapacity: 4
    availabilityZones: ["eu-west-1a", "eu-west-1b", "eu-west-1c"]
    labels:
      role: ai-workload
    taints:
      - key: ai-workload
        value: "true"
        effect: NoSchedule

  - name: infra-nodes
    instanceType: m6i.large
    minSize: 2
    maxSize: 5
    desiredCapacity: 3
    labels:
      role: infra
```

### Laravel API Deployment

```yaml
# k8s/app/laravel-deployment.yaml
apiVersion: apps/v1
kind: Deployment
metadata:
  name: laravel-api
  namespace: app
  labels:
    app: laravel-api
    version: "1.0.0"
spec:
  replicas: 3
  selector:
    matchLabels:
      app: laravel-api
  strategy:
    type: RollingUpdate
    rollingUpdate:
      maxSurge: 2
      maxUnavailable: 0          # Zero-downtime deployment
  template:
    metadata:
      labels:
        app: laravel-api
      annotations:
        prometheus.io/scrape: "true"
        prometheus.io/port: "9000"
    spec:
      serviceAccountName: laravel-api-sa
      terminationGracePeriodSeconds: 60
      
      affinity:
        podAntiAffinity:
          requiredDuringSchedulingIgnoredDuringExecution:
            - labelSelector:
                matchExpressions:
                  - key: app
                    operator: In
                    values: [laravel-api]
              topologyKey: kubernetes.io/hostname
      
      containers:
        - name: laravel-api
          image: ECR_REGISTRY/recruitment/laravel-api:TAG
          ports:
            - containerPort: 9000
          
          env:
            - name: APP_ENV
              value: production
            - name: DB_PASSWORD
              valueFrom:
                secretKeyRef:
                  name: db-credentials
                  key: password
          
          envFrom:
            - configMapRef:
                name: laravel-config
            - secretRef:
                name: laravel-secrets
          
          resources:
            requests:
              cpu: "250m"
              memory: "512Mi"
            limits:
              cpu: "1000m"
              memory: "1Gi"
          
          livenessProbe:
            httpGet:
              path: /health
              port: 9000
            initialDelaySeconds: 30
            periodSeconds: 10
            failureThreshold: 3
          
          readinessProbe:
            httpGet:
              path: /health/ready
              port: 9000
            initialDelaySeconds: 10
            periodSeconds: 5
          
          securityContext:
            runAsNonRoot: true
            runAsUser: 1000
            readOnlyRootFilesystem: true
            allowPrivilegeEscalation: false
          
          volumeMounts:
            - name: app-storage
              mountPath: /var/www/storage/app
            - name: tmp
              mountPath: /tmp
      
      volumes:
        - name: app-storage
          emptyDir: {}
        - name: tmp
          emptyDir: {}
```

### Horizontal Pod Autoscaler

```yaml
# k8s/app/laravel-hpa.yaml
apiVersion: autoscaling/v2
kind: HorizontalPodAutoscaler
metadata:
  name: laravel-api-hpa
  namespace: app
spec:
  scaleTargetRef:
    apiVersion: apps/v1
    kind: Deployment
    name: laravel-api
  minReplicas: 3
  maxReplicas: 20
  metrics:
    - type: Resource
      resource:
        name: cpu
        target:
          type: Utilization
          averageUtilization: 65
    - type: Resource
      resource:
        name: memory
        target:
          type: Utilization
          averageUtilization: 75
  behavior:
    scaleUp:
      stabilizationWindowSeconds: 60
      policies:
        - type: Pods
          value: 3
          periodSeconds: 60
    scaleDown:
      stabilizationWindowSeconds: 300
      policies:
        - type: Pods
          value: 1
          periodSeconds: 60
```

### KEDA ScaledObject for AI Workers

```yaml
# k8s/ai/keda-scaledobject.yaml
apiVersion: keda.sh/v1alpha1
kind: ScaledObject
metadata:
  name: ai-orchestrator-scaler
  namespace: ai
spec:
  scaleTargetRef:
    name: ai-orchestrator
  minReplicaCount: 2
  maxReplicaCount: 30
  cooldownPeriod: 300
  triggers:
    - type: rabbitmq
      metadata:
        host: amqp://rabbitmq.infra.svc.cluster.local
        queueName: ai.cv_parse_requested
        queueLength: "5"       # Scale up when 5+ messages per pod
    - type: rabbitmq
      metadata:
        host: amqp://rabbitmq.infra.svc.cluster.local
        queueName: ai.candidate_rank_requested
        queueLength: "10"
```

---

## 7.3 Docker Architecture

### Laravel Dockerfile

```dockerfile
# docker/laravel/Dockerfile
FROM php:8.3-fpm-alpine AS base

RUN apk add --no-cache \
    libpq-dev \
    libzip-dev \
    redis \
    && docker-php-ext-install pdo_pgsql zip opcache pcntl

COPY --from=composer:2.7 /usr/bin/composer /usr/bin/composer

# Build stage
FROM base AS builder
WORKDIR /app
COPY composer.json composer.lock ./
RUN composer install --no-dev --no-scripts --prefer-dist --optimize-autoloader

COPY . .
RUN composer run-script post-autoload-dump
RUN php artisan config:cache \
 && php artisan route:cache \
 && php artisan view:cache

# Production stage
FROM base AS production
WORKDIR /var/www/html

# Non-root user
RUN addgroup -g 1000 www && adduser -u 1000 -G www -s /bin/sh -D www

COPY --from=builder --chown=www:www /app .

USER www

EXPOSE 9000
CMD ["php-fpm"]
```

### Python AI Service Dockerfile

```dockerfile
# docker/ai-orchestrator/Dockerfile
FROM python:3.12-slim AS base

RUN apt-get update && apt-get install -y \
    libpq-dev gcc \
    && rm -rf /var/lib/apt/lists/*

# Build stage
FROM base AS builder
WORKDIR /app

COPY pyproject.toml uv.lock ./
RUN pip install uv && uv sync --frozen --no-dev

# Production stage
FROM base AS production
WORKDIR /app

RUN useradd -m -u 1000 appuser

COPY --from=builder /app/.venv .venv
COPY --chown=appuser:appuser . .

ENV PATH="/app/.venv/bin:$PATH"
ENV PYTHONUNBUFFERED=1
ENV PYTHONDONTWRITEBYTECODE=1

USER appuser

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=10s --start-period=20s \
    CMD python -c "import httpx; httpx.get('http://localhost:8000/health').raise_for_status()"

CMD ["uvicorn", "apps.orchestrator.main:app", "--host", "0.0.0.0", "--port", "8000", \
     "--workers", "4", "--loop", "uvloop", "--no-access-log"]
```

---

## 7.4 NGINX Ingress Configuration

```yaml
# k8s/infra/ingress.yaml
apiVersion: networking.k8s.io/v1
kind: Ingress
metadata:
  name: recruitment-ingress
  namespace: app
  annotations:
    nginx.ingress.kubernetes.io/ssl-redirect: "true"
    nginx.ingress.kubernetes.io/use-regex: "true"
    nginx.ingress.kubernetes.io/proxy-body-size: "50m"    # Max CV file size
    nginx.ingress.kubernetes.io/proxy-read-timeout: "300"
    nginx.ingress.kubernetes.io/proxy-send-timeout: "300"
    
    # Rate limiting
    nginx.ingress.kubernetes.io/limit-rps: "100"
    nginx.ingress.kubernetes.io/limit-connections: "20"
    
    # Security headers
    nginx.ingress.kubernetes.io/configuration-snippet: |
      more_set_headers "Strict-Transport-Security: max-age=31536000; includeSubDomains";
      more_set_headers "X-Content-Type-Options: nosniff";
      more_set_headers "X-Frame-Options: DENY";
      more_set_headers "Referrer-Policy: strict-origin-when-cross-origin";
      more_set_headers "Permissions-Policy: camera=(), microphone=(), geolocation=()";
    
    cert-manager.io/cluster-issuer: letsencrypt-prod

spec:
  ingressClassName: nginx
  tls:
    - hosts:
        - api.recruitment.eu
        - ai.recruitment.eu
      secretName: recruitment-tls
  rules:
    - host: api.recruitment.eu
      http:
        paths:
          - path: /
            pathType: Prefix
            backend:
              service:
                name: laravel-api
                port:
                  number: 9000
    - host: ai.recruitment.eu
      http:
        paths:
          - path: /api/v1/interviews
            pathType: Prefix
            backend:
              service:
                name: ai-orchestrator
                port:
                  number: 8000
```

---

## 7.5 Secrets Management

```yaml
# Using External Secrets Operator → AWS Secrets Manager

apiVersion: external-secrets.io/v1beta1
kind: ExternalSecret
metadata:
  name: laravel-secrets
  namespace: app
spec:
  refreshInterval: 1h
  secretStoreRef:
    kind: ClusterSecretStore
    name: aws-secretsmanager
  target:
    name: laravel-secrets
    creationPolicy: Owner
  data:
    - secretKey: DB_PASSWORD
      remoteRef:
        key: /recruitment/production/database
        property: password
    - secretKey: APP_KEY
      remoteRef:
        key: /recruitment/production/laravel
        property: app_key
    - secretKey: OPENAI_API_KEY
      remoteRef:
        key: /recruitment/production/openai
        property: api_key
    - secretKey: RABBITMQ_PASSWORD
      remoteRef:
        key: /recruitment/production/rabbitmq
        property: password
```

---

## 7.6 Monitoring & Observability Stack

```mermaid
graph LR
    subgraph APPS["Applications"]
        LV[Laravel]
        PY[Python Services]
        MQ[RabbitMQ]
        PG[PostgreSQL]
    end

    subgraph COLLECTION["Collection Layer"]
        PROM[Prometheus<br/>Metrics Scraping]
        LOKI[Loki<br/>Log Aggregation]
        JAEGER[Jaeger<br/>Distributed Tracing]
        OTEL[OpenTelemetry<br/>Collector]
    end

    subgraph VISUALISATION["Visualisation"]
        GRAF[Grafana Dashboards]
        ALERT[AlertManager]
        PAGERDUTY[PagerDuty]
        LANGSMITH[LangSmith<br/>AI Observability]
    end

    LV -->|metrics| PROM
    PY -->|metrics| PROM
    LV -->|logs| LOKI
    PY -->|logs| LOKI
    PY -->|traces| OTEL
    LV -->|traces| OTEL
    OTEL --> JAEGER
    PROM --> GRAF
    LOKI --> GRAF
    JAEGER --> GRAF
    GRAF --> ALERT
    ALERT --> PAGERDUTY
    PY -->|LLM calls| LANGSMITH
    LANGSMITH --> GRAF
```

### Key Metrics to Track

```yaml
# Prometheus recording rules
groups:
  - name: recruitment_platform
    rules:
      # API performance
      - record: api:request_duration:p99
        expr: histogram_quantile(0.99, rate(laravel_request_duration_bucket[5m]))
      
      # AI task throughput
      - record: ai:tasks:completion_rate
        expr: rate(ai_tasks_completed_total[5m])
      
      # Queue depth
      - record: mq:queue:depth
        expr: rabbitmq_queue_messages_ready
      
      # LLM costs
      - record: llm:tokens:hourly_cost
        expr: sum(rate(openai_tokens_used_total[1h])) * 0.000015
      
      # Human review backlog
      - record: ai:human_review:backlog
        expr: ai_tasks_awaiting_review_total

  - name: alerts
    rules:
      - alert: HighAPILatency
        expr: api:request_duration:p99 > 2.0
        for: 5m
        labels:
          severity: warning
        annotations:
          summary: "API P99 latency above 2 seconds"
      
      - alert: LLMCostSpike
        expr: llm:tokens:hourly_cost > 500
        for: 10m
        labels:
          severity: critical
        annotations:
          summary: "LLM hourly cost exceeds €500"
      
      - alert: HumanReviewBacklog
        expr: ai:human_review:backlog > 50
        for: 15m
        labels:
          severity: warning
        annotations:
          summary: "More than 50 AI tasks awaiting human review"
```

---

## 7.7 CI/CD Pipeline

```mermaid
graph LR
    DEV[Developer<br/>Push to branch] --> GHA[GitHub Actions<br/>Trigger]
    
    subgraph CI["Continuous Integration"]
        GHA --> LINT[Lint + Static Analysis]
        LINT --> TEST[Unit + Integration Tests]
        TEST --> SCAN[Security Scan<br/>Trivy + Snyk]
        SCAN --> BUILD[Docker Build]
        BUILD --> PUSH[Push to ECR]
    end
    
    subgraph CD_STAGING["CD — Staging"]
        PUSH --> ARGO_STAGE[ArgoCD<br/>Sync Staging]
        ARGO_STAGE --> SMOKE[Smoke Tests]
        SMOKE --> E2E[E2E Tests<br/>Playwright]
    end
    
    subgraph CD_PROD["CD — Production (Blue/Green)"]
        E2E -->|manual approval| ARGO_PROD[ArgoCD<br/>Sync Production]
        ARGO_PROD --> BG[Blue/Green Switch<br/>via ALB weights]
        BG --> HEALTH[Health Checks]
        HEALTH -->|pass| COMPLETE[Deployment Complete]
        HEALTH -->|fail| ROLLBACK[Auto Rollback]
    end
```

### GitHub Actions Workflow (Laravel)

```yaml
# .github/workflows/laravel-ci.yml
name: Laravel CI/CD

on:
  push:
    branches: [main, staging]
    paths:
      - 'laravel/**'

jobs:
  test:
    runs-on: ubuntu-latest
    services:
      postgres:
        image: postgres:16-alpine
        env:
          POSTGRES_DB: recruitment_test
          POSTGRES_USER: postgres
          POSTGRES_PASSWORD: postgres
        options: >-
          --health-cmd pg_isready
          --health-interval 10s
      redis:
        image: redis:7-alpine
    
    steps:
      - uses: actions/checkout@v4
      
      - name: Setup PHP
        uses: shivammathur/setup-php@v2
        with:
          php-version: '8.3'
          extensions: pdo_pgsql, redis, zip
          coverage: pcov
      
      - name: Install dependencies
        run: composer install --no-interaction --prefer-dist
        working-directory: laravel
      
      - name: Run tests
        run: php artisan test --coverage --min=80
        working-directory: laravel
        env:
          DB_CONNECTION: pgsql
          DB_HOST: localhost
          DB_DATABASE: recruitment_test
      
      - name: Static analysis
        run: vendor/bin/phpstan analyse --level=8
        working-directory: laravel
  
  build-and-push:
    needs: test
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      
      - name: Configure AWS credentials
        uses: aws-actions/configure-aws-credentials@v4
        with:
          role-to-assume: arn:aws:iam::ACCOUNT_ID:role/github-actions-role
          aws-region: eu-west-1
      
      - name: Login to ECR
        uses: aws-actions/amazon-ecr-login@v2
      
      - name: Build and push
        uses: docker/build-push-action@v5
        with:
          context: laravel
          file: docker/laravel/Dockerfile
          push: true
          tags: |
            ${{ env.ECR_REGISTRY }}/recruitment/laravel-api:${{ github.sha }}
            ${{ env.ECR_REGISTRY }}/recruitment/laravel-api:latest
          cache-from: type=gha
          cache-to: type=gha,mode=max
```

---

## 7.8 Blue/Green Deployment

```yaml
# ArgoCD Rollout (Argo Rollouts)
apiVersion: argoproj.io/v1alpha1
kind: Rollout
metadata:
  name: laravel-api
  namespace: app
spec:
  replicas: 5
  strategy:
    blueGreen:
      activeService: laravel-api-active
      previewService: laravel-api-preview
      autoPromotionEnabled: false       # Require manual promotion
      scaleDownDelaySeconds: 300        # Keep blue alive 5 min after switch
      prePromotionAnalysis:
        templates:
          - templateName: smoke-tests
        args:
          - name: service-name
            value: laravel-api-preview
      postPromotionAnalysis:
        templates:
          - templateName: error-rate
```

---

## 7.9 Disaster Recovery

| Component | RTO | RPO | Strategy |
|-----------|-----|-----|----------|
| PostgreSQL | 15 min | 5 min | Aurora Global DB, automated failover |
| Redis | 5 min | 1 min | ElastiCache multi-AZ |
| Elasticsearch | 30 min | 10 min | Cross-AZ replicas + snapshot to S3 |
| RabbitMQ | 10 min | 0 | Quorum queues (3-node) |
| S3/MinIO | N/A | N/A | Cross-region replication |
| EKS | 30 min | N/A | IaC (Terraform) re-provision in DR region |
| Application | 15 min | N/A | ArgoCD sync to DR cluster |

---

## 7.10 Estimated Infrastructure Costs (Monthly, AWS eu-west-1)

| Resource | Specification | Monthly Cost (EUR) |
|----------|--------------|-------------------|
| EKS Cluster | 3 node groups, ~15 nodes avg | €1,800 |
| RDS Aurora PostgreSQL | db.r6g.xlarge writer + 2 readers | €900 |
| ElastiCache Redis | cache.r6g.large, cluster mode | €350 |
| Elasticsearch | 3x r6g.large.elasticsearch | €700 |
| Amazon MQ (RabbitMQ) | mq.m5.large, 3-node | €400 |
| S3 + CloudFront | 500GB storage + 10TB egress | €250 |
| ALB + WAF | 2 ALBs + WAF rules | €150 |
| Secrets Manager | ~50 secrets | €20 |
| CloudWatch / X-Ray | Logs + traces | €200 |
| ECR | Container registry | €30 |
| NAT Gateways | 3 AZs | €200 |
| **OpenAI API** | ~50M tokens/month avg | €750 |
| **Total** | | **~€5,750/month** |

> Note: OpenAI costs scale linearly with usage. At 200M tokens/month the AI spend reaches ~€3,000/month. Token optimisation strategies in Section 9 reduce this significantly.
