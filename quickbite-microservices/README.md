# QuickBite Delivery - Demand-driven Food Delivery & Order Orchestration

Spring Boot 3.3 / Spring Cloud 2023 microservices (Java 17) with PostgreSQL, JWT + OTP authentication, role based access control,
Eureka service discovery, API gateway, client-side load balancing, circuit breakers, Docker and Terraform.
Course: **24SDCS03R - SOA Programming and Microservices** (problem statement PS014).

```
                         +-------------------+
   Web / Postman  --->   |   api-gateway     |  :8080   JWT check, RBAC, rate limit, circuit breaker, retry
                         +---------+---------+
                                   | lb://  (Eureka + Spring Cloud LoadBalancer, round robin)
        +------------+-------------+--------------+-------------+
        v            v                            v             v
  auth-service  restaurant-service  <------  order-service  ------>  payment-service
     :8081          :8082          RestClient    :8083     RestClient     :8084
        \            |             (quote)         |        (charge/refund, idempotent)
         \___________+___________ PostgreSQL "quickbite" ______/
                       service-registry (Eureka) :8761
```

| Module | Port | Responsibility |
|---|---|---|
| `quickbite-common` | - | Shared JWT provider, servlet security, error envelope, global exception handler, DB auto-create |
| `service-registry` | 8761 | Eureka server |
| `api-gateway` | 8080 | Single entry point: JWT validation, role rules, rate limiting, circuit breaker + fallbacks, load balanced routing |
| `auth-service` | 8081 | Register, login, **OTP login**, password reset, refresh-token rotation, lockout, admin user management |
| `restaurant-service` | 8082 | Restaurants + menus (CRUD, search by dish/city/cuisine, caching, ownership checks), order quote API |
| `order-service` | 8083 | Order state machine, **Order -> Payment** orchestration, accept/reject, refunds, promo codes, tracking timeline, analytics |
| `payment-service` | 8084 | Simulated gateway (UPI / Card / Wallet / COD), idempotent charges, refunds, ledger |

## 1. Run it - three options

### A. STS / Eclipse (what you use)
1. Start **PostgreSQL** (default `localhost:5432`, user `postgres`, password `postgres`). *You do not create any database* - the services create `quickbite` on first start.
   No local Postgres? `docker compose up -d postgres`.
2. `File > Import > Maven > Existing Maven Projects` -> select this folder -> all 7 modules appear.
3. Open the **Boot Dashboard**, start in this order: `service-registry`, then `auth-service`, `restaurant-service`, `payment-service`, `order-service`, finally `api-gateway`.
4. Open <http://localhost:8761> - all services should be UP. Gateway is <http://localhost:8080>.

### B. One click scripts
* Windows: double click `scripts\start-all.bat` (builds on first run). Second order instance for the load balancing demo: `scripts\start-second-order-instance.bat`.
* macOS/Linux: `./scripts/start-all.sh` (`SECOND_ORDER=1 ./scripts/start-all.sh` adds the 2nd instance), stop with `./scripts/stop-all.sh`.

### C. Docker
```
docker compose up -d --build                       # everything incl. Postgres
docker compose up -d --scale order-service=3       # 3 load balanced order instances
```

Passwords, secrets and URLs are environment variables with safe local defaults (`DB_URL`, `DB_USER`, `DB_PASSWORD`, `JWT_SECRET`, `INTERNAL_KEY`, `EUREKA_URL`, `OTP_EXPOSE`, `PORT`).

## 2. Demo accounts (seeded on first start)

| Role | E-mail | Password | Owns |
|---|---|---|---|
| ADMIN | admin@quickbite.com | Admin@123 | everything |
| RESTAURANT_OWNER | owner@quickbite.com | Owner@123 | restaurants 1, 3, 5 |
| RESTAURANT_OWNER | owner2@quickbite.com | Owner@123 | restaurants 2, 4, 6 |
| CUSTOMER | customer@quickbite.com | Customer@123 | - |

Test payment instruments: card `4242 4242 4242 4242` succeeds, `4000 0000 0000 0002` is declined, `... 9995` insufficient funds, UPI `name@bank` succeeds (`fail@bank` is declined), COD always authorises.
Promo codes: `WELCOME20`, `FEAST15`, `LUNCH10`.

## 3. Postman (2 minutes)
Import `postman/QuickBite.postman_collection.json` (+ the environment). Run the folders top to bottom or use the **Collection Runner**.
Test scripts save tokens and ids automatically (`customerToken`, `ownerToken`, `orderId`, `otp` ...). Folder 0 shows Eureka and the round-robin load balancing, folder 1 JWT/OTP/RBAC, folder 2 menus, folder 3 the full Order -> Payment flow, folder 4 payments. Every negative case (401, 403, 400, 402, 409) is included with an assertion.

**OTP demo:** `POST /api/auth/otp/request` returns `devOtp` (and the code is printed in the auth-service console) -> `POST /api/auth/otp/verify`. Set `OTP_EXPOSE=false` for production.

