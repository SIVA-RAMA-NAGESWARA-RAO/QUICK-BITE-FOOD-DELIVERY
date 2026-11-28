package com.quickbite.gateway;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtTokenProvider;
import com.quickbite.gateway.filter.JwtGatewayFilter;
import com.quickbite.gateway.filter.RateLimitFilter;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.http.HttpStatus;
import org.springframework.mock.http.server.reactive.MockServerHttpRequest;
import org.springframework.mock.web.server.MockServerWebExchange;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

class JwtGatewayFilterTest {

    private static final String SECRET = "unit-test-secret-unit-test-secret-1234567890";
    private JwtTokenProvider jwt;
    private JwtGatewayFilter filter;
    private final AtomicReference<ServerWebExchange> forwarded = new AtomicReference<>();
    private final GatewayFilterChain chain = ex -> {
        forwarded.set(ex);
        return Mono.empty();
    };

    @BeforeEach
    void setUp() {
        jwt = new JwtTokenProvider(SECRET, Duration.ofMinutes(5));
        filter = new JwtGatewayFilter(jwt, new ObjectMapper().findAndRegisterModules());
        forwarded.set(null);
    }

    private MockServerWebExchange call(MockServerHttpRequest.BaseBuilder<?> req) {
        MockServerWebExchange ex = MockServerWebExchange.from(req.build());
        filter.filter(ex, chain).block();
        return ex;
    }

    private String token(Role role, Instant at) {
        return "Bearer " + jwt.generateAccessToken(new AuthenticatedUser(5L, "a@b.com", "Asha", role), at);
    }

    @Test
    @DisplayName("public routes pass without a token")
    void publicRoutes() {
        call(MockServerHttpRequest.post("/api/auth/login"));
        assertThat(forwarded.get()).isNotNull();
        forwarded.set(null);
        call(MockServerHttpRequest.get("/api/restaurants/3/menu"));
        assertThat(forwarded.get()).isNotNull();
    }

    @Test
    @DisplayName("protected route without token is 401")
    void missingToken() {
        var ex = call(MockServerHttpRequest.get("/api/orders/my"));
        assertThat(ex.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        assertThat(forwarded.get()).isNull();
    }

    @Test
    @DisplayName("expired and tampered tokens are 401")
    void badTokens() {
        var expired = call(MockServerHttpRequest.get("/api/orders/my").header("Authorization", token(Role.CUSTOMER, Instant.now().minus(Duration.ofDays(1)))));
        assertThat(expired.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
        var bad = call(MockServerHttpRequest.get("/api/orders/my").header("Authorization", "Bearer abc.def.ghi"));
        assertThat(bad.getResponse().getStatusCode()).isEqualTo(HttpStatus.UNAUTHORIZED);
    }

    @Test
    @DisplayName("valid token is forwarded with verified identity; spoofed headers are stripped")
    void forwardsIdentity() {
        call(MockServerHttpRequest.get("/api/orders/my").header("Authorization", token(Role.CUSTOMER, Instant.now()))
                .header("X-User-Id", "999").header("X-Internal-Key", "stolen"));
        var headers = forwarded.get().getRequest().getHeaders();
        assertThat(headers.getFirst("X-User-Id")).isEqualTo("5");
        assertThat(headers.getFirst("X-User-Role")).isEqualTo("CUSTOMER");
        assertThat(headers.containsKey("X-Internal-Key")).isFalse();
    }

    @Test
    @DisplayName("X-Internal-Key is stripped even on public routes")
    void stripsInternalKeyOnPublic() {
        call(MockServerHttpRequest.post("/api/auth/login").header("X-Internal-Key", "stolen"));
        assertThat(forwarded.get().getRequest().getHeaders().containsKey("X-Internal-Key")).isFalse();
    }

    @Test
    @DisplayName("admin-only gateway rule: customer 403, admin allowed")
    void roleRule() {
        var denied = call(MockServerHttpRequest.get("/api/auth/users").header("Authorization", token(Role.CUSTOMER, Instant.now())));
        assertThat(denied.getResponse().getStatusCode()).isEqualTo(HttpStatus.FORBIDDEN);
        call(MockServerHttpRequest.get("/api/auth/users").header("Authorization", token(Role.ADMIN, Instant.now())));
        assertThat(forwarded.get()).isNotNull();
    }

    @Test
    @DisplayName("rate limiter answers 429 with Retry-After after the limit is exceeded")
    void rateLimit() {
        var limiter = new RateLimitFilter(new ObjectMapper().findAndRegisterModules(), 1000, 3);
        HttpStatus last = null;
        for (int i = 0; i < 5; i++) {
            MockServerWebExchange ex = MockServerWebExchange.from(MockServerHttpRequest.post("/api/auth/login").header("X-Forwarded-For", "10.0.0.9").build());
            limiter.filter(ex, chain).block();
            last = (HttpStatus) ex.getResponse().getStatusCode();
            if (i == 4) assertThat(ex.getResponse().getHeaders().getFirst("Retry-After")).isNotNull();
        }
        assertThat(last).isEqualTo(HttpStatus.TOO_MANY_REQUESTS);
    }
}
