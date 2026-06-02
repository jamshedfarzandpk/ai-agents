# AI Recruitment Platform — Enterprise Architecture Document
**Version:** 1.0.0  
**Date:** June 2026  
**Classification:** Internal — Principal Architect Review  

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [High-Level Architecture](01-high-level-architecture.md)
3. [AI Agent Architecture](02-ai-agent-architecture.md)
4. [Laravel Backend Architecture](03-laravel-architecture.md)
5. [Python AI Services](04-python-ai-services.md)
6. [LangGraph Design](05-langgraph-design.md)
7. [Database Design](06-database-design.md)
8. [Infrastructure Architecture](07-infrastructure.md)
9. [Security & GDPR](08-security-gdpr.md)
10. [AI Engineering Best Practices](09-ai-engineering.md)
11. [Deliverables & Diagrams](10-deliverables.md)

---

## Executive Summary

This document describes the production-grade architecture for an AI-powered Recruitment Platform targeting the European market. The platform combines a Laravel API gateway with a Python/FastAPI AI microservices layer, orchestrated via LangGraph, deployed on AWS EKS, and designed from the ground up for GDPR compliance.

### Core Design Principles

| Principle | Implementation |
|-----------|---------------|
| Domain Separation | Laravel owns business logic; Python owns AI/ML workloads |
| Event-Driven | RabbitMQ for async agent task dispatch |
| GDPR-First | PII encryption, data residency (EU regions), right-to-erasure |
| AI Reliability | Human-in-the-loop checkpoints, fallback models, guardrails |
| Multi-Tenancy | Org-scoped data isolation at every layer |
| Observability | OpenTelemetry, structured logging, LangSmith tracing |

### Technology Stack Summary

```
Frontend          → React/Next.js (recruiter dashboard)
API Gateway       → Laravel 11 (REST + OpenAPI)
AI Orchestration  → Python FastAPI + LangGraph
LLM Provider      → OpenAI GPT-4o / text-embedding-3-large
Search            → Elasticsearch 8.x
Message Broker    → RabbitMQ 3.13
Cache             → Redis 7.x
Primary DB        → PostgreSQL 16
File Storage      → MinIO (self-hosted S3-compatible) / AWS S3
Container Runtime → Docker + Kubernetes (AWS EKS)
CI/CD             → GitHub Actions + ArgoCD
Observability     → Prometheus + Grafana + Jaeger + LangSmith
```
