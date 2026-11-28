# Team coordination & Git workflow

## Ownership (edit names before the review)

| Member | Area | Modules / folders | Review-1 tasks | Review-2 / Final tasks |
|---|---|---|---|---|
| Member 1 (Tech lead) | Architecture, gateway, DevOps | `api-gateway`, `service-registry`, `infra/`, `Dockerfile`, CI | Eureka + gateway routes | Rate limit, circuit breaker, Terraform, Docker |
| Member 2 | Identity & security | `auth-service`, `quickbite-common` | Register/login/JWT | OTP, refresh rotation, lockout, RBAC |
| Member 3 | Catalogue | `restaurant-service` | Restaurant + menu CRUD | Search, caching, ownership rules |
| Member 4 | Orders & payments | `order-service`, `payment-service` | Order + payment entities | Saga, refunds, promo, analytics, contract tests |
| Member 5 | QA & frontend | `postman/`, tests, web UI | Postman collection | Integration tests, demo script, UI |

Everyone owns the unit tests of their own module. Cross-module changes need a review from the module owner.

## Branching (GitHub Flow + develop)

```
main        <- protected, only release PRs, tagged v1.0-review1, v1.0-review2, v1.0-final
develop     <- integration branch, CI must be green
feature/<module>-<short-name>     e.g. feature/order-refund-saga
fix/<module>-<issue>              e.g. fix/payment-idempotency-race
docs/<topic>
```
* Never push directly to `main` / `develop`; open a PR, one approval from the module owner, CI green.
* Rebase your feature branch on `develop` before opening the PR (`git pull --rebase origin develop`).
* Conflict resolution: the author of the PR resolves, re-runs `mvn verify`, and notes the resolution in the PR description.

## Commit convention (Conventional Commits)

```
feat(order): refund payment when restaurant rejects an order
fix(auth): count failed logins even when the request is rejected
test(payment): add Luhn and idempotency tests
docs(readme): add rubric map
chore(ci): cache maven repository
```
Small, meaningful commits (one logical change each). `git shortlog -sn` and `git log --author` show individual contributions for the viva.

## Pull request checklist
- [ ] `mvnw verify` passes locally
- [ ] New endpoints have validation, correct status codes and role checks (`@PreAuthorize`)
- [ ] Tests added (unit + integration, contract test if a service-to-service call changed)
- [ ] Postman collection updated
- [ ] No secrets committed (use env vars)

## Suggested first commands
```
git init && git checkout -b main
git add . && git commit -m "chore: initial QuickBite microservices platform"
git checkout -b develop
git remote add origin <your repo url> && git push -u origin main develop
```