## 4. Rubric map (where to look in the code)

| Rubric criterion | Implementation |
|---|---|
| Microservices design, service discovery, config, error handling | 6 services + `quickbite-common`; every service registers in Eureka; env-var driven `application.yml`; `GlobalExceptionHandler` returns one `ApiResponse` envelope with stable error codes |
| REST API, HTTP methods, validation, status codes | `*Controller` classes: GET/POST/PUT/PATCH/DELETE, Bean Validation on every DTO, 200/201/400/401/402/403/404/409/429/503 used deliberately |
| Security: JWT, RBAC, protected endpoints | `JwtTokenProvider` (HS256, issuer, expiry, `TOKEN_EXPIRED` vs `TOKEN_INVALID`), `SecurityConfig` (stateless), `@PreAuthorize` roles, ownership rules in services, BCrypt, account lockout, refresh rotation, OTP (hashed, expiring, single use, attempt limited), gateway strips spoofable headers |
| Database + CRUD + relationships + transactions | JPA/PostgreSQL: Restaurant 1-N MenuItem, Order 1-N OrderItem / OrderEvent, Specifications search, `@Transactional`, optimistic locking (`@Version`), unique idempotency keys, indexes |
| API gateway + load balancing + integration | `api-gateway` routes `lb://service`, JWT filter, rate limiter, CircuitBreaker + Retry filters + fallback controller; `/api/<svc>/_instance` proves round robin |
| Reliable inter-service communication | `order-service` clients: `@LoadBalanced RestClient`, timeouts, Resilience4j Retry + CircuitBreaker, idempotent payment calls, compensating refund (saga), no remote calls inside DB transactions |
| Testing: JUnit 5, AssertJ, Spring Boot Test, contract | ~90 tests: unit (`AuthServiceTest`, `PaymentRulesTest`, `OrderStatusTest`, `JwtTokenProviderTest`), integration with MockMvc + H2 (`*IntegrationTest`), **consumer contract tests** (`ClientContractTest`), gateway filter tests. `mvn verify` |
| New feature (final review) | **Live order tracking timeline + ETA, promo engine, restaurant analytics (revenue, top dishes), OTP login, idempotent checkout, rate limiting** |
| Docker / Terraform / deployment | `Dockerfile`, `docker-compose.yml` (scalable), `infra/terraform` (AWS EC2 + EIP + security group, outputs gateway URL), `.github/workflows/ci.yml` |
| GitHub, documentation, team | this README, `docs/TEAM_AND_GIT.md` (roles, branching, commit convention, review checklist), CI pipeline |

## 5. Resilience demo (for the viva)
1. Start two `order-service` instances; call `GET /api/orders/_instance` several times through the gateway -> port alternates.
2. Stop `payment-service`, place an order -> after ~1 s a clean `503 SERVICE_UNAVAILABLE` ("you were not charged"), the order is kept as `PAYMENT_FAILED`, browsing restaurants still works.
3. Start it again; within ~10 s the circuit closes and orders succeed.
4. Reject an order as the restaurant -> the order becomes `REJECTED` and the payment `REFUNDED` automatically.

## 6. Build & test
```
mvnw clean verify          # compiles everything and runs all tests (H2, no DB needed)
mvnw -pl order-service test
```

## 7. API cheat sheet (via the gateway on :8080)
```
POST /api/auth/register | login | otp/request | otp/verify | refresh | logout | password/reset     GET /api/auth/me
GET  /api/auth/users (ADMIN)                                      PATCH /api/auth/users/{id}/status (ADMIN)
GET  /api/restaurants?q=&city=&cuisine=&openOnly=&sort=&page=&size=      GET /api/restaurants/{id}  /{id}/menu  /cuisines  /cities
POST/PUT/PATCH/DELETE /api/restaurants..., /api/restaurants/{id}/menu, /api/restaurants/menu-items/{id}[/availability]   (OWNER|ADMIN)
POST /api/orders (CUSTOMER)   GET /api/orders/my   GET /api/orders/{id}   POST /api/orders/{id}/cancel
GET  /api/orders/incoming (OWNER)  POST /api/orders/{id}/accept | reject   PATCH /api/orders/{id}/status   GET /api/orders/analytics
POST /api/payments   GET /api/payments/order/{orderId}   GET /api/payments/my   POST /api/payments/order/{orderId}/refund (ADMIN / internal)
```

## 8. Web UI (`web/`)
A Next.js storefront: restaurant browsing, menu + cart, checkout with promo and payment methods, live order tracking,
login with **password or e-mail OTP**, forgot-password, role based **kitchen dashboard** (orders board, menu CRUD, sold-out toggles, insights) and an **admin console**.
It speaks exactly the REST contract of the gateway, so with the Spring services running:
```
cd web
npm install
npm run dev          # .env.local already contains NEXT_PUBLIC_API_BASE=http://localhost:8080
```
Remove `NEXT_PUBLIC_API_BASE` and the app falls back to its built-in demo API (needs `DATABASE_URL` and `npx drizzle-kit push`).
