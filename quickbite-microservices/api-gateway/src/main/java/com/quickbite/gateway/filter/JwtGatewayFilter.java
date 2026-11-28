package com.quickbite.gateway.filter;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.quickbite.common.dto.ApiResponse;
import com.quickbite.common.model.Role;
import com.quickbite.common.security.AuthenticatedUser;
import com.quickbite.common.security.JwtAuthException;
import com.quickbite.common.security.JwtTokenProvider;
import org.springframework.cloud.gateway.filter.GatewayFilterChain;
import org.springframework.cloud.gateway.filter.GlobalFilter;
import org.springframework.core.Ordered;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.server.reactive.ServerHttpRequest;
import org.springframework.stereotype.Component;
import org.springframework.util.AntPathMatcher;
import org.springframework.web.server.ServerWebExchange;
import reactor.core.publisher.Mono;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Set;

/**
 * Edge security. For every request:
 * <ol>
 *   <li>strips spoofable internal headers (X-User-*, X-Internal-Key)</li>
 *   <li>lets public routes through</li>
 *   <li>validates the Bearer JWT (signature + expiry) and answers 401 with TOKEN_EXPIRED / TOKEN_INVALID</li>
 *   <li>applies coarse role rules (403) - services re-validate the token and enforce fine grained RBAC</li>
 *   <li>forwards the verified identity as X-User-Id / X-User-Role headers for tracing</li>
 * </ol>
 */
@Component
public class JwtGatewayFilter implements GlobalFilter, Ordered {

    private record Rule(HttpMethod method, String pattern) {
    }

    private record RoleRule(String pattern, Set<Role> roles) {
    }

    private static final AntPathMatcher MATCHER = new AntPathMatcher();

    private static final List<Rule> PUBLIC = List.of(
            new Rule(HttpMethod.POST, "/api/auth/register"),
            new Rule(HttpMethod.POST, "/api/auth/login"),
            new Rule(HttpMethod.POST, "/api/auth/otp/**"),
            new Rule(HttpMethod.POST, "/api/auth/refresh"),
            new Rule(HttpMethod.POST, "/api/auth/password/reset"),
            new Rule(HttpMethod.GET, "/api/restaurants"),
            new Rule(HttpMethod.GET, "/api/restaurants/*"),
            new Rule(HttpMethod.GET, "/api/restaurants/*/menu"),
            new Rule(null, "/api/*/_instance"),
            new Rule(null, "/api/gateway/**"),
            new Rule(null, "/fallback/**"),
            new Rule(null, "/actuator/**"));

    private static final List<RoleRule> ROLE_RULES = List.of(
            new RoleRule("/api/auth/users/**", Set.of(Role.ADMIN)),
            new RoleRule("/api/auth/users", Set.of(Role.ADMIN)));

    private final JwtTokenProvider tokens;
    private final ObjectMapper mapper;

    public JwtGatewayFilter(JwtTokenProvider tokens, ObjectMapper mapper) {
        this.tokens = tokens;
        this.mapper = mapper;
    }

    @Override
    public Mono<Void> filter(ServerWebExchange exchange, GatewayFilterChain chain) {
        ServerHttpRequest request = exchange.getRequest();
        String path = request.getURI().getPath();
        HttpMethod method = request.getMethod();

        ServerHttpRequest.Builder sanitized = request.mutate().headers(h -> {
            h.remove("X-User-Id");
            h.remove("X-User-Role");
            h.remove("X-User-Email");
            h.remove("X-Internal-Key");
        });

        if (HttpMethod.OPTIONS.equals(method) || isPublic(method, path)) {
            return chain.filter(exchange.mutate().request(sanitized.build()).build());
        }

        String auth = request.getHeaders().getFirst("Authorization");
        if (auth == null || !auth.regionMatches(true, 0, "Bearer ", 0, 7)) {
            return reject(exchange, HttpStatus.UNAUTHORIZED, "UNAUTHORIZED", "Authentication required - send 'Authorization: Bearer <token>'");
        }
        AuthenticatedUser user;
        try {
            user = tokens.parse(auth.substring(7).trim());
        } catch (JwtAuthException e) {
            return reject(exchange, HttpStatus.UNAUTHORIZED, e.getCode(), e.getMessage());
        }
        for (RoleRule rule : ROLE_RULES) {
            if (MATCHER.match(rule.pattern(), path) && !rule.roles().contains(user.role())) {
                return reject(exchange, HttpStatus.FORBIDDEN, "FORBIDDEN", "Role " + user.role() + " cannot access " + path);
            }
        }
        sanitized.header("X-User-Id", String.valueOf(user.userId())).header("X-User-Role", user.role().name());
        return chain.filter(exchange.mutate().request(sanitized.build()).build());
    }

    static boolean isPublic(HttpMethod method, String path) {
        for (Rule r : PUBLIC) {
            if ((r.method() == null || r.method().equals(method)) && MATCHER.match(r.pattern(), path)) return true;
        }
        return false;
    }

    private Mono<Void> reject(ServerWebExchange exchange, HttpStatus status, String code, String message) {
        var response = exchange.getResponse();
        response.setStatusCode(status);
        response.getHeaders().setContentType(MediaType.APPLICATION_JSON);
        try {
            byte[] bytes = mapper.writeValueAsBytes(ApiResponse.error(code, message, exchange.getRequest().getURI().getPath(), List.of()));
            return response.writeWith(Mono.just(response.bufferFactory().wrap(bytes)));
        } catch (Exception e) {
            return response.writeWith(Mono.just(response.bufferFactory().wrap(
                    ("{\"success\":false,\"code\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8))));
        }
    }

    @Override
    public int getOrder() {
        return -100;
    }
}
